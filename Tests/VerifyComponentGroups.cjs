// 默认使用合成数据，也可传入隔离副本里的未分组 JSON。只在内存中添加测试名称。
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');
const root = path.resolve(__dirname, '..');
fs.mkdirSync(path.join(root, 'Saved/Temp'), { recursive: true });
const dir = fs.mkdtempSync(path.join(root, 'Saved/Temp/groups-'));
process.env.TEMP = process.env.TMP = process.env.TMPDIR = dir;
// 浏览器 JSON.stringify 原有行为会把 -0 写成 0，比较时只统一该数值表示。
const source = process.argv[2]
  ? JSON.parse(fs.readFileSync(process.argv[2], 'utf8').replace(/^\uFEFF/, ''),
      (_, v) => Object.is(v, -0) ? 0 : v).components
  : Array.from({ length: 60 }, (_, i) => ({
      id: 'unit/' + i + '/skin', kind: 'box', positionCm: [i * 500, 0, i === 1 ? 420 : 0],
      sizeCm: [360, 120, 380], ...(i === 59 ? { editorHidden: true } : {}),
    }));
const group = '街角商铺', other = '东侧楼群', special = '构件 <A> & "B"';
const items = source.map((c, i) => {
  if (i === 4) return c;
  if (i === 5) return { ...c, editorLabel: special };
  const fields = i < 2 ? [group, i ? '二层腰线' : '首层玻璃入口']
    : i < 4 ? [other, '裙楼 ' + i]
    : c.editorHidden ? ['隐藏构件', '环境 ' + i] : ['街区 ' + Math.floor(i / 32), '立面 ' + i];
  return { ...c, editorGroup: fields[0], editorLabel: fields[1] };
});
const ids = items.slice(0, 2).map(c => c.id);

async function run() {
  const browser = await chromium.launch({
    executablePath: process.env.UE_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
    headless: true, args: ['--enable-unsafe-swiftshader'],
  });
  try {
    const page = await browser.newPage({ viewport: { width: 1500, height: 950 } });
    page.setDefaultTimeout(12000);
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('dialog', d => d.accept());
    const search = page.locator('#treeSearch');
    const section = name => page.locator('#tree [data-group="' + name + '"]');
    const members = page.locator('#tree .members [data-key]');
    const chosen = () => page.evaluate(() => selection);
    const state = () => page.evaluate(() => [draft.revision, draft.versions, undo.length, redo.length]);
    const wait = n => page.waitForSelector('body[data-painted="' + n + '"]');
    const load = async (components, revision) => {
      await page.setInputFiles('#jsonfile', { name: 'objects.json', mimeType: 'application/json',
        buffer: Buffer.from(JSON.stringify({ components })) });
      await wait(revision);
    };
    const save = async (button, expected) => {
      const event = page.waitForEvent('download');
      await page.click('#' + button);
      const file = path.join(dir, button + '.json');
      await (await event).saveAs(file);
      assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')).components, expected);
    };
    await page.goto(pathToFileURL(path.join(root, 'LiveLayout.html')).href);
    if (process.argv[2]) {
      await page.setInputFiles('#jsonfile', process.argv[2]);
      await wait(1);
    } else await load(source, 1);
    assert.equal(await page.locator('#tree [data-group]').count(), 0);
    assert.equal(await page.locator('#tree [data-key]').count(), source.length);
    await save('export', source);
    await load(items, 2);
    const before = await state();
    const main = section(group);
    assert.equal(await members.count(), 0);
    await main.locator('[data-fold]').click();
    assert.equal(await members.count(), 2);
    await members.first().click();
    assert.deepEqual(await chosen(), [ids[0]]);
    assert.match(await page.innerText('#props'), /街角商铺[\s\S]*首层玻璃入口/);
    await page.keyboard.press('f');
    assert.deepEqual(await page.evaluate(() => focusedIds), [ids[0]]);
    await main.locator('[data-fold]').click();
    await search.fill('玻璃');
    assert.equal(await members.count(), 1);
    assert.match(await members.first().innerText(), /首层玻璃入口/);
    await page.screenshot({ path: path.join(dir, 'search.png') });
    await main.locator('[data-pick-group]').click();
    assert.deepEqual(await chosen(), ids);
    await page.keyboard.press('f');
    assert.deepEqual(await page.evaluate(() => focusedIds), ids);
    await search.fill('');
    assert.equal(await members.count(), 0);
    await section(other).locator('[data-frame-group]').click();
    assert.deepEqual(await chosen(), ids);
    assert.deepEqual(await page.evaluate(() => focusedIds), items.slice(2, 4).map(c => c.id));
    await search.fill(ids[1]);
    await search.press('Enter');
    assert.deepEqual(await chosen(), [ids[1]]);
    await search.fill(special);
    assert.equal(await page.locator('#tree .itemName').textContent(), special);
    await search.fill(group);
    await search.press('Enter');
    assert.deepEqual(await chosen(), ids);
    assert.deepEqual(await state(), before);
    await search.fill('');
    await main.locator('[data-fold]').click();
    await page.screenshot({ path: path.join(dir, 'groups.png') });
    const x = page.locator('[data-field=x]');
    await x.fill(String(items[0].positionCm[0] + 100));
    await x.press('Tab');
    await wait(3);
    const edited = await page.evaluate(() => arr());
    assert.deepEqual(edited.slice(1), items.slice(1));
    assert.equal(edited[0].positionCm[0], items[0].positionCm[0] + 100);
    await page.click('#undo');
    await wait(4);
    await save('save', items);
    await save('export', items);
    await page.click('#redo');
    await wait(5);
    assert.deepEqual(await page.evaluate(() => arr()), edited);
    await page.reload();
    await page.setInputFiles('#jsonfile', path.join(dir, 'save.json'));
    await wait(1);
    assert.deepEqual(await page.evaluate(() => arr()), items);
    if (!process.argv[2]) {
      // 一个组跨两个楼层。点拖第一件时不能连带移动同组第二件或组外构件。
      await main.locator('[data-pick-group]').click();
      assert.equal(await page.inputValue('#level'), 'all');
      await page.keyboard.press('f');
      const [x, y, step] = await page.evaluate(() => {
        const [x, y] = screen([0, 0]), rect = plan.getBoundingClientRect();
        return [rect.left + x, rect.top + y, 100 * cam.scale];
      });
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x + step, y, { steps: 4 });
      await page.mouse.up();
      await wait(2);
      const moved = await page.evaluate(() => arr());
      assert.deepEqual(moved[0].positionCm, [100, 0, 0]);
      assert.deepEqual(moved.slice(1), items.slice(1));
      await page.click('#undo');
      await wait(3);
      assert.deepEqual(await page.evaluate(() => arr()), items);
    }
    assert.deepEqual(errors, []);
    console.log('PASS · ' + items.length + ' components · ' + dir);
  } finally {
    await browser.close();
  }
}
run().catch(e => { console.error(e); process.exitCode = 1; });
