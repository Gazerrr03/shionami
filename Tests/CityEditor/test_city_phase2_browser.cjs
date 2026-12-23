/* 道路编辑器端到端回归。仅连接本次新建的隔离服务，所有操作经浏览器完成。 */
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
const work = fs.mkdtempSync(path.join(temp, 'CityPhase2Browser-'));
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
    return 'http://127.0.0.1:' + session.port + '/?project=river&tool=roads#' + token;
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
const mode = (p,key) => click(p,'#roadBar [data-rmode="'+key+'"]');
const response = (p,route,act) => Promise.all([
    p.waitForResponse(r=>new URL(r.url()).pathname==='/city/v1/'+route), act()
]).then(async ([res])=>{
    const body=await res.json();
    assert.equal(res.status(),200,route+' '+(body.message||body.code||'拒绝请求'));
    await frame(p);
    return body;
});
const preview = (p,act) => response(p,'roadpreview',act);
const countRoads = async (p,n) => {
    await p.waitForFunction(n=>document.querySelectorAll('#roadSelect option:not([value="-1"])').length===n,n);
    await frame(p);
};

async function openRoads(browser,url){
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
    await Promise.all([p.waitForResponse(r=>new URL(r.url()).pathname==='/city/v1/events'&&r.status()===200),
        p.goto(url,{waitUntil:'domcontentloaded'})]);
    await atRevision(p,revision);
    await waitText(p,'#roadState','已载入');
    return p;
}

// 用当前 SVG 的坐标变换和道路世界原点定位，兼容自动取景、缩放和两侧面板。
async function screen(p,point){
    return p.locator('#scene').evaluate((s,[x,y])=>{
        const q=new DOMPoint(68+.08*x,450-.08*y).matrixTransform(s.getScreenCTM());
        const b=s.getBoundingClientRect();
        if(q.x<b.left||q.y<b.top||q.x>b.right||q.y>b.bottom)throw Error('目标点不在可见视口 '+[x,y]);
        return [q.x,q.y];
    },point);
}
async function world(p,u,v){
    return p.locator('#scene').evaluate((s,[u,v])=>{
        const b=s.getBoundingClientRect();
        const q=new DOMPoint(b.left+u*b.width,b.top+v*b.height).matrixTransform(s.getScreenCTM().inverse());
        return [Math.round((q.x-68)/.08),Math.round((450-q.y)/.08)];
    },[u,v]);
}
async function drag(p,a,b,key){
    const from=await screen(p,a),to=await screen(p,b);
    if(key)await p.keyboard.down(key);
    try{
        await p.mouse.move(...from);
        await p.mouse.down();
        await p.mouse.move(...to,{steps:12});
        await p.mouse.up();
    }finally{if(key)await p.keyboard.up(key);}
}
const point = async (p,q) => p.mouse.click(...await screen(p,q));
const offset = (q,x,y) => [q[0]+x,q[1]+y];
const midpoint = (a,b) => [(a[0]+b[0])/2,(a[1]+b[1])/2];

