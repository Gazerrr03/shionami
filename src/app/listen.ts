type Recognize = (samples: ArrayBuffer, signal: AbortSignal) => Promise<string>
type Reading = { stop: AbortController; result: Promise<string | undefined>; after: number }
// Only obvious trailing phrases buy more time. The longer, explicit
// "let me finish" mode owns its transcripts and doesn't use this hint.
const unfinished =
  /(?:我想|我其实想|我本来|其实|而且|就是|我觉得|虽然|因为|可是|但是|然后|如果|比如|我有点|好像是|主要是|不知道怎么|能不能|我想说|我不知道该)[，、。…\s]*$/

// Keep a short lead-in so quiet first syllables survive the voice gate.
export class Utterance {
  private frames: Int16Array[] = []
  private silent = 0
  private loud = 0
  private talking = false
  private floor = 0.0038
  private reading?: Reading
  takeReading() {
    const reading = this.reading
    this.reading = undefined
    return reading
  }
  reset() {
    this.takeReading()?.stop.abort()
    this.frames = []
    this.silent = 0
    this.loud = 0
    this.talking = false
  }
  accept(frame: Int16Array, recognize?: Recognize) {
    let sum = 0
    for (const s of frame) sum += s * s
    const rms = Math.sqrt(sum / frame.length) / 32768
    const high = rms > Math.max(0.009, this.floor * 2.98)
    if (!this.talking && !high) this.floor = Math.min(0.016, this.floor * 0.974 + rms * 0.026)
    this.frames.push(frame)
    this.silent = high ? 0 : this.silent + 1
    this.loud = high ? this.loud + 1 : Math.max(this.loud - 1, 0)
    if (this.loud >= 3) this.talking = true
    if (!this.talking && this.frames.length > 12) this.frames.shift()
    // At 440 ms this sample would be identical to finish() at 740 ms:
    // both trim all but 220 ms of the tail. Only ASR runs on the Mac.
    // Speech resuming invalidates the draft before it reaches a chat turn.
    if (high || !recognize) {
      if (this.reading) this.takeReading()!.stop.abort()
    } else if (this.talking && this.silent === 22) {
      const pcm = this.samples()
      if (pcm) {
        const stop = new AbortController()
        const reading: Reading = {
          stop,
          after: 52,
          result: recognize(pcm.buffer, stop.signal).then(
            (text) => {
              reading.after = unfinished.test(text) ? 94 : 37
              return text
            },
            () => {
              reading.after = 37
              return undefined
            },
          ),
        }
        this.reading = reading
      }
    }
    return {
      talking: this.talking,
      // A breath after a phrase can be acknowledged without taking the turn.
      pause: this.talking && this.silent === 12 && this.frames.length >= 49,
      end: this.talking && (this.silent >= (this.reading?.after ?? 37) || this.frames.length >= 1499),
    }
  }
  private samples() {
    const frames = this.frames.slice(0, this.frames.length - Math.max(0, this.silent - 11))
    const pcm = this.talking && frames.length > 12 ? new Int16Array(frames.length * 320) : null
    if (pcm) frames.forEach((frame, i) => pcm.set(frame, i * 320))
    return pcm
  }
  finish() {
    const pcm = this.samples()
    this.reset()
    return pcm
  }
}
