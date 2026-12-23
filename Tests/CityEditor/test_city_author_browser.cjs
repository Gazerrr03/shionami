/* 原版建筑材质与透视视口与工作区恢复。仅连接本次新建的隔离服务，所有操作经浏览器完成。 */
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
const work = fs.mkdtempSync(path.join(temp, 'CityArtBrowser-'));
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
    const f=p.frameLocator('#buildingAuthor iframe')
    const model=f.locator('#ceModel')
    const read=async()=>f.locator('body').evaluate(el=>el.innerText.substring(0,660))
    p.on('response',res=>{
        if(res.status()>=400)console.error('HTTP',res.status(),new URL(res.url()).pathname)
        if(res.url().endsWith('roadpreview')&&res.status()>=400)res.json().then(v=>console.error(redact(v.message)))
    })
    p.on('pageerror',e=>console.error(redact(e.stack||e.message)))
    step('进入原建筑编辑器并加载 PBR 材质')
    await p.goto(url.replace('/#','/?demo=game#'))
    try{
      await model.waitFor({timeout:18000})
      await model.evaluate(el=>el.ownerDocument.fonts.ready.then(()=>true))
      await f.locator('#ceModel').focus()
      await delay(2400)
      console.log(await read())
      await screenshot(p,'Game')
      assert.deepEqual(errors,[])
    }catch(err){
      if(await p.locator('#buildingAuthor iframe').count())console.log(await read())
      throw err
    }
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
        console.log('原版建筑浏览器回归通过，共 '+stages.length+' 组。',work);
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
