// Test the actual settings and audio player without starting a second language
// model, opening a microphone or touching the player's save. The reply text is
// fixed so that neither input language nor a random model response can mask a
// routing bug. By default /api/say uses the installed local voices.
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { parseEnv } from 'node:util'
import { chromium } from 'playwright-core'
import { preview } from './server.mjs'
import { measureCall } from './timing.mjs'
import { emulate } from './xr.mjs'

const fixtures = process.argv.includes('--fixtures')
// Only forward the voice locations to the isolated test server.
if (!fixtures && existsSync('.env')) {
  const local = parseEnv(readFileSync('.env', 'utf8'))
  for (const key of ['SHIONAMI_VOICE_DIR', 'HF_HOME', 'HF_HUB_CACHE']) {
    if (local[key]) process.env[key] ??= local[key]
  }
}
const home = await preview({ secure: false, graphics: true })
let browser
try {
  const state = await (await home.call('state')).json()
  if (!fixtures) assert.ok(state.japaneseVoice && state.chineseVoice, 'Install the Chinese and Japanese voices first')
  assert.equal((await home.call('say', { text: '你好', language: '../' })).status, 400)
  browser = await chromium.launch({
    channel: 'chrome',
    headless: true,
    args: [...home.args, '--autoplay-policy=no-user-gesture-required'],
  })
  const page = await browser.newPage({ viewport: { width: 1200, height: 730 } })
  page.setDefaultTimeout(90000)
  const errors = []
  page.on('pageerror', (err) => errors.push(err.message))
  await page.addInitScript(measureCall)
  await page.addInitScript(() => {
    const start = AudioBufferSourceNode.prototype.start
    window.clips = []
    AudioBufferSourceNode.prototype.start = function (...args) {
      start.apply(this, args)
      if (this.buffer?.numberOfChannels === 1 && this.buffer.duration > 0.06 && !this.loop) {
        window.clips.push({
          at: args[0] ?? 0,
          seconds: this.buffer.duration / this.playbackRate.value,
          scheduledMs: Math.round(performance.now() - window.marks.say),
        })
      }
    }
  })
  if (fixtures) {
    await page.route('**/api/state', (route) =>
      route.fulfill({ json: { ...state, japaneseVoice: true, chineseVoice: true, speech: true } }))
    const { wav } = await import('../../server/speech.mjs')
    await page.route('**/api/say', (route) => {
      const { language } = route.request().postDataJSON()
      // Include silence inside the WAV, and across packet boundaries in PCM.
      const samples = Float32Array.from({ length: 7200 }, (_, i) => i < 3840 ? 0 : 0.05 * Math.sin(i * 0.1))
      if (language === 'ja')
        return route.fulfill({ contentType: 'audio/wav', body: wav({ sampleRate: 32000, samples }) })
      const frame = (data) => JSON.stringify({ sampleRate: 24000, pcm: Buffer.from(data.buffer).toString('base64') }) + '\n'
      const body = frame(new Float32Array(4800)) + frame(samples) + frame(samples.slice(3840))
      return route.fulfill({ contentType: 'application/x-ndjson', body })
    })
  }
  await page.route('**/api/talk', (route) => {
    const { language } = route.request().postDataJSON()
    // No kana or language hint on the Japanese reply.
    const line = { text: language === 'ja' ? '大丈夫。' : '我在听呢，慢慢说就好。', mood: 'soft' }
    return route.fulfill({ contentType: 'application/x-ndjson', body: JSON.stringify({ line }) + '\n' })
  })
  async function settings(label, choose = false) {
    await page.click('#settings')
    const group = page.getByRole('group', { name: '对话语言' })
    const button = group.getByRole('button', { name: label })
    if (choose) await button.click()
    assert.equal(await button.getAttribute('aria-pressed'), 'true')
    assert.equal(await group.locator('[aria-pressed=true]').count(), 1)
    assert.ok(await group.evaluate((el) => el.scrollWidth <= el.clientWidth))
    await page.click('#close')
  }
  async function check(text, language, sampleRate) {
    await page.evaluate(() => {
      window.clips = []
      for (const key of Object.keys(window.marks)) delete window.marks[key]
    })
    const talk = page.waitForResponse((r) => r.url().endsWith('/api/talk'))
    const say = page.waitForResponse((r) => r.url().endsWith('/api/say'))
    await page.fill('#message', text)
    await page.press('#message', 'Enter')
    assert.equal((await talk).request().postDataJSON().language, language)
    const response = await say
    const body = response.request().postDataJSON()
    assert.equal(body.language, language)
    assert.equal(body.stream, true)
    assert.equal(body.scripted, false)
    assert.ok(response.ok(), String(response.status()))
    const bytes = await response.body()
    const completeMs = await page.evaluate(() => Math.round(performance.now() - window.marks.say))
    let parts = 1
    if (language === 'zh') {
      assert.match(response.headers()['content-type'], /x-ndjson/)
      const chunks = bytes.toString().trim().split('\n').map((row) => JSON.parse(row))
      parts = chunks.length
      assert.ok(parts > 1 && chunks.every((c) => c.sampleRate === sampleRate && c.pcm))
    } else {
      assert.equal(bytes.toString('ascii', 0, 4), 'RIFF')
      assert.equal(bytes.readUInt32LE(24), sampleRate)
    }
    await page.waitForFunction((n) => window.clips.length >= n, parts)
    await page.waitForSelector('#stop', { state: 'hidden' })
    const { clips, marks } = await page.evaluate(() => ({ clips: window.clips, marks: window.marks }))
    const captionOffsetMs = Math.round(marks.caption - marks.audible)
    assert.equal(marks.speaking, true)
    assert.equal(marks.opacity, 1)
    assert.ok(captionOffsetMs >= -15 && captionOffsetMs < 100, JSON.stringify(marks))
    if (fixtures && language === 'zh') {
      assert.equal(clips.length, parts)
      for (let i = 1; i < clips.length; i++) {
        const prev = clips[i - 1]
        assert.ok(Math.abs(clips[i].at - prev.at - prev.seconds) < 0.001)
      }
    }
    console.log(language, body.text, sampleRate, 'Hz', parts, 'parts', { firstMs: clips[0].scheduledMs, completeMs, captionOffsetMs })
  }
  await page.goto(home.local)
  await page.waitForSelector('#hud:visible')
  await settings('中文')
  await settings('日语', true)
  await page.reload()
  await page.waitForSelector('#hud:visible')
  await settings('日语')
  await check('我刚到家，跟我打声招呼吧。', 'ja', 32000)
  await settings('中文', true)
  await check('おかえり。', 'zh', 24000)
  if (!fixtures) await check('もう一度、話して。', 'zh', 24000)
  if (fixtures) await checkStreams(page)
  await page.setViewportSize({ width: 375, height: 720 })
  await settings('中文')
  if (fixtures) await checkHeadset(page)
  assert.deepEqual(errors, [])
} finally {
  await browser?.close()
  await home.close()
}

