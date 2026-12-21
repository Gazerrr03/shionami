type Recognize = (samples: ArrayBuffer, signal: AbortSignal) => Promise<string>
export type Preview = (pcm: ArrayBuffer, signal: AbortSignal, offset: number, id?: string) =>
  Promise<{ id: string; text?: string; decoded?: number }>
type Stream = { stop: AbortController; sent: number; busy: boolean; id?: string; resumed: number; withdrawn?: string }
type Reading = { stop: AbortController; result: Promise<string | undefined>; after: number }

type Withdrawal = 'empty' | 'resume' | 'reset' | 'finish'
type Change = { kind: 'tentative' | 'update'; text: string } | { kind: 'revoke'; reason: Withdrawal }
// Optional previews only. Final input still comes from takeReading() / finish().
// Revisions replace the entire prefix. A revoke clears exactly that revision.
// audioMs is the end of the sampled PCM, including the gate's short lead-in.
export type SpeechProgress = Change & {
  utteranceId: number
  revision: number
  audioMs: number
}

// Durations in 20 ms packets from the microphone worklet.
const breath = 12
const previewPause = 22
const endpoint = 37
const firstProbe = 100
// Bounded preview marks in 20 ms frames: 2.0, 3.6, 5.2, 7.2, 10.4, 16.0 s.
// Closes the previous 4-8 s blind spot during multi-clause jokes while capping
// optional ASR reads to at most six per 30 s turn.
const probeMarks = [100, 180, 260, 360, 520, 800]
const maxFrames = 1499
const nextProbeAfter = (frames: number) => probeMarks.find((m) => m > frames) ?? maxFrames + 1

// Only obvious trailing phrases buy more time. The longer, explicit
// "let me finish" mode owns its transcripts and doesn't use this hint.
const unfinished =
  /(?:我想|我其实想|我本来|其实|而且|就是|我觉得|虽然|因为|可是|但是|然后|如果|比如|我有点|好像是|主要是|不知道怎么|能不能|我想说|我不知道该)[，、。…\s]*$/
// A recognizer can return unpunctuated Mandarin. Keep the normal pause
// for statements and ambiguous endings, especially in a longer story.
const questionEnd = /(?:[?？]|[吗呢][。！!]?)\s*$/

