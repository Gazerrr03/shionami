// Delay an actual voice clip beyond the old expiry. Neither silence nor
// losing a request may be interpreted as consent to move the camera.
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { setTimeout as delay } from 'node:timers/promises'
import { chromium } from 'playwright-core'
import { preview } from './server.mjs'

const server = await preview({ secure: false, graphics: true })
const report = { holdMs: 25300, events: [], errors: [] }
let browser
try {
  browser = await chromium.launch({
    channel: 'chrome',
    args: [...server.args, '--deny-permission-prompts', '--autoplay-policy=no-user-gesture-required'],
  })
  const p = await browser.newPage({ viewport: { width: 912, height: 580 } })
  p.setDefaultTimeout(45000)
  p.on('pageerror', (e) => report.errors.push(e.message))
  p.on('request', (r) => {
    if (r.url().endsWith('/api/event')) report.events.push(r.postDataJSON().name)
  })
  const proposal = p.locator('#proposal')
  await p.route('**/api/say', async (route) => {
    if (!route.request().postDataJSON().text.includes('一直走到海边')) return route.continue()
    const start = Date.now()
    const response = await route.fetch({ timeout: 60000 })
    report.voiceMs = Date.now() - start
    assert.equal(response.status(), 200)
    await delay(report.holdMs)
    report.beforeSound = await proposal.isVisible()
    await route.fulfill({ response })
  })
  await p.goto(server.local)
  await p.waitForSelector('#hud:visible')
  await p.dblclick('#speaker')
  await p.fill('#message', '你能陪我散散步吗？')
  await p.press('#message', 'Enter')
  await proposal.waitFor()
  // Cold voice synthesis and our intentional delay consume separate budgets.
  await p.waitForFunction(() => document.querySelector('#words').textContent.includes('一直走到海边'),
    null, { timeout: 60000 + report.holdMs })
  await p.waitForSelector('#stop', { state: 'hidden' })
  assert.equal(report.beforeSound, true)
  assert.equal(await proposal.innerText(), '从客厅走到海边')
  const completed = Date.now()
  await proposal.waitFor({ state: 'hidden' })
  report.availableAfterSpeechMs = Date.now() - completed
  assert.ok(report.availableAfterSpeechMs > 22000 && report.availableAfterSpeechMs < 31000)
  assert.equal(await p.innerText('#place'), '客厅')
  assert.deepEqual(report.events, [])
  assert.deepEqual(report.errors, [])
  mkdirSync('output/qa', { recursive: true })
  writeFileSync('output/qa/invite.json', JSON.stringify(report, null, 2))
  console.log(report)
} finally {
  await browser?.close()
  await server.close()
}
