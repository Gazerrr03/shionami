// Observe the simulated camera in Chromium. No device, model or real microphone.
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright-core'
import { preview } from './server.mjs'
import { observe, wrist } from './watch.mjs'
import { emulate } from './xr.mjs'
const server = await preview({ secure: false, graphics: true })
let browser
try {
  browser = await chromium.launch({
    channel: 'chrome',
    args: [...server.args, '--deny-permission-prompts'],
  })
  const p = await browser.newPage({ viewport: { width: 1440, height: 720 } })
  const xr = await emulate(p)
  await observe(p)
  const watch = wrist(p,xr)
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  p.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text().slice(0, 170))
  })
  p.setDefaultTimeout(40000)
  for (const path of ['output/qa', 'output/playwright']) mkdirSync(path, { recursive: true })
  // Measure what is submitted to WebGL, without a production debug interface.
  await p.addInitScript(() => {
    const proto = WebGL2RenderingContext.prototype
    const find = proto.getUniformLocation
    const locations = new WeakMap()
    window.lastAmount = 0
    proto.getUniformLocation = function (program, k) {
      const loc = find.call(this, program, k)
      if (loc) locations.set(loc, k)
      return loc
    }
    for (const key of ['uniform1f', 'uniform3f', 'uniformMatrix4fv']) {
      const f = proto[key]
      proto[key] = function (loc, a, b, c) {
        const name = locations.get(loc)
        if (name === 'cameraPosition') window.simEye = [a, b, c]
        if (name === 'amount') window.lastAmount = a
        if (name === 'viewMatrix') window.simView = Array.from(b).slice(0, 12)
        return f.apply(this, arguments)
      }
    }
  })
  const axis = async (which, x = 0, y = 0) =>
    p.evaluate(([side, x, y]) => device.controllers[side].updateAxes('thumbstick', x, y), [which, x, y])
  const note = async () =>
    p.evaluate(() => ({
      eye: window.simEye,
      view: window.simView,
      amount: window.lastAmount,
      mode: localStorage.getItem('shionami.motion'),
    }))
  const snap = async (key) => p.screenshot({ path: 'output/playwright/xr-move-' + key + '.png' })
  const choose = async (i, held = false) => {
    await watch.tap('x')
    await watch.select('设置')
    await watch.select('移动方式')
    await watch.aim(['','定点聊天','只用瞬移','步行带暗角','自由步行'][i])
    if (i === 1) await snap('menu')
    if (held) await axis('left', 1)
    await watch.tap('trigger')
    if ((await watch.state()).open) await watch.tap('x')
    const state = await note()
    const expected = [null, 'still', 'blink', 'shade', 'free'][i]
    console.log('chosen', state.mode)
    assert.equal(state.mode, expected)
  }
  const enter = async () => {
    await p.goto(server.local)
    await p.waitForSelector('#vr:visible')
    await p.click('#settings')
    const pixels = p.getByRole('button',{name:'VR 全分辨率',exact:true})
    assert.equal(await pixels.getAttribute('aria-pressed'),'true')
    await pixels.click()
    assert.equal(await pixels.getAttribute('aria-pressed'),'false')
    await pixels.click()
    await p.click('#close')
    await p.click('#vr')
    await p.waitForFunction(() => window.framesRendered > 18)
    assert.equal(await p.evaluate(()=>renderer.xr.getFoveation()),0)
  }
  const diff = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]))
  const locked = async () => {
    const start = await note()
    assert.equal(start.mode, 'still')
    assert.ok(start.eye?.length === 3 && start.view?.length === 12)
    await axis('right', 1)
    await axis('left', -0.63, -0.65)
    await xr.press('squeeze')
    await xr.frames(7)
    await axis('right')
    await axis('left')
    await xr.frames(5)
    const end = await note()
    assert.equal(await p.innerText('#place'), '客厅')
    assert.ok(diff(end.eye, start.eye) < 0.0001, 'locked stick moved')
    assert.ok(diff(end.view, start.view) < 0.0001, 'locked stick turned')
    await p.evaluate(() => (device.position.x += 0.18))
    await xr.frames(6)
    const real = await note()
    const delta = diff(end.eye, real.eye)
    assert.ok(Math.abs(delta - 0.18) < 0.002, 'simulated head motion suppressed')
    await p.evaluate(() => (device.position.x -= 0.18))
    await xr.frames(7)
    return Math.round(delta * 1000)
  }
  await enter()
  await choose(1)
  await snap('locked')
  const tracked = await locked()
  await p.evaluate(() => session.end())
  await enter()
  await locked()
  await choose(2)
  const blink = await note()
  await axis('left', -0.9, -0.33)
  await xr.press('squeeze')
  await xr.frames(7)
  await axis('left')
  assert.equal(await p.innerText('#place'), '客厅')
  assert.ok(diff(blink.eye, (await note()).eye) < 0.0001)
  await choose(3, true)
  await xr.frames(8)
  assert.ok(diff(blink.eye, (await note()).eye) < 0.0001, 'a held stick started moving')
  await axis('left')
  await xr.frames(5)
  await axis('left', 1)
  await xr.frames(9)
  await snap('moving')
  const moved = await note()
  await axis('left')
  assert.ok(diff(blink.eye, moved.eye) > 0.07, 'could not move')
  assert.ok(moved.amount > 0.4 && moved.amount <= 0.83, 'edge shading missing')
  await p.waitForTimeout(1000)
  await snap('rest')
  const rest = await note()
  assert.ok(rest.amount < 0.03)
  await choose(4)
  await axis('right', 0.92)
  await xr.frames(6)
  const midway = await note()
  await xr.frames(7)
  const turned = await note()
  assert.ok(diff(rest.view,midway.view) > .025)
  assert.ok(diff(midway.view,turned.view) > .025, 'turn stopped while stick was held')
  await axis('right')
  await xr.frames(4)
  const stopped = await note()
  await xr.frames(4)
  assert.ok(diff(stopped.view,(await note()).view) < .0001, 'turn drift')
  // The grip is reserved for hand contact. Use the current places UI.
  await watch.tap('x')
  await watch.select('地点')
  await watch.select('阳台')
  await p.waitForFunction(() => document.querySelector('#place').textContent === '阳台')
  await p.evaluate(() => session.end())
  assert.deepEqual(errors, [])
  const result = {
    scope: 'IWER Quest 3 on Chromium. Only virtual inputs and view matrices.',
    lockedSticks: true,
    blockedGrip: true,
    trackedMm: tracked,
    persisted: true,
    heldOnSwitch: true,
    peakObserved: moved.amount,
    afterStop: rest.amount,
    continuousTurn: true,
    placeFromWatch: true,
  }
  writeFileSync('output/qa/xr-move.json', JSON.stringify(result, null, 2) + '\n')
  console.log(result)
} finally {
  await browser?.close()
  await server.close()
}
