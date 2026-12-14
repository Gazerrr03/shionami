import assert from 'node:assert/strict'

// Instrument the isolated browser test, including its simulated microphone.
// Use one monotonic clock in the page. Do not retain the audio data.
export function measureCall() {
  const marks = (window.marks = {})
  const clock = () => performance.now()
  let device
  document.addEventListener('DOMContentLoaded', () => {
    const words = document.querySelector('#words')
    new MutationObserver(() => {
      if (!marks.talk || marks.caption || !words.textContent || document.querySelector('#who').textContent === '你') return
      marks.caption = clock()
      // The first node may be scheduled before the device has reported any
      // timestamps. Map its sample position to wall time at the subtitle.
      const stamp = device?.getOutputTimestamp?.()
      if (stamp?.performanceTime && marks.audible) {
        const start = stamp.performanceTime + (marks.firstSample - stamp.contextTime) * 1000
        marks.audible += start - marks.start
        marks.start = start
      }
      marks.opacity = Number(getComputedStyle(document.querySelector('#caption')).opacity)
      marks.speaking = document.querySelector('#status span').textContent.endsWith('在说话')
    }).observe(words, { childList: true })
  }, { once: true })
  const native = window.fetch
  window.fetch = async function (resource, options) {
    const method = String(resource).split('/').pop()
    const turn = method === 'hear' || method === 'talk' || (method === 'say' && marks.talk)
    const start = clock()
    if (method === 'hear' && !marks.talk) marks.hear = start
    if (turn) marks[method] ??= start
    const response = await native.call(this, resource, options)
    if (turn && start === marks[method]) marks[method + 'Headers'] = clock()
    return response
  }
  window.AudioWorkletNode = class extends AudioWorkletNode {
    constructor(context, name, ...args) {
      super(context, name, ...args)
      if (name !== 'mate-pcm') return
      this.port.addEventListener('message', ({ data }) => {
        if (marks.talk) return
        let energy = 0
        for (const n of data) energy += n * n
        if (Math.sqrt(energy / data.length) / 32768 > 0.011) marks.voice = clock()
      })
    }
  }
  const start = AudioBufferSourceNode.prototype.start
  AudioBufferSourceNode.prototype.start = function (...args) {
    if (!this.loop && marks.sayHeaders && this.buffer?.numberOfChannels === 1) {
      // Web Audio can queue several chunks at once. A silent first chunk
      // doesn't count as a response. Include the scheduled playback delay.
      const scheduled = Math.max(args[0] ?? 0, this.context.currentTime)
      if (marks.end) marks.gap = Math.max(marks.gap ?? 0, scheduled - marks.end)
      marks.end = scheduled + this.buffer.duration / this.playbackRate.value
      if (!marks.audible) {
        if (!marks.start) {
          device = this.context
          marks.start = clock() + (scheduled - device.currentTime) * 1000
          marks.firstSample = scheduled
        }
        const at = marks.start + (scheduled - marks.firstSample) * 1000
        const samples = this.buffer.getChannelData(0)
        const first = samples.findIndex((v) => Math.abs(v) > 0.009)
        if (first >= 0) marks.audible = at + (1000 * first) / this.buffer.sampleRate / this.playbackRate.value
      }
    }
    return start.apply(this, args)
  }
}

export function breakdown(t) {
  const delta = (a, b) => Math.round(t[b] - t[a])
  return {
    recognitionStarts: delta('voice', 'hear'),
    recognition: delta('hear', 'hearHeaders'),
    lastLoudPacketToChat: delta('voice', 'talk'),
    firstText: delta('talk', 'say'),
    synthesis: delta('say', 'sayHeaders'),
    playbackSetup: delta('sayHeaders', 'start'),
    leadingSilence: delta('start', 'audible'),
    captionSkew: Math.abs(delta('audible', 'caption')),
    lastLoudPacketToVoice: delta('voice', 'audible'),
    longestGapIncludingSentenceBreaks: Math.round((t.gap ?? 0) * 1000),
  }
}

// The fake microphone provides only the player's words. Require a real Pi
// response and verify every TTS request, including later sentences.
export async function measureAgentReply(page, url) {
  await page.addInitScript(measureCall)
  await page.goto(url)
  await page.waitForSelector('#hud:visible')
  const requests = []
  page.on('request', (r) => {
    if (r.url().endsWith('/api/say')) requests.push(r.postDataJSON())
  })
  const reply = page.waitForResponse((r) => r.url().endsWith('/api/talk'))
  await page.click('#mic')
  const frames = (await (await reply).text()).trim().split('\n').map((row) => JSON.parse(row))
  const { agent, turn } = frames.at(-1)
  assert.equal(agent?.runtime, 'pi')
  assert.ok(!agent.fallback)
  await page.waitForFunction(() => window.marks.audible > 0)
  await page.waitForSelector('#stop', { state: 'hidden' })
  assert.ok(requests.length && requests.every((r) => r.stream && !r.scripted))
  assert.deepEqual(requests.map((r) => r.text), frames.flatMap((f) => f.line ? [f.line.text] : []))
  assert.equal(requests.map((r) => r.text).join(''), turn.text)
  const marks = await page.evaluate(() => window.marks)
  assert.equal(marks.speaking, true)
  assert.equal(marks.opacity, 1)
  const timings = breakdown(marks)
  assert.ok(Object.values(timings).every((n) => Number.isFinite(n) && n >= 0))
  return { heard: turn.user, ...timings }
}
