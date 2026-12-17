// Speech playback and lip sync.
//
// The shell synthesises a line to a cached WAV and hands back a URL. This module
// decodes it, plays it and turns the live waveform into mouth aperture, so the
// face follows the actual voice instead of a clock. Without audio it reports
// `false` and the rig falls back to its synthetic mouth.
export class Voice {
  constructor() {
    this.ctx = null
    this.analyser = null
    this.buffer = null
    this.source = null
    this.gain = null
    this.enabled = true
    this.volume = 0.9
    this.open = 0
    this.round = 0
    this.playing = false
    this.provider = null
    this.lastRequest = 0
    this.onEnd = null
    this.onStart = null
    this.info = null
  }

  get available() {
    return typeof window !== 'undefined' && !!window.deepseekPet?.speak
  }

  async ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') await this.ctx.resume().catch(() => {})
      return this.ctx
    }
    const Ctx = window.AudioContext || window.webkitAudioContext
    if (!Ctx) return null
    this.ctx = new Ctx()
    this.analyser = this.ctx.createAnalyser()
    this.analyser.fftSize = 512
    this.analyser.smoothingTimeConstant = 0.2
    this.gain = this.ctx.createGain()
    this.gain.gain.value = this.volume
    this.analyser.connect(this.gain)
    this.gain.connect(this.ctx.destination)
    this.time = new Float32Array(this.analyser.fftSize)
    this.freq = new Uint8Array(this.analyser.frequencyBinCount)
    return this.ctx
  }

  setEnabled(value) {
    this.enabled = !!value
    if (!this.enabled) this.stop()
  }

  setVolume(value) {
    this.volume = Math.min(1, Math.max(0, Number(value) || 0))
    if (this.gain) this.gain.gain.value = this.volume
  }

  // Returns true when a line will actually be spoken.
  speak(text) {
    if (!this.enabled || !this.available || !text) return false
    this.stop()
    const token = this.lastRequest
    const current = () => this.enabled && token === this.lastRequest
    this.ensure()
      .then(() => current() && window.deepseekPet.speak(text))
      .then(async (result) => {
        if (!current() || !result?.url) return
        const response = await fetch(result.url)
        if (!response.ok) return
        const bytes = await response.arrayBuffer()
        const buffer = await this.ctx.decodeAudioData(bytes)
        if (!current()) return
        this.play(buffer)
        this.provider = result.provider
        this.onStart?.({ duration: buffer.duration })
      })
      .catch(() => {})
    return true
  }

  play(buffer) {
    if (!this.enabled) return
    const source = this.ctx.createBufferSource()
    source.buffer = buffer
    source.connect(this.analyser)
    source.onended = () => {
      if (this.source !== source) return
      this.source = null
      this.playing = false
      this.open = 0
      this.round = 0
      this.onEnd?.()
    }
    this.source = source
    this.playing = true
    this.endedAt = this.ctx.currentTime + buffer.duration
    source.start()
  }

  stop() {
    // A muted line must stay cancelled even if sound is enabled again before decode finishes.
    this.lastRequest++
    const wasPlaying = this.playing
    if (this.source) {
      try {
        this.source.onended = null
        this.source.stop()
      } catch {}
      this.source = null
    }
    this.playing = false
    this.open = 0
    this.round = 0
    if (wasPlaying) this.onEnd?.()
  }

  // Called once per frame. Converts RMS into an aperture with a fast attack and
  // a short release so consonants still register.
  update(dt) {
    if (!this.analyser || !this.playing) {
      this.open *= Math.exp(-dt * 14)
      if (this.open < 0.01) this.open = 0
      this.round *= Math.exp(-dt * 10)
      return { open: this.open, round: this.round, speaking: this.playing }
    }
    this.analyser.getFloatTimeDomainData(this.time)
    let sum = 0
    for (let i = 0; i < this.time.length; i++) sum += this.time[i] * this.time[i]
    const rms = Math.sqrt(sum / this.time.length)
    // Speech RMS sits around 0.04–0.18; scale to the morph's comfortable range.
    const target = Math.min(1, Math.max(0, (rms - 0.012) * 7.5))
    const rate = target > this.open ? 1 - Math.exp(-dt * 45) : 1 - Math.exp(-dt * 16)
    this.open += (target - this.open) * rate

    this.analyser.getByteFrequencyData(this.freq)
    let low = 0
    let high = 0
    const split = Math.floor(this.freq.length * 0.22)
    for (let i = 0; i < this.freq.length; i++) {
      if (i < split) low += this.freq[i]
      else high += this.freq[i]
    }
    const ratio = high / Math.max(1, low + high)
    // Open vowels with little high-frequency energy read as rounded (o/u).
    const roundTarget = Math.min(0.85, Math.max(0, 0.75 - ratio * 1.4))
    this.round += (roundTarget - this.round) * (1 - Math.exp(-dt * 18))
    return { open: this.open, round: this.round, speaking: this.playing }
  }
}
