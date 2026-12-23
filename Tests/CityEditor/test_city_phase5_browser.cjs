/* 场景精修、可选通行检查与方案对照。仅连接本次新建的隔离服务，所有操作经浏览器完成。 */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {spawn} = require('node:child_process');
const {once} = require('node:events');
const {setTimeout: delay} = require('node:timers/promises');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '../..');
const temp = path.join(root, 'Saved/Temp');
fs.mkdirSync(temp, {recursive:true});
const work = fs.mkdtempSync(path.join(temp, 'CityPhase5Browser-'));
process.env.TEMP = process.env.TMP = process.env.TMPDIR = work;
const {chromium} = require('playwright');
const python = path.join(process.env.UE59_ROOT || 'E:/epic game/UE_5.9',
    'Engine/Binaries/ThirdParty/Python3/3.13/Win64/python.exe');
const sessionFile = path.join(work, 'session.json');
const stages = [];
const errors = [];
const evidence = {};
const revision = JSON.parse(fs.readFileSync(path.join(root, 'Docs/城市形态/河岸街坊协议样例.json'),
    'utf8').replace(/^\uFEFF/, '')).project.revision;
let token = '';
let pending = '连接隔离服务';

// 会话只在内存用于导航。Playwright 的错误可能包括带片段或查询串的 URL。
function redact(message) {
    return String(message).replaceAll(token || '\0', '[session]')
        .replace(/https?:\/\/127\.0\.0\.1[^\s"']*/gi, '[local]')
        .replace(/[a-zA-Z0-9_-]{43,}/g, '[id]');
}

async function connect(service) {
    for (let i=0; i<150 && !fs.existsSync(sessionFile); ++i) {
        assert.equal(service.exitCode, null, '独立服务提前退出');
        await delay(100);
    }
    assert(fs.existsSync(sessionFile), '等待独立服务超时');
    const session = JSON.parse(fs.readFileSync(sessionFile, 'utf8'));
    assert(Number.isInteger(session.port) && session.port>=1024 && session.port<=65535);
    assert(/^[A-Za-z0-9_-]{43}$/.test(session.token));
    token = session.token;
    return 'http://127.0.0.1:' + session.port + '/?project=river&tool=refine&demo=refine#' + token;
}

const frame = page => page.evaluate(() => new Promise(done =>
    requestAnimationFrame(() => requestAnimationFrame(done))));
const click = (p, s) => p.locator(s).click();
const text = async (p, s) => (await p.locator(s).textContent()).trim();
const waitText = (p, selector, part) => p.waitForFunction(([s, value]) =>
    document.querySelector(s)?.textContent.includes(value), [selector, part]);
const atRevision = (p, n) => p.waitForFunction(v =>
    Number(document.querySelector('#rev')?.innerText.match(/\d+/)?.[0])===v, n);
const enabled = (p, s) => p.locator(s+':enabled').waitFor({state:'visible'});
const numberValue = async (p, s, n) => {
    const field = p.locator(s);
    await field.fill(String(n));
    await p.keyboard.press('Tab');
};
const screenshot = async (p, name) => {
    await frame(p);
    await p.screenshot({path:path.join(work, name+'.png'), animations:'disabled'});
};

const step = label => { pending = label; stages.push(label); };
const response = (p,route,act) => Promise.all([
    p.waitForResponse(r=>new URL(r.url()).pathname==='/city/v1/'+route), act()
]).then(async ([res])=>{
    const body=await res.json();
    assert.equal(res.status(),200,route+' '+(body.message||body.code||'拒绝请求'));
    await frame(p);
    return body;
});
const preview = (p,act) => response(p,'roadpreview',act);
async function openRefine(browser,url){
    const p=await browser.newPage({viewport:{width:1560,height:960},locale:'zh-CN'});
    p.setDefaultTimeout(12000);
    p.on('pageerror',err=>errors.push(redact(err.message)));
    p.on('dialog',dialog=>{
        if(dialog.type()!=='confirm')errors.push('非确认弹窗 '+redact(dialog.message()));
        return dialog.accept();
    });
    const writes=evidence.writes=[];
    evidence.previews=0;
    evidence.routeReads=0;
    p.on('request',req=>{
        const api=new URL(req.url()).pathname.split('/').at(-1);
        if(api==='roadpreview')evidence.previews++;
        if(api==='refineread')evidence.routeReads++;
        if(['commit','lock','undo','redo','display'].includes(api))writes.push(api);
    });
    const [res]=await Promise.all([
        p.waitForResponse(r=>new URL(r.url()).pathname==='/city/v1/roadpreview'&&r.request().postDataJSON()?.rules?.refine),
        p.goto(url,{waitUntil:'domcontentloaded'})
    ]);
    const initial=await res.json();
    await atRevision(p,revision);
    await waitText(p,'#roadState','试排中');
    await enabled(p,'#roadCommit');
    return {p,initial};
}


const rows=body=>body.geometry.frontage.buildings;
const building=(body,id)=>rows(body).find(b=>b.id===id);
const report=body=>body.geometry.inspection;
const edit=(body,id)=>body.rules.refine.edits[id];
const selector=id=>'#scene [data-building-id="'+id+'"]';
const selected=p=>p.inputValue('#refinePick');
const select=(p,key,v)=>p.selectOption('#refine'+key,v);
const number=(p,key,v)=>numberValue(p,'#refine'+key,v);
const routes=(body,id)=>report(body).routes.filter(r=>r.buildingId===id);
const choose=(p,id)=>select(p,'Pick',id);
async function ready(p){
    await p.waitForFunction(()=>!document.querySelector('#refineBody')?.inert &&
        document.querySelector('#roadState')?.innerText!=='计算中');
    await frame(p);
}
async function checkRouteVisibility(p,access,enabled){
    await frame(p);
    assert.equal(await p.isChecked('#refineRoutes'),enabled);
    assert.equal(await p.locator('#refineOverlay [data-route]').count(),enabled?2:0);
    assert.equal(await p.isVisible('#refinePaths'),enabled);
    assert.equal(await p.isVisible('#refineDistances'),enabled);
    const displayed=await p.locator('#refineIssues [data-issue]').evaluateAll(
        buttons=>buttons.map(b=>b.dataset.issue).sort());
    const expected=access.issues.map(i=>i.code)
        .filter(code=>enabled||!['NO_ACCESS','DISTANCE'].includes(code)).sort();
    assert.deepEqual(displayed,expected,'路线开关应只影响通行问题的显示');
    if(!enabled)assert.doesNotMatch(await text(p,'#refineDock'),/主入口可达|后勤可达|超距/);
}
function checkSceneOnly(body){
    const reportOnly=report(body);
    assert.equal(reportOnly.includeRoutes,false);
    assert.deepEqual(reportOnly.routes,[]);
    assert.ok(!reportOnly.issues.some(i=>['DISTANCE','NO_ACCESS'].includes(i.code)));
}
async function enableRoutes(p){
    if(!await p.locator('#refineExtras').evaluate(el=>el.open))
        await click(p,'#refineExtras summary');
    const data=await response(p,'refineread',()=>p.check('#refineRoutes'));
    await p.locator('#refineOverlay [data-route]').first().waitFor({state:'attached'});
    await ready(p);
    assert.equal(report(data).includeRoutes,true);
    await checkRouteVisibility(p,report(data),true);
    return data;
}
async function sheet(p,key){
    await click(p,'#refineBar [data-inspect='+key+']');
    if(key==='map')await p.locator('#refineOverlay').waitFor();
    else await p.locator('#refineSheet[data-detail='+key+']').waitFor();
    await frame(p);
    assert.ok(!await p.locator('#scene').evaluate(s=>/NaN|undefined|Infinity/.test(s.innerHTML)));
}
async function checkRefine(p,initial){
    const change=async act=>{
        const result=await preview(p,act);
        await ready(p);
        return result;
    };
    const field=(key,value)=>change(()=>number(p,key,value));
    const choice=(key,value)=>change(()=>select(p,key,value));
    const modify=sel=>change(()=>click(p,sel));
    step('默认打开场景体量，切换街区平面保留选中楼栋，不显示通行检查');
    await ready(p);
    const id=await selected(p), b=building(initial,id);
    const scene=report(initial);
    assert.ok(b?.detail.corridor&&edit(initial,id).corridor==='walk');
    assert.equal(await p.getAttribute('[data-view=mass]','aria-pressed'),'true');
    assert.equal(await p.getAttribute(selector(id),'data-selected'),'true');
    assert.ok(await p.locator('#scene [data-face]').count()>0);
    assert.equal(await p.locator('#refineExtras').evaluate(el=>el.open),false);
    checkSceneOnly(initial);
    await checkRouteVisibility(p,scene,false);
    await p.locator('#toast').waitFor({state:'hidden'});
    await screenshot(p,'Scene');
    await p.setViewportSize({width:1024,height:720});
    await screenshot(p,'SmallScene');
    assert.ok(await p.locator(selector(id)).isVisible());
    await p.setViewportSize({width:1560,height:960});
    await p.keyboard.press('1');
    await frame(p);
    assert.equal(await p.getAttribute('[data-view=plan]','aria-pressed'),'true');
    assert.equal(await selected(p),id);
    assert.equal(await p.getAttribute(selector(id),'data-selected'),'true');
    await checkRouteVisibility(p,scene,false);
    await screenshot(p,'Plan');
    assert.equal(evidence.routeReads,0,'在场景与平面间切换无需额外读取通行结果');

    step('一键切换红砖住宅组合，不计算路线，撤销恢复原楼栋与风格');
    await p.keyboard.press('2');
    const look='#refineLooks [data-look=brick]';
    const residence=await modify(look);
    checkSceneOnly(residence);
    const appearance=building(residence,id).detail;
    assert.deepEqual([appearance.facade,appearance.interior,appearance.roof,appearance.bays],
        ['brick','residential','flat',4]);
    assert.equal(await p.getAttribute(look,'aria-pressed'),'true');
    assert.equal(await p.getAttribute(selector(id),'data-selected'),'true');
    assert.ok(await p.locator(selector(id)+' [data-material=brick]').count()>0);
    assert.equal(await p.locator(selector(id)+' [data-roof=flat]').count(),1);
    await screenshot(p,'Brick');
    const original=await modify('#undo');
    checkSceneOnly(original);
    assert.deepEqual(original.rules,initial.rules);
    assert.deepEqual(building(original,id),b);
    assert.equal(await selected(p),id);
    assert.equal(await p.getAttribute(selector(id),'data-selected'),'true');
    assert.equal(await p.getAttribute('[data-view=mass]','aria-pressed'),'true');
    assert.equal(evidence.routeReads,0);

    step('勾选通行检查才按需计算，取消后收起图层、路线数据与通行问题');
    const before=evidence.previews;
    const inspected=await enableRoutes(p),access=report(inspected);
    assert.deepEqual(rows(inspected),rows(initial),'查看通行不应改变已有楼栋');
    assert.ok(access.issues.some(i=>i.code==='NO_ACCESS')&&access.issues.some(i=>i.code==='DISTANCE'));
    assert.equal(await p.getAttribute('[data-view=plan]','aria-pressed'),'true');
    assert.equal(await selected(p),id);
    await p.uncheck('#refineRoutes');
    await ready(p);
    await checkRouteVisibility(p,access,false);
    await p.check('#refineRoutes');
    await p.locator('#refineOverlay [data-route]').first().waitFor({state:'attached'});
    await checkRouteVisibility(p,access,true);
    assert.equal(evidence.routeReads,1,'未改变规则时应复用上次通行结果');
    evidence.firstRead={reads:evidence.routeReads,routeCount:access.routes.length};
    assert.equal(evidence.previews,before,'切换路线显示不应重算或写入试排');
    evidence.defaultView={view:'mass',routes:scene.routes.length,issues:scene.issues.length,buildingId:id};

    step('同一轮精修试排的建筑、入口和通行统计');
    assert.equal(access.routes.length,2*rows(initial).length);
    assert.equal(await p.locator('#refineOverlay [data-route]').count(),2);
    assert.equal(await p.locator('#refineOverlay [data-entry-kind]').count(),2);
    assert.ok(await p.locator('#refineOverlay [data-route-start]').count());
    assert.equal(await p.locator('#scene [data-building-id]').count(),rows(initial).length);
    evidence.demo={id,stats:access.stats,issues:access.issues.length};
    await p.locator('#toast').waitFor({state:'hidden'});
    await screenshot(p,'Access');
    const neighbor=rows(initial).find(t=>t.blockId===b.blockId&&t.id!==id);
    await click(p,selector(neighbor.id));
    assert.equal(await selected(p),neighbor.id);
    await choose(p,id);
    for(const mode of ['walk','service','both']){
        await click(p,'#refinePaths [data-path='+mode+']');
        assert.equal(await p.locator('#refineOverlay [data-route]').count(),mode==='both'?2:1);
    }

    step('关闭仅供步行的穿廊，后勤路线保持相同，撤销恢复');
    const closed=await choice('Corridor','closed');
    assert.equal(report(closed).includeRoutes,true);
    const affected=access.routes.filter(r=>r.via.includes(id));
    assert.ok(affected.length>0&&affected.every(r=>r.mode==='walk'));
    let differences=0;
    for(const old of access.routes){
        const now=routes(closed,old.buildingId).find(r=>r.mode===old.mode);
        if(!old.via.includes(id))assert.deepEqual(now,old);
        else if(JSON.stringify(now)!==JSON.stringify(old))differences++;
    }
    assert.ok(differences>0);
    evidence.affectedRoutes=differences;
    assert.equal(await p.locator('#refineOverlay [data-corridor-id="'+id+'"]').count(),0);
    const reopened=await modify('#undo');
    assert.deepEqual(report(reopened).routes,access.routes);

    step('街道剖面、立面、首层和屋顶详图均按所选楼绘制');
    await sheet(p,'section');
    assert.equal(await p.locator('#refineSheet [data-floor]').count(),b.floors);
    await screenshot(p,'Section');
    await sheet(p,'facade');
    assert.equal(await p.locator('#refineSheet [data-floor]').count(),b.floors);
    await screenshot(p,'Facade');
    await sheet(p,'interior');
    assert.equal(await p.locator('#refineSheet [data-room]').count(),3);
    assert.equal(await p.locator('#refineSheet [data-interior-corridor]').count(),1);
    await screenshot(p,'Interior');
    await sheet(p,'roof');
    await screenshot(p,'Roof');
    await sheet(p,'map');
    await click(p,'[data-view=mass]');
    await frame(p);
    assert.equal(await p.locator('#refineOverlay').count(),0);
    assert.ok(await p.locator('#scene [data-material=brick]').count()>0);
    await screenshot(p,'Mass');
    await click(p,'[data-view=plan]');
    await frame(p);

    step('固定 A，对照开间与材质，保持所选对象和视角');
    await click(p,'#refinePin');
    await sheet(p,'facade');
    const brick=await choice('Facade','brick');
    assert.equal(building(brick,id).detail.facade,'brick');
    const bays=await field('Bays',5);
    assert.equal(building(bays,id).detail.bays,5);
    const box=await p.getAttribute('#scene','viewBox');
    await p.locator('#viewport').focus();
    await p.keyboard.down('b');
    await waitText(p,'#refineSheet','原方案');
    assert.equal(await p.getAttribute('#scene','viewBox'),box);
    assert.ok((await text(p,'#refineSheet')).includes('3 开间'));
    await p.keyboard.up('b');
    await waitText(p,'#refineSheet','5 开间');
    assert.equal(await p.getAttribute('#scene','viewBox'),box);
    assert.equal(await selected(p),id);

    step('调整首层用途、门位、屋顶与层数');
    await sheet(p,'interior');
    await choice('Interior','residential');
    assert.equal(await p.locator('#refineSheet [data-room]').count(),4);
    await choice('Interior','office');
    await waitText(p,'#refineSheet','会议室');
    const moved=await field('Door',35);
    assert.equal(edit(moved,id).servicePct,35);
    assert.notDeepEqual(building(moved,id).doorCm,b.doorCm);
    await choice('Corridor','closed');
    const independent=await field('Service',66);
    assert.equal(edit(independent,id).doorPct,35);
    assert.equal(edit(independent,id).servicePct,66);
    const floors=await field('Floors',5);
    assert.equal(building(floors,id).heightCm,1650);
    await choice('Roof','flat');
    await sheet(p,'roof');
    await waitText(p,'#refineSheet','平屋顶');
    await sheet(p,'map');

    step('核对超距与限高提示，超高时禁用采纳，修正后可继续');
    const warning=await field('Walk',10);
    assert.ok(report(warning).stats.walkOverLimit>0);
    assert.equal(await p.locator('#refineIssues [data-issue=DISTANCE]').count(),
        report(warning).stats.overLimitCount);
    await field('Walk',150);
    const high=await field('Height',12);
    assert.ok(report(high).issues.some(q=>q.code==='HEIGHT_LIMIT'&&q.blocking));
    assert.ok(await p.isDisabled('#roadCommit'));
    await click(p,'#refineNext');
    await screenshot(p,'Issues');
    await field('Height',20);
    await enabled(p,'#roadCommit');
    await choose(p,id);

    step('缺件保留白模，补回参数立面后恢复显示');
    await click(p,'#refineAssets summary');
    const part=async value=>{
        await p.fill('#refinePart',value);
        await p.keyboard.press('Enter');
    };
    const missing=await change(()=>part('qa/no_such_panel'));
    assert.equal(building(missing,id).detail.fallback,true);
    assert.equal(await p.getAttribute(selector(id),'data-fallback'),'true');
    assert.ok(await p.locator('#refineIssues [data-issue=MISSING_PART]').count());
    const requests=evidence.previews;
    await p.fill('#refinePart','second/not_submitted');
    await p.keyboard.press('Escape');
    await frame(p);
    assert.equal(await p.inputValue('#refinePart'),'qa/no_such_panel');
    assert.equal(evidence.previews,requests);
    await sheet(p,'facade');
    await waitText(p,'#refineSheet','保留白模');
    const found=await change(()=>part(''));
    assert.equal(building(found,id).detail.fallback,false);
    await sheet(p,'map');

    step('由浏览器导入封闭米制 OBJ，核对轮廓、高度和解除体块');
    const obj=Buffer.from(['v 0 0 0','v 6 0 0','v 6 7 0','v 0 7 0',
        'v 0 0 13.2','v 6 0 13.2','v 6 7 13.2','v 0 7 13.2',
        'f 1 4 3 2','f 5 6 7 8','f 1 2 6 5','f 2 3 7 6','f 3 4 8 7','f 4 1 5 8',''].join('\n'));
    const upload=()=>p.setInputFiles('#refineFile',{name:'phase5.obj',mimeType:'text/plain',buffer:obj});
    const [p1,imported]=await Promise.all([response(p,'p1mass',async()=>{}),change(upload)]);
    const shape=edit(imported,id).p1;
    assert.deepEqual(shape,p1.p1);
    assert.deepEqual([shape.widthCm,shape.depthCm,Math.round(shape.heightCm)],[600,700,1320]);
    assert.equal(await p.getAttribute(selector(id),'data-p1'),'true');
    assert.equal(building(imported,id).floors,4);
    assert.ok(await p.isDisabled('#refineFloors'));
    const released=await modify('#refineRelease');
    assert.equal(edit(released,id).p1,undefined);
    assert.equal(await p.getAttribute(selector(id),'data-p1'),'false');
    const reimported=await change(upload);
    assert.deepEqual(edit(reimported,id).p1,shape);
    evidence.p1={widthCm:shape.widthCm,depthCm:shape.depthCm,heightCm:shape.heightCm};

    step('解除旧合顶后重新选择共墙邻楼，核对共享屋顶与单栋锁');
    const mate=rows(reimported).find(t=>edit(reimported,t.id)?.partner);
    assert.ok(mate);
    await choose(p,mate.id);
    const apart=await modify('#refineJoin');
    assert.equal(edit(apart,mate.id).partner,undefined);
    const joined=await modify('#refineJoin');
    const other=edit(joined,mate.id).partner;
    assert.equal(edit(joined,other).partner,mate.id);
    assert.equal(building(joined,mate.id).detail.roofGroup,building(joined,other).detail.roofGroup);
    await sheet(p,'roof');
    await waitText(p,'#refineSheet','2 栋共用');
    await screenshot(p,'Joined');
    const clean=rows(joined).find(t=>!edit(joined,t.id));
    await choose(p,clean.id);
    const locked=await modify('#refineLock');
    assert.equal(edit(locked,clean.id).locked,true);
    assert.ok(await p.isDisabled('#refineFacade'));
    assert.ok(await p.isDisabled('#refineFloors'));

    step('全区更新默认立面，锁定楼、手改立面、共墙屋顶和 P1 不被覆盖');
    const manual=rows(locked).find(t=>edit(locked,t.id)?.facade==='stone'&&!t.detail.roofGroup);
    const automatic=rows(locked).find(t=>!edit(locked,t.id));
    const final=await choice('Bulk','modern');
    for(const key of [clean.id,mate.id,other,manual.id,id]){
        assert.deepEqual(building(final,key),building(locked,key));
        assert.deepEqual(edit(final,key),edit(locked,key));
    }
    assert.equal(building(final,automatic.id).detail.facade,'modern');
    assert.equal(final.rules.refine.defaults.facade,'modern');
    await choose(p,id);
    await p.setViewportSize({width:1024,height:720});
    await click(p,'#refineFocus');
    await screenshot(p,'Small');
    await sheet(p,'facade');
    await screenshot(p,'SmallFacade');
    await p.setViewportSize({width:1560,height:960});
    await sheet(p,'map');
    await enabled(p,'#roadCommit');
    await atRevision(p,revision);
    assert.deepEqual(evidence.writes,[]);

    step('整批采纳一次，持久撤销重做，刷新后保留楼栋精修和检查结果');
    const committed=await response(p,'commit',()=>click(p,'#roadCommit'));
    assert.equal(committed.undoStepsAdded,1);
    assert.equal(committed.ueSubmissions,0);
    assert.deepEqual(committed.project.street,final.rules);
    await atRevision(p,revision+1);
    await waitText(p,'#roadState','已载入');
    const undo=await response(p,'undo',()=>click(p,'#undo'));
    assert.equal(undo.project.street,undefined);
    await atRevision(p,revision+2);
    await waitText(p,'#roadState','已载入');
    const redo=await response(p,'redo',()=>click(p,'#redo'));
    assert.deepEqual(redo.project.street,final.rules);
    await atRevision(p,revision+3);
    await waitText(p,'#roadState','已载入');
    const loaded=await response(p,'roadread',()=>p.reload({waitUntil:'domcontentloaded'}));
    await atRevision(p,revision+3);
    await waitText(p,'#roadState','已载入');
    assert.deepEqual(loaded.rules,final.rules);
    checkSceneOnly(loaded);
    assert.deepEqual(rows(loaded),rows(final));
    await ready(p);
    const rechecked=await enableRoutes(p);
    assert.deepEqual(report(rechecked),report(final));
    await choose(p,id);
    assert.equal(await p.getAttribute(selector(id),'data-p1'),'true');
    await screenshot(p,'Reload');
    assert.deepEqual(evidence.writes,['commit','undo','redo']);
    evidence.reloaded=report(rechecked).stats;
    assert.deepEqual(errors,[]);

}

async function run() {
    const service = spawn(python, ['-B','-X','utf8','Scripts/LevelControl/city_server.py','--root',work],
        {cwd:root, windowsHide:true, stdio:'ignore'});
    const exited = once(service,'exit');
    let browser, page;
    try {
        const url = await Promise.race([connect(service), exited.then(()=>{throw Error('隔离服务已退出');})]);
        browser = await chromium.launch({headless:true, executablePath:process.env.CHROME_PATH ||
            'C:/Program Files/Google/Chrome/Application/chrome.exe',
            args:['--disable-background-networking','--no-first-run']});
        pending = '打开通行与精修';
        const context = await openRefine(browser,url);
        page = context.p;
        await checkRefine(page,context.initial);
        fs.writeFileSync(path.join(work,'result.json'), JSON.stringify({
            ok:true, stages, evidence, initialRevision:revision, finalRevision:revision+3,
            viewport:{width:1560,height:960}, browser:browser.version()
        },null,2));
        console.log('检查与精修浏览器回归通过，共 '+stages.length+' 组。',work);
    } catch (error) {
        const selected = page || browser?.contexts()[0]?.pages()[0];
        if (selected) {
            await selected.screenshot({path:path.join(work,'Failure.png'),timeout:5000}).catch(()=>{});
            const info = await selected.evaluate(() =>
                ['state','roadState','roadReadout','roadCount','refineDistances','refineProtection','refineP1','refineSize','refineDock','hint','roadMessage','rev','toast','dialogTitle'].map(
                    id=>document.getElementById(id)?.innerText || '').filter(Boolean)).catch(()=>[]);
            console.error(redact(info.join(' | ')));
        }
        if (errors.length) console.error(redact(errors.join('\n')));
        throw error;
    } finally {
        await browser?.close().catch(()=>{});
        if (service.pid && service.exitCode===null) service.kill();
        await exited.catch(()=>{});
        if (fs.existsSync(sessionFile)) fs.unlinkSync(sessionFile);
    }
}
run().catch(error=>{
    console.error(pending, work, redact(error.stack || error));
    process.exitCode=1;
});
