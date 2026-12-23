/* 模块化立面与工作区恢复。仅连接本次新建的隔离服务，所有操作经浏览器完成。 */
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
const work = fs.mkdtempSync(path.join(temp, 'CityModulesBrowser-'));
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
async function checkScene(p,url) {
    const f=p.frameLocator('#moduleHost iframe'),model=f.locator('#ceModel')
    const ready=async()=>f.locator('#ceModel[data-pbr=ready]').waitFor({timeout:24000})
    const get=sel=>f.locator(sel)
    const tap=sel=>get(sel).click()
    const copy=()=>model.evaluate(canvas=>canvas.toDataURL().slice(0,450000))
    const slot=key=>'[data-slot="'+key+'"]'
    const count=v=>v.geometry.frontage.moduleSummary
    p.setDefaultTimeout(15000)
    p.on('pageerror',e=>console.error(redact(e.stack||e.message)))
    p.on('response',r=>{
        if(r.status()>=400)console.error(r.status(),new URL(r.url()).pathname)
    })
    step('独立街区默认载入四面拆分与真实贴图')
    const data=await preview(p,()=>p.goto(url.replace('/#','/?demo=modules#')))
    const summary=count(data)
    assert.equal(summary.buildingCount,92)
    assert(summary.moduleCount>5000)
    assert.deepEqual(summary.preserved,[])
    const buildings=data.geometry.frontage.buildings
    assert(buildings.every(b=>b.detail.modules?.columns?.length===4&&!b.detail.author&&!b.detail.studio))
    const id=await p.inputValue('#refinePick')
    await ready()
    assert.equal(await get('#modBuilding').inputValue(),id)
    assert.equal(await get('#modBuilding option').count(),92)
    await frame(p)
    await screenshot(p,'Material')
    evidence.id=id
    evidence.summary=summary
    evidence.pbr=await model.getAttribute('data-pbr')
    step('低机位环绕、滚轮缩放、夜景和分解视图')
    await tap('#modStreet')
    await frame(p)
    await screenshot(p,'Street')
    const box=await model.boundingBox()
    await p.mouse.move(box.x+box.width*.52,box.y+box.height*.50)
    const a=await copy()
    await p.mouse.down({button:'right'})
    await p.mouse.move(box.x+box.width*.69,box.y+box.height*.65,{steps:6})
    await p.mouse.up({button:'right'})
    await frame(p)
    assert.notEqual(a,await copy(),'右键应能改变观察角度')
    const b=await copy()
    await p.mouse.wheel(0,-140)
    await frame(p)
    assert.notEqual(b,await copy(),'滚轮应能缩放')
    await tap('#modNight')
    await frame(p)
    await screenshot(p,'Night')
    await tap('#modNight')
    await tap('#modFit')
    await tap('#modSplit')
    await frame(p)
    await screenshot(p,'Exploded')
    step('四面定位与单开间换件、撤销与重做')
    for(const face of ['front','right','rear','left']){
        await tap(slot(face+'/f2/b1'))
        assert((await get('#modId').textContent()).includes(face+'/f2/b1'))
    }
    await tap(slot('front/f2/b1'))
    const original=await get('#modKind').innerText()
    await tap('[data-kind=solid]')
    const replaced=await get('#modKind').innerText()
    assert.notEqual(original,replaced)
    await tap('#modUndo')
    assert.equal(await get('#modKind').innerText(),original)
    await tap('#modRedo')
    assert.equal(await get('#modKind').innerText(),replaced)
    step('导出 JSON 和 CSV，两个格式逐槽数量一致，导出不采纳')
    const download=async (button,file)=>{
        const [link]=await Promise.all([p.waitForEvent('download'),tap(button)])
        const target=path.join(work,file)
        await link.saveAs(target)
        return fs.readFileSync(target,'utf8')
    }
    const doc=JSON.parse(await download('#modJson','FacadeModules.json'))
    const csv=await download('#modCsv','FacadeModules.csv')
    const specs=await download('#modSpecs','FacadeSpecs.csv')
    const rows=specs.trim().split(/\r?\n/).slice(1).map(line=>line.split(','))
    assert.equal(rows.length,doc.fabricationTypes.length)
    assert.equal(rows.reduce((n,r)=>n+Number(r[6]),0),doc.moduleCount)
    assert.equal(rows[0][8],doc.fabricationTypes[0].sampleId)
    assert.deepEqual(rows[0].slice(2,6),['window','300','330','20'])
    const selected=doc.buildings.find(x=>x.id===id)
    assert.equal(selected.moduleCount,64)
    assert.equal(selected.slots.find(s=>s.key==='front/f2/b1').kind,'solid')
    assert.equal(doc.moduleCount,summary.moduleCount)
    assert.equal(csv.trim().split(/\r?\n/).length,summary.moduleCount+1)
    const slots=doc.buildings.flatMap(x=>x.slots)
    const door=slots.find(s=>s.doorCm)
    const row=csv.split(/\r?\n/).find(line=>line.includes(','+door.id+','))
    assert.deepEqual(row.split(',').slice(-4).map(Number),[...door.doorCm,door.doorOffsetCm])
    assert.equal(new Set(slots.map(s=>s.id)).size,summary.moduleCount)
    assert.equal(doc.fabricationTypes.reduce((n,item)=>n+item.count,0),summary.moduleCount)
    assert(slots.every(s=>s.sizeCm[1]===20&&s.sizeCm[2]===330&&Math.abs(Math.hypot(...s.normal)-1)<.001))
    await atRevision(p,1)
    step('整面批刷，保存到街区，再切换邻栋核对保留')
    await tap('[data-scope=face]')
    await tap('[data-kind=solid]')
    const changed=await preview(p,()=>tap('#modSave'))
    const edits=changed.rules.refine.edits[id].modules
    assert.equal(Object.keys(edits).filter(k=>k.startsWith('front/')&&edits[k]==='solid').length,15)
    assert(!Object.hasOwn(edits,'front/f1/b3'),'不覆盖入口')
    assert.equal(count(changed).moduleCount,summary.moduleCount)
    const other=buildings.find(q=>q.id!==id)
    await get('#modBuilding').selectOption(other.id)
    await get('#modId').filter({hasText:other.id}).waitFor()
    await get('#modBuilding').selectOption(id)
    await get('#modId').filter({hasText:id}).waitFor()
    await tap(slot('front/f2/b1'))
    assert.equal(await get('#modKind').innerText(),replaced)
    await tap('#modClose')
    await p.locator('#moduleHost').waitFor({state:'hidden'})
    await atRevision(p,1)
    step('精修面板仅转交当前试排，打开独立 Hudson 预览')
    let handoff=null
    await p.route('**/city/v1/hudsongenerate',r=>{
        handoff=r.request().postDataJSON()
        return r.fulfill({json:{ok:true,buildingCount:92,variantCount:92,seed:19}})
    })
    const destination='**/hudson.html?district=1'
    await p.context().route(destination,r=>r.fulfill({contentType:'text/html',body:'<title>Hudson</title>'}))
    const [popup]=await Promise.all([p.waitForEvent('popup'),click(p,'#hudsonGenerate')])
    await popup.waitForURL(destination)
    assert.equal(await popup.evaluate(()=>!!sessionStorage.getItem('city-key')),true)
    assert.deepEqual(Object.keys(handoff).sort(),['baseRevision','linkBuildings','opId','projectId','protocol','releaseIds','rules','scope'])
    assert.equal(handoff.baseRevision,1)
    assert.equal(typeof handoff.linkBuildings,'boolean')
    assert(Array.isArray(handoff.releaseIds))
    assert(handoff.rules.refine.edits[id].modules['front/f2/b1'])
    await popup.close()
    await p.context().unroute(destination)
    await p.unroute('**/city/v1/hudsongenerate')
    step('街区撤销、重做、重新进入模块工作区')
    const prior=await preview(p,()=>click(p,'#undo'))
    assert.equal(prior.rules.refine.edits[id].modules['front/f2/b1'],undefined)
    await preview(p,()=>click(p,'#redo'))
    await click(p,'#editBuilding')
    await ready()
    await tap(slot('front/f2/b1'))
    assert.equal(await get('#modKind').innerText(),replaced)
    step('重启入口，核对暂存后回到上次选中楼及已修改槽位')
    await tap('#modClose')
    await p.locator('#moduleHost').waitFor({state:'hidden'})
    await click(p,'#stash')
    await waitText(p,'#stash','已暂存')
    await p.goto(url.replace('/#','/?demo=modules#'))
    await p.locator('#resumeWork').waitFor({state:'visible'})
    await preview(p,()=>click(p,'#resumeWork'))
    await ready()
    assert.equal(await get('#modBuilding').inputValue(),id)
    await tap(slot('front/f2/b1'))
    assert.equal(await get('#modKind').innerText(),replaced)
    await atRevision(p,1)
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
        console.log('立面模块浏览器回归通过，共 '+stages.length+' 组。',work);
    } catch (error) {
        const selected = page || browser?.contexts()[0]?.pages()[0];
        if (selected) {
            await selected.screenshot({path:path.join(work,'Failure.png'),timeout:5000}).catch(()=>{});
            const info = await selected.evaluate(() =>
                ['state','roadState','roadReadout','roadCount','refineDistances','refineProtection','refineP1','refineSize','refineDock','hint','roadMessage','rev','toast','dialogTitle','moduleHost'].map(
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
