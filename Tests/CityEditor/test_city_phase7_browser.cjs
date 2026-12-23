/* 单栋精修全流程与工作区恢复。仅连接本次新建的隔离服务，所有操作经浏览器完成。 */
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
const work = fs.mkdtempSync(path.join(temp, 'CityPhase7Browser-'));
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
    step('独立街角商铺 · 确认没有修改河岸底图')
    const sheet=key=>p.locator('#refineSheet[data-detail='+key+']').waitFor()
    const inspect=async key=>{await click(p,'[data-inspect='+key+']');await sheet(key);await frame(p)}
    const val=id=>p.locator('#'+id).inputValue()
    const previewData=async act=>{
        const data=await preview(p,act)
        await p.waitForFunction(()=>!document.getElementById('refineBody').inert)
        return data
    }
    const first=await preview(p,()=>p.goto(url.replace('/#','/?demo=studio#')))
    await sheet('studio')
    await screenshot(p,'Studio')
    const id=await val('refinePick')
    const get=data=>data.rules.refine.edits[id]
    const start=get(first)
    assert.equal(start.studio.props.length,8)
    evidence.id=id
    evidence.count=first.geometry.frontage.buildings.length
    assert.deepEqual(errors,[])
    const tool=k=>'[data-studio-tool='+k+']'
    const change=async(sel,k)=>previewData(()=>p.selectOption(sel,k))
    const press=async k=>previewData(()=>p.keyboard.press(k))
    const center=async selector=>{
        const r=await p.locator(selector).first().boundingBox()
        assert(r,selector)
        return [r.x+r.width/2,r.y+r.height/2]
    }
    const local=async(x,y)=>p.evaluate(([x,y])=>{
        const a=new DOMPoint(x,y).matrixTransform(document.querySelector('[data-studio-plane]').getScreenCTM())
        return [a.x,a.y]
    },[x,y])
    const drag=async (sel,dest,cancel=false)=>{
        const a=Array.isArray(sel)?sel:await center(sel)
        await p.mouse.move(...a)
        await p.mouse.down()
        await p.mouse.move(...dest,{steps:8})
        if(cancel)await p.keyboard.press('Escape')
        await p.mouse.up()
        await frame(p)
    }
    const handle=async(key,ratio,cancel=false)=>{
        const sel='[data-studio-drag='+key+']'
        const [x,y]=await center(sel)
        const step=await p.locator(sel).evaluate(el=>{
            const s=el.dataset
            return (s.step||s.x1-s.x0)*document.querySelector('#studioPaper').getScreenCTM().a
        })
        await drag(sel,key==='door'?[x+ratio*step,y]:[x,y-ratio*step],cancel)
    }
    step('拖动改高、Esc 取消、撤销与重做、入口吸附')
    await handle('height',1,true)
    assert.equal(await val('refineFloors'),'4')
    assert.equal(get(await previewData(()=>handle('height',1))).floors,5)
    assert.equal(get(await press('Control+z')).floors,4)
    assert.equal(get(await press('Control+y')).floors,5)
    assert.equal(get(await previewData(()=>handle('door',.15))).doorPct,65)
    await previewData(()=>numberValue(p,'#studioDoor',48))
    assert.equal(await val('refineDoor'),'48')
    step('切换正立面、选窗、同层批刷、换招牌、保护减层')
    await inspect('facade')
    await click(p,'[data-studio-bay="3"][data-studio-floor="3"]')
    assert.equal(await val('studioFloor'),'3')
    assert.equal(await val('studioBay'),'3')
    const w=get(await previewData(()=>click(p,tool('narrow')))).studio.windows
    assert(w.some(a=>a.floor===3&&a.bay===3&&a.kind==='narrow'))
    await p.selectOption('#studioScope','floor')
    const w2=get(await previewData(()=>click(p,tool('wide')))).studio.windows
    assert.equal(w2.filter(a=>a.floor===3&&a.kind==='wide').length,4)
    assert.equal(get(await change('#studioSign','awning')).studio.sign,'awning')
    await numberValue(p,'#refineFloors',2)
    await waitText(p,'#toast','楼层')
    assert.equal(await val('refineFloors'),'5')
    await screenshot(p,'Facade')
    step('独立缩放、楼层快捷键、剖面、整栋批刷和还原')
    await click(p,'#plus')
    assert.equal(await text(p,'#zoom'),'120%')
    await p.keyboard.press('f')
    assert.equal(await text(p,'#zoom'),'100%')
    await p.keyboard.press('PageUp')
    assert.equal(await val('studioFloor'),'4')
    await p.selectOption('#studioScope','all')
    const all=get(await previewData(()=>click(p,tool('solid'))))
    assert.equal(all.studio.windows.length,16)
    await press('Control+z')
    await inspect('section')
    assert.equal(await val('studioFloor'),'4')
    assert.equal(await p.locator('#refineSheet [data-floor]').count(),5)
    await screenshot(p,'Section')
    step('屋顶拖放、冲突拦截、键盘微调、精确 X、旋转复制、删除')
    await inspect('roof')
    const a=await local(72,30)
    const before=get(await previewData(()=>drag(tool('ac'),a)))
    const item=before.studio.props.find(v=>v.kind==='ac'&&v.x===72)
    assert.equal(item.y,30)
    const sel='[data-prop-id="'+item.id+'"]'
    await drag(sel,await local(26,32))
    await waitText(p,'#toast','重叠')
    assert.equal(await val('studioX'),'72')
    const at=await local(56,51)
    const moved=get(await previewData(async()=>drag(await local(72,30),at)))
    assert.equal(moved.studio.props.find(v=>v.id===item.id).x,56)
    await press('ArrowUp')
    assert.equal(await val('studioY'),'52')
    await previewData(()=>numberValue(p,'#studioX',50))
    assert.equal(await val('studioX'),'50')
    await click(p,sel)
    const rotated=get(await press('q'))
    assert.equal(rotated.studio.props.find(v=>v.id===item.id).turn,1)
    await screenshot(p,'Roof')
    assert.equal(get(await press('Control+d')).studio.props.length,10)
    assert.equal(get(await press('Delete')).studio.props.length,9)
    step('室内跨楼层布置、复制整层、拖动家具、按住 B 对照')
    await inspect('interior')
    await p.selectOption('#studioFloor','2')
    await p.selectOption('#studioTarget','4')
    const copied=get(await previewData(()=>click(p,'#studioCopyFloor')))
    assert.equal(copied.studio.levels.find(v=>v.floor===4).use,'office')
    assert.equal(copied.studio.props.filter(v=>v.floor===4).length,2)
    await p.selectOption('#studioFloor','4')
    const sofa=get(await previewData(()=>click(p,tool('sofa')))).studio.props.find(v=>v.floor===4&&v.kind==='sofa')
    assert(sofa)
    await click(p,'#plus')
    const moved2=get(await previewData(async()=>drag(await local(sofa.x,sofa.y),await local(72,28))))
    assert.equal(moved2.studio.props.find(v=>v.id===sofa.id).y,28)
    await p.keyboard.press('f')
    await screenshot(p,'Interior')
    await p.keyboard.down('b')
    await waitText(p,'#refineSheet','原方案')
    await p.keyboard.up('b')
    await p.locator('[data-prop-id="'+sofa.id+'"]').waitFor()
    step('锁定防误触、构件快速选择及切换回参数立面')
    await previewData(()=>click(p,'#refineLock'))
    assert(await p.locator(tool('bed')).isDisabled())
    await previewData(()=>click(p,'#refineLock'))
    await click(p,'#refineAssets summary')
    assert.equal(get(await change('#studioKit','aurelle/Brick')).part,'aurelle/Brick')
    await change('#studioKit','')
    await inspect('interior')
    await click(p,'#plus')
    step('暂存草稿、重开、恢复楼层物件与缩放')
    await click(p,'#stash')
    await waitText(p,'#toast','已暂存')
    await response(p,'roadread',()=>p.reload())
    await click(p,'#workReview')
    await previewData(()=>click(p,'#resumeWork'))
    await sheet('interior')
    assert.equal(await val('studioFloor'),'4')
    assert.equal(await val('studioItem'),sofa.id)
    assert.equal(await text(p,'#zoom'),'120%')
    assert.equal(await val('refinePick'),id)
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
        console.log('单栋精修浏览器回归通过，共 '+stages.length+' 组。',work);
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
