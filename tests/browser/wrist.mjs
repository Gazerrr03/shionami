import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright-core'
import { preview } from './server.mjs'
import { emulate } from './xr.mjs'
import { observe, wrist } from './watch.mjs'
const server = await preview({ secure: false, graphics: true })
let browser
const out = 'output/quest3/wrist'
mkdirSync(out, { recursive: true })
try {
  browser = await chromium.launch({
    channel: 'chrome',
    args: [...server.args, '--deny-permission-prompts'],
  })
  const p = await browser.newPage({ viewport: { width: 1920, height: 960 } })
  const errors = []
  p.on('pageerror', (e) => {
    errors.push(e.message)
    console.warn(e.message)
  })
  p.on('console', (e) => {
    if (e.type() === 'error' || /INVALID_OPERATION|INVALID_VALUE/.test(e.text())) errors.push(e.text().slice(0, 180))
  })
  p.setDefaultTimeout(45000)
  const xr = await emulate(p)
  await observe(p)
  const { tap, select, state, button, aim } = wrist(p, xr)
  const snap = async (key) => {
    await xr.frames(9)
    await p.screenshot({ path: out + '/' + key + '.png' })
  }
  const axis = async (which, x = 0, y = 0) =>
    p.evaluate(([s, x, y]) => device.controllers[s].updateAxes('thumbstick', x, y), [which, x, y])
  await p.goto(server.local)
  await p.click('#vr')
  await p.waitForFunction(() => window.framesRendered > 18)
  // The opening greeting now uses the default-on subtitle. Check the clean
  // state once the greeting has expired, independently of frame rate.
  await p.waitForFunction(() => !watch().caption)
  const room = await state()
  console.log('start', room)
  assert.equal(room.eyes, 2)
  assert.equal(room.open, false)
  assert.equal(room.caption, false)
  await snap('clean')
  await p.evaluate(() => device.controllers.right.position.set(0.54, 1.13, -0.35))
  await tap('trigger')
  await tap('squeeze')
  assert.deepEqual((await state()).rig, room.rig)
  assert.equal((await state()).open, false)
  await p.evaluate(() => device.controllers.left.position.set(-0.189, device.position.y - 0.206, -0.438))
  await xr.frames(5)
  assert.equal((await state()).open, false)
  await tap('x')
  const opened = await state()
  console.log('open', opened)
  await snap('open')
  assert.ok(opened.bounds.every((value) => value < 0.995))
  await p.evaluate(() => device.quaternion.set(-Math.sin(0.124), 0, 0, Math.cos(0.124)))
  await snap('glance')
  assert.deepEqual((await state()).position, opened.position)
  await p.evaluate(() => device.quaternion.set(0, 0, 0, 1))
  assert.deepEqual(
    opened.items.map((x) => x.value),
    ['潮间', '地点', '一起做', '对话', '收藏', '拍照', '设置'],
  )
  await select('收藏')
  await select('只看收藏')
  assert.ok((await state()).items.some(o => o.value === '最近对话'))
  await tap('b')
  await select('拍照')
  const file = p.waitForEvent('download')
  await select('保存照片')
  assert.match((await file).suggestedFilename(), /\.jpg$/)
  await tap('x')
  await aim('一起做')
  await snap('focus')
  await tap('trigger')
  console.log(
    'sub',
    (await state()).items.map((x) => x.value),
  )
  assert.equal((await state()).items[0]?.value, '一起做')
  await tap('b')
  await select('设置')
  await snap('settings')
  assert.ok((await state()).bounds.every((value) => value < 0.995))
  assert.equal((await state()).items[0]?.value, '设置')
  await axis('left', -0.8, -0.3)
  await axis('right', 0.87, 0)
  await tap('y')
  await xr.frames(5)
  assert.deepEqual((await state()).rotation, room.rotation)
  assert.deepEqual((await state()).rig, room.rig)
  await tap('b')
  await tap('b')
  assert.equal((await state()).open, false)
  await xr.frames(6)
  assert.deepEqual((await state()).rig, room.rig)
  assert.deepEqual((await state()).rotation, room.rotation)
  await axis('left')
  await axis('right')
  await xr.frames(3)
  await tap('x')
  await aim('地点')
  await button('trigger', 1)
  await tap('x')
  await button('trigger', 0)
  assert.equal((await state()).open, false)
  assert.deepEqual((await state()).rig, room.rig)
  await tap('x')
  await p.evaluate(() => (device.controllers.left.position.y = 0.68))
  await xr.frames(22)
  console.log('down', await state())
  assert.equal((await state()).open, false)
  await tap('x')
  const fixed = await state()
  assert.equal(fixed.open, true)
  await p.evaluate(() => (device.position.x += 0.18))
  await xr.frames(6)
  assert.deepEqual((await state()).position, fixed.position)
  await p.evaluate(() => (device.position.x -= 0.18))
  await select('设置')
  await select('切换昼夜')
  await xr.frames(68)
  await tap('x')
  await snap('night')
  await p.evaluate(() => (device.controllers.left.connected = false))
  await xr.frames(8)
  assert.equal((await state()).open, false)
  assert.equal((await state()).tracked, false)
  assert.deepEqual(errors, [])
  writeFileSync(
    out + '/stereo.json',
    JSON.stringify(
      { source: 'Chrome + IWER metaQuest3, two simulated views', room, opened, fixed, errors },
      null,
      2,
    ) + '\n',
  )
  console.log('passed')
} finally {
  await browser?.close()
  await server.close()
}
