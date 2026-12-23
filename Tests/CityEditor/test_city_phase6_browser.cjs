/* 游戏搭建全流程与工作区恢复。仅连接本次新建的隔离服务，所有操作经浏览器完成。 */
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
const work = fs.mkdtempSync(path.join(temp, 'CityPhase6Browser-'));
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
    return 'http://127.0.0.1:' + session.port + '/#' + token;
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
async function checkScene(p,url){
 const press=k=>p.keyboard.press(k),go=s=>click(p,s)
 const shot=async name=>{await p.locator('#toast').waitFor({state:'hidden'});await screenshot(p,name)}
 const camera=()=>p.getAttribute('#scene','viewBox')
 const ready=()=>p.waitForFunction(()=>document.querySelector('#roadState')?.innerText==='试排中'&&!document.querySelector('#refineBody').inert)
 const waitSaved=()=>waitText(p,'#stash','已暂存')
 const save=async()=>{await press('Control+s');await waitSaved()}
 let commits=0,ai=0
 p.on('request',r=>{if(r.url().endsWith('/commit'))commits++;if(r.url().endsWith('/sceneai'))ai++})
 step('项目首页和河岸示例')
 await p.goto(url)
 await enabled(p,'#open')
 await screenshot(p,'Home')
 const demo=await preview(p,()=>go('#demoCity'))
 await waitText(p,'#roadState','试排中')
 await p.waitForSelector('#scene [data-building-id]')
 assert.equal(demo.geometry.frontage.buildings.length,92)
 assert.equal(new Set(demo.geometry.frontage.buildings.map(b=>b.detail.facade)).size,4)
 assert.equal(Object.keys(demo.rules.refine.edits).length,0)
 await screenshot(p,'Demo')
 for(const [width,height] of [[1024,720],[1920,1080],[1366,768]]){
  await p.setViewportSize({width,height})
  if(width!==1366)await screenshot(p,'Width'+width)
  assert(await p.evaluate(()=>document.querySelector('#scenePromptBtn').getBoundingClientRect().right<document.querySelector('#display').getBoundingClientRect().left))
 }
 const initial=await camera()
 step('双击单栋进入精修，局部调整后退出保留视角')
 const center=async()=>p.evaluate(()=>{
  const rect=document.querySelector('#viewport').getBoundingClientRect()
  for(const el of document.querySelectorAll('#scene [data-building-id]')){
   const r=el.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2
   if(x>rect.x+25&&x<rect.right-25&&y>rect.y+50&&y<rect.bottom-50&&
    document.elementsFromPoint(x,y).some(t=>t.closest('[data-building-id]')))return [x,y]
  }
 })
 const point=await center()
 assert(point)
 await p.mouse.dblclick(...point)
 await p.waitForSelector('#refinePick:visible')
 const key=await p.inputValue('#refinePick')
 await screenshot(p,'Detail')
 step('Shift 加选，两栋套用外观只产生一步，撤销保留原选')
 const other=await p.evaluate(primary=>{
  const rect=document.querySelector('#viewport').getBoundingClientRect()
  for(const el of document.querySelectorAll('#scene [data-building-id]')){
   const r=el.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2
   if(x<rect.x+10||x>rect.right-10||y<rect.y+40||y>rect.bottom-10)continue
   const key=document.elementFromPoint(x,y)?.closest('[data-building-id]')?.dataset.buildingId
   if(key&&key!==primary)return {key,x,y}
  }
 },key)
 assert(other)
 await p.keyboard.down('Shift')
 await p.mouse.click(other.x,other.y)
 await p.keyboard.up('Shift')
 await p.waitForSelector('[data-multi-selected=true]')
 await screenshot(p,'Multi')
 const batch=await preview(p,()=>go('[data-look=brick]'))
 assert.equal(Object.keys(batch.rules.refine.edits).length,2)
 for(const k of [key,other.key])assert.equal(batch.rules.refine.edits[k].facade,'brick')
 await ready()
 const reversed=await preview(p,()=>go('#undo'))
 assert.deepEqual(reversed.rules.refine.edits,{})
 await ready()
 await press('Escape')
 assert.equal(await p.inputValue('#refinePick'),key)

 await go('#scenePromptBtn')
 await p.fill('#promptText','现代玻璃，设备屋顶，六层')
 await enabled(p,'#promptApply')
 await screenshot(p,'Prompt')
 const edit=await preview(p,()=>go('#promptApply'))
 await ready()
 assert.equal(edit.rules.refine.edits[key].floors,6)
 await press('Escape')
 await p.waitForSelector('#districtBar:visible')
 assert.equal(await camera(),initial)
 assert.equal(commits,0)
 step('隐藏楼栋后搜索定位，快捷键改绑')
 await press('l')
 await go('[data-layer=buildings]')
 assert.equal(await p.locator('#scene [data-building-id]:visible').count(),0)
 await screenshot(p,'Layers')
 await go('#sceneSearchToggle')
 await p.fill('#sceneQuery',key)
 await p.waitForSelector('[data-find-type=building]:visible')
 await screenshot(p,'Search')
 await press('Enter')
 await p.waitForSelector('#refinePick:visible')
 assert.equal(await p.inputValue('#refinePick'),key)
 await go('#sceneKeysToggle')
 await go('[data-bind=j]');await press('n')
 await go('#sceneClose')
 await press('Escape')
 await p.waitForSelector('#districtBar:visible')
 await press('n')
 await p.waitForSelector('#refineBar:visible')
 await go('#plus')
 const zoomed=await camera()
 step('暂存不提交，刷新后先看差异再恢复')
 await save()
 await p.waitForTimeout(600)
 await response(p,'roadread',()=>p.reload())
 await go('#workReview')
 await screenshot(p,'Recovery')
 await preview(p,()=>go('#resumeWork'))
 await p.waitForSelector('#refineBar:visible')
 await ready()
 assert.equal(await camera(),zoomed)
 assert.equal(await p.inputValue('#refinePick'),key)
 assert.equal(await p.inputValue('#refineFloors'),'6')
 assert.equal(commits,0)
 await screenshot(p,'Restored')
 await go('#home')
 await enabled(p,'#open')
 step('创建独立空场，片区试排与参数指令')
 await go('#blankCity')
 await p.fill('#newCityName','海港街区')
 await go('#createCity')
 await p.waitForSelector('#districtBar:visible')
 await waitText(p,'#roadReadout','0 段')
 await atRevision(p,1)
 assert(!await p.locator('#scene [data-protect]').count())
 await screenshot(p,'Blank')
 await go('[data-exit=none]')
 const created=await preview(p,()=>go('#districtGenerate'))
 assert.equal(created.geometry.frontage.buildings.length,92)
 await go('#scenePromptBtn')
 await p.fill('#promptText','沿街联排五层')
 await enabled(p,'#promptApply')
 const changed=await preview(p,()=>go('#promptApply'))
 assert.equal(changed.rules.districts[0].options.floors,5)
 assert.deepEqual(changed.rules.districts[0].options.boundsCm,created.rules.districts[0].options.boundsCm)
 await press('2')
 await screenshot(p,'NewProject')
 await preview(p,()=>go('#undo'))
 await atRevision(p,1)
 assert.equal(commits,0)
 step('采纳、重开、撤销及重做保持不同工程独立')
 await response(p,'commit',()=>go('#roadCommit'))
 await atRevision(p,2)
 await waitText(p,'#roadState','已载入')
 await go('#home')
 await enabled(p,'#open')
 await waitText(p,'#recentName','海港街区')
 await go('#open')
 await p.waitForSelector('#scene [data-building-id]')
 await atRevision(p,2)
 await response(p,'undo',()=>go('#undo'))
 await atRevision(p,3)
 await waitText(p,'#roadReadout','0 段')
 await response(p,'redo',()=>go('#redo'))
 await atRevision(p,4)
 await p.waitForSelector('#scene [data-building-id]')
 assert.equal(commits,1)
 step('在新场景导入图纸，生成围合街坊并选楼')
 await go('#home');await enabled(p,'#open')
 await go('#importCity');await p.fill('#newCityName','导入测试')
 await go('#createCity')
 await p.waitForSelector('#rvPanel')
 const points=[[0,0],[125,0],[125,113],[0,113],[0,0]]
 const file={type:'FeatureCollection',features:points.slice(1).map((b,i)=>({type:'Feature',properties:{name:'街段'+i},geometry:{type:'LineString',coordinates:[points[i],b]}}))}
 await p.setInputFiles('#rvFile',{name:'Roads.geojson',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(file))})
 await p.waitForSelector('#rvCoordinates:visible')
 await p.selectOption('#rvCoordinates','local')
 await p.selectOption('#rvUnit','m')
 await enabled(p,'#rvAdd')
 await screenshot(p,'Import')
 const imported=await preview(p,()=>go('#rvAdd'))
 assert.equal(imported.rules.roads.length,4)
 assert.equal(imported.geometry.blocks.length,1)
 await press('h')
 const generated=await preview(p,()=>press('g'))
 assert(generated.geometry.frontage.buildings.length)
 await press('2')
 await screenshot(p,'Imported')
 step('在导入街坊仅沿一侧排楼，给单宗留空，撤销后定位所选建筑')
 const lot=generated.geometry.frontage.parcels[0]
 const branch='#scene [data-building-id="b-'+lot.id.slice(2)+'"]'
 await go(branch)
 const side=await preview(p,()=>go('#lotSide'))
 const row=side.geometry.frontage.buildings
 assert(row.length>1&&row.length<generated.geometry.frontage.buildings.length)
 assert(row.every(v=>v.roadId===lot.roadId&&v.blockId===lot.blockId))
 const omit=await preview(p,()=>go('#lotOmit'))
 assert.equal(omit.geometry.frontage.buildings.length,row.length-1)
 await preview(p,()=>go('#undo'))
 await screenshot(p,'OnlySide')
 await press('j')
 await p.waitForSelector('#refinePick:visible')
 await p.waitForFunction(()=>!document.querySelector('#refineBody').inert)
 assert.equal(await p.inputValue('#refinePick'),'b-'+lot.id.slice(2))
 await press('Escape')
 await p.waitForSelector('#lotOmit:visible')
 evidence.streetSide=row.length
 assert.equal(commits,1);assert.equal(ai,0)
 Object.assign(evidence,{buildings:92,realCommits:commits,offlineRequestsToModel:ai,building:key,importBuildings:generated.geometry.frontage.buildings.length,restoredCamera:zoomed})
 assert.deepEqual(errors,[])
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
        page=await browser.newPage({viewport:{width:1366,height:768},locale:'zh-CN'})
        page.setDefaultTimeout(9000)
        page.on('pageerror',e=>errors.push(redact(e.message)))
        await checkScene(page,url)
        fs.writeFileSync(path.join(work,'result.json'), JSON.stringify({
            ok:true, stages, evidence, errors,
             browser:browser.version()
        },null,2));
        console.log('游戏场景工作区浏览器回归通过，共 '+stages.length+' 组。',work);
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
