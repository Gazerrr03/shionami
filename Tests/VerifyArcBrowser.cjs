// 与 VerifyBrowser 相同的测试依赖。仅打开本地 HTML，所有产物留在 Saved/Temp。
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');
const root = path.resolve(__dirname, '..');
fs.mkdirSync(path.join(root, 'Saved/Temp'), { recursive: true });
const dir = fs.mkdtempSync(path.join(root, 'Saved/Temp/arc-'));
process.env.TEMP = process.env.TMP = process.env.TMPDIR = dir;
const arc = {
  id: 'main/corner', kind: 'arc_wall', positionCm: [2670, 2310, 15], radiusCm: 750,
  yawDegrees: 180, sweepDegrees: 90, sizeCm: [375 * Math.PI, 30, 4865],
};
const road = { id: 'road', kind: 'floor', role: 'road', sizeCm: [620, 620, 20], positionCm: [100, 50, -20] };
const asset = {
  id: 'facade', kind: 'asset_mesh', positionCm: [100, 50, 0], yawDegrees: 90, sizeCm: [480, 480, 120],
  sourceSizeCm: [960, 960, 240], sourceOriginCm: [0, 0, 120],
  assetPath: '/Game/AI_layout/Test/SM_Facade.SM_Facade',
  planFootprintsCm: [
    [[-240, -240], [240, -240], [240, -150], [-150, -150], [-240, -150]],
    [[-240, -150], [-240, 240], [-150, 240], [-150, -150]],
  ],
};

