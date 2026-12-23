/* 街坊分宗和沿街排楼端到端回归。仅连接本次新建的隔离服务，所有操作经浏览器完成。 */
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
const work = fs.mkdtempSync(path.join(temp, 'CityPhase3Browser-'));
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
    return 'http://127.0.0.1:' + session.port + '/?project=river&tool=blocks&demo=blocks#' + token;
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
async function openBlocks(browser,url){
    const p=await browser.newPage({viewport:{width:1560,height:960},locale:'zh-CN'});
    p.setDefaultTimeout(12000);
    p.on('pageerror',err=>errors.push(redact(err.message)));
    p.on('dialog',dialog=>{
        if(dialog.type()!=='confirm')errors.push('非确认弹窗 '+redact(dialog.message()));
        return dialog.accept();
    });
    const writes=evidence.writes=[];
    p.on('request',req=>{
        const api=new URL(req.url()).pathname.split('/').at(-1);
        if(['commit','lock','undo','redo','display'].includes(api))writes.push(api);
    });
    const initial=await preview(p,()=>p.goto(url,{waitUntil:'domcontentloaded'}));
    await atRevision(p,revision);
    await waitText(p,'#roadState','试排中');
    await enabled(p,'#roadCommit');
    return {p,initial};
}

const selector=(k,id)=>'#scene [data-'+k+'-id="'+id+'"]';
const visible=(p,k,id)=>p.locator(selector(k,id)).waitFor();
const clearNotice=p=>p.locator('#toast').waitFor({state:'hidden'});
async function checkDrawing(p,body){
    const g=body.geometry,f=g.frontage;
    await p.waitForFunction(n=>document.querySelectorAll('#scene [data-building-id]').length===n,
        f?.buildings.length||0);
    await frame(p);
    for(const [key,rows] of [['block',g.blocks],['lot',f?.parcels],['building',f?.buildings],['lane',f?.lanes]]){
        const ids=await p.locator('#scene [data-'+key+'-id]').evaluateAll((nodes,k)=>
            nodes.map(n=>n.getAttribute('data-'+k+'-id')).sort(),key);
        assert.deepEqual(ids,(rows||[]).map(r=>r.id).sort(),key+' 绘图身份必须与同一轮求解一致');
    }
    const invalid=await p.locator('#scene').evaluate(s=>/NaN|undefined|Infinity/.test(s.innerHTML));
    assert.equal(invalid,false);
    if(!f)return;
    const {parcelCount,buildingCount,blockCount}=f.stats;
    assert.equal(await p.locator('#scene [data-entry]').count(),buildingCount);
    assert.equal(await p.locator('#scene [data-roof]').count(),buildingCount);
    const metrics=await p.locator('#blockStats b').allInnerTexts();
    assert.deepEqual(metrics.slice(0,3).map(Number),[blockCount,parcelCount,buildingCount]);
    assert.equal(+metrics[3].replaceAll(',',''),Math.round(f.stats.grossFloorAreaM2));
    assert.equal(metrics[5],f.stats.far.toFixed(2));
    const heights=await p.locator('#scene [data-building-id]').evaluateAll(rows=>
        Object.fromEntries(rows.map(el=>[el.dataset.buildingId,[+el.dataset.floors,+el.dataset.heightCm]])));
    for(const b of f.buildings)assert.deepEqual(heights[b.id],[b.floors,b.heightCm]);
}