async function checkStreams(page) {
  // Gate each stream independently. Keep both responses open until the
  // first subtitle appears, then queue the next line while it is playing.
  await page.evaluate(() => {
    const fetch = window.fetch
    const headers = { 'content-type': 'application/x-ndjson' }
    const record = (obj) => new TextEncoder().encode(JSON.stringify(obj) + '\n')
    const packet = (size) => {
      const samples = Float32Array.from({ length: size }, (_, i) => 0.05 * Math.sin(i * 0.1))
      const pcm = btoa(String.fromCharCode(...new Uint8Array(samples.buffer)))
      return record({ sampleRate: 24000, pcm })
    }
    window.fetch = async (url, options) => {
      if (url === '/api/talk') {
        window.voices = []
        return new Response(new ReadableStream({
          start(controller) {
            window.line = (text) => controller.enqueue(record({ line: { text, mood: 'soft' } }))
            window.finish = () => controller.close()
            window.line('第一句。')
          },
        }), { headers })
      }
      if (url !== '/api/say') return fetch(url, options)
      return new Promise((resolve, reject) => {
        const { signal } = options
        signal.addEventListener('abort', () => reject(signal.reason), { once: true })
        window.voices.push({
          signal,
          wav: () => resolve(new Response(new Uint8Array(8), { headers: { 'content-type': 'audio/wav' } })),
          fail: () => resolve(new Response(null, { status: 503 })),
          play(slow = false) {
            resolve(new Response(new ReadableStream({
              start(controller) {
                if (slow) {
                  // Slow enough to need buffering, but ready between the
                  // third and fourth packets. Never send the fourth packet.
                  controller.enqueue(packet(2400))
                  setTimeout(() => controller.enqueue(packet(6000)), 420)
                  setTimeout(() => controller.enqueue(packet(6000)), 840)
                } else {
                  controller.enqueue(packet(9600))
                  controller.enqueue(packet(9600))
                }
                window.endClip = () => controller.close()
              },
            }), { headers }))
          },
        })
      })
    }
  })
  async function begin() {
    await page.evaluate(() => { window.voices = [] })
    await page.fill('#message', '想聊聊今天的事情')
    await page.press('#message', 'Enter')
    await page.waitForFunction(() => window.voices.length === 1)
    assert.equal(await page.textContent('#who'), '你')
  }
  const see = (text) => page.waitForFunction((t) => document.querySelector('#words').textContent === t, text, { timeout: 5000 })
  const done = () => page.waitForSelector('#stop', { state: 'hidden' })
  await begin()
  await page.evaluate(() => window.voices[0].play(true))
  await see('第一句。')
  await page.evaluate(() => { window.line('第二句。'); window.finish() })
  await page.waitForFunction(() => window.voices.length === 2)
  assert.equal(await page.textContent('#words'), '第一句。')
  await page.evaluate(() => { window.endClip(); window.voices[1].play(); window.endClip() })
  assert.equal(await page.textContent('#words'), '第一句。')
  await see('第二句。')
  await done()

  await begin()
  await page.evaluate(() => window.finish())
  await page.click('#stop')
  assert.equal(await page.evaluate(() => window.voices[0].signal.aborted), true)
  assert.equal(await page.textContent('#words'), '')

  await begin()
  await page.evaluate(() => window.finish())
  await page.click('#speaker')
  await see('第一句。')
  assert.equal(await page.evaluate(() => window.voices[0].signal.aborted), true)
  await done()
  await page.click('#speaker')

  // Stopping during decode must invalidate the old clip, even if the audio
  // device finishes decoding only after a new turn has started.
  await begin()
  await page.evaluate(() => {
    window.clips = []
    const decode = AudioContext.prototype.decodeAudioData
    AudioContext.prototype.decodeAudioData = function () {
      AudioContext.prototype.decodeAudioData = decode
      const buffer = this.createBuffer(1, 9600, 24000)
      buffer.getChannelData(0).fill(0.05)
      return new Promise((resolve) => { window.releaseDecode = () => resolve(buffer) })
    }
    window.finish()
    window.voices[0].wav()
  })
  await page.waitForFunction(() => !!window.releaseDecode)
  await page.click('#stop')
  await begin()
  await page.evaluate(() => window.releaseDecode())
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))))
  assert.equal(await page.evaluate(() => window.clips.length), 0)
  assert.equal(await page.textContent('#who'), '你')
  await page.evaluate(() => { window.finish(); window.voices[0].fail() })
  await see('第一句。')
  await done()

  console.log('Streaming subtitles, interruption, mute and synthesis failure passed')
}

