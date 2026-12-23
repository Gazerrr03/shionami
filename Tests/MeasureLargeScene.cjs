// 离线分屏连续拖移采样。传入本地测试副本 JSON、HTML、报告名，可选 --canvas 或 --software。
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');
const [file, html = 'LiveLayout.html', name = 'measure'] = process.argv.slice(2);
if (!file || !/^[a-z0-9_-]+$/i.test(name)) throw Error('需要测试 JSON 路径和有效报告名');
const temp = path.resolve('Saved/Temp');
fs.mkdirSync(temp, { recursive: true });
process.env.TEMP = process.env.TMP = process.env.TMPDIR = temp;
const hash = f => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const viewport = { width: 1500, height: 950 };
const fallback = process.argv.includes('--canvas');
const software = process.argv.includes('--software');

async function run() {
  const browser = await chromium.launch({
    executablePath: process.env.UE_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
    headless: true, args: software ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : [],
  });
  try {
    const page = await browser.newPage({ viewport, deviceScaleFactor: 1 });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    if (fallback) await page.addInitScript(() => {
      const original = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (type, ...opts) {
        return type === 'webgl' ? null : original.call(this, type, ...opts);
      };
    });
    await page.goto(pathToFileURL(html).href);
    await page.setInputFiles('#jsonfile', file);
    await page.waitForSelector('body[data-painted="1"]', { timeout: 15000 });
    const report = { chrome: browser.version(), viewport, inputHash: hash(file), htmlHash: hash(html),
      warmup: 12, frames: 100, cases: [], ...await page.evaluate(() => {
        const info = gl?.getExtension('WEBGL_debug_renderer_info');
        return {
          renderer: !gl ? 'Canvas 2D fallback' : info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
          components: objects.size, visible: arr().filter(visible).length,
          prisms: arr().filter(visible).reduce((n, c) => n + boxes(c).length, 0),
          deviceScaleFactor: devicePixelRatio,
        };
      }) };
    if (!fallback && report.renderer.startsWith('Canvas')) throw Error('WebGL 不可用');
    for (const mode of ['overview', 'focus', 'complex']) {
      const coords = await page.evaluate(async mode => {
        const shapedItems = arr().filter(c => visible(c) && shaped(c));
        if (mode === 'complex') shapedItems.sort((a, b) => boxes(b).length - boxes(a).length);
        const item = shapedItems[0];
        if (!item) throw Error('需至少一个可见异形件');
        if (mode !== 'overview') focusSelection([item.id]);
        else fit();
        await new Promise(requestAnimationFrame);
        const box = plan.getBoundingClientRect();
        const ring = boxes(item)[0].ring;
        const center = ring.reduce((s, p) => s.map((a, i) => a + p[i] / ring.length), [0, 0]);
        const [x, y] = screen(center);
        return [x + box.x, y + box.y];
      }, mode);
      await page.mouse.move(...coords);
      await page.mouse.down();
      const result = await page.evaluate(async ({ frames, warmup, mode }) => {
        if (drag?.type !== 'move') throw Error('未命中可移动构件，请检查输入');
        const next = () => new Promise(requestAnimationFrame);
        await next();
        const [x, y] = screen(drag.a), originalPlan = planView, originalModel = modelView;
        let planMs, modelMs, rows = [], changes = 0;
        planView = () => { const t = performance.now(); originalPlan(); planMs = performance.now() - t; };
        modelView = () => { const t = performance.now(); originalModel(); modelMs = performance.now() - t; };
        try {
          for (let i = 0; i < frames + warmup; i++) {
            const start = performance.now(), orig = objects.get(drag.id);
            planMs = modelMs = 0;
            // 真实按下之后，每次 rAF 触发同一指针移动处理器。左右往返，每步 8 px。
            plan.onpointermove({ offsetX: x + (10 - Math.abs(10 - (i + 1) % 20)) * 8, offsetY: y });
            const moveMs = performance.now() - start;
            await next();
            const interval = performance.now() - start;
            if (i >= warmup) {
              if (orig !== objects.get(drag.id)) changes++;
              rows.push({ interval, moveMs, planMs, modelMs, workMs: moveMs + planMs + modelMs,
                callback: parseFloat($('timing').textContent.match(/[0-9.]+/)[0]) });
            }
          }
        } finally {
          planView = originalPlan;
          modelView = originalModel;
        }
        if (changes !== frames) throw Error('测试帧未全部产生位移');
        const stats = { mode, item: drag.id, pieces: boxes(current()).length, changes };
        for (const key of Object.keys(rows[0])) {
          const values = rows.map(row => row[key]).sort((a, b) => a - b);
          const p = q => +values[Math.ceil(q * values.length) - 1].toFixed(2);
          stats[key] = { p50: p(.5), p95: p(.95), max: p(1) };
        }
        return stats;
      }, { frames: report.frames, warmup: report.warmup, mode });
      report.cases.push(result);
      await page.mouse.up();
      await page.waitForFunction(() => !pendingPaint && !drag);
      // 撤销本次移动，下一组仍从同一份数据开始。
      if (await page.evaluate(() => draft.revision > 1)) await page.click('#undo');
      await page.waitForFunction(() => !pendingPaint);
    }
    if (errors.length) throw Error(errors.join(', '));
    fs.writeFileSync(path.join(temp, name + '.json'), JSON.stringify(report, null, 2));
    console.log(JSON.stringify(report));
  } finally { await browser.close(); }
}
run().catch(e => { console.error(e); process.exitCode = 1; });
