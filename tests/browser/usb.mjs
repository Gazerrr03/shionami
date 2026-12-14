// Real Chromium, HTTP loopback and the production pairing flow. A cable, ADB
// and headset are deliberately outside this test's scope.
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { preview } from './server.mjs'
import { resolve } from 'node:path'
import { wav, hasSpeech } from '../../server/speech.mjs'
import { mkdirSync, writeFileSync } from 'node:fs'

const server = await preview({ secure: false, graphics: true })
// Put one permission decision on hold. The visitor cancels, asks again,
// and has a working microphone by the time the older prompt completes.
async function latePermission(page, denied) {
  await page.evaluate((denied) => {
    const devices = navigator.mediaDevices
    const capture = devices.getUserMedia
    window.late = undefined
    devices.getUserMedia = async (options) => {
      devices.getUserMedia = capture
      const stream = denied ? null : await capture(options)
      window.older = stream
      await new Promise((done) => (window.late = done))
      if (denied) throw new DOMException('Cancelled test prompt', 'NotAllowedError')
      return stream
    }
  }, denied)
  await page.click('#mic')
  await page.waitForFunction(() => typeof window.late === 'function')
  await page.click('#mic')
  await page.click('#mic')
  await page.waitForSelector('#mic.live')
  const result = await page.evaluate(async () => {
    const live = window.testStream
    window.late()
    await new Promise((done) => requestAnimationFrame(done))
    return {
      older: !!window.older?.active,
      active: live.active,
      displayed: document.querySelector('#mic').getAttribute('aria-pressed'),
    }
  })
  assert.deepEqual(result, { older: false, active: true, displayed: 'true' })
  await page.click('#mic')
  assert.equal(await page.evaluate(() => window.testStream.active), false)
}
const change = async (mode) =>
  (
    await fetch(server.local + '/api/devices', {
      method: 'POST',
      headers: { 'X-Mate': '1', 'X-Link': mode },
    })
  ).json()
