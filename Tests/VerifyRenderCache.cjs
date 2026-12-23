// 比较平面图和三维的原始 RGBA。传入隔离场景 JSON，可选优化前的 HTML 作为额外基线。
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');
const [file, baseline] = process.argv.slice(2);
const temp = path.resolve('Saved/Temp');
fs.mkdirSync(temp, { recursive: true });
process.env.TEMP = process.env.TMP = process.env.TMPDIR = temp;

async function capture(browser, html, fallback, coldCheck) {
  const p = await browser.newPage({ viewport: { width: 1500, height: 950 } });
  const errors = [];
  p.on('pageerror', e => errors.push(e.message));
  // 连续读图会让 Chrome 途中过渡到 CPU 光栅化。对照两端固定 2D 读回模式。
  await p.addInitScript(disableGL => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...options) {
      if (type === '2d') return original.call(this, type, { ...options[0], willReadFrequently: true });
      return disableGL && type === 'webgl' ? null : original.call(this, type, ...options);
    };
  }, fallback);
  await p.goto(pathToFileURL(html).href);
  await p.setInputFiles('#jsonfile', file);
  await p.waitForSelector('body[data-painted="1"]');
  await p.click('#modes [data-mode=both]');
  assert.equal(await p.evaluate(() => !gl), fallback);
  const result = await p.evaluate(async cold => {
    const states = {};
    async function pixels() {
      const rgba = new Uint8Array(model.width * model.height * 4);
      if (gl) gl.readPixels(0, 0, model.width, model.height, gl.RGBA, gl.UNSIGNED_BYTE, rgba);
      else rgba.set(flat.getImageData(0, 0, model.width, model.height).data);
      const hash = async a => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', a)))
        .map(x => x.toString(16).padStart(2, '0')).join('');
      return Promise.all([hash(ctx.getImageData(0, 0, plan.width, plan.height).data), hash(rgba)]);
    }
    async function check(name) {
      await new Promise(requestAnimationFrame);
      const value = await pixels();
      if (cold) {
        cache.clear();
        modelProjection = planProjection = '';
        planView();
        modelView();
        const full = await pixels();
        if (String(full) !== String(value)) throw Error(name + ' 缓存与强制重绘不一致');
      }
      states[name] = value;
    }
    await check('overview');
    const [item] = arr().filter(c => visible(c) && shaped(c)).sort((a, b) => boxes(b).length - boxes(a).length);
    select([item.id]);
    await check('select');
    focusSelection();
    await check('focus');
    drag = { type: 'move', id: item.id, orig: item, a: point(item) };
    const [x, y] = screen(point(item));
    plan.onpointermove({ offsetX: x + 32, offsetY: y - 16 });
    await check('drag');
    await plan.onpointerup({});
    await check('commit');
    await $('undo').onclick();
    await check('undo');
    await patch([{ ...item, editorHidden: true }]);
    await check('hide');
    await $('undo').onclick();
    await check('unhide');
    cam.az += .7;
    cam.tilt = .37;
    paint();
    await check('orbit');
    $('modes').querySelector('[data-mode=plan]').click();
    await new Promise(requestAnimationFrame);
    $('modes').querySelector('[data-mode=both]').click();
    await check('both');
    $('level').value = 'all';
    $('level').onchange();
    await check('all');
    return states;
  }, coldCheck);
  assert.deepEqual(errors, []);
  assert.deepEqual(result.undo, result.focus);
  assert.deepEqual(result.unhide, result.focus);
  assert.deepEqual(result.drag, result.commit);
  assert.notDeepEqual(result.focus, result.drag);
  await p.close();
  return result;
}

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.UE_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
    headless: true,
  });
  try {
    for (const fallback of [false, true]) {
      const result = await capture(browser, 'LiveLayout.html', fallback, true);
      if (baseline) assert.deepEqual(result, await capture(browser, baseline, fallback, false));
      console.log('PASS', fallback ? 'Canvas' : 'WebGL', Object.keys(result).length, 'states, 2 views');
    }
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
