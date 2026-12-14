// One disposable household. Two separately paired browsers, IWER input,
// local inference and the same synthetic caller as the portrait recording.
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { preview } from './server.mjs'
import { emulate } from './xr.mjs'

const home = await preview()
let browser
const result = { headset: 'IWER', microphone: 'synthetic', hardware: false }
const errors = []
const state = async () => (await home.call('state')).json()
const phone = () =>
  browser.newPage({ isMobile: true, hasTouch: true, viewport: { width: 390, height: 844 } })
const pair = async (page) => {
  page.on('pageerror', (error) => errors.push(error.message))
  page.setDefaultTimeout(55000)
  await page.goto(home.remote)
  await page.fill('#pin', home.code)
  await page.click('#pair button')
  await page.waitForSelector('#hud:visible')
}
const snap = (page, name) =>
  page.screenshot({ path: 'output/playwright/' + name + '.png', animations: 'disabled' })

try {
  mkdirSync('output/qa', { recursive: true })
  mkdirSync('output/playwright', { recursive: true })
  const { model, speech } = await state()
  assert.match(model, /本地/)
  assert.ok(speech)
  result.model = model
  browser = await chromium.launch({
    channel: 'chrome',
    headless: true,
    args: [
      ...home.args,
      '--autoplay-policy=no-user-gesture-required',
      '--use-fake-device-for-media-stream',
      '--use-fake-ui-for-media-stream',
      '--use-file-for-fake-audio-capture=' + resolve('tests/audio/arrival.wav') + '%noloop',
    ],
  })
  const first = await phone()
  await pair(first)
  await first.click('#type')
  await first.fill('#message', '请记住，以后叫我小树。')
  await first.press('#message', 'Enter')
  await first.waitForSelector('#offer:visible')
  assert.equal((await state()).saved.length, 0)
  await first.click('#accept')
  await first.waitForFunction(() => document.querySelector('#words').textContent.includes('留在收藏'))
  assert.equal((await state()).greetingName, '小树')
  await first.click('#hang')
  await first.close()
  console.log('Phone approved one nickname')

  const p = await browser.newPage({ viewport: { width: 1456, height: 728 } })
  const xr = await emulate(p)
  await p.addInitScript(() => {
    localStorage.setItem('shionami.light', '1')
    const devices = navigator.mediaDevices
    const open = devices.getUserMedia.bind(devices)
    devices.getUserMedia = async (request) => (window.stream = await open(request))
    window.replies = 0
    const play = AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start = function (...args) {
      if (!this.loop && this.buffer?.numberOfChannels === 1 && this.buffer.duration > 0.25)
        window.replies++
      return play.apply(this, args)
    }
  })
  const sent = []
  p.on('request', (r) => {
    if (r.url().endsWith('/api/talk')) sent.push(r.postDataJSON())
  })
  await pair(p)
  assert.match(await p.textContent('#words'), /小树/)
  result.greeted = true
  await p.click('#vr')
  await p.waitForFunction(() => window.framesRendered > 12)
  await xr.aim(2)
  await xr.trigger()
  // A saved memory adds a postcard to the action row.
  await xr.aim(2, 8)
  await xr.trigger()
  assert.equal(await p.innerText('#proposal'), '轮到mate说')
  await xr.press('a-button')
  await p.waitForSelector('#mic.live')
  assert.ok(await p.evaluate(() => window.stream.active))
  await p.waitForFunction(() => document.querySelector('#words').textContent.includes('加班'))
  assert.equal(sent.length, 0)
  await snap(p, 'xr-listener')
  await p.waitForFunction(() => document.querySelector('#words').textContent.includes('安静'))
  assert.equal(sent.length, 0)
  await p.waitForFunction(() => window.replies > 0)
  await xr.frames(5)
  await snap(p, 'xr-reply')
  await p.waitForSelector('#stop', { state: 'hidden' })
  assert.equal(sent.length, 1)
  assert.ok(sent[0].held && sent[0].voice)
  assert.match(sent[0].text, /加班.*\n.*安静/)
  const { recent, saved } = await state()
  assert.equal(recent.length, 2)
  assert.equal(saved.length, 1)
  assert.equal(recent.at(-1).user, sent[0].text)
  result.combined = sent[0].text
  result.reply = recent.at(-1).text
  result.played = true
  console.log('XR received two parts and played a response')

  await p.evaluate(() => device.updateVisibilityState('visible-blurred'))
  await p.waitForFunction(() => session.visibilityState === 'visible-blurred' && !window.stream.active)
  await p.evaluate(() => device.updateVisibilityState('visible'))
  await p.waitForFunction(() => session.visibilityState === 'visible')
  await xr.frames(7)
  assert.equal(await p.getAttribute('#mic', 'aria-pressed'), 'false')
  result.systemOverlayClosedMic = true
  await xr.press('a-button')
  await p.waitForSelector('#mic.live')
  await p.evaluate(() => session.end())
  await p.waitForFunction(() => !window.stream.active)
  assert.equal(await p.getAttribute('#mic', 'aria-pressed'), 'false')
  result.leavingXRClosedMic = true
  await p.close()

  const last = await phone()
  await pair(last)
  await last.click('#journal')
  const entry = last.locator('.entry').first()
  await entry.waitFor()
  assert.match(await entry.innerText(), /加班/)
  assert.ok((await entry.innerText()).includes(result.reply))
  assert.equal(await last.locator('.entry.saved').count(), 1)
  assert.equal(await last.getAttribute('#mic', 'aria-pressed'), 'false')
  await snap(last, 'phone-return')
  result.returned = true
  assert.deepEqual(errors, [])
  writeFileSync('output/qa/handoff.json', JSON.stringify(result, null, 2) + '\n')
  console.log(result)
} finally {
  await browser?.close()
  await home.close()
}
