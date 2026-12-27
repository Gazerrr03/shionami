// Run after building the town. The optional --live uses the selected model and
// a synthetic microphone. Both modes isolate the player's journal and profile.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { setTimeout as pause } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'
import { api } from '../../server/api.mjs'
import { byokConfigPath, resolveProvider } from '../../server/byok.mjs'
import { provider } from '../../server/model.mjs'
import { synthesize, wav } from '../../server/speech.mjs'
import { browse } from '../../studio/engine/cli.mjs'
import { workspace } from '../../studio/engine/files.mjs'
import { roomBridge } from '../../studio/kazemachi/room.mjs'

const live = process.argv.includes('--live')
const root = fileURLToPath(new URL('../../', import.meta.url))
const output = join(root, 'output/playwright/kazemachi')
mkdirSync(output, { recursive: true })
mkdirSync(join(root, '.work'), { recursive: true })
const dir = mkdtempSync(join(root, '.work/town-chat-'))
const statePath = join(dir, 'state.json')
const route = api({ statePath, config: live ? resolveProvider(provider(), byokConfigPath) : null })
const host = '127.0.0.1'
const events = []
const home = createServer((req, res) => {
  if (req.headers['x-mate'] !== '1') { res.writeHead(403); return res.end() }
  if (req.url === '/api/talk') {
    // Chromium may evict stream bodies after hundreds of MB of map resources.
    const write = res.write.bind(res)
    res.write = (data, ...rest) => {
      const record = JSON.parse(data)
      if (record.error) console.error('talk error', record.error)
      events.push(record)
      return write(data, ...rest)
    }
  }
  return route(req, res, req.url)
})
home.listen(0, host)
await once(home, 'listening')
const game = browse(workspace(root), { room: roomBridge(home.address().port) })
game.listen(0, host)
await once(game, 'listening')
const url = 'http://' + host + ':' + game.address().port
const call = async (path, data) => {
  const response = await fetch('http://' + host + ':' + home.address().port + '/api/' + path, {
    headers: { 'X-Mate': '1' }, method: data ? 'POST' : 'GET', body: JSON.stringify(data),
  })
  assert.ok(response.ok, 'home ' + path)
  return response
}
const state = async () => (await call('state')).json()
let browser
try {
  const args = ['--mute-audio', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream']
  if (live) {
    const { sampleRate, samples } = await synthesize('我们现在在哪里呀？')
    const buffer = new Float32Array(samples.length + 7 * sampleRate)
    buffer.set(samples, 1.5 * sampleRate)
    const filename = join(dir, 'mic.wav')
    writeFileSync(filename, wav({ sampleRate, samples: buffer }))
    args.push('--use-file-for-fake-audio-capture=' + filename + '%noloop')
  }
  browser = await chromium.launch({ channel: 'chrome', headless: true, args })
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  page.setDefaultTimeout(65000)
  const errors = [], inputs = [], voices = []
  await page.addInitScript(() => {
    const get = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices)
    navigator.mediaDevices.getUserMedia = async request => {
      const stream = await get(request)
      window.voiceTrack = stream.getAudioTracks()[0]
      return stream
    }
    const play = AudioBufferSourceNode.prototype.start
    window.played = 0
    AudioBufferSourceNode.prototype.start = function (...args) {
      if (!this.loop && this.buffer?.duration > .09) window.played += this.buffer.duration
      return play.apply(this, args)
    }
  })
  page.on('pageerror', e => { console.log('page error', e.message); errors.push(e.message) })
  page.on('console', msg => { if (msg.type() === 'error' && !msg.location().url.endsWith('/favicon.ico')) errors.push(msg.text().slice(0, 230)) })
  page.on('request', req => {
    if (req.url().endsWith('/api/talk')) {
      const input = req.postDataJSON()
      console.log('turn', input.text, input.town)
      inputs.push(input)
    }
  })
  page.on('response', async res => {
    if (!res.ok() && !res.url().endsWith('favicon.ico')) console.log(res.status(), res.url())
    if (res.url().endsWith('/api/say') && res.ok()) voices.push(res)
  })
  const shot = name => page.screenshot({ path: join(output, name + '.jpg'), quality: 90 })
  const input = page.locator('.talkInput')
  const canvas = page.locator('canvas.screen[data-partner]')
  const ready = async () => {
    await canvas.waitFor()
    await page.locator('.talkInput:enabled').waitFor({ timeout: 9000 })
  }
  const partner = () => canvas.evaluate(el => el.dataset.partner.split(',').map(Number))
  const idle = () => page.locator('.talkStop').waitFor({ state: 'hidden' })
  async function reply(text) {
    await page.keyboard.press('Enter')
    await input.fill(text)
    const start = events.length
    await input.press('Enter')
    const timeout = Date.now() + 38000
    while (!events.slice(start).some(item => item.turn || item.error) && Date.now() < timeout) await pause(60)
    const lines = events.slice(start)
    const answer = lines.find(row => row.turn)
    assert.ok(answer, JSON.stringify(lines.at(-1)))
    console.log('reply', answer.source, answer.turn.text, answer.agent?.tools?.map(t => t.name))
    await page.waitForFunction(() => {
      const badge = document.querySelector('.talkCaption:not([hidden]) b')
      return badge?.textContent && badge.textContent !== '我'
    }, undefined, { timeout: 28000 })
    return answer
  }
  await page.goto(url + '/?walk=1&companion=1&chat=1#worlds/kazemachi.json@engawa')
  await ready()
  if (!live && await page.locator('.talkAudio').isEnabled()) await page.locator('.talkAudio').click()
  // The published avatar stands just left of centre on the initial veranda.
  // Wait for its greeting to settle before touching its hair, not the wall.
  if (!live) {
    await page.waitForTimeout(4200)
    await shot('chat-before-touch')
    const rect = await canvas.boundingBox()
    await page.mouse.click(rect.x + rect.width * .44, rect.y + rect.height * .355)
    await page.waitForFunction(() => document.querySelector('.talkCaption span')?.textContent.includes('头发'),
      undefined, { timeout: 5000 })
    await shot('chat-touch')
    await idle()
  }
  const first = await reply('我们现在在哪里？')
  assert.match(first.turn.text, /临池缘侧/)
  assert.equal(first.turn.place, 'kazemachi')
  await shot('chat-engawa')
  await idle()
  await page.locator('.talkMemory').click()
  await page.locator('.talkStar').first().click()
  await page.locator('.talkQuote').waitFor()
  assert.equal((await state()).saved[0].id, first.turn.id)
  await shot('chat-keepsake')
  await page.locator('.talkMemory').click()
  await page.locator('.townView').selectOption('windroad')
  await page.waitForFunction(() => Number(document.querySelector('canvas[data-partner]')?.dataset.partner.split(',')[0]) < -550)
  await ready()
  if (!live && await page.locator('.talkAudio').isEnabled()) await page.locator('.talkAudio').click()
  await canvas.focus()
  await page.keyboard.press('t')
  const second = await reply('这里是哪儿呀？')
  assert.match(second.turn.text, /風鈴坂/)
  assert.notEqual(inputs[0].town.sky, inputs[1].town.sky)
  assert.ok(await canvas.evaluate(el => el === document.activeElement))
  const before = await partner()
  await page.keyboard.down('w')
  try {
    await page.waitForFunction(p => {
      const q = document.querySelector('canvas[data-partner]')?.dataset.partner.split(',').map(Number)
      return q && Math.hypot(p[0]-q[0], p[2]-q[2]) > 1.3
    }, before, { timeout: 18000 })
    await shot('chat-street')
  } finally { await page.keyboard.up('w') }
  await idle()
  await page.keyboard.press('q')
  await page.waitForFunction(() => document.querySelector('.talkCaption span')?.textContent.includes('在这里'))
  await shot('chat-wave')
  await idle()
  if (live) {
    assert.ok(voices.length >= 2)
    const spoken = await page.evaluate(() => window.played)
    assert.ok(spoken > 1, 'Web Audio scheduled the voice buffers')
    console.log('audio seconds', spoken)
    await canvas.focus()
    await page.keyboard.press('b')
    const heard = page.waitForRequest(r => r.url().endsWith('/api/talk'), { timeout: 30000 })
    await page.keyboard.down('w')
    try {
      const voice = (await heard).postDataJSON()
      assert.ok(voice.voice)
      assert.match(voice.text, /我们|现在|哪里/)
      console.log('speech', voice.text, 'walking', voice.town.walking)
    } finally { await page.keyboard.up('w') }
    await idle()
    await page.locator('.talkMic[aria-pressed=true]').click()
    await page.locator('.talkMic[aria-pressed=false]').waitFor()
    assert.equal(await page.evaluate(() => window.voiceTrack.readyState), 'ended')
    await page.locator('.townView').selectOption('fish')
    await page.waitForTimeout(1200)
    await ready()
    await canvas.focus()
    const ai = await reply('结合现在的位置和天色，你最想带我去尝尝什么？')
    assert.equal(ai.source, 'model')
    assert.ok(!ai.agent.fallback)
    assert.doesNotMatch(ai.turn.text, /现在在[風风][鈴铃]坂/)
    await shot('chat-market')
    await idle()
    await page.locator('.talkMemory').click()
    await page.locator('.talkQuote').first().click()
    const remembered = await reply('跟我刚才问你时的地方比，这里有什么不同？')
    assert.equal(inputs.at(-1).reference, first.turn.id)
    assert.equal(remembered.source, 'model')
    await idle()
    await canvas.focus()
    const gesture = await reply('请用右手向我挥挥手。')
    assert.ok(gesture.agent?.tools.some(t => t.name === 'compose_motion' && t.ok))
    assert.ok(events.some(t => t.motion?.some(s => s.part === 'right')))
    await shot('chat-gesture')
    await idle()
  }
  await call('star', { id: first.turn.id, value: false })
  await page.locator('.talkMemory').click()
  await page.locator('.talkQuote').waitFor({ state: 'detached' })
  if (live) {
    await page.locator('.talkMic').click()
    await page.locator('.talkMic[aria-pressed=true]').waitFor()
  }
  await page.locator('.townPartner').click()
  await page.locator('.townChat').waitFor({ state: 'detached' })
  if (live) assert.equal(await page.evaluate(() => window.voiceTrack.readyState), 'ended')
  assert.deepEqual(errors, [])
  console.log('Town + home OK', { turns: inputs.length, speech: voices.length })
} finally {
  await browser?.close()
  for (const server of [game, home]) { server.close(); server.closeAllConnections() }
}
