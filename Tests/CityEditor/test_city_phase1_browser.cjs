/* 独立城市工作台端到端回归。仅连接本次新建的隔离服务，所有操作经浏览器完成。 */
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
const work = fs.mkdtempSync(path.join(temp, 'CityPhase1Browser-'));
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
    return 'http://127.0.0.1:' + session.port + '/?project=river#' + token;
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
const shown = (p, key) => p.locator('#scene [data-item^="'+key+'-p"]').evaluateAll(
    items => [...new Set(items.map(el=>el.dataset.item))].sort());
const numberValue = async (p, s, n) => {
    const field = p.locator(s);
    await field.fill(String(n));
    await p.keyboard.press('Tab');
};
const screenshot = async (p, name) => {
    await frame(p);
    await p.screenshot({path:path.join(work, name+'.png'), animations:'disabled'});
};

async function openRiver(browser, url, rev) {
    const p = await browser.newPage({viewport:{width:1560,height:960}, locale:'zh-CN'});
    p.setDefaultTimeout(12000);
    p.on('pageerror', e => errors.push(redact(e.message)));
    const events = p.waitForResponse(r =>
        new URL(r.url()).pathname==='/city/v1/events' && r.status()===200);
    await Promise.all([p.goto(url, {waitUntil:'domcontentloaded'}), events]);
    await p.locator('#workspace').waitFor();
    await atRevision(p, rev);
    return p;
}