async function importRoads(p){
    step('真实 SVG 选线、指定锚点、追加路网，校对原线及解析和求解结果');
    await click(p,'#roadImport');
    const [file]=await Promise.all([p.waitForEvent('filechooser'),click(p,'#rvDrop')]);
    await file.setFiles(path.join(root,'Examples/Roads/Boulevard.svg'));
    await enabled(p,'#rvAdd');
    assert.equal(await text(p,'#rvCount'),'2 / 2');
    assert.equal(await p.isChecked('#rvReplace'),false);
    await numberValue(p,'#rvX',42);
    await numberValue(p,'#rvY',-135);
    await click(p,'#rvFit');
    await screenshot(p,'Import');
    const build=p.waitForResponse(r=>new URL(r.url()).pathname==='/city/v1/road-import'&&
        r.request().postDataJSON().action==='build');
    const [source,result]=await Promise.all([build,preview(p,()=>click(p,'#rvAdd'))]);
    const parsed=await source.json();
    await p.locator('#rvPanel').waitFor({state:'detached'});
    await countRoads(p,3);
    assert.equal(parsed.roads.length,2);
    assert.equal(result.rules.roads[0].id,'edge-main');
    assert.deepEqual(result.rules.roads.slice(1),parsed.roads);
    assert.deepEqual(midpoint(parsed.roads[0].a,parsed.roads[0].b),[4200,-13500]);
    assert.equal(result.geometry.junctions.length,1);
    assert.equal(result.commitAllowed,true);
    assert.equal(await p.locator('#scene [data-road-index]').count(),3);
    assert.match(await text(p,'#roadReadout'),/3 段\s+1 路口/);
    evidence.svg={ids:result.rules.roads.map(r=>r.id),readout:await text(p,'#roadReadout'),
        anchorCm:midpoint(parsed.roads[0].a,parsed.roads[0].b)};
    await screenshot(p,'Imported');

    step('改现况坡度与整段标高，异高交叉不通，锁定保护');
    await p.selectOption('#roadSelect','1');
    await click(p,'#roadCoordinates summary');
    await preview(p,()=>numberValue(p,'#terrainX',4));
    const slope=await preview(p,()=>numberValue(p,'#terrainY',3));
    assert.deepEqual(slope.rules.terrainSlope,{xPercent:4,yPercent:3});
    assert.equal(slope.slopes.find(v=>v.id==='edge-main').maxPercent,4);
    assert.equal(slope.slopes.find(v=>v.id===parsed.roads[1].id).maxPercent,3);
    assert.ok(slope.slopes.every(v=>v.roadPercent===0));
    assert.match(await text(p,'#slopeNote'),/路面纵坡 0%/);
    const elevated=await preview(p,()=>numberValue(p,'#rd-z',6));
    for(const k of ['a','b','c1','c2'])assert.equal(elevated.rules.roads[1][k][2],600);
    assert.equal(elevated.geometry.junctions.length,0);
    assert.equal(elevated.crossings.length,1);
    assert.equal(elevated.crossings[0].clearanceCm,600);
    assert.match(await text(p,'#roadReadout'),/3 段\s+0 路口/);
    const originalX=+await p.inputValue('#rd-a-0');
    const adjusted=await preview(p,()=>numberValue(p,'#rd-a-0',originalX+3));
    for(const key of ['a','c1'])assert.deepEqual(adjusted.rules.roads[1][key],
        [...offset(elevated.rules.roads[1][key],300,0),600]);
    await preview(p,()=>numberValue(p,'#rd-a-0',originalX));
    await preview(p,()=>click(p,'#roadLock'));
    for(const id of ['roadDelete','roadClear','roadConvert','rd-widthCm','rd-z'])assert(await p.isDisabled('#'+id),id);
    await screenshot(p,'Overpass');
    evidence.overpass={slopes:elevated.slopes,crossings:elevated.crossings};
    await preview(p,()=>click(p,'#roadLock'));
    await click(p,'#roadCoordinates summary');
    await click(p,'#roadLand summary');
    assert.match(await text(p,'#landRows'),/3 组连通路网.*1 处跨越/);
    await click(p,'#roadLand summary');

    step('道路体量与平面切换、清空试排再恢复、放弃后只留原路');
    await click(p,'#views [data-view="mass"]');
    await waitText(p,'#viewName','道路体量');
    await p.locator('#scene .roadLayer').waitFor({state:'attached'});
    evidence.massBarInert=await p.locator('#roadBar').evaluate(b=>b.inert);
    evidence.massCrossing=await p.locator('#scene .roadLayer').evaluate((el,[x,y])=>{
        const q=new DOMPoint(x,-y).matrixTransform(el.getScreenCTM());
        const b=el.ownerSVGElement.getBoundingClientRect();
        return [(q.x-b.left)/b.width,(q.y-b.top)/b.height];
    },evidence.svg.anchorCm);
    assert.equal(evidence.massBarInert,true);
    assert(evidence.massCrossing.every(v=>Math.abs(v-.5)<.03),'切换体量丢失原交叉点中心');
    await screenshot(p,'RoadMass');
    await click(p,'#views [data-view="plan"]');
    await waitText(p,'#viewName','道路总平面');
    assert.equal(await p.locator('#roadBar').evaluate(b=>b.inert),false);
    assert.equal(await p.inputValue('#rd-z'),'6');
    const empty=await preview(p,()=>click(p,'#roadClear'));
    assert.deepEqual(empty.rules.roads,[]);
    assert.equal(empty.geometry.components.length,0);
    await countRoads(p,0);
    const restored=await preview(p,()=>click(p,'#undo'));
    assert.equal(restored.crossings.length,1);
    await countRoads(p,3);
    await click(p,'#roadDiscard');
    await waitText(p,'#roadState','已载入');
    await countRoads(p,1);
    assert.equal(await text(p,'#roadReadout'),evidence.original);
    assert.deepEqual(evidence.writes,[]);
    await atRevision(p,revision);
}