// Keep a short lead-in so quiet first syllables survive the voice gate.
export class Utterance {
  private frames: Int16Array[] = []
  private silent = 0
  private loud = 0
  private talking = false
  private discardUntilQuiet = 0
  private floor = 0.0038
  private reading?: Reading
  private segmented = false
  private readonly onProgress?: (event: SpeechProgress) => void
  private readonly shouldProbe: () => boolean
  private utteranceId = 1
  get currentId() { return this.utteranceId }
  private revision = 0
  private visible?: { text: string; audioMs: number }
  private probe?: AbortController
  private nextProbe = firstProbe
  private stream?: Stream
  private failed = false
  private readonly preview?: Preview
  constructor(onProgress?: (event: SpeechProgress) => void, shouldProbe?: () => boolean, preview?: Preview) {
    this.preview = preview
    this.onProgress = onProgress
    this.shouldProbe = shouldProbe ?? (() => !!onProgress)
  }
  private closeStream() {
    const stream = this.stream
    this.stream = undefined
    stream?.stop.abort()
    if (stream?.id) void this.preview?.(new ArrayBuffer(0), AbortSignal.timeout(1000), stream.sent, stream.id).catch(() => {})
  }
  // The final PCM doubles as the send queue. Never drop a packet or
  // start a second request before the previous cursor was acknowledged.
  private async pump(preview: Preview) {
    const stream: Stream = this.stream ??= { stop: new AbortController(), sent: 0, busy: false, resumed: 0 }
    const end = this.frames.length
    // The in-flight batch is already on its way. Count only unsent audio
    // against the backlog limit, especially during a cold worker start.
    const offset = stream.sent
    const count = end - offset
    if (count > 32) {
      this.failed = true
      this.closeStream()
      return
    }
    // Match decoder boundaries (480 ms, then every 320 ms) after starting
    // the worker at 160 ms. Re-align after delayed acknowledgements.
    const target = offset < 8 ? 8 : offset + 16 - (offset - 8) % 16
    if (stream.busy || end < target) return
    stream.busy = true
    const pcm = new Int16Array(count * 320)
    for (let i = 0; i < count; i++) pcm.set(this.frames[offset + i], i * 320)
    stream.sent = end
    try {
      const result = await preview(pcm.buffer, stream.stop.signal, offset, stream.id)
      if (stream !== this.stream) return
      if (!result.id || (stream.id && stream.id !== result.id)) throw Error('lost stream')
      stream.id = result.id
      stream.busy = false
      const decoded = result.decoded ?? end
      if (result.text && decoded >= stream.resumed && this.silent < breath && this.shouldProbe()) {
        if (stream.withdrawn?.startsWith(result.text)) return
        stream.withdrawn = undefined
        this.publish(result.text, decoded * 20)
      }
    } catch {
      if (stream !== this.stream) return
      this.failed = true
      this.closeStream()
    }
  }
  private emit(audioMs: number, change: Change) {
    try {
      this.onProgress?.({ utteranceId: this.utteranceId, revision: this.revision, audioMs, ...change })
    } catch {
      // An observer must never prevent cancellation or the final transcript.
    }
  }
  private publish(text: string, audioMs: number) {
    if (!this.onProgress || text === this.visible?.text) return
    if (!text.trim()) {
      if (this.visible) {
        this.visible = undefined
        this.emit(audioMs, { kind: 'revoke', reason: 'empty' })
      }
      return
    }
    this.visible = { text, audioMs }
    this.revision++
    this.emit(audioMs, { kind: this.revision === 1 ? 'tentative' : 'update', text })
  }
  private withdraw(reason: Withdrawal) {
    this.probe?.abort()
    this.probe = undefined
    this.takeReading()?.stop.abort()
    if (!this.visible) return
    const { audioMs } = this.visible
    this.visible = undefined
    this.emit(audioMs, { kind: 'revoke', reason })
  }
  // A prefix can never become the final reading. Re-read from the beginning
  // so corrections can replace earlier words without stitching transcripts.
  private async probePrefix(recognize: Recognize) {
    const pcm = this.samples()
    if (!pcm) return
    const probe = (this.probe = new AbortController())
    this.nextProbe = nextProbeAfter(this.frames.length)
    try {
      const text = await recognize(pcm.buffer, probe.signal)
      if (!probe.signal.aborted) this.publish(text, pcm.length / 16)
    } catch {
      // Best effort only. Keep all frames for the normal endpoint.
    } finally {
      if (this.probe === probe) this.probe = undefined
    }
  }
  takeReading() {
    const reading = this.reading
    this.reading = undefined
    return reading
  }
  // Explicit cancellation discards the remainder of this utterance. Count
  // quiet frames only. Do not retain audio or start another recognition.
  cancel() {
    if (this.talking) this.discardUntilQuiet = Math.max(0, endpoint - this.silent)
    this.clear('reset')
  }
  reset() {
    this.discardUntilQuiet = 0
    this.clear('reset')
  }
  private clear(reason: 'reset' | 'finish') {
    this.closeStream()
    this.failed = false
    this.withdraw(reason)
    if (this.talking) this.utteranceId++
    this.revision = 0
    this.nextProbe = firstProbe
    this.frames = []
    this.silent = 0
    this.loud = 0
    this.talking = false
  }
  accept(frame: Int16Array, recognize?: Recognize) {
    // A cancelled "let me finish" segment must never spill into normal ASR.
    const segmented = !recognize
    if (this.segmented !== segmented) {
      this.clear('reset')
      this.segmented = segmented
    }
    let sum = 0
    for (const s of frame) sum += s * s
    const rms = Math.sqrt(sum / frame.length) / 32768
    const high = rms > Math.max(0.009, this.floor * 2.98)
    if (!this.talking && !high) this.floor = Math.min(0.016, this.floor * 0.974 + rms * 0.026)
    if (this.discardUntilQuiet) {
      this.discardUntilQuiet = high ? endpoint : this.discardUntilQuiet - 1
      return { talking:false, pause:false, end:false }
    }
    const resumed = this.talking && high && this.silent >= breath
    const longPause = this.silent >= previewPause
    this.frames.push(frame)
    this.silent = high ? 0 : this.silent + 1
    this.loud = high ? this.loud + 1 : Math.max(this.loud - 1, 0)
    if (this.loud >= 3) this.talking = true
    if (!this.talking && this.frames.length > 12) this.frames.shift()
    // At 240 ms this sample is already identical to finish():
    // both trim all but 220 ms of the tail. Only ASR runs on the Mac.
    // Speech resuming invalidates the draft before it reaches a chat turn.
    if (recognize && this.talking && this.preview && this.onProgress && !this.failed) {
      if (this.stream || this.shouldProbe()) void this.pump(this.preview)
    }
    if (resumed) {
      if (this.stream) {
        this.stream.resumed = this.frames.length
        this.stream.withdrawn = this.visible?.text
      }
      // A 240 ms breath now starts a speculative read. Only a longer pause
      // should move the next scheduled preview, or frequent breaths starve it.
      if (this.reading && longPause) this.nextProbe = Math.max(this.nextProbe, this.frames.length + 50)
      this.withdraw('resume')
    } else if (recognize && this.talking && this.silent === breath) {
      this.probe?.abort()
      const pcm = this.samples()
      if (pcm) {
        const stop = new AbortController()
        const reading: Reading = {
          stop,
          after: 52,
          result: recognize(pcm.buffer, stop.signal).then(
            (text) => {
              reading.after = unfinished.test(text) ? 94 : questionEnd.test(text) ? 20 : endpoint
              if (this.reading === reading) this.publish(text, pcm.length / 16)
              return text
            },
            () => {
              reading.after = endpoint
              return undefined
            },
          ),
        }
        this.reading = reading
      }
    } else if (
      recognize &&
      this.onProgress &&
      this.shouldProbe() &&
      this.talking &&
      high &&
      !this.stream &&
      !this.probe &&
      this.frames.length >= this.nextProbe &&
      this.frames.length < maxFrames
    ) {
      // At most six extra reads (2.0, 3.6, 5.2, 7.2, 10.4, 16.0 s) per 30 s turn.
      void this.probePrefix(recognize)
    }
    return {
      talking: this.talking,
      // A breath after a phrase can be acknowledged without taking the turn.
      pause: this.talking && this.silent === breath && this.frames.length >= 49,
      end:
        this.talking && (this.silent >= (this.reading?.after ?? endpoint) || this.frames.length >= maxFrames),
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
    this.clear('finish')
    return pcm
  }
}