let browser
try {
  const link = await change('usb')
  assert.equal(link.usb, true)
  assert.match(link.address, /^http:\/\/localhost:\d+$/)
  const endpoint = link.address + '/api/state'
  const headers = { 'X-Mate': '1' }
  assert.equal((await fetch(endpoint, { headers })).status, 401)
  const silence = resolve('.work/quiet-test.wav')
  writeFileSync(silence, wav({ samples: new Float32Array(16000 * 7), sampleRate: 16000 }))
  const args = [
    ...server.args,
    '--use-fake-device-for-media-stream',
    '--use-fake-ui-for-media-stream',
    '--use-file-for-fake-audio-capture=' + silence,
  ]
  browser = await chromium.launch({ headless: true, channel: 'chrome', args })
  const page = await browser.newPage({ viewport: { width: 1024, height: 660 } })
  page.setDefaultTimeout(44000)
  await page.addInitScript(() => {
    const open = window.AudioContext
    window.AudioContext = class extends open {
      constructor(...args) {
        super(...args)
        window.testAudio = this
      }
    }
    const frame = requestAnimationFrame.bind(window)
    window.pageFrames = 0
    window.requestAnimationFrame = (fn) =>
      frame((ms) => {
        window.pageFrames++
        fn(ms)
      })
    const devices = navigator.mediaDevices
    const capture = devices.getUserMedia.bind(devices)
    devices.getUserMedia = async (request) => (window.testStream = await capture(request))
  })
  await page.goto(link.address)
  await page.fill('#pin', link.code)
  await page.keyboard.press('Enter')
  await page.waitForSelector('#hud:visible')
  const check = await page.evaluate(async () => {
    const get = (path) => fetch('/api/' + path, { headers: { 'X-Mate': '1' } })
    const state = await (await get('state')).json()
    return {
      paired: state.paired,
      secureContext: isSecureContext,
      controllerStatus: (await get('devices')).status,
      microphone: typeof navigator.mediaDevices?.getUserMedia === 'function',
      cookieReadable: document.cookie.includes('mate='),
    }
  })
  assert.deepEqual(check, {
    paired: true,
    secureContext: true,
    controllerStatus: 403,
    microphone: true,
    cookieReadable: false,
  })
  await page.click('#settings')
  assert.equal(await page.getByText('连接手机或 Quest', { exact: true }).count(), 0)
  assert.match(await page.innerText('#content'), /可申请麦克风权限/)
  await page.click('#close')
  await page.click('#journal')
  const r = await server.call('talk', { text: '请记住，以后叫我潮声。' })
  const id = JSON.parse((await r.text()).trim().split('\n').at(-1)).turn.id
  await server.call('star', { id, value: true })
  await page.waitForSelector('.entry.saved')
  assert.equal(await page.locator('.entry').count(), 1)
  assert.match(await page.innerText('.entry'), /潮声/)
  const otherTurn = await server.call('talk', { text: '请记住，最近我喜欢骑车去海边。' })
  const second = JSON.parse((await otherTurn.text()).trim().split('\n').at(-1)).turn.id
  await server.call('star', { id: second, value: true })
  await server.call('moment', { action: 'pick' })
  await page.locator('.entry.saved').nth(1).waitFor()
  for (const [path, body] of [
    ['forget', { id, confirm: true }],
    ['remove', { confirm: true }],
    ['remove', { id }],
    ['remove', { id: '', confirm: true }],
  ])
    assert.equal((await server.call(path, body)).status, 400)
  const entry = page.locator('.entry').filter({ hasText: '潮声' })
  const remove = entry.getByLabel('删除这一轮')
  await remove.click()
  await page.getByRole('button', { name: '保留', exact: true }).click()
  assert.equal(await page.locator('.entry.saved').count(), 2)
  await remove.click()
  await page.getByRole('button', { name: '确认删除', exact: true }).click()
  await page.locator('.entry.saved').waitFor()
  const state = await (await server.call('state')).json()
  for (const turns of [state.recent, state.saved])
    assert.deepEqual(
      turns.map((t) => t.id),
      [second],
    )
  assert.equal(state.greetingName, undefined)
  assert.equal(state.story, 'bag')
  assert.doesNotMatch(await page.innerText('#content'), /潮声/)
  assert.equal((await server.call('remove', { id, confirm: true })).status, 404)
  // Clear from the other device while the remaining quote is on screen.
  await page.getByLabel('删除这一轮').click()
  await page.getByRole('button', { name: '确认删除', exact: true }).waitFor()
  await server.call('forget', { confirm: true })
  await page.getByText('还没有对话', { exact: false }).waitFor()
  assert.ok(
    !(await page
      .locator('body')
      .textContent()
      .then((text) => /潮声|骑车去海边/.test(text))),
  )
  check.removeOne = true
  check.synchronized = true
  await page.click('#close')
  if (hasSpeech) {
    await latePermission(page, false)
    await latePermission(page, true)
    check.latePermissions = true
    await page.click('#settings')
    await page.getByRole('button', { name: '切换到视频通话' }).click()
    await page.click('#mic')
    await page.waitForSelector('#mic.live')
    await page.click('#hang')
    await page.waitForSelector('#lobby:visible')
    assert.equal(await page.evaluate(() => window.testStream.active), false)
    const paused = await page.evaluate(async () => {
      // Use wall time here. A stopped game no longer schedules animation callbacks.
      const later = () => new Promise((done) => setTimeout(done, 240))
      await later()
      const before = window.pageFrames
      await later()
      return { state: window.testAudio.state, frames: window.pageFrames - before }
    })
    assert.deepEqual(paused, { state: 'suspended', frames: 0 })
    await page.click('#again')
    await page.waitForFunction(() => window.testAudio.state === 'running')
    await page.waitForSelector('#stop', { state: 'hidden' })
    assert.equal(await page.getAttribute('#mic', 'aria-pressed'), 'false')
    check.hangup = paused
    await page.click('#mic')
    await page.waitForFunction(() => document.querySelector('#mic').classList.contains('live'))
    assert.ok(await page.evaluate(() => window.testStream.active))
    await page.click('#moments')
    await page.getByRole('button', { name: '关麦等流星' }).click()
    await page.waitForFunction(() => document.querySelector('#place').textContent === '海边')
    await page.locator('#stop').waitFor({ state: 'hidden' })
    assert.equal(await page.evaluate(() => window.testStream.active), false)
    assert.equal(await page.getAttribute('#mic', 'aria-pressed'), 'false')
    check.stargazingStopsCapture = true
    await page.click('#mic')
    await page.waitForFunction(() => document.querySelector('#mic').classList.contains('live'))
    assert.ok(await page.evaluate(() => window.testStream.active))
  }
  await change('close')
  await page.waitForSelector('#lobby:visible')
  assert.equal(await page.isVisible('#hud'), false)
  assert.match(await page.innerText('#loading'), /麦克风已关闭/)
  if (hasSpeech) {
    assert.equal(await page.evaluate(() => window.testStream.active), false)
    check.fakeMicrophoneRevoked = true
  }
  await page.close()
  await assert.rejects(fetch(endpoint, { headers }))
  const other = await change('usb')
  assert.notEqual(other.code, link.code)
  assert.equal((await fetch(endpoint, { headers })).status, 401)
  await change('close')
  mkdirSync('output/qa', { recursive: true })
  writeFileSync(
    'output/qa/usb-loopback.json',
    JSON.stringify({ ...check, hardware: false }, null, 2) + '\n',
  )
  console.log('Paired loopback test passed', check)
} finally {
  await browser?.close()
  await server.close()
}
