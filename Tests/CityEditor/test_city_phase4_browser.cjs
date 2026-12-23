/* 框选片区、调整路网与分级生成端到端回归。仅连接本次新建的隔离服务，所有操作经浏览器完成。 */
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
const work = fs.mkdtempSync(path.join(temp, 'CityPhase4Browser-'));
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
    return 'http://127.0.0.1:' + session.port + '/?project=river&tool=district&demo=district#' + token;
}

const frame = page => page.evaluate(() => new Promise(done =>
    requestAnimationFrame(() => requestAnimationFrame(done))));
const click = (p, s) => p.locator(s).click();
const text = async (p, s) => (await p.locator(s).innerText()).trim();
const waitText = (p, selector, part) => p.waitForFunction(([s, value]) =>
    document.querySelector(s)?.innerText.includes(value), [selector, part]);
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
async function openDistricts(browser,url,viewport={width:1560,height:960}){
    const p=await browser.newPage({viewport,locale:'zh-CN'});
    p.setDefaultTimeout(12000);
    p.on('pageerror',err=>errors.push(redact(err.message)));
    p.on('dialog',dialog=>{
        if(dialog.type()!=='confirm')errors.push('非确认弹窗 '+redact(dialog.message()));
        return dialog.accept();
    });
    const writes=evidence.writes=[];
    evidence.plans=0;
    p.on('request',req=>{
        const api=new URL(req.url()).pathname.split('/').at(-1);
        if(api==='districtplan')evidence.plans++;
        if(['commit','lock','undo','redo','display'].includes(api))writes.push(api);
    });
    const initial=await preview(p,()=>p.goto(url,{waitUntil:'domcontentloaded'}));
    await atRevision(p,revision);
    await waitText(p,'#roadState','试排中');
    await enabled(p,'#roadCommit');
    return {p,initial};
}

async function checkSmall(browser,url) {
    step('小屏从专用入口直接打开体量示例，切回平面调整范围');
    const {p,initial}=await openDistricts(browser,url.replace('#','&view=mass#'),{width:1280,height:720});
    await waitText(p,'#viewName','片区体量');
    assert.ok(await p.locator('#districtFrame').isHidden());
    await enabled(p,'#districtDraw');
    await p.locator('#toast').waitFor({state:'hidden'});
    await screenshot(p,'MassEntry');
    await click(p,'#districtDraw');
    await waitText(p,'#viewName','片区总平面');
    assert.equal(await p.getAttribute('#districtDraw','aria-pressed'),'true');
    await p.keyboard.press('Escape');
    await click(p,'#districtFit');
    await checkSummary(p,initial);
    await p.setViewportSize({width:1024,height:720});
    await click(p,'#districtFit');
    await screenshot(p,'Small');
    const clipped=await p.evaluate(()=>['districtBar','districtDock','districtBody','districtStats']
        .filter(k=>{const node=document.getElementById(k);return node.scrollWidth>node.clientWidth+1}));
    assert.deepEqual(clipped,[]);
    assert.equal(await p.locator('#districtFrame [data-handle]').count(),9);
    await click(p,'#districtNew');
    await p.keyboard.press('Escape');
    assert.equal(await p.getAttribute('#districtNew','aria-pressed'),'false');
    await checkSummary(p,initial);
    assert.ok(await p.locator('#districtTrees #pcgDetails').isVisible());
    await click(p,'#pcgDetails summary');
    const treesOff=await preview(p,()=>click(p,'#pcgTrees'));
    assert.equal(treesOff.rules.pcg.enabled,false);
    assert.ok(await p.isDisabled('#pcgSpacing'));
    await checkSummary(p,treesOff);
    const treesOn=await preview(p,()=>click(p,'#pcgTrees'));
    assert.equal(treesOn.rules.pcg.enabled,true);
    await enabled(p,'#pcgSpacing');
    const spaced=await preview(p,()=>numberValue(p,'#pcgSpacing',12));
    assert.equal(spaced.rules.pcg.spacingCm,1200);
    await checkSummary(p,spaced);
    await screenshot(p,'Trees');
    // 从无示例链接进入，第一笔拖框应从模板独立生成，未采纳的树参数不应残留。
    await click(p,'#roadDiscard');
    await waitText(p,'#roadState','已载入');
    assert.ok(!new URL(p.url()).searchParams.has('demo'));
    const clean=await response(p,'roadread',()=>p.reload({waitUntil:'domcontentloaded'}));
    await waitText(p,'#roadState','已载入');
    assert.ok(!clean.rules.districts?.length);
    await enabled(p,'#districtDraw');
    await click(p,through('roads'));
    const from=[-8000,-19700],to=[10200,-5500];
    const first=await preview(p,()=>drag(p,from,to));
    await checkSummary(p,first);
    assert.deepEqual(districtRow(first).options.boundsCm,[...from,...to]);
    assert.equal(districtRow(first).options.through,'roads');
    assert.notEqual(first.rules.pcg?.spacingCm,1200);
    await screenshot(p,'FirstFrame');
    await click(p,'#roadDiscard');
    await waitText(p,'#roadState','已载入');
    assert.deepEqual(evidence.writes,[]);
    await p.close();
}