async function check(browser, fallback) {
  const page = await browser.newPage({ viewport: { width: 1500, height: 950 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('dialog', d => d.accept());
  page.setDefaultTimeout(7000);
  if (fallback) await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...opts) {
      return type === 'webgl' ? null : original.call(this, type, ...opts);
    };
  });
  await page.goto(pathToFileURL(path.join(root, 'LiveLayout.html')).href);
  assert.equal(await page.evaluate(() => Boolean(gl)), !fallback);
  const revision = () => page.evaluate(() => draft.revision);
  const wait = n => page.waitForSelector('body[data-painted="' + n + '"]');
  const selected = () => page.evaluate(() => current()?.id);
  const set = async (field, value) => {
    const input = page.locator('[data-field="' + field + '"]'), n = await revision();
    await input.fill(String(value));
    await input.press('Tab');
    await wait(n + 1);
  };
  const load = async components => {
    const n = await revision();
    await page.setInputFiles('#jsonfile', { name: 'scene.json', mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify({ components })) });
    await wait(n + 1);
  };
  const clickXY = async (x, y) => {
    const [a, b] = await page.evaluate(p => screen(p), [x, y]);
    await page.locator('#plan').click({ position: { x: a, y: b } });
  };
  const save = async button => {
    await page.click('#fileToggle');
    const download = page.waitForEvent('download');
    await page.click('#' + button);
    const file = path.join(dir, button + '.json');
    await (await download).saveAs(file);
    return JSON.parse(fs.readFileSync(file, 'utf8')).components;
  };
  await load([arc]);
  await clickXY(2150, 1790);
  assert.equal(await selected(), arc.id);
  assert.deepEqual(await page.evaluate(() => [boxes(current()).length, hit([2670, 2310]).c?.id,
    touches(current(), [2140, 1780], [2160, 1800]), touches(current(), [2600, 2280], [2690, 2320])]),
    [18, undefined, true, false]);
  await page.screenshot({ path: path.join(dir, 'arc-' + fallback + '.png') });
  await set('radiusCm', 800);
  await set('angle', 270);
  await set('sweepDegrees', -90);
  await set('w', 35);
  await set('h', 400);
  await set('segments', 12);
  const changed = { ...arc, radiusCm: 800, yawDegrees: 270, sweepDegrees: -90,
    sizeCm: [400 * Math.PI, 35, 400], segments: 12 };
  assert.deepEqual(await page.evaluate(() => current()), changed);
  await page.click('#undo');
  await wait(8);
  assert.equal(await page.evaluate(() => boxes(current()).length), 18);
  await page.click('#redo');
  await wait(9);
  assert.deepEqual(await save('save'), [changed]);
  await page.reload();
  await page.setInputFiles('#jsonfile', path.join(dir, 'save.json'));
  await wait(1);
  assert.deepEqual(await save('downloadScene'), [changed]);
  await page.click('[data-work="draw"]');
  await page.click('[data-tool="arc_wall"]');
  await page.locator('#plan').click({ position: { x: 220, y: 260 } });
  await wait(2);
  assert.equal(await page.evaluate(() => current().radiusCm), 400);
  await load([road, asset]);
  await page.click('#modes [data-mode="both"]');
  await clickXY(295, 50);
  assert.equal(await selected(), asset.id);
  // 从接近俯视的视角取样。选中立面后，凹口内仍应是道路色，立面顶是选中色。
  const pixels = await page.evaluate(() => {
    cam.az = 0;
    cam.tilt = 1.52;
    fit();
    planView();
    modelView();
    function read(x) {
      const a = screen([x, 50]);
      const planColor = [...ctx.getImageData(...a, 1, 1).data].slice(0, 3);
      const u = Math.floor(model.width / 2 + (x - cam.x) * cam.scale * cam.zoom * 0.79);
      const v = Math.floor(model.height / 2);
      const rgb = new Uint8Array(4);
      if (gl) gl.readPixels(u, v, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, rgb);
      else rgb.set(flat.getImageData(u, v, 1, 1).data);
      return [planColor, Array.from(rgb.slice(0, 3))];
    }
    return [read(100), read(295)];
  });
    // 工业主题的道路灰与信号黄。两种渲染后端应严格保留凹口形状及选中色。
    assert.deepEqual(pixels, [[[183, 188, 190], [129, 133, 135]], [[255, 227, 0], [255, 227, 0]]]);
  await page.screenshot({ path: path.join(dir, 'asset-' + fallback + '.png') });
  await clickXY(100, 50);
  assert.equal(await selected(), road.id);
  const modelPoint = await page.evaluate(() => [model.clientWidth / 2, model.clientHeight / 2,
    195 * cam.scale * cam.zoom * 0.79]);
  for (const [offset, id] of [[modelPoint[2], asset.id], [0, road.id]]) {
    await page.locator('#model').click({ position: { x: modelPoint[0] + offset, y: modelPoint[1] } });
    assert.equal(await selected(), id);
  }
  await clickXY(295, 50);
  await set('w', 720);
  assert.deepEqual(await page.evaluate(() => current().planFootprintsCm[0][0]), [-240, -360]);
  await page.click('#undo');
  await wait(5);
  assert.deepEqual(await save('downloadScene'), [road, asset]);
  const legacy = { ...asset };
  delete legacy.planFootprintsCm;
  await load([road, legacy]);
  await clickXY(100, 50);
  assert.equal(await selected(), asset.id);
  const glass = JSON.parse(fs.readFileSync(path.join(root, 'Content/LevelControl/BuildLibrary/city/arcshop.json'),
    'utf8')).components[0];
  glass.positionCm = [2295, 1935, 15];
  const sections = Array.from({ length: 19 }, (_, i) => {
    const a = (180 + 5 * i) * Math.PI / 180;
    return [750, 710].map(r => [375 + r * Math.cos(a), 375 + r * Math.sin(a)]);
  });
  glass.planFootprintsCm = sections.slice(1).map(([o, i], j) => [sections[j][0], o, i, sections[j][1]]);
  await load([glass]);
  await clickXY(2150, 1790);
  assert.equal(await selected(), glass.id);
  assert.equal(await page.evaluate(() => hit([2295, 1935]).c?.id), undefined);
  assert.deepEqual(await save('downloadScene'), [glass]);
  assert.equal(await page.evaluate(() => {
    const invalid = [
      { ...current(), planFootprintsCm: [[[0, 0], [1, 3], [0, 1], [-1, 3]]] },
      { ...current(), planFootprintsCm: [[[0, 3], [2, -3], [-3, 1], [3, 1], [-2, -3]]] },
      { ...current(), planFootprintsCm: [[[0, 0], [1, 1], [0, 0]]] },
      { ...current(), kind: 'arc_wall', radiusCm: 750, sweepDegrees: 0, sizeCm: [100, 30, 400] },
    ];
    return invalid.every(c => {
      try { validate(c); return false; } catch { return true; }
    });
  }), true);
  assert.deepEqual(errors, []);
  await page.close();
}

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.UE_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
    headless: true, args: ['--enable-unsafe-swiftshader'],
  });
  try {
    for (const fallback of [false, true]) await check(browser, fallback);
    console.log('PASS · Arc + footprints · WebGL + Canvas · ' + dir);
  } finally {
    await browser.close();
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
