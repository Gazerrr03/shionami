import type { Vector3 } from 'three'

// Interrupting a sentence must not restart the music. Download on demand
// and let the audio clock drive both the record and the guitarist's hands.
export class Playback {
  ended = 0
  constructor(private file: 'record' | 'guitar') {}
  private track?: { source: AudioBufferSourceNode; gain: GainNode; pan: StereoPannerNode; at: number }
  private loading?: AbortController
  get playing() {
    return !!(this.track || this.loading)
  }
  get seconds() {
    return this.track ? Math.max(0, this.track.source.context.currentTime - this.track.at) : 0
  }

  async play(ctx: AudioContext, out: AudioNode) {
    if (this.playing) return false
    const task = (this.loading = new AbortController())
    try {
      const response = await fetch('/audio/' + this.file + '.mp3', { signal: task.signal })
      if (!response.ok) throw Error('audio')
      const buffer = await ctx.decodeAudioData(await response.arrayBuffer())
      if (task.signal.aborted) return false
      const source = ctx.createBufferSource(),
        gain = ctx.createGain(),
        pan = ctx.createStereoPanner()
      source.buffer = buffer
      gain.gain.value = 0
      source.connect(pan).connect(gain).connect(out)
      source.onended = () => {
        if (this.track?.source === source) {
          this.ended++
          this.track = undefined
        }
        source.disconnect()
        pan.disconnect()
        gain.disconnect()
      }
      const at = ctx.currentTime + 0.23
      this.track = { source, gain, pan, at }
      source.start(at)
      return true
    } catch (e) {
      if (task.signal.aborted) return false
      throw e
    } finally {
      if (this.loading === task) this.loading = undefined
    }
  }
  // Turn down the record while either person speaks. Leave enough of the
  // opposite channel audible when looking away from the stereo.
  update(position: Vector3, talking: boolean, mic: boolean) {
    if (!this.track) return
    const { source, gain, pan } = this.track,
      now = source.context.currentTime
    const d = Math.max(position.length(), 0.75)
    pan.pan.setTargetAtTime((0.62 * position.x) / d, now, 0.085)
    const volume = (talking ? 0.114 : mic ? 0.172 : 0.54) / Math.max(1, 0.67 + 0.143 * d)
    gain.gain.setTargetAtTime(volume, now, talking ? 0.034 : 0.23)
  }
  stop() {
    this.loading?.abort()
    this.loading = undefined
    if (!this.track) return
    const { source, gain } = this.track,
      now = source.context.currentTime
    gain.gain.setTargetAtTime(0, now, 0.063)
    source.stop(now + 0.32)
    this.track = undefined
  }
}
