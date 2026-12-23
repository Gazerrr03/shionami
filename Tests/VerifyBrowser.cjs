// 在 Saved/Temp 下创建一次性工作区。项目根目录运行，需 Playwright 和 Chrome。
const assert = require('node:assert/strict'),
  fs = require('node:fs'),
  { spawn } = require('node:child_process');
const { pathToFileURL } = require('node:url'),
  { once } = require('node:events'),
  { chromium } = require('playwright');
const python =
  process.env.LABPY || 'E:/epic game/UE_5.9/Engine/Binaries/ThirdParty/Python3/3.13/Win64/python.exe';
const chrome = process.env.UE_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
async function run() {
  fs.mkdirSync('Saved/Temp', { recursive: true });
  const folder = fs.mkdtempSync('Saved/Temp/browser-');
  process.env.TMP = process.env.TEMP = require('node:path').resolve(folder);
  const worker = spawn(
    python,
    [
      '-B',
      '-c',
      [
        "import sys, pathlib;sys.path.insert(0,'Scripts/LevelControl')",
        'import live_layout as ll; ll.ROOT=pathlib.Path(sys.argv[1]).resolve()',
        "ll.SCENE,ll.COMMAND,ll.RECEIPT=[ll.ROOT/(name+'.json') for name in ('scene','command','receipt')]",
        'import whitebox_server;whitebox_server.run()',
      ].join(';'),
      folder,
    ],
    { stdio: ['ignore', 'pipe', 'inherit'], windowsHide: true },
  );
  let browser,
    errors = [];
  try {
    const url = (await once(worker.stdout, 'data'))[0].toString().trim(),
      [server, token] = url.split('#');
    const post = async (endpoint, data = {}, status = 200, t = token) => {
      const res = await fetch(server + endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Layout-Token': t },
        body: JSON.stringify(data),
      });
      const json = await res.json();
      assert.equal(res.status, status, JSON.stringify(json).slice(0, 220));
      return json;
    };
    browser = await chromium.launch({
      headless: true,
      executablePath: chrome,
      args: ['--disable-background-timer-throttling', '--disable-renderer-backgrounding'],
    });
    const open = async (href) => {
      let p = await browser.newPage({ viewport: { width: 1500, height: 950 } });
      p.setDefaultTimeout(6000);
      p.on('pageerror', (e) => errors.push(e.message));
      p.on('dialog', (d) => d.accept());
      await p.goto(href);
      return p;
    };
    const p = await open(pathToFileURL('LiveLayout.html').href);
    const click = (id) => p.click('#' + id),
      waitRev = async (page, n) => page.waitForSelector('body[data-painted="' + n + '"]');
    await click('first');
    await waitRev(p, 1);
    assert.equal(await p.evaluate(() => current().kind), 'line');
    await click('next');
    await click('next');
    await waitRev(p, 3);
    const drag = async (page) => {
      const pos = await page.evaluate(() => {
        let [x, y] = screen([0, 0]),
          r = plan.getBoundingClientRect();
        return [x + r.x, y + r.y, cam.scale * 100];
      });
      await page.mouse.move(pos[0], pos[1]);
      await page.mouse.down();
      await page.mouse.move(pos[0] + pos[2], pos[1], { steps: 5 });
      await page.mouse.up();
    };
    await drag(p);
    await waitRev(p, 4);
    const door = (page) =>
      page.evaluate(() => holes(objects.get(front)).find((o) => o.kind === 'door').centerCm);
    assert.equal(await door(p), 700);
    await click('next');
    await click('shop');
    await waitRev(p, 6);
    assert.equal(await door(p), 700);
    await click('undo');
    await waitRev(p, 7);
    assert.equal(await p.locator('#count').innerText(), '1');
    await click('redo');
    await waitRev(p, 8);
    assert.equal(await p.locator('#count').innerText(), '16');
    await p.screenshot({ path: 'Saved/Temp/whitebox-preview.png' });
    await click('fileToggle');
    let down = p.waitForEvent('download');
    await click('save');
    await (await down).saveAs(folder + '/saved.json');
    await p.reload();
    await p.setInputFiles('#jsonfile', folder + '/saved.json');
    await waitRev(p, 1);
    assert.equal(await door(p), 700);
    await p.selectOption('#level', '2');
    await p.click('[data-mode="model"]');
    await p.click('[data-mode="both"]');
    const first = await open(url),
      second = await open(url);
    await Promise.all([first, second].map((page) => page.waitForFunction(() => Boolean(draft.draftId))));
    await post('snapshot', {}, 403, 'wrong');
    await first.click('#first');
    await waitRev(second, 1);
    await first.click('#next');
    await waitRev(second, 2);
    await first.click('#next');
    await waitRev(second, 3);
    const base = await post('snapshot');
    await drag(second);
    await waitRev(first, 4);
    assert.equal(await door(first), 700);
    const stale = { draftId: base.draftId, opId: 'late', versions: base.versions, put: base.components };
    await post('edit', stale, 409);
    await first.click('#next');
    await waitRev(second, 5);
    assert.equal(await door(second), 700);
    await first.click('#ueToggle');
    await first.click('#cancel');
    await first.waitForFunction((id) => draft.draftId !== id, base.draftId);
    await post('edit', { ...stale, opId: 'late2', versions: { 'shop/front': 5 } }, 409);
    await second.reload();
    await waitRev(second, 5);
    assert.equal(await door(second), 700);
    await first.click('[data-panel="assets"]');
    await first.click('#kit');
    const initialCatalog = (await post('catalog')).entries;
    assert(initialCatalog.some((entry) => entry.key === 'city/junction'));
    await first.waitForSelector('#entries [data-key]');
    const entries=first.locator('#entries [data-key]');
    assert.equal(await entries.count(),initialCatalog.length);
    await first.click('[data-series=city]');
    assert.equal(await entries.count(),60);
    await first.selectOption('#entryType','assembly');
    assert.equal(await entries.count(),13);
    await first.fill('#search','not_a_recipe_name');
    await first.click('[data-clear]');
    assert.equal(await entries.count(),initialCatalog.length);
    for (const name of ['modern-core', 'modern-frontage']) {
      await first.setInputFiles('#zipfile', 'Examples/' + name + '.zip');
      await first.waitForSelector('[data-package="' + name + '"]');
    }
    assert.equal((await post('catalog')).entries.length, initialCatalog.length + 6);
    await first.keyboard.press('Escape');
    await first.click('#shop');
    await waitRev(first, 6);
    await first.click('#refine');
    await waitRev(second, 7);
    await first.fill('[data-field=l]', '1400');
    await first.press('[data-field=l]', 'Tab');
    await waitRev(second, 8);
    assert.equal(await door(second), 700);
    assert.equal(await second.evaluate(() => point(objects.get(front))[0]), 100);
    await first.click('[data-panel="build"]');
    await first.click('#street');
    await first.click('#roadExample');
    await first.waitForFunction(()=>StreetCanvas.precise&&!pendingPaint);
    const roadRequests=[];
    const countRoad=r=>{if(r.url().endsWith('/street')&&r.method()==='POST')roadRequests.push(1);};
    first.on('request',countRoad);
    await first.selectOption('#roadSelect','1');
    await first.waitForFunction(()=>StreetCanvas.precise&&!pendingPaint);
    const xEnd=first.locator('[data-road="b.0"]'),original=await xEnd.inputValue();
    const [x,y]=await first.evaluate(()=>{
      const p=screen(LayoutPanels.rules().roads[1].b),box=plan.getBoundingClientRect();
      return [box.x+p[0],box.y+p[1]];
    });
    first.off('request',countRoad);
    assert.equal(roadRequests.length,0);
    await first.mouse.move(x,y);
    await first.mouse.down();
    await first.mouse.move(x+52,y+12,{steps:8});
    await first.mouse.up();
    assert.notEqual(await xEnd.inputValue(),original);
    await first.keyboard.press('Escape');
    assert.equal(await first.evaluate(()=>draft.revision),8);
    await first.click('#street');
    await first.click('#roadExample');
    await first.selectOption('#roadSelect','1');
    await first.waitForFunction(()=>StreetCanvas.precise&&!pendingPaint);
    assert.equal(await xEnd.inputValue(),original);
    // 新路网默认不带植物。用原版规则独立验证两端同步的旧树位避门行为。
    assert.equal(await first.evaluate(()=>StreetCanvas.review().trees.length),0);
    await first.click('#roadAdvanced summary');
    await first.fill('#rules',JSON.stringify({version:1,roads:[
      {id:'main',a:[-3000,-765,0],b:[3000,-765,0]},
      {id:'side',a:[-1350,-765,0],b:[-1350,2600,0]}
    ]}));
    await first.waitForFunction(()=>StreetCanvas.precise&&StreetCanvas.review().trees.length);
    await first.click('#generate');
    await waitRev(second, 9);
    assert.ok(await second.evaluate(() => arr().some((c) => c.role === 'crown')));
    const beforeTrees = await second.evaluate(() => draft.streetReview.trees.length);
    await first.fill('[data-field="0.centerCm"]', '800');
    await first.press('[data-field="0.centerCm"]', 'Tab');
    await waitRev(second, 10);
    assert.equal(await second.evaluate(() => draft.streetReview.trees.length), beforeTrees + 1);
    if (process.argv.includes('--measure')) {
      await p.close();
      await second.close();
      await first.click('#showChanges');
      await first.click('#reload');
      await first.waitForFunction(() => objects.size === 0);
      const report = { browser: browser.version(), viewport: [1500, 950], samples: 100, scenes: [] };
      for (const count of [1, 80, 500]) {
        let result = await first.evaluate(async (n) => {
          const walls = Array.from({ length: n }, (_, i) => ({
            id: 'wall/' + i,
            kind: 'wall',
            positionCm: [(i % 20) * 1500, Math.floor(i / 20) * 600, 0],
            sizeCm: [1200, 30, 400],
            moduleCm: 100,
          }));
          const measure = async (put) => {
            const version = draft.revision + 1;
            let start = performance.now();
            const frame = new Promise((resolve) => {
              let observer = new MutationObserver(() => {
                if (+document.body.dataset.painted === version) {
                  observer.disconnect();
                  resolve(performance.now() - start);
                }
              });
              observer.observe(document.body, { attributes: true, attributeFilter: ['data-painted'] });
            });
            const versions = Object.fromEntries(put.map((c) => [c.id, draft.versions[c.id] || 0]));
            await api('edit', { draftId: draft.draftId, opId: uid(), put, versions });
            return frame;
          };
          let first = await measure(walls);
          fit();
          let samples = [];
          for (let i = 0; i < 105; i++) {
            let ms = await measure([{ ...walls[0], positionCm: [(i % 10) * 10, 0, 0] }]);
            if (i >= 5) samples.push(+ms.toFixed(2));
          }
          samples.sort((a, b) => a - b);
          return {
            walls: n,
            firstMs: +first.toFixed(2),
            p50Ms: samples[49],
            p95Ms: samples[94],
            maxMs: samples[99],
          };
        }, count);
        report.scenes.push(result);
        console.log(result);
      }
      fs.writeFileSync('Saved/Temp/BrowserMeasure.json', JSON.stringify(report, null, 2));
    }
    assert.deepEqual(errors, []);
    console.log('PASS · offline drag/save/reopen, two clients, stale edits, cancellation, packages, street');
  } finally {
    if (browser) await browser.close();
    worker.kill();
  }
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
