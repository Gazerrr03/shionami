// Check one narrated exchange with the model disabled. All notes, vocals
// and animation cues come from the game. No microphone permission needed.
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { preview } from './server.mjs'
import { emulate } from './xr.mjs'

const home = await preview({ secure: false, graphics: true })
let browser
const errors = []
const state = async () => await (await home.call('state')).json()
try {
  mkdirSync('output/playwright', { recursive: true })
  mkdirSync('output/qa', { recursive: true })
  assert.ok((await state()).speech)
  browser = await chromium.launch({
    channel: 'chrome',
    headless: true,
    args: [...home.args, '--autoplay-policy=no-user-gesture-required'],
  })
  const p = await browser.newPage({ viewport: { width: 1280, height: 758 } })
  p.on('pageerror', (e) => errors.push(e.message))
  p.setDefaultTimeout(45000)
  await p.addInitScript(() => {
    window.heard = { notes: [], voices: [], bells: [] }
    const play = AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start = function (at, ...rest) {
      if (!this.loop && this.buffer?.numberOfChannels === 1) {
        const target = Math.abs(this.buffer.duration - 2.61) < 0.0001 && at ? heard.notes : heard.voices
        target.push(at || this.context.currentTime)
      }
      return play.call(this, at, ...rest)
    }
    const bell = OscillatorNode.prototype.start
    OscillatorNode.prototype.start = function (t) {
      if (Math.abs(this.frequency.value - 1318.51) < 0.1) heard.bells.push(t)
      return bell.call(this, t)
    }
  })
  const mount = async () => {
    await p.goto(home.local)
    await p.waitForSelector('#hud:visible')
    await p.waitForTimeout(2570)
  }
  const say = async (text) => {
    await p.fill('#message', text)
    await p.press('#message', 'Enter')
    await p.waitForSelector('#stop:visible')
  }
  await mount()
  await say('今天我不太想说话，换你说一会儿吧。')
  await p.waitForFunction(() => heard.voices.length === 1)
  await p.waitForTimeout(858)
  await p.screenshot({ path: 'output/playwright/story-look.png' })
  await p.waitForFunction(() => heard.notes.length > 0)
  await p.waitForFunction(() => heard.bells.length === 1)
  await p.waitForFunction(() => heard.voices.length === 2)
  await p.screenshot({ path: 'output/playwright/story-bell.png' })
  await p.waitForSelector('#stop', { state: 'hidden' })
  const heard = await p.evaluate(() => window.heard)
  assert.equal(heard.notes.length, 15)
  const gap = heard.bells[0] - heard.notes[0]
  console.log('last beat', gap, heard)
  assert.ok(Math.abs(gap - 15 * 0.228) < 0.1)
  assert.ok(heard.voices[1] > heard.bells[0])
  const first = await state()
  assert.equal(first.recent.length, 1)
  assert.equal(first.saved.length, 0)
  assert.match(first.recent[0].text, /吉他.*风铃/)
  await say('还有吗？')
  await p.waitForFunction(() => document.querySelector('#words').textContent.includes('风停以前'))
  await p.press('body', 'Escape')
  await p.waitForSelector('#stop', { state: 'hidden' })
  await home.call('forget', { confirm: true })
  await mount()
  await say('mate，你今天过得怎么样？')
  await p.waitForFunction(() => heard.notes.length > 0)
  await p.waitForTimeout(575)
  await p.press('body', 'Escape')
  await p.waitForSelector('#stop', { state: 'hidden' })
  await p.waitForTimeout(3500)
  const cut = await p.evaluate(() => window.heard)
  assert.equal(cut.bells.length, 0)
  assert.equal(cut.voices.length, 1)
  await p.close()
  // No keyboard, no microphone, no language model. Both screens should send
  // exactly the prompt the player chose and keep the input device closed.
  const shortcuts = {}
  for (const mode of ['phone', 'xr']) {
    await home.call('forget', { confirm: true })
    const phone = mode === 'phone'
    const page = await browser.newPage(
      phone
        ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }
        : { viewport: { width: 1512, height: 754 } },
    )
    page.on('pageerror', (e) => errors.push(e.message))
    const xr = phone ? null : await emulate(page)
    await page.addInitScript(() => {
      window.micRequests = 0
      navigator.mediaDevices.getUserMedia = async () => {
        window.micRequests++
        throw Error('no permission')
      }
    })
    const requests = []
    page.on('request', (r) => {
      if (r.url().endsWith('/api/talk')) requests.push(r.postDataJSON().text)
    })
    await page.goto(home.local)
    await page.waitForSelector('#hud:visible')
    if (xr) {
      await page.click('#vr')
      await page.waitForFunction(() => window.framesRendered > 26)
      await xr.aim(3)
      await page.screenshot({ path: 'output/playwright/xr-story-menu.png' })
      await xr.trigger()
    } else {
      await page.click('#where')
      await page.getByRole('button', { name: '卧室', exact: true }).click()
      await page.waitForFunction(() => document.querySelector('#place').textContent === '卧室')
      await page.click('#moments')
      await page.getByRole('button', { name: '换你说一会儿' }).click()
    }
    await page.waitForFunction(
      (word) => document.querySelector('#words').textContent.includes(word),
      phone ? '饭团' : '风铃刚好',
    )
    await page.waitForTimeout(494)
    await page.screenshot({ path: 'output/playwright/' + mode + '-story.png' })
    assert.equal(await page.evaluate(() => micRequests), 0)
    assert.deepEqual(requests, ['换你说一会儿'])
    const { recent } = await state()
    assert.equal(recent.length, 1)
    assert.equal(recent[0].user, requests[0])
    shortcuts[mode] = { request: requests[0], text: recent[0].text, micRequests: 0 }
    if (xr) await page.evaluate(() => session.end())
    await page.close()
  }
  assert.deepEqual(errors, [])
  writeFileSync(
    'output/qa/duet.json',
    JSON.stringify(
      {
        source: 'script',
        model: null,
        spokenParts: heard.voices.length,
        strings: heard.notes.length,
        bellSecondsAfterFirstString: +gap.toFixed(4),
        target: 3.42,
        turns: first.recent.length,
        saved: first.saved.length,
        followedByRecord: true,
        shortcuts,
        afterInterruption: { bells: cut.bells.length, additionalLines: cut.voices.length - 1 },
      },
      null,
      2,
    ),
  )
} finally {
  await browser?.close()
  await home.close()
}
