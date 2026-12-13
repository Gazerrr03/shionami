// Instruments only the simulated microphone in the isolated browser test.
// Use one monotonic clock in the page. Do not retain the audio data.
export function measureCall() {
  const marks = (window.marks = {})
  const clock = () => performance.now()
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
      if (name !== 'mio-pcm') return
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
    if (!this.loop && marks.sayHeaders && !marks.start) {
      marks.start = clock()
      // Count leading quiet samples in the decoded reply. Hardware output
      // buffering and sound travelling to a listener are outside this test.
      const samples = this.buffer.getChannelData(0)
      const first = samples.findIndex((v) => Math.abs(v) > 0.009)
      marks.audible = marks.start + (1000 * first) / this.buffer.sampleRate / this.playbackRate.value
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
    lastLoudPacketToVoice: delta('voice', 'audible'),
  }
}