async function checkHeadset(page) {
  const { greet } = await emulate(page)
  await page.setViewportSize({ width: 1200, height: 730 })
  await page.addInitScript(() => {
    localStorage.setItem('shionami.wrist.captions', '1')
    const draw = CanvasRenderingContext2D.prototype.fillText
    CanvasRenderingContext2D.prototype.fillText = function (...args) {
      if (args[0] === '在这里。') window.xrFrame ??= window.framesRendered
      return draw.apply(this, args)
    }
    document.addEventListener('DOMContentLoaded', () => {
      const words = document.getElementById('words')
      new MutationObserver(() => {
        if (words.textContent === '在这里。' && document.querySelector('#status span').textContent.endsWith('在说话'))
          window.domFrame ??= window.framesRendered
      }).observe(words, { childList: true })
    })
  })
  await page.reload()
  await page.click('#vr')
  await page.waitForFunction(() => window.framesRendered > 60)
  await greet()
  await page.waitForFunction(() => window.domFrame && window.xrFrame, null, { timeout: 10000 })
  const frames = await page.evaluate(() => [window.domFrame, window.xrFrame])
  assert.equal(frames[0], frames[1])
  console.log('Desktop and simulated headset subtitle frames', frames)
  await page.evaluate(() => window.session.end())
}
