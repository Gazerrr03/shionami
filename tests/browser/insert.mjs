// Use the same phone and physical props throughout. The camera must never
// change a room, start audio input, or tap the hidden partner through a cut.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { mkdirSync } from 'node:fs'
import { preview } from './server.mjs'
const server = await preview({ secure: false, graphics: true })
const light = process.argv.includes('--light')
let browser
try {
  const errors = [],
    events = []
  const portrait = { width: 390, height: 844 }
  mkdirSync('output/playwright', { recursive: true })
  browser = await chromium.launch({
    channel: 'chrome',
    headless: true,
    args: [...server.args, '--deny-permission-prompts'],
  })
  const p = await browser.newPage({ viewport: portrait, hasTouch: true, isMobile: true })
  if (light) await p.addInitScript(() => localStorage.setItem('shionami.light', '1'))
  p.on('pageerror', (e) => errors.push(e.message))
  p.on('request', (r) => {
    if (/\/api\/(event|hear|moment)$/.test(r.url())) events.push(r.url())
  })
  p.setDefaultTimeout(14000)
  const snap = (name) =>
    p.screenshot({ path: 'output/playwright/call-' + (light ? 'light-' : '') + name + '.png' })
  const choose = async (button, name) => {
    await p.click(button)
    await p.getByRole('button', { name, exact: true }).click()
  }
  const peek = p.locator('#peek')
  await p.goto(server.local)
  await p.waitForSelector('#hud:visible')
  await p.click('#speaker')
  for (const [id, location, object] of [
    ['guitar', null, '吉他'],
    ['record', null, '唱片机'],
    ['cup', '坐下来喝杯茶', '茶杯'],
    ['plush', '卧室', '饭团'],
    ['bell', '阳台', '风铃'],
    ['bike', '庭院', '车篮'],
  ]) {
    if (location) {
      await choose(id === 'cup' ? '#moments' : '#where', location)
      if (id === 'cup')
        await p.waitForFunction(() => document.querySelector('#words').textContent.includes('烫'))
      else
        await p.waitForFunction(
          (place) => document.querySelector('#place').textContent === place,
          location,
        )
      await p.waitForTimeout(530)
      assert.ok(await peek.isHidden())
    }
    const here = await p.innerText('#place')
    await choose('#moments', '换你说一会儿')
    await peek.waitFor({ state: 'visible' })
    assert.equal(await peek.innerText(), '看看' + object)
    if (id === 'plush') await snap('invitation')
    await peek.tap()
    await p.waitForTimeout(525)
    assert.equal(await peek.getAttribute('aria-pressed'), 'true')
    assert.equal(await peek.innerText(), '回到mate身边')
    await snap(id)
    await p.setViewportSize({ width: 844, height: 390 })
    await p.waitForTimeout(260)
    await snap(id + '-wide')
    await p.setViewportSize(portrait)
    await p.waitForTimeout(340)
    if (id === 'plush') {
      await p.click('#day')
      await p.waitForTimeout(1100)
      await snap('plush-night')
      await p.click('#day')
    }
    if (id === 'bell') await peek.tap()
    else await p.touchscreen.tap(194, 227)
    assert.equal(await peek.getAttribute('aria-pressed'), 'false')
    assert.equal(await peek.innerText(), '看看' + object)
    assert.equal(await p.innerText('#place'), here)
    console.log(id, here, object)
    if (id === 'record') await peek.tap() // Changing the room should clear the shot.
  }
  const state = await (await server.call('state')).json()
  assert.equal(state.recent.length, 6)
  assert.ok(state.recent.every((t) => t.user === '换你说一会儿'))
  assert.equal(state.story, 'beach')
  assert.deepEqual(
    events.map((url) => url.slice(-5)),
    ['event'],
  ) // sitting down once
  await peek.tap()
  // Stay on the close-up beyond the usual pointing timeout, then interrupt
  // with a question before moving back to the portrait.
  await p.evaluate(() => {
    const now = performance.now.bind(performance)
    performance.now = () => now() + 31000
  })
  await p.click('#type')
  const post = p.waitForRequest((r) => r.url().endsWith('/api/talk'))
  await p.fill('#message', '这个是什么呀？')
  await p.press('#message', 'Enter')
  assert.equal((await post).postDataJSON().subject, 'bike')
  await p.waitForFunction(() => document.querySelector('#words').textContent.includes('自行车'))
  assert.ok(await peek.isHidden())
  await snap('bike-answer')
  assert.deepEqual(errors, [])
} finally {
  await browser?.close()
  await server.close()
}
