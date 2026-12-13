// Measure the real rig during an emulated XR session. Instrument the
// development module from one disposable page, without production hooks.
import { chromium } from 'playwright-core'
import { preview } from './server.mjs'
import { emulate } from './xr.mjs'
import { mkdirSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'

const home = await preview({ secure: false, graphics: true, dev: true })
const errors = [],
  sent = []
const output = 'output/playwright/'
let browser
try {
  mkdirSync(output, { recursive: true })
  mkdirSync('output/qa', { recursive: true })
  browser = await chromium.launch({ channel: 'chrome', headless: true, args: home.args })
  const p = await browser.newPage({ viewport: { width: 1456, height: 738 } })
  p.setDefaultTimeout(45000)
  p.on('pageerror', (e) => errors.push(e.message))
  p.on('request', (r) => {
    if (r.method() === 'POST') sent.push(new URL(r.url()).pathname)
  })
  await emulate(p)
  await p.goto(home.local)
  await p.waitForSelector('#vr:visible')
  await p.evaluate(async () => {
    const { Body } = await import('/src/game/body.ts')
    const update = Body.prototype.update
    window.trace = []
    window.elapsed = 0
    Body.prototype.update = function (dt, eyes, still, roll) {
      update.apply(this, arguments)
      elapsed += dt
      trace.push({ t: elapsed, roll, angle: this.root.getObjectByName('Head').rotation.z })
    }
  })
  await p.click('#vr')
  await p.waitForFunction(() => elapsed > 3.2 && framesRendered > 30)
  const capture = async (name) => p.screenshot({ path: output + name + '.png' })
  const pose = async (angle, yaw, hold) => {
    await p.evaluate(
      ([z, y]) => {
        window.trace = []
        window.elapsed = 0
        const { sin, cos } = Math
        device.quaternion.set(sin(y) * sin(z), sin(y) * cos(z), cos(y) * sin(z), cos(y) * cos(z))
      },
      [angle / 2, yaw / 2],
    )
    await p.waitForFunction((duration) => elapsed >= duration, hold)
    return p.evaluate(() => trace)
  }
  const initial = await p.textContent('#words')
  const off = await pose(0.3, 0.64, 0.85)
  assert.ok(off.every((f) => f.roll === undefined && Math.abs(f.angle) < 0.05))
  await pose(0, 0, 0.61)
  await capture('xr-upright')
  const report = { hardware: false, runtime: 'IWER', turnedAway: off.length, sides: [] }
  for (const sign of [-1, 1]) {
    const trace = await pose(sign * 0.313, 0, 0.94)
    assert.ok(trace.every((f) => Math.abs(f.roll - sign * 0.313) < 0.005))
    const response = trace.find((f) => f.angle * sign > 0.055)
    assert.ok(response && response.t > 0.24 && response.t < 0.69)
    assert.ok(sign * trace.at(-1).angle > 0.084)
    await capture(sign === 1 ? 'xr-tilt-left' : 'xr-tilt-right')
    const rest = await pose(sign * 0.313, 0, 2.68)
    assert.ok(Math.abs(rest.at(-1).angle) < 0.044)
    report.sides.push({
      headset: sign * 0.313,
      reply: trace.at(-1).angle,
      secondsToVisible: response.t,
      held: rest.at(-1).angle,
    })
    await pose(0, 0, 0.82)
  }
  assert.equal(await p.textContent('#words'), initial)
  assert.deepEqual(sent, [])
  assert.deepEqual(errors, [])
  await p.evaluate(() => session.end())
  writeFileSync('output/qa/tilt.json', JSON.stringify({ ...report, posts: sent }, null, 2))
  console.log(report)
} finally {
  await browser?.close()
  await home.close()
}