async function quickRoads(p){
    step('底部快捷工具绘制支路、次干路和主干路');
    await p.locator('#roadDock').waitFor();
    await preview(p,()=>click(p,'#roadClear'));
    for(let i=0;i<2;i++)await click(p,'#minus');
    // 中键平移到空地，三次快捷铺路均应能独立通过碰撞检查。
    const canvas=await p.locator('#scene').boundingBox();
    await p.mouse.move(canvas.x+.50*canvas.width,canvas.y+.89*canvas.height);
    await p.mouse.down({button:'middle'});
    await p.mouse.move(canvas.x+.50*canvas.width,canvas.y+.11*canvas.height,{steps:6});
    await p.mouse.up({button:'middle'});
    const profiles=[['local',600,0,300],['secondary',1000,100,300],['arterial',1800,200,400]];
    const segments=[];
    for(const [i,[name,width,bike,walk]] of profiles.entries()){
        await click(p,'#roadDock [data-quick="'+name+'"]');
        const y=.2+i*.26;
        const a=await world(p,.23,y),b=await world(p,.77,y);
        const added=await preview(p,()=>drag(p,a,b));
        await p.keyboard.press('Enter');
        assert.equal(added.rules.roads.length,i+1);
        assert.equal(added.commitAllowed,true);
        const r=added.rules.roads.at(-1);
        assert.deepEqual([r.widthCm,r.bikeCm,r.walkCm],[width,bike,walk]);
        assert.equal(r.c1,undefined);
        segments.push(r);
    }
    await countRoads(p,3);
    await p.locator('#toast').waitFor({state:'hidden'});
    await screenshot(p,'QuickProfiles');
    step('U 升级另一段断面、X 拆路、右键退出、撤销恢复');
    const [local,secondary,arterial]=segments;
    await p.locator('#viewport').focus();
    await p.keyboard.press('u');
    await p.locator('#quickUpgrade[aria-pressed="true"]').waitFor();
    const upgraded=await preview(p,()=>point(p,midpoint(secondary.a,secondary.b)));
    const replacement=upgraded.rules.roads.find(r=>r.id===secondary.id);
    assert.deepEqual(replacement.a,secondary.a);
    assert.deepEqual(replacement.b,secondary.b);
    for(const k of ['widthCm','bikeCm','walkCm'])assert.equal(replacement[k],arterial[k]);
    assert.deepEqual(upgraded.rules.roads[0],local);
    await p.keyboard.press('x');
    await p.locator('#quickRemove[aria-pressed="true"]').waitFor();
    const removed=await preview(p,()=>point(p,midpoint(local.a,local.b)));
    assert.deepEqual(removed.rules.roads.map(r=>r.id),[secondary.id,arterial.id]);
    await p.mouse.click(...await screen(p,local.a),{button:'right'});
    await p.locator('#roadBar [data-rmode="move"][aria-pressed="true"]').waitFor();
    await p.locator('#quickRemove[aria-pressed="false"]').waitFor();
    const restored=await preview(p,()=>click(p,'#undo'));
    assert.deepEqual(restored.rules.roads,upgraded.rules.roads);
    for(const id of ['quickUpgrade','quickRemove']){
        await click(p,'#'+id);
        await p.locator('#'+id+'[aria-pressed="true"]').waitFor();
        await p.keyboard.press('Escape');
        await p.locator('#'+id+'[aria-pressed="false"]').waitFor();
    }
    evidence.quick={widthsCm:segments.map(r=>r.widthCm),upgradeCm:replacement.widthCm,removedId:local.id};
    await click(p,'#roadDiscard');
    await waitText(p,'#roadState','已载入');
    await countRoads(p,1);
    assert.deepEqual(evidence.writes,[]);
}