async function checkBlocks(p,initial){
    step('独立示例入口自动试排，路面、街坊、宗地、楼体逐一对应');
    assert.equal(initial.rules.roads.length,6);
    assert.equal(initial.geometry.junctions.length,9);
    assert.equal(initial.geometry.blocks.length,4);
    const base=initial.geometry.frontage;
    assert.equal(base.stats.blockCount,4);
    assert.equal(base.stats.parcelCount,64);
    assert.equal(base.stats.buildingCount,64);
    assert.equal(base.lanes.length,4);
    assert.equal(initial.commitAllowed,true);
    await checkDrawing(p,initial);
    evidence.initial=base.stats;
    assert.equal(await p.locator('#scene [data-road-index]').count(),0);
    assert.match(await text(p,'#roadReadout'),/6 段\s+9 路口/);
    await clearNotice(p);
    await screenshot(p,'Blocks');

    step('体量视图立面、门店、屋顶及真实点选，切回平面保留选择');
    await click(p,'#views [data-view="mass"]');
    await waitText(p,'#viewName','街坊体量');
    await checkDrawing(p,initial);
    const sides=await p.locator('#scene [data-face="side"]').count();
    const stores=await p.locator('#scene [data-face="street"]').count();
    assert(sides>0&&stores>0);
    evidence.faces={sides,stores};
    await screenshot(p,'Mass');
    const chosen=await p.locator('#scene [data-building-id]').evaluateAll(nodes=>{
        for(const row of [...nodes].reverse()){
            const r=row.querySelector('[data-roof]').getBoundingClientRect();
            const x=r.x+r.width/2,y=r.y+r.height/2;
            if(document.elementFromPoint(x,y)?.closest('[data-building-id]')===row)
                return {id:row.dataset.buildingId,x,y};
        }
    });
    assert.ok(chosen,'体量中没有可选屋面');
    await p.mouse.click(chosen.x,chosen.y);
    await p.locator('#blockPick').waitFor();
    const original=base.buildings.find(b=>b.id===chosen.id);
    const selected=selector('building',original.id);
    await p.locator(selected+'[data-selected="true"]').waitFor();
    assert.equal(+await p.inputValue('#lotFloors'),original.floors);
    await click(p,'#views [data-view="plan"]');
    await p.locator(selector('lot',original.parcelId)+'[data-selected="true"]').waitFor();

    step('单栋改层、留空、恢复、回到街坊默认值及本地撤销');
    const taller=await preview(p,()=>numberValue(p,'#lotFloors',8));
    const override=taller.geometry.frontage.buildings.find(b=>b.id===original.id);
    assert.equal(override.heightCm,2640);
    assert.deepEqual(override.footprintCm,original.footprintCm);
    assert.deepEqual(taller.geometry.frontage.buildings.filter(b=>b.id!==original.id),
        base.buildings.filter(b=>b.id!==original.id));
    await checkDrawing(p,taller);
    await screenshot(p,'Single');
    await click(p,'#views [data-view="mass"]');
    assert.match(await p.locator('#scene [data-height-label]').textContent(),/26\.4 m/);
    await p.locator(selected+'[data-selected="true"]').waitFor();
    await screenshot(p,'SingleMass');
    await click(p,'#views [data-view="plan"]');
    const omitted=await preview(p,()=>click(p,'#lotOmit'));
    assert.equal(omitted.geometry.frontage.buildings.length,63);
    assert.equal(omitted.geometry.frontage.parcels.length,64);
    await checkDrawing(p,omitted);
    await visible(p,'lot',original.parcelId);
    assert.equal(await p.locator(selected).count(),0);
    assert(await p.isDisabled('#lotFloors'));
    await preview(p,()=>click(p,'#lotOmit'));
    assert.equal(+await p.inputValue('#lotFloors'),8);
    const normal=await preview(p,()=>click(p,'#lotReset'));
    assert.deepEqual(normal.geometry.frontage,base);
    const back=await preview(p,()=>click(p,'#undo'));
    assert.equal(back.geometry.frontage.buildings.find(b=>b.id===original.id).floors,8);
    const again=await preview(p,()=>click(p,'#redo'));
    assert.deepEqual(again.geometry.frontage,base);
    evidence.single={id:original.id,before:original.floors,changed:override.floors,
        omittedBuildings:omitted.geometry.frontage.buildings.length};
    await click(p,'#lotClear');
    await atRevision(p,revision);

    step('仅路网仍能点选街坊，自动分地只显示地界和通巷');
    const off=await preview(p,()=>click(p,'#blockOff'));
    assert.equal(off.rules.frontage,undefined);
    await checkDrawing(p,off);
    const firstBlock=await p.locator('#blockScope option').nth(1).getAttribute('value');
    await click(p,selector('block',firstBlock));
    await waitText(p,'#blockSummary','选中街坊 01');
    const parcels=await preview(p,()=>click(p,'#blockParcels'));
    assert.equal(parcels.rules.frontage.mode,'parcels');
    assert.equal(parcels.geometry.frontage.buildings.length,0);
    assert.deepEqual(parcels.geometry.frontage.parcels,base.parcels);
    await checkDrawing(p,parcels);
    await screenshot(p,'Parcels');
    const firstLot=base.parcels.find(row=>row.blockId===firstBlock);
    await click(p,selector('lot',firstLot.id));
    await p.locator('#blockPick').waitFor();
    assert(await p.locator('#lotActions').isHidden());

    step('限制单个街坊并聚焦，修改面宽、进深、退界、后院及层高');
    await preview(p,()=>click(p,'#blockBuild'));
    const single=await preview(p,()=>p.selectOption('#blockScope',firstBlock));
    assert(single.geometry.frontage.buildings.length>0);
    assert(single.geometry.frontage.buildings.every(b=>b.blockId===firstBlock));
    assert.equal(single.geometry.frontage.stats.blockCount,1);
    await checkDrawing(p,single);
    await click(p,'#blockFocus');
    await screenshot(p,'Focused');
    const edits=[['Front','frontCm',13],['Depth','depthCm',10],['Gap','gapCm',1.5],
        ['Yard','yardCm',3],['Setback','setbackCm',2.5],['Floors','floors',6],
        ['Variation','variation',0],['Seed','seed',43]];
    let draft=single;
    for(const [suffix,key,value] of edits){
        draft=await preview(p,()=>numberValue(p,'#block'+suffix,value));
        assert.equal(draft.rules.frontage[key],key.endsWith('Cm')?value*100:value);
        assert.equal(draft.commitAllowed,true);
    }
    assert.ok(draft.geometry.frontage.buildings.length);
    for(const b of draft.geometry.frontage.buildings){
        assert.equal(b.heightCm,1980);
        assert.equal(b.floors,6);
        assert(Math.abs(Math.hypot(b.doorCm[0]-b.streetCm[0],b.doorCm[1]-b.streetCm[1])-250)<.02);
    }
    evidence.subset=draft.geometry.frontage.stats;
    await checkDrawing(p,draft);
    await click(p,'#views [data-view="mass"]');
    await screenshot(p,'FocusedMass');
    await click(p,'#views [data-view="plan"]');

    step('左栏分地、排楼保持在街坊生成中，范围和规则不变');
    const onlyLots=await preview(p,()=>click(p,'[data-tool="parcel"]'));
    await p.locator('#blockBar').waitFor();
    assert.equal(onlyLots.rules.frontage.mode,'parcels');
    assert.deepEqual(onlyLots.geometry.frontage.parcels,draft.geometry.frontage.parcels);
    assert.equal(onlyLots.geometry.frontage.buildings.length,0);
    await checkDrawing(p,onlyLots);
    const alongRoad=await preview(p,()=>click(p,'[data-tool="building"]'));
    await p.locator('#blockBar').waitFor();
    assert.deepEqual(alongRoad.rules,draft.rules);
    assert.deepEqual(alongRoad.geometry.frontage,draft.geometry.frontage);
    await checkDrawing(p,alongRoad);

    step('道路与街坊通过按钮和快捷键双向切换，试排持续保留');
    await p.locator('#viewport').focus();
    await p.keyboard.press('r');
    await p.locator('#roadBar').waitFor();
    assert.equal(await p.locator('#scene [data-road-index]').count(),6);
    assert.equal(await p.locator('#scene [data-building-id]').count(),draft.geometry.frontage.buildings.length);
    await p.keyboard.press('h');
    await p.locator('#blockBar').waitFor();
    await checkDrawing(p,draft);
    assert.equal(+await p.inputValue('#blockFloors'),6);
    assert.equal(await p.inputValue('#blockScope'),firstBlock);
    await click(p,'#blockRoads');
    await p.locator('#roadBar').waitFor();
    await click(p,'[data-tool="blocks"]');
    await p.locator('#blockBar').waitFor();
    await checkDrawing(p,draft);
    assert.equal(+await p.inputValue('#blockFloors'),6);
    assert.equal(await p.inputValue('#blockScope'),firstBlock);
    assert.deepEqual(evidence.writes,[]);
    await click(p,'#roadDiscard');
    await waitText(p,'#roadState','已载入');
    assert.equal(await p.locator('#scene [data-building-id]').count(),0);
    await atRevision(p,revision);

    step('无 demo 参数的普通街坊入口只读载入原工程');
    const url=new URL(p.url());
    assert.equal(url.searchParams.get('tool'),'blocks');
    assert.equal(url.searchParams.has('demo'),false);
    const loadedRaw=await response(p,'roadread',()=>p.reload({waitUntil:'domcontentloaded'}));
    await waitText(p,'#roadState','已载入');
    assert.equal(loadedRaw.rules.roads.length,1);
    assert.equal(loadedRaw.rules.frontage,undefined);
    assert.equal(await p.locator('#scene [data-building-id]').count(),0);
    assert(await p.isDisabled('#roadCommit'));
    await atRevision(p,revision);

    step('从面板重新加载示例，改一栋后整批采纳并持久撤销恢复');
    const fresh=await preview(p,()=>click(p,'#blockExample'));
    assert.deepEqual(fresh.geometry.frontage,base);
    await click(p,selected);
    const final=await preview(p,()=>numberValue(p,'#lotFloors',7));
    await enabled(p,'#roadCommit');
    assert.deepEqual(evidence.writes,[]);
    const committed=await response(p,'commit',()=>click(p,'#roadCommit'));
    assert.equal(committed.undoStepsAdded,1);
    assert.equal(committed.ueSubmissions,0);
    assert.deepEqual(committed.project.street,final.rules);
    await atRevision(p,revision+1);
    await waitText(p,'#roadState','已载入');
    await checkDrawing(p,final);
    const undo=await response(p,'undo',()=>click(p,'#undo'));
    assert.equal(undo.project.street,undefined);
    await atRevision(p,revision+2);
    await waitText(p,'#roadState','已载入');
    assert.equal(await p.locator('#scene [data-building-id]').count(),0);
    const redo=await response(p,'redo',()=>click(p,'#redo'));
    await atRevision(p,revision+3);
    assert.deepEqual(redo.project.street,committed.project.street);
    await waitText(p,'#roadState','已载入');

    step('刷新后保留单栋改层和所有稳定身份，不再自动载入示例');
    const loaded=await response(p,'roadread',()=>p.reload({waitUntil:'domcontentloaded'}));
    await atRevision(p,revision+3);
    await waitText(p,'#roadState','已载入');
    assert.deepEqual(loaded.geometry.frontage,final.geometry.frontage);
    await checkDrawing(p,loaded);
    assert.equal(+await p.getAttribute(selected,'data-floors'),7);
    assert.deepEqual(evidence.writes,['commit','undo','redo']);
    evidence.reloaded=loaded.geometry.frontage.stats;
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
        pending = '打开独立街坊编辑器';
        const context = await openBlocks(browser,url);
        page = context.p;
        await checkBlocks(page,context.initial);
        fs.writeFileSync(path.join(work,'result.json'), JSON.stringify({
            ok:true, stages, evidence, initialRevision:revision, finalRevision:revision+3,
            viewport:{width:1560,height:960}, browser:browser.version()
        },null,2));
        console.log('沿街排楼浏览器回归通过，共 '+stages.length+' 组。',work);
    } catch (error) {
        const selected = page || browser?.contexts()[0]?.pages()[0];
        if (selected) {
            await selected.screenshot({path:path.join(work,'Failure.png'),timeout:5000}).catch(()=>{});
            const info = await selected.evaluate(() =>
                ['state','roadState','roadReadout','roadCount','blockSummary','blockStats','lotInfo','hint','roadMessage','rev','toast','dialogTitle'].map(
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
