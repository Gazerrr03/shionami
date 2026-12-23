// 离线合成 500 m 场景。无需服务、UE 或已有草案，测试依赖与 VerifyBrowser 相同。
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');
const root = path.resolve(__dirname, '..');
fs.mkdirSync(path.join(root, 'Saved/Temp'), { recursive: true });
const dir = fs.mkdtempSync(path.join(root, 'Saved/Temp/focus-'));
process.env.TEMP = process.env.TMP = process.env.TMPDIR = dir;
const id = 'rain/architecture/store/s0/shop/arc';
const road = { id: 'road', kind: 'floor', role: 'road', positionCm: [0, 0, -20], sizeCm: [50000, 20000, 20] };
const sky = {
  id: 'sky/mesh', kind: 'asset_mesh', editorHidden: true, collision: false, positionCm: [7000, 1000, -50000],
  sizeCm: [100000, 100000, 100000], sourceSizeCm: [100, 100, 100], sourceOriginCm: [0, 0, 50],
  assetPath: '/Game/AI_layout/Test/SM_Sky.SM_Sky',
};
const entrance = {
  ...sky, id, editorHidden: false, positionCm: [2295, 1935, 15], sizeCm: [5000, 6000, 360],
  assetPath: '/Game/AI_layout/City/SM_City_Arcshop.SM_City_Arcshop',
  // 故意使底面轮廓小于包围盒，并偏离原点，检查聚焦是否按真实轮廓计算。
  planFootprintsCm: [[[-375, -300], [375, -300], [375, -260], [-375, -260]],
    [[-375, -260], [-335, -260], [-335, 300], [-375, 300]]],
};
const arc = { id: 'main/corner', kind: 'arc_wall', positionCm: [5700, 2310, 15],
  yawDegrees: 180, sweepDegrees: 90, radiusCm: 750, sizeCm: [375 * Math.PI, 30, 4865] };
const components = [road, { ...arc, id: id + '/extra', positionCm: [-18000, 4000, 15] }, arc, entrance, sky];

async function run() {
  const browser = await chromium.launch({
    executablePath: process.env.UE_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
    headless: true, args: ['--enable-unsafe-swiftshader'],
  });
  try {
    const page = await browser.newPage({ viewport: { width: 1500, height: 950 } });
    page.setDefaultTimeout(7000);
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    const camera = () => page.evaluate(() => ({ ...cam }));
    const wait = n => page.waitForSelector('body[data-painted="' + n + '"]');
    const search = page.locator('#treeSearch');
    const click = key => page.locator('#tree [data-key="' + key + '"]').click();
    const checkMode = async (mode, center, z) => {
      await page.click('[data-mode="' + mode + '"]');
      const view = await camera();
      assert.deepEqual([view.x, view.y], center);
      if (mode !== 'plan') assert.equal(view.modelZ, z);
      assert(view.scale > 0.08);
    };
    await page.goto(pathToFileURL(path.join(root, 'LiveLayout.html')).href);
    await page.setInputFiles('#jsonfile', { name: 'city.json', mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify({ components })) });
    await wait(1);
    const full = await camera();
    assert.deepEqual([full.x, full.y, full.modelZ], [0, 0, 2430]);
    assert(Math.abs(full.scale * 50000 - await page.evaluate(() => plan.clientWidth * .79)) < .01);
    assert.equal(await page.locator('#tree .hiddenMark').innerText(), '已隐藏');
    assert.equal(await page.evaluate(() => hit([7000, 5000]).c.id), road.id);
    await click(sky.id);
    assert(await page.isChecked('[data-field=editorHidden]'));
    assert(await page.isDisabled('#focusSelection'));
    await page.keyboard.press('f');
    assert.deepEqual(await camera(), full);
    await page.uncheck('[data-field=editorHidden]');
    await wait(2);
    assert.equal(await page.evaluate(() => hit([7000, 5000]).c.id), sky.id);
    await page.click('#undo');
    await wait(3);
    await search.fill(id);
    assert.equal(await page.locator('#tree button').count(), 2);
    await search.press('Enter');
    assert.equal(await page.evaluate(() => current().id), id);
    assert((await camera()).scale > full.scale * 50);
    for (const mode of ['model', 'plan', 'both']) await checkMode(mode, [2295, 1935], 195);
    const hits = await page.evaluate(() => {
      const x = 1950 - cam.x, y = 2010 - cam.y, scale = cam.scale * cam.zoom * .79;
      const u = Math.cos(cam.az) * x - Math.sin(cam.az) * y;
      const v = (Math.sin(cam.az) * x + Math.cos(cam.az) * y) * Math.sin(cam.tilt) + 180 * Math.cos(cam.tilt);
      return [hit([1950, 2010]).c.id, hit([2295, 1935]).c.id,
        modelView([2 * u * scale / model.clientWidth, 2 * v * scale / model.clientHeight])];
    });
    assert.deepEqual(hits, [id, road.id, id]);
    await page.screenshot({ path: path.join(dir, 'focus.png') });
    await search.fill('nonexistent/');
    await search.press('f');
    assert.equal(await search.inputValue(), 'nonexistent/f');
    await search.press('Escape');
    await click(arc.id);
    await page.keyboard.press('f');
    await checkMode('model', [5325, 1935], 2447.5);
    await checkMode('both', [5325, 1935], 2447.5);
    await page.evaluate(ids => select(ids), [id, arc.id, sky.id]);
    await page.click('#focusSelection');
    await checkMode('plan', [3810, 1935], 2447.5);
    await checkMode('both', [3810, 1935], 2447.5);
    await page.click('#fit');
    assert.deepEqual(await camera(), full);
    await page.click('[data-mode="model"]');
    await page.click('[data-mode="both"]');
    assert.deepEqual(await camera(), full);
    // 仅靠鼠标缩放定位时也不应在切换视图后突然退回全景。
    const plan = await page.locator('#plan').boundingBox();
    await page.mouse.move(plan.x + plan.width * .65, plan.y + plan.height * .55);
    await page.mouse.wheel(0, -600);
    await page.waitForFunction(scale => cam.scale > scale, full.scale);
    const manual = await camera();
    await page.click('[data-mode="model"]');
    await page.click('[data-mode="both"]');
    assert.deepEqual(await camera(), manual);
    await page.click('#fit');
    await page.keyboard.down('Shift');
    await page.mouse.move(plan.x + 35, plan.y + 120);
    await page.mouse.down();
    await page.mouse.move(plan.x + plan.width - 35, plan.y + plan.height - 120);
    await page.mouse.up();
    await page.keyboard.up('Shift');
    const picked = await page.evaluate(() => selection);
    assert(picked.includes(id) && picked.includes(arc.id) && !picked.includes(sky.id));
    for (const button of ['save', 'export']) {
      const download = page.waitForEvent('download');
      await page.click('#' + button);
      const file = path.join(dir, button + '.json');
      await (await download).saveAs(file);
      assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')).components, components);
    }
    await page.reload();
    await page.setInputFiles('#jsonfile', path.join(dir, 'save.json'));
    await wait(1);
    assert.equal(await page.locator('#tree .hiddenMark').count(), 1);
    assert.equal(await page.evaluate(() => {
      try { validate({ ...objects.get('sky/mesh'), editorHidden: 'true' }); return false; }
      catch { return true; }
    }), true);
    assert.deepEqual(errors, []);
    console.log('PASS · hidden, full ID, focus, modes, multi-select, export · ' + dir);
  } finally {
    await browser.close();
  }
}
run().catch(e => { console.error(e); process.exitCode = 1; });