async function checkRiver(page, browser, url) {
    const p = page;
    const step = label => { pending = label; stages.push(label); };
    step('默认东段六栋试排');
    await waitText(p, '#state', '试排中');
    await enabled(p, '#commit');
    assert.match(await text(p,'#selection'), /东段/);
    assert.match(await text(p,'#type'), /6\s*宗.*6\s*栋/);
    assert.match(await text(p,'#metrics'), /2,?688/);
    assert.equal(+await p.inputValue('#floors'), 4);
    assert.equal(+await p.inputValue('#depthCm'), 14);
    const expected = Array.from({length:6}, (_,i)=>'east-p'+(i+1));
    assert.deepEqual(await shown(p,'east'),expected);
    assert.deepEqual(await shown(p,'west'),[]);
    assert.equal(await p.locator('#scene [data-protect]').count(),2);
    evidence.initial = {state:await text(p,'#state'), metrics:await text(p,'#metrics'),
        selected:await text(p,'#selection'), kernel:await text(p,'#kernel')};
    await screenshot(p, 'Plan');
    step('沿河路复用原道路系统，查看断面不改变版本');
    await click(p, '#scene [data-road="edge-main"]');
    await p.locator('#dialog[open]').waitFor();
    assert.match(await text(p,'#dialogBody'), /现有道路系统/);
    assert.match(await text(p,'#dialogBody'), /108 m/);
    assert.match(await text(p,'#dialogBody'), /16 m/);
    assert.equal(await p.locator('#dialogBody svg text').count(),6);
    await screenshot(p,'Road');
    await click(p,'#close');
    await atRevision(p,revision);
    await enabled(p,'#commit');

    step('按住对照原状，恢复试排后查看逐宗明细');
    await p.keyboard.down('b');
    await waitText(p,'#state','原状');
    assert.deepEqual(await shown(p,'east'),[]);
    assert(await p.isDisabled('#commit'));
    await p.keyboard.up('b');
    await enabled(p,'#commit');
    assert.deepEqual(await shown(p,'east'),expected);
    await click(p,'#more');
    await p.locator('#dialog[open]').waitFor();
    assert.equal(await p.locator('#dialogBody tbody tr').count(),6);
    assert.match(await text(p,'#dialogBody'),/east-b6/);
    await click(p,'#close');

    step('拖动进深手柄');
    const handle = p.locator('#scene [data-drag="depthCm"]').first();
    await handle.waitFor();
    const box = await handle.boundingBox();
    const x = box.x + box.width/2, y = box.y + box.height/2;
    await p.mouse.move(x, y);
    await p.mouse.down();
    await p.mouse.move(x, y+15, {steps:8});
    await p.mouse.up();
    await p.waitForFunction(() => Number(document.querySelector('#depthCm').value)!==14);
    await enabled(p,'#commit');
    const depth = Number(await p.inputValue('#depthCm'));
    assert(depth>0 && depth<14);
    evidence.draggedDepthM = depth;

    step('体量、沿街立面、总平面同步选区和参数');
    for (const [view, name] of [['mass','Mass'],['front','Front'],['plan','PlanDetail']]) {
        const selector = '#views [data-view="'+view+'"]';
        await click(p, selector);
        await p.locator(selector+'[aria-pressed="true"]').waitFor();
        assert.match(await text(p,'#selection'), /东段/);
        assert.equal(+await p.inputValue('#depthCm'), depth);
        assert.deepEqual(await shown(p,'east'),expected);
        await screenshot(p, name);
    }

    step('五层触发容积率超限，放弃不增加版本');
    await numberValue(p,'#depthCm',14);
    await enabled(p,'#commit');
    await numberValue(p,'#floors',5);
    await p.locator('#reason.bad').waitFor();
    assert.match(await text(p,'#reason'), /容积率/);
    assert(await p.isDisabled('#commit'));
    evidence.fiveFloors = {disabled:true, reason:await text(p,'#reason')};
    await screenshot(p,'FarLimit');
    await click(p,'#cancel');
    await p.waitForFunction(() => document.querySelector('#cancel').disabled &&
        !document.querySelector('#state').innerText.includes('试排中'));
    await atRevision(p,revision);
    assert(await p.isDisabled('#undo'));
    assert.deepEqual(await shown(p,'east'),[]);

    step('恢复四层，采纳后撤销和恢复');
    await click(p,'[data-tool="building"]');
    if (+await p.inputValue('#floors')!==4) await numberValue(p,'#floors',4);
    await enabled(p,'#commit');
    const [commit] = await Promise.all([
        p.waitForResponse(r=>new URL(r.url()).pathname==='/city/v1/commit' && r.status()===200),
        click(p,'#commit')
    ]);
    const saved = await commit.json();
    assert.equal(saved.project.revision,revision+1);
    assert.equal(saved.ueSubmissions,0);
    assert.equal(saved.undoStepsAdded,1);
    assert.deepEqual(Object.keys(saved.project.results),['zone-east']);
    evidence.adopted = saved.project.results['zone-east'].metrics;
    assert.equal(evidence.adopted.grossFloorAreaM2,2688);
    await atRevision(p,revision+1);
    await waitText(p,'#state','已采纳');
    await click(p,'#undo');
    await atRevision(p,revision+2);
    assert(await p.isDisabled('#undo'));
    assert.deepEqual(await shown(p,'east'),[]);
    await click(p,'#redo');
    await atRevision(p,revision+3);
    await waitText(p,'#state','已采纳');
    assert.deepEqual(await shown(p,'east'),expected);
    await screenshot(p,'Accepted');

    step('替换已采纳楼体需要明确授权，放弃替换不写入工程');
    await click(p,'[data-tool="building"]');
    await waitText(p,'#state','试排中');
    assert(await p.isDisabled('#commit'));
    await numberValue(p,'#depthCm',13);
    await p.locator('#permit').waitFor();
    assert(await p.isDisabled('#commit'));
    await p.check('#allow');
    await enabled(p,'#commit');
    await click(p,'#cancel');
    await waitText(p,'#state','已采纳');
    await atRevision(p,revision+3);
    assert.match(await text(p,'#metrics'),/2,?688/);

    step('另一页接受锁定和解锁事件');
    const other = await openRiver(browser,url,revision+3);
    await click(p,'#lock');
    await Promise.all([p,other].map(q=>atRevision(q,revision+4)));
    for (const q of [p,other]) {
        assert.equal(await q.getAttribute('#lock','aria-pressed'),'true');
        assert(await q.isDisabled('#commit'));
        assert(await q.isDisabled('[data-tool="building"]'));
        assert(await q.isDisabled('[data-tool="parcel"]'));
    }
    await click(other,'#lock');
    await Promise.all([p,other].map(q=>atRevision(q,revision+5)));

    step('西段仅分宗，未生成建筑');
    await p.bringToFront();
    await p.locator('#scene [data-area="zone-west"]').first().click();
    await waitText(p,'#selection','西段');
    await click(p,'[data-tool="parcel"]');
    await waitText(p,'#state','试排中');
    await enabled(p,'#commit');
    assert.match(await text(p,'#type'), /4\s*宗.*0\s*栋/);
    assert.deepEqual(await shown(p,'west'),['west-p1','west-p2','west-p3','west-p4']);
    assert.equal(await p.locator('#scene [data-item^="west-p"] .hit').count(),0);

    step('另页写入新版本，迟到的西段试排不能覆盖');
    // 保留真实服务已经完成的响应，等另一页的锁定事件传到本页后再放行。
    let release;
    const blocked = new Promise(resolve=>{release=resolve;});
    let held;
    const delayPreview = async route=>{
        const response = await route.fetch();
        held = await response.json();
        await blocked;
        await route.fulfill({response});
    };
    const match = '**/city/v1/preview';
    await p.route(match,delayPreview);
    try {
        await numberValue(p,'#minFrontageCm',10);
        for (let n=0; n<160 && !held; ++n) await delay(50);
        assert(held,'未收到西段调整请求');
        assert.equal(held.baseRevision,revision+5);
        assert.equal(held.metrics.parcelCount,3);
        await other.bringToFront();
        await click(other,'#lock');
        await Promise.all([p,other].map(q=>atRevision(q,revision+6)));
    } finally {
        release();
        await p.unrouteAll({behavior:'wait'});
    }
    await frame(p);
    assert(await p.isDisabled('#commit'), '旧版本候选仍可写入');
    assert.deepEqual(await shown(p,'west'),[], '迟到的试排覆盖最新版本');
    evidence.sse = {revision:revision+6, delayedRevision:held.baseRevision, staleCommitDisabled:true};
    await other.close();
    await p.bringToFront();

    step('重开保留已采纳东段，西段试排未被写入');
    await p.reload({waitUntil:'domcontentloaded'});
    await p.locator('#workspace').waitFor();
    await atRevision(p,revision+6);
    assert.deepEqual(await shown(p,'west'),[]);
    assert.deepEqual(await shown(p,'east'),expected);
    await click(p,'[data-zone="zone-east"]');
    assert.match(await text(p,'#type'), /6\s*宗.*6\s*栋/);
    assert(await p.isDisabled('#commit'));
    await click(p,'[data-zone="zone-west"]');
    assert.doesNotMatch(await text(p,'#state'),/已采纳/);
    await screenshot(p,'Reload');

    step('折线测量和里程切分不改变工程版本');
    await click(p,'[data-tool="line"]');
    await p.locator('#linePanel').waitFor();
    const scene = await p.locator('#scene').boundingBox();
    for (const [u,v] of [[.22,.49],[.46,.49],[.58,.62]]) {
        await p.mouse.click(scene.x+scene.width*u,scene.y+scene.height*v);
    }
    await click(p,'#lineFinish');
    await p.waitForFunction(() => Number(document.querySelector('#station').value)>0);
    const half = +await p.inputValue('#station');
    const at = Math.round(half*5)/10;
    const response = p.waitForResponse(r=>new URL(r.url()).pathname==='/city/v1/polyline' &&
        r.status()===200 && Math.abs(r.request().postDataJSON().atCm-at*100)<.01);
    await numberValue(p,'#station',at);
    const split = await (await response).json();
    assert(Math.abs(split.atCm-at*100)<.01);
    assert(split.lengthCm>split.atCm);
    assert.deepEqual(split.leftCm.at(-1),split.rightCm[0]);
    evidence.survey = {lengthCm:split.lengthCm, atCm:split.atCm, pointCm:split.pointCm};
    await atRevision(p,revision+6);
    await screenshot(p,'Survey');

    step('返回项目首页并重新进入');
    await click(p,'#home');
    await p.locator('#start').waitFor();
    await enabled(p,'#open');
    assert.match(await text(p,'#start'), /河岸街坊/);
    await screenshot(p,'Home');
    await click(p,'#open');
    await p.locator('#workspace').waitFor();
    await atRevision(p,revision+6);
    assert.deepEqual(errors, []);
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
        pending = '打开独立城市工作台';
        page = await openRiver(browser,url,revision);
        await checkRiver(page,browser,url);
        fs.writeFileSync(path.join(work,'result.json'), JSON.stringify({
            ok:true, stages, evidence, initialRevision:revision, finalRevision:revision+6,
            viewport:{width:1560,height:960}, browser:browser.version()
        },null,2));
        console.log('城市工作台浏览器回归通过，共 '+stages.length+' 组。',work);
    } catch (error) {
        const selected = page || browser?.contexts()[0]?.pages()[0];
        if (selected) {
            await selected.screenshot({path:path.join(work,'Failure.png'),timeout:5000}).catch(()=>{});
            const info = await selected.evaluate(() =>
                ['state','selection','reason','rev','toast','dialogTitle','surveyStatus'].map(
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
