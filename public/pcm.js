// Convert the hardware rate to 20 ms packets at 16 kHz, without keeping recordings.
class Mic extends AudioWorkletProcessor {
  constructor() {
    super()
    this.frame = new Int16Array(320)
    this.i = this.phase = this.sum = this.count = 0
    this.port.onmessage = ({ data }) => {
      if (data === 'stop') this.stopped = true
    }
  }
  process(inputs) {
    if (this.stopped) return false
    const channel = inputs[0]?.[0]
    if (channel)
      for (const sample of channel) {
        this.sum += sample
        this.count++
        this.phase += 16000
        if (this.phase < sampleRate) continue
        this.phase -= sampleRate
        this.frame[this.i++] = Math.round(32767 * Math.min(1, Math.max(-1, this.sum / this.count)))
        this.sum = this.count = 0
        if (this.i === 320) {
          this.port.postMessage(this.frame, [this.frame.buffer])
          this.frame = new Int16Array(320)
          this.i = 0
        }
      }
    return true
  }
}
registerProcessor('mate-pcm', Mic)