async function checkRoads(p){
    step('直接进入道路编辑，沿河路和初始版本');
    await countRoads(p,1);
    await atRevision(p,revision);
    assert(await p.isDisabled('#roadCommit'));
    evidence.original=await text(p,'#roadReadout');
    await screenshot(p,'Initial');
    await importRoads(p);
    step('清空草案，按住 Shift 拖画正交路，撤销并恢复');
    await preview(p,()=>click(p,'#roadClear'));
    await mode(p,'draw');
    // 有意穿过保护老铺和公共通道，先验证冲突阻断，再放弃本轮试排。
    const a=[300,1720],b=[9800,1000];
    const straight=await preview(p,()=>drag(p,a,b,'Shift'));
    const main=straight.rules.roads[0];
    assert.equal(straight.rules.roads.length,1);
    assert.equal(main.a[1],main.b[1]);
    assert.equal(main.c1,undefined);
    await p.keyboard.press('Enter');
    await preview(p,()=>click(p,'#undo'));
    await preview(p,()=>click(p,'#redo'));
    await countRoads(p,1);
    await atRevision(p,revision);
    step('从已有中线分支，落点后右键结束');
    await mode(p,'branch');
    const join=midpoint(main.a,main.b);
    const branch=await preview(p,()=>drag(p,join,offset(join,0,-3300),'Shift'));
    assert.equal(branch.rules.roads.length,2);
    const side=branch.rules.roads[1];
    assert.equal(side.a[1],main.a[1]);
    assert.equal(side.b[0],side.a[0]);
    assert.equal(branch.commitAllowed,false);
    const blocked=branch.issues.find(r=>r.code==='ROAD_COLLISION'&&r.objectIds.includes('shop-old'));
    assert.ok(blocked);
    await waitText(p,'#roadState','需检查');
    assert(await p.isDisabled('#roadCommit'));
    evidence.conflict=blocked;
    await p.mouse.click(...await screen(p,side.b),{button:'right'});
    await screenshot(p,'Branch');
    step('选中母路，拖动中线，支路连接点同步');
    await mode(p,'move');
    const mid=midpoint(main.a,side.a);
    await point(p,mid);
    assert.equal(+await p.inputValue('#roadSelect'),0);
    const moved=await preview(p,()=>drag(p,mid,offset(mid,0,540)));
    const [r,t]=moved.rules.roads;
    assert.notEqual(r.a[1],main.a[1]);
    assert.equal(r.a[1],t.a[1]);
    assert.deepEqual(t.b,side.b);
    evidence.branch={ids:[r.id,t.id],joinBefore:side.a,joinAfter:t.a};
    await preview(p,()=>click(p,'#roadDelete'));
    await countRoads(p,1);
    await preview(p,()=>click(p,'#roadClear'));
    step('单击起点和终点绘制曲线，拖动曲柄和端点后再延伸');
    await mode(p,'curve');
    const start=await world(p,.18,.50),end=await world(p,.68,.50);
    await point(p,start);
    const drawn=await preview(p,()=>point(p,end));
    await p.keyboard.press('Enter');
    const arc=drawn.rules.roads[0];
    assert.ok(arc.c1&&arc.c2);
    await mode(p,'move');
    const bend=await preview(p,()=>drag(p,arc.c1,offset(arc.c1,280,-340)));
    const edited=bend.rules.roads[0];
    assert.notDeepEqual(edited.c1,arc.c1);
    assert.deepEqual(edited.a,arc.a);
    const extend=await preview(p,()=>drag(p,edited.b,offset(edited.b,-410,0)));
    const changed=extend.rules.roads[0];
    assert.notDeepEqual(changed.b,arc.b);
    assert(Math.abs(changed.b[0]-edited.b[0]-(changed.c2[0]-edited.c2[0]))<.001);
    await screenshot(p,'Curve');
    await click(p,'#roadExtend');
    const more=await preview(p,()=>point(p,offset(changed.b,2300,-1000)));
    assert.deepEqual(more.rules.roads[1].a,changed.b);
    await p.keyboard.press('Escape');
    const converted=await preview(p,()=>click(p,'#roadConvert'));
    assert.equal(converted.rules.roads[1].c1,undefined);
    await preview(p,()=>click(p,'#roadClear'));
    step('手绘采样拟合，松手形成可编辑曲线');
    await mode(p,'stroke');
    const sample=[];
    for(let i=0;i<=26;i++)sample.push(await screen(p,await world(p,.15+.70*i/26,.48-.13*Math.sin(i*Math.PI/26))));
    const freehand=await preview(p,async()=>{
        await p.mouse.move(...sample[0]);
        await p.mouse.down();
        for(const q of sample.slice(1))await p.mouse.move(...q);
        await p.mouse.up();
    });
    assert.ok(freehand.rules.roads.some(r=>r.c1&&r.c2));
    evidence.handDrawn=freehand.rules.roads.length;
    await screenshot(p,'Freehand');
    await click(p,'#roadDiscard');
    await waitText(p,'#roadState','已载入');
    await atRevision(p,revision);
    assert.deepEqual(evidence.writes,[]);
    step('缩放旋转预设、放在视图中心，检查规则并整组撤销');
    await preview(p,()=>click(p,'#roadClear'));
    await click(p,'#roadPresets');
    await click(p,'[data-preset="fish"]');
    await p.selectOption('#netScale','0.75');
    await numberValue(p,'#netAngle',90);
    const fish=await preview(p,()=>click(p,'#placeRoads'));
    assert.equal(fish.rules.roads.length,7);
    assert.equal(new Set(fish.rules.roads.map(r=>r.id)).size,7);
    const spine=fish.rules.roads[1];
    assert.equal(spine.a[0],spine.b[0]);
    assert.equal(spine.b[1]-spine.a[1],22950);
    await click(p,'#rulesOpen');
    assert.deepEqual(JSON.parse(await p.inputValue('#roadJSON')),fish.rules);
    await click(p,'#close');
    await screenshot(p,'Preset');
    const removed=await preview(p,()=>click(p,'#undo'));
    assert.deepEqual(removed.rules.roads,[]);
    step('方格街区围合统计与地块数量一致');
    for(let i=0;i<3;i++)await click(p,'#minus');
    await click(p,'#roadPresets');
    await p.selectOption('#netScale','1');
    await numberValue(p,'#netAngle',0);
    const grid=await preview(p,()=>point(p,[5400,-19000]));
    assert.equal(grid.rules.roads.length,6);
    const blocks=grid.geometry.blocks.length,lots=grid.geometry.lots.length;
    assert.equal(blocks,4);
    assert(lots>0);
    assert.equal(grid.commitAllowed,true);
    assert.equal(await text(p,'#roadCount'),blocks+' 街坊　'+lots+' 地块');
    evidence.enclosure={blocks,lots};
    await click(p,'#roadLand summary');
    assert((await text(p,'#landRows')).includes(blocks+' 个围合街坊'));
    await p.locator('#toast').waitFor({state:'hidden'});
    await click(p,'#minus');
    await screenshot(p,'Blocks');
    await click(p,'#roadLand summary');
    await click(p,'#roadDiscard');
    await waitText(p,'#roadState','已载入');
    await quickRoads(p);
    step('双路口样例、聚焦和断面编辑');
    const example=await preview(p,()=>click(p,'#roadExample'));
    await countRoads(p,3);
    assert.deepEqual(example.rules.roads.map(r=>r.id),['main','side','road_1']);
    assert.equal(example.geometry.junctions.length,2);
    assert.equal(example.commitAllowed,true);
    await p.locator('#toast').waitFor({state:'hidden'});
    await screenshot(p,'Junctions');
    await click(p,'#roadFocus');
    await p.selectOption('#roadSelect','0');
    for(const [key,value] of [['widthCm',13],['walkCm',3.5],['radiusCm',5]]){
        const result=await preview(p,()=>numberValue(p,'#rd-'+key,value));
        assert.equal(result.rules.roads[0][key]??result.rules[key],value*100);
    }
    step('锁定和解锁、设施及标线箭头独立显示');
    const locked=await preview(p,()=>click(p,'#roadLock'));
    assert.equal(locked.rules.roads[0].locked,true);
    await preview(p,()=>click(p,'#roadLock'));
    if(!await p.locator('#roadMarkings[open]').count())await click(p,'#roadMarkings summary');
    for(const key of ['fixtures','markings']){
        const before=await p.isChecked('#'+key);
        const after=await preview(p,()=>click(p,'#'+key));
        assert.equal(after.rules[key],!before);
        if(before)await preview(p,()=>click(p,'#'+key));
    }
    const arrow=await p.isChecked('#mk-arrow');
    const marked=await preview(p,()=>click(p,'#mk-arrow'));
    assert.equal(marked.rules.markingStyle.arrow.enabled,!arrow);
    assert.equal(marked.geometry.junctions.length,2);
    assert.equal(marked.commitAllowed,true);
    await enabled(p,'#roadCommit');
    await waitText(p,'#roadState','试排中');
    // 输入框具有焦点时故意屏蔽全局快捷键，回到可聚焦的视口测试 B。
    await p.locator('#viewport').focus();
    await p.keyboard.down('b');
    await waitText(p,'#compare','正在对照');
    assert.equal(await p.locator('#scene [data-road-index]').count(),0);
    await p.keyboard.up('b');
    await enabled(p,'#roadCommit');
    assert.equal(await p.locator('#scene [data-road-index]').count(),3);
    evidence.draft={readout:await text(p,'#roadReadout'),issues:marked.issues,
        paved:marked.geometry.components.length,junctions:marked.geometry.junctions.length};
    await screenshot(p,'Properties');
    await click(p,'#roadReview');
    await p.locator('#dialog[open]').waitFor();
    assert.match(await text(p,'#dialogBody'),/3 段\s+2 路口/);
    assert.equal(await p.locator('#dialogBody tbody tr').count(),3);
    await screenshot(p,'Review');
    await click(p,'#close');
    step('行道树 PCG 开关与种子、间距写入试排，隔离服务不投送 UE');
    await click(p,'#pcgDetails summary');
    assert.equal(await p.isChecked('#pcgTrees'),true);
    const disabled=await preview(p,()=>click(p,'#pcgTrees'));
    assert.equal(disabled.rules.pcg.enabled,false);
    assert(await p.isDisabled('#pcgSeed'));
    assert(await p.isDisabled('#pcgSpacing'));
    await preview(p,()=>click(p,'#pcgTrees'));
    await preview(p,()=>numberValue(p,'#pcgSeed',73));
    const planted=await preview(p,()=>numberValue(p,'#pcgSpacing',12.5));
    assert.deepEqual(planted.rules.pcg,{enabled:true,seed:73,spacingCm:1250});
    assert.equal(planted.commitAllowed,true);
    assert.equal(await p.isDisabled('#display'),true);
    evidence.pcg=planted.rules.pcg;
    await screenshot(p,'TreeSettings');
    step('采纳整张路网，只增加一次历史并可持久撤销、恢复');
    assert.deepEqual(evidence.writes,[]);
    const adopt=await response(p,'commit',()=>click(p,'#roadCommit'));
    assert.equal(adopt.undoStepsAdded,1);
    assert.equal(adopt.ueSubmissions,0);
    assert.deepEqual(adopt.project.street,planted.rules);
    await atRevision(p,revision+1);
    const undo=await response(p,'undo',()=>click(p,'#undo'));
    await atRevision(p,revision+2);
    assert.equal(undo.project.street,undefined);
    await countRoads(p,1);
    const redo=await response(p,'redo',()=>click(p,'#redo'));
    await atRevision(p,revision+3);
    assert.deepEqual(redo.project.street,adopt.project.street);
    await countRoads(p,3);
    step('刷新后仍保有已采纳的三段、双路口及断面参数');
    const loaded=await response(p,'roadread',()=>p.reload({waitUntil:'domcontentloaded'}));
    await atRevision(p,revision+3);
    await waitText(p,'#roadState','已载入');
    await countRoads(p,3);
    assert.deepEqual(loaded.rules,adopt.project.street);
    assert.equal(loaded.geometry.junctions.length,2);
    assert.deepEqual(evidence.writes,['commit','undo','redo']);
    assert.equal(await p.locator('#scene [data-road-index]').count(),3);
    assert.equal(await p.inputValue('#rd-widthCm'),'13');
    assert.equal(+await p.inputValue('#pcgSeed'),73);
    assert.equal(+await p.inputValue('#pcgSpacing'),12.5);
    assert.deepEqual(errors,[]);
    await screenshot(p,'Reload');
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
        pending = '打开独立道路编辑器';
        page = await openRoads(browser,url);
        await checkRoads(page);
        fs.writeFileSync(path.join(work,'result.json'), JSON.stringify({
            ok:true, stages, evidence, initialRevision:revision, finalRevision:revision+3,
            viewport:{width:1560,height:960}, browser:browser.version()
        },null,2));
        console.log('道路编辑浏览器回归通过，共 '+stages.length+' 组。',work);
    } catch (error) {
        const selected = page || browser?.contexts()[0]?.pages()[0];
        if (selected) {
            await selected.screenshot({path:path.join(work,'Failure.png'),timeout:5000}).catch(()=>{});
            const info = await selected.evaluate(() =>
                ['state','roadState','roadReadout','roadCount','rvStatus','hint','roadMessage','rev','toast','dialogTitle'].map(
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