const districtRow=body=>body.rules.districts.at(-1);
const through=key=>'#districtBar [data-through="'+key+'"]';
const gate=key=>'#districtFrame [data-gate="'+key+'"]';
const handle=key=>'#districtFrame [data-handle="'+key+'"]';
const input=async (p,id)=>+(await p.locator('#district'+id).inputValue());
const frameBounds=async p=>p.locator(handle('move')).evaluate(el=>{
    const {x,y,width,height}=el.getBBox();
    return [x,-(y+height),x+width,-y];
});
async function screen(p,point){
    return p.locator('#scene').evaluate((s,[x,y])=>{
        const t=new DOMPoint(68+.08*x,450-.08*y).matrixTransform(s.getScreenCTM());
        const b=s.getBoundingClientRect();
        if(t.x<b.left||t.x>b.right||t.y<b.top||t.y>b.bottom)throw Error('测试坐标超出视图 '+[x,y]);
        return [t.x,t.y];
    },point);
}
async function drag(p,start,end,esc=false){
    const from=await screen(p,start), to=await screen(p,end);
    const before=evidence.plans;
    await p.mouse.move(...from);
    await p.mouse.down();
    await p.mouse.move(...to,{steps:6});
    await frame(p);
    assert.equal(evidence.plans,before,'拖动尚未松手就送出了试排');
    if(esc)await p.keyboard.press('Escape');
    await p.mouse.up();
    await frame(p);
}
async function checkSummary(p,body){
    await enabled(p,'#districtGenerate');
    const row=districtRow(body);
    const d=body.geometry.districts.find(v=>v.id===row.options.id);
    assert.ok(d,'每个已生成片区都有统计');
    const values=await p.locator('#districtStats b').allTextContents();
    const [x,y,X,Y]=row.options.boundsCm;
    assert.deepEqual(values,[((X-x)*(Y-y)/1e8).toFixed(2),...[
        row.roadIds.length,d.blockIds.length,d.parcelCount,d.buildingCount].map(String)]);
    assert.equal(await input(p,'Width'),(X-x)/100);
    assert.equal(await input(p,'Depth'),(Y-y)/100);
    assert.deepEqual(await frameBounds(p),row.options.boundsCm);
    const outlet=body.rules.roads.find(r=>r.id===row.options.id+'_out');
    if(outlet){
        const horizontal=['north','south'].includes(row.options.exit);
        const actual=await p.locator(gate(row.options.exit)).evaluate(node=>{
            const m=node.transform.baseVal.getItem(0).matrix;
            return [m.e,-m.f];
        });
        const index=horizontal?0:1;
        assert.ok(Math.abs(actual[index]-outlet.a[index])<.02,'选中箭头应指向实际出口');
    }
    assert.ok(!await p.locator('#scene').evaluate(s=>/NaN|undefined|Infinity/.test(s.innerHTML)));
    assert.equal(await p.locator(through(row.options.through)).getAttribute('aria-pressed'),'true');
    return d;
}
async function checkDistricts(p,initial){
    const edited=async act=>{
        const before=evidence.plans;
        const body=await preview(p,act);
        assert.ok(evidence.plans>before,'试排必须经过片区规划');
        await checkSummary(p,body);
        return body;
    };
    step('载入六街坊示例，核对路段、地块、建筑、范围和每个方向的手柄');
    const original=districtRow(initial),base=await checkSummary(p,initial);
    assert.equal(initial.rules.districts.length,1);
    assert.deepEqual(original.options.boundsCm,[-9800,-21800,20600,-3000]);
    assert.equal(original.source,'local');
    assert.equal(original.grid.cols,3);
    assert.equal(original.grid.rows,2);
    assert.equal(base.blockIds.length,6);
    assert.ok(base.buildingCount>0&&base.parcelCount>=base.buildingCount);
    assert.equal(await p.locator('#districtFrame [data-handle]').count(),9);
    assert.equal(await p.locator('#districtFrame [data-gate]').count(),4);
    assert.ok(await p.locator('#roadBar').isHidden());
    assert.ok(await p.locator('#roadDock').isHidden());
    await waitText(p,'#districtSource','本地');
    await click(p,'#districtFit');
    evidence.demo={roads:original.roadIds.length,blocks:base.blockIds.length,parcels:base.parcelCount,buildings:base.buildingCount};
    await p.locator('#toast').waitFor({state:'hidden'});
    await screenshot(p,'Plan');

    step('切换体量、道路与街坊视图，保留试排并隐藏无关手柄');
    await click(p,'[data-view=mass]');
    await frame(p);
    assert.equal(await p.locator('#districtFrame').count(),0);
    await screenshot(p,'Mass');
    await click(p,'[data-view=plan]');
    await click(p,'[data-tool=road]');
    assert.ok(await p.locator('#districtBody').isHidden());
    assert.ok(await p.locator('#roadInspector #pcgDetails').isVisible());
    await p.keyboard.press('d');
    await checkSummary(p,initial);
    await click(p,'[data-tool=blocks]');
    assert.ok(await p.locator('#districtBody').isHidden());
    assert.ok(await p.locator('#blockTrees #pcgDetails').isVisible());
    await click(p,'[data-tool=district]');
    assert.ok(await p.locator('#districtTrees #pcgDetails').isVisible());
    await checkSummary(p,initial);
    await click(p,'#districtFit');

    step('仅生成路网，再逐层恢复地块与建筑');
    const roads=await edited(()=>click(p,through('roads')));
    const roadStats=roads.geometry.districts[0];
    assert.equal(roadStats.parcelCount,0);
    assert.equal(roadStats.buildingCount,0);
    assert.equal(roadStats.blockIds.length,6);
    const parcels=await edited(()=>click(p,through('parcels')));
    assert.ok(parcels.geometry.districts[0].parcelCount>0);
    assert.equal(parcels.geometry.districts[0].buildingCount,0);
    const restored=await edited(()=>click(p,through('buildings')));
    assert.deepEqual(restored.rules,initial.rules);

    step('在画布与侧栏切换出口，开关支路，切换弧街和斜街');
    const east=await edited(()=>click(p,gate('east')));
    assert.equal(districtRow(east).options.exit,'east');
    assert.ok(east.rules.roads.some(r=>r.id.endsWith('_out')&&r.b[0]>r.a[0]));
    const none=await edited(()=>click(p,'#districtGates [data-exit=none]'));
    assert.equal(districtRow(none).roadIds.length,original.roadIds.length-1);
    const without=await edited(()=>click(p,'#districtBranches'));
    assert.equal(districtRow(without).options.branches,false);
    assert.equal(districtRow(without).roadIds.length,7);
    await edited(()=>click(p,through('roads')));
    const curved=await edited(()=>p.selectOption('#districtPattern','curve'));
    assert.ok(curved.rules.roads.some(r=>r.c1&&r.c2));
    const skew=await edited(()=>p.selectOption('#districtPattern','skew'));
    assert.ok(skew.rules.roads.some(r=>r.a[0]!==r.b[0]&&r.a[1]!==r.b[1]));
    await edited(()=>p.selectOption('#districtPattern','grid'));

    step('按 Esc 取消框选，排除过小尺寸，松手才生成');
    const before=evidence.plans;
    await click(p,'#districtFit');
    await click(p,'#districtDraw');
    const start=[-9200,-21400],end=[10200,-5400];
    await drag(p,start,end,true);
    assert.deepEqual(await frameBounds(p),original.options.boundsCm);
    await numberValue(p,'#districtWidth',59);
    assert.equal(await input(p,'Width'),304);
    assert.equal(evidence.plans,before);
    await click(p,'#districtDraw');
    const resized=await edited(()=>drag(p,start,end));
    assert.deepEqual(districtRow(resized).options.boundsCm,[...start,...end]);
    assert.equal(districtRow(resized).options.id,original.options.id);
    assert.equal(districtRow(resized).grid.cols,2);
    assert.equal(districtRow(resized).grid.rows,2);

    step('拖动角点、边线和框内，检查厘米坐标与平移');
    const corner=await edited(()=>drag(p,end,[10800,-6000]));
    assert.deepEqual(districtRow(corner).options.boundsCm,[...start,10800,-6000]);
    const edge=await edited(()=>drag(p,[10800,-17550],[9900,-17550]));
    assert.deepEqual(districtRow(edge).options.boundsCm,[...start,9900,-6000]);
    const move=await edited(()=>drag(p,[1000,-15500],[600,-15000]));
    assert.deepEqual(districtRow(move).options.boundsCm,[-9600,-20900,9500,-5500]);

    step('修改街坊尺度、坐标与种子，核对重生成的确定性');
    const shorter=await edited(()=>numberValue(p,'#districtBlockWidth',60));
    assert.equal(districtRow(shorter).grid.cols,3);
    await click(p,'#districtCoordinates summary');
    const adjusted=await edited(()=>numberValue(p,'#districtX',-90));
    assert.deepEqual(districtRow(adjusted).options.boundsCm,[-9000,-20900,10100,-5500]);
    const seeded=await edited(()=>numberValue(p,'#districtSeed',31));
    assert.equal(districtRow(seeded).options.seed,31);
    const deterministic=await edited(()=>click(p,'#districtGenerate'));
    assert.deepEqual(deterministic.rules,seeded.rules);

    step('添加独立片区，保留先前生成的路网，切换选区');
    await click(p,'#districtFit');
    for(let i=0;i<4;i++)await click(p,'#minus');
    await click(p,'#districtNew');
    const first=[12500,-20000],last=[20500,-7000];
    const added=await edited(()=>drag(p,first,last));
    assert.equal(added.rules.districts.length,2);
    assert.notEqual(districtRow(added).options.id,original.options.id);
    assert.deepEqual(added.rules.districts[0],districtRow(seeded));
    assert.deepEqual(added.rules.roads.slice(0,seeded.rules.roads.length),seeded.rules.roads);
    assert.equal(added.geometry.districts[0].buildingCount,0);
    const two=await edited(()=>click(p,through('buildings')));
    assert.equal(two.geometry.districts[0].buildingCount,0);
    assert.ok(two.geometry.districts[1].buildingCount>0);
    await p.selectOption('#districtChoose',original.options.id);
    assert.deepEqual(await frameBounds(p),districtRow(seeded).options.boundsCm);
    await p.selectOption('#districtChoose',districtRow(added).options.id);
    await checkSummary(p,two);
    await screenshot(p,'TwoDistricts');

    step('重叠试排被拒，并保留已有试排和采纳资格');
    await click(p,'#districtFit');
    await click(p,'#districtNew');
    const [rejected]=await Promise.all([
        p.waitForResponse(r=>new URL(r.url()).pathname==='/city/v1/districtplan'),
        drag(p,first,last)
    ]);
    assert.ok(rejected.status()>=400);
    await waitText(p,'#districtNote','未替换');
    await enabled(p,'#roadCommit');
    await checkSummary(p,two);
    assert.equal(await p.locator('#districtChoose option').count(),2);
    evidence.rejectedStatus=rejected.status();
    await atRevision(p,revision);

    step('整笔撤销、重做与放弃，清理后从示例重建');
    const undone=await preview(p,()=>click(p,'#undo'));
    assert.deepEqual(undone.rules,added.rules);
    const redone=await preview(p,()=>click(p,'#redo'));
    assert.deepEqual(redone.rules,two.rules);
    await checkSummary(p,two);
    await click(p,'#roadDiscard');
    await waitText(p,'#roadState','已载入');
    await atRevision(p,revision);
    assert.ok(await p.isDisabled('#roadCommit'));
    const fresh=await edited(()=>click(p,'#districtExample'));
    assert.deepEqual(fresh.geometry.districts.map(d=>d.blockIds.length),[6]);
    assert.equal(districtRow(fresh).options.through,'buildings');

    step('切换独立式建筑并修改层数，采纳为一次持久修改');
    const detached=await edited(()=>p.selectOption('#districtForm','detached'));
    assert.equal(districtRow(detached).options.form,'detached');
    const final=await edited(()=>numberValue(p,'#districtFloors',6));
    assert.equal(districtRow(final).options.floors,6);
    assert.ok(final.geometry.frontage.buildings.length>0);
    const heights=final.geometry.frontage.buildings.map(b=>b.floors);
    assert.ok(heights.every(n=>n>=5&&n<=7));
    await enabled(p,'#roadCommit');
    assert.deepEqual(evidence.writes,[]);
    const committed=await response(p,'commit',()=>click(p,'#roadCommit'));
    assert.equal(committed.undoStepsAdded,1);
    assert.equal(committed.ueSubmissions,0);
    assert.deepEqual(committed.project.street,final.rules);
    await atRevision(p,revision+1);
    await waitText(p,'#roadState','已载入');
    await checkSummary(p,final);

    step('持久撤销、重做和刷新后恢复选区、楼型与逐宗统计');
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
    assert.deepEqual(loaded.geometry.districts,final.geometry.districts);
    assert.deepEqual(loaded.geometry.frontage,final.geometry.frontage);
    assert.deepEqual(evidence.writes,['commit','undo','redo']);
    evidence.reloaded=await checkSummary(p,loaded);
    await screenshot(p,'Reload');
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
        await checkSmall(browser,url);
        pending = '打开独立片区编辑器';
        const context = await openDistricts(browser,url);
        page = context.p;
        await checkDistricts(page,context.initial);
        fs.writeFileSync(path.join(work,'result.json'), JSON.stringify({
            ok:true, stages, evidence, initialRevision:revision, finalRevision:revision+3,
            viewport:{width:1560,height:960}, browser:browser.version()
        },null,2));
        console.log('框选片区浏览器回归通过，共 '+stages.length+' 组。',work);
    } catch (error) {
        const selected = page || browser?.contexts()[0]?.pages()[0];
        if (selected) {
            await selected.screenshot({path:path.join(work,'Failure.png'),timeout:5000}).catch(()=>{});
            const info = await selected.evaluate(() =>
                ['state','roadState','roadReadout','roadCount','districtStats','districtNote','districtGrid','hint','roadMessage','rev','toast','dialogTitle'].map(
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
