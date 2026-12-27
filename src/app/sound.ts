import { Playback } from './record'
import { lipTrack } from '../game/lips'
import { outputTime, speechOnset, speechWait, voiceBuffers } from './stream'
import { surfRate, surfTrack } from '../game/surf'
import { footstep, surfaceAt, stepRate } from '../game/steps'
import { bell, playGuitar, palmTap } from './instruments'
import type { Vector3 } from 'three'
import type { EventName, Place } from '../game/home'

type SpeechPart = {
  node: AudioBufferSourceNode
  start: number
  end: number
  mouth: ReturnType<typeof lipTrack>
}

type Phrase = {
  parts: SpeechPart[]
  onset: number
  present?: () => void
  drained?: () => void
}

export class Sound {
  readonly record = new Playback('record')
  readonly guitar = new Playback('guitar')
  startMusic(kind: 'record' | 'guitar') {
    if (kind === 'record') this.guitar.stop()
    else this.record.stop()
    return this[kind].play(this.enable(), this.master!)
  }
  stopMusic() {
    this.record.stop()
    this.guitar.stop()
  }
  private ctx?: AudioContext
  rounding = 0.27
  private speech?: Phrase
  private panner?: PannerNode
  private waves?: GainNode
  private surfPan?: StereoPannerNode
  private level = -1
  private master?: GainNode
  private mic?: MediaStream
  private input?: MediaStreamAudioSourceNode
  private node?: AudioWorkletNode
  private registered?: Promise<void>
  private muted = false
  private steps = new Map<string, AudioBuffer>()

  enable() {
    if (!this.ctx) {
      const ctx = (this.ctx = new AudioContext({ latencyHint: 'interactive' }))
      this.master = ctx.createGain()
      this.master.gain.value = this.muted ? 0 : 1
      this.master.connect(ctx.destination)
      this.panner = ctx.createPanner()
      this.panner.panningModel = 'equalpower'
      this.panner.distanceModel = 'inverse'
      this.panner.refDistance = 1.3
      this.panner.rolloffFactor = 0.34
      this.panner.connect(this.master)
      const left = surfTrack(-1)
      const sea = ctx.createBuffer(2, left.length, surfRate)
      sea.copyToChannel(left, 0)
      sea.copyToChannel(surfTrack(1), 1)
      const src = ctx.createBufferSource()
      src.buffer = sea
      src.loop = true
      this.surfPan = ctx.createStereoPanner()
      this.waves = ctx.createGain()
      this.waves.gain.value = 0
      src.connect(this.surfPan).connect(this.waves).connect(this.master)
      src.start()
    }
    if (this.ctx.state !== 'running') void this.ctx.resume()
    return this.ctx
  }

  headset(enabled: boolean) {
    if (this.panner) this.panner.panningModel = enabled ? 'HRTF' : 'equalpower'
  }
  // A background tab may never get another frame to fade the surf out.
  // Suspending the context also stops processing a silent, looping sea.
  suspend(away: boolean) {
    const ctx = this.ctx
    if (ctx) void (away ? ctx.suspend() : ctx.resume()).catch(() => {})
  }
  dispose() {
    this.close()
    this.stop()
    this.stopMusic()
    if (this.ctx) void this.ctx.close().catch(() => {})
  }
  update(relative: Vector3, sea: Vector3, place: Place | 'kazemachi', active: boolean) {
    if (!this.ctx || !this.panner || !this.waves) return
    this.panner.positionX.value = relative.x
    this.panner.positionY.value = relative.y
    this.panner.positionZ.value = relative.z
    this.surfPan!.pan.setTargetAtTime(
      (0.58 * sea.x) / Math.max(0.3, sea.length()),
      this.ctx.currentTime,
      0.095,
    )
    const gain = place === 'kazemachi' ? 0 : place === 'coast' ? 0.37 : place === 'garden' || place === 'deck' ? 0.216 : 0.064
    const level = active ? gain * (this.speech?.parts.length || this.mic?.active ? 0.62 : 1) : 0
    if (level !== this.level) {
      this.waves.gain.setTargetAtTime(level, this.ctx.currentTime, level < this.level ? 0.102 : 0.387)
      this.level = level
    }
  }
  speechFrame() {
    const phrase = this.speech
    if (!this.ctx || !phrase?.parts.length) return 0
    if (this.ctx.state !== 'running') {
      // An interrupted device has no advancing playhead to drain this line.
      this.stop()
      return 0
    }
    const now = outputTime(this.ctx)
    // Use one playhead for the subtitle, face and lip track. Keep the track
    // until output catches up, even if the audio graph already ended a node.
    if (phrase.present && now >= phrase.onset) {
      const present = phrase.present
      phrase.present = undefined
      present()
    }
    while (phrase.parts.length && now >= phrase.parts[0].end) phrase.parts.shift()
    const part = phrase.parts[0]
    if (!part) {
      phrase.drained?.()
      return 0
    }
    if (now < part.start || now < phrase.onset) return 0
    const frame = Math.floor((now - part.start) * part.node.playbackRate.value * part.mouth.framesPerSecond)
    this.rounding = part.mouth.round[frame] ?? 0.27
    return part.mouth.open[frame] ?? 0
  }

  mute(value: boolean) {
    this.muted = value
    if (this.master && this.ctx)
      this.master.gain.setTargetAtTime(value ? 0 : 1, this.ctx.currentTime, 0.012)
  }
  step(point: Vector3, z: number, right: boolean) {
    const ctx = this.ctx
    if (!ctx || this.muted || ctx.state !== 'running' || point.lengthSq() > 49) return
    const kind = surfaceAt(z)
    const key = kind + (right ? 'R' : 'L')
    let sound = this.steps.get(key)
    if (!sound) {
      const samples = footstep(kind, right)
      sound = ctx.createBuffer(1, samples.length, stepRate)
      sound.copyToChannel(samples, 0)
      this.steps.set(key, sound)
    }
    const source = ctx.createBufferSource(),
      gain = ctx.createGain(),
      pan = ctx.createPanner()
    source.buffer = sound
    pan.positionX.value = point.x
    pan.positionY.value = point.y
    pan.positionZ.value = point.z
    pan.refDistance = 1.62
    pan.panningModel = this.panner!.panningModel
    source.playbackRate.value = 0.944 + Math.random() * 0.115
    gain.gain.value = (this.speech?.parts.length || this.mic?.active ? 0.29 : 0.64) * (0.89 + Math.random() * 0.22)
    source.connect(gain).connect(pan).connect(this.master!)
    source.onended = () => {
      source.disconnect()
      pan.disconnect()
    }
    source.start()
  }
  stop() {
    const speech = this.speech
    this.speech = undefined
    for (const part of speech?.parts ?? []) part.node.stop()
    speech?.drained?.()
  }
  async play(response: Response, signal: AbortSignal, present: () => void, text: string) {
    const ctx = this.enable()
    const phrase: Phrase = { parts: [], onset: Infinity, present }
    this.speech = phrase
    const gain = ctx.createGain()
    gain.connect(this.panner!)
    const waiting: AudioBuffer[] = []
    const speed = 1.041
    let wake: number | undefined
    let end = 0, volume = Infinity, firstArrival = 0, buffered = 0
    const active = () => this.speech === phrase && !signal.aborted && !this.muted && ctx.state === 'running'
    const schedule = () => {
      for (const audio of waiting) {
        const node = ctx.createBufferSource()
        node.buffer = audio
        node.playbackRate.value = speed
        const mouth = lipTrack(audio.getChannelData(0), audio.sampleRate)
        const start = Math.max(ctx.currentTime + 0.008, end)
        // Keep one gain envelope across chunk boundaries. The audio clock
        // determines both playback and lip sync, even when frames are slow.
        if (!end) gain.gain.value = mouth.gain
        else if (mouth.gain < volume) gain.gain.setTargetAtTime(mouth.gain, start, 0.025)
        volume = Math.min(volume, mouth.gain)
        node.connect(gain)
        if (phrase.onset === Infinity) phrase.onset = start + speechOnset(audio, node.playbackRate.value)
        end = start + audio.duration / node.playbackRate.value
        phrase.parts.push({ node, start, end, mouth })
        node.onended = () => node.disconnect()
        node.start(start)
      }
      waiting.length = 0
    }
    try {
      for await (const audio of voiceBuffers(ctx, response)) {
        clearTimeout(wake)
        if (!active()) return
        waiting.push(audio)
        // Measure the arrival rate after the first packet. Its leading
        // silence was trimmed, so its duration is not a reliable clock.
        if (!end) {
          buffered += audio.duration / speed
          if (waiting.length === 1) {
            firstArrival = ctx.currentTime
            continue
          }
          const elapsed = ctx.currentTime - firstArrival
          const delay = speechWait(text, buffered, waiting[0].duration / speed, elapsed)
          if (delay > 0) {
            // Once we have measured two intervals, don't round a
            // short wait up to the next whole packet. Recheck on arrival.
            if (waiting.length >= 3 && delay < elapsed / (waiting.length - 1)) {
              wake = window.setTimeout(() => {
                if (active()) schedule()
              }, delay * 1000)
            }
            continue
          }
        }
        schedule()
      }
      clearTimeout(wake)
      if (!active()) return
      schedule()
      if (phrase.parts.length) await new Promise<void>((resolve) => { phrase.drained = resolve })
    } finally {
      clearTimeout(wake)
      if (this.speech === phrase) this.stop()
      gain.disconnect()
    }
  }
  // The wind chime takes the last beat. Stop disconnects this phrase,
  // including strings already scheduled in the audio graph.
  async interlude(signal: AbortSignal) {
    const ctx = this.ctx
    if (!ctx || ctx.state !== 'running' || this.muted || signal.aborted) return
    const bus = ctx.createGain()
    bus.connect(this.master!)
    const end = playGuitar(ctx, bus)
    await new Promise<void>((done) => {
      const timer = setTimeout(done, Math.max(0, end - ctx.currentTime) * 1000)
      signal.addEventListener(
        'abort',
        () => {
          clearTimeout(timer)
          bus.disconnect()
          done()
        },
        { once: true },
      )
    })
  }
  effect(name: EventName) {
    if (!this.ctx || this.muted) return
    const ctx = this.ctx
    if (name === 'music') {
      playGuitar(ctx, this.master!)
      return
    }
    if (name === 'hand') palmTap(ctx, this.master!)
    if (name === 'hang' || name === 'keepsake') name = 'chime'
    if (name === 'pick') bell(ctx, this.master!, [880, 1174.66, 1318.51])
    if (name === 'chime') {
      bell(ctx, this.master!, [1318.51, 1975.53, 2637.02], 0.029)
      return ctx.state === 'running'
    }
    if (name === 'tea') bell(ctx, this.master!, [740, 988], 0.026)
  }

  async open(signal: AbortSignal, onFrame: (frame: Int16Array) => void, onEnded: () => void) {
    const ctx = this.enable()
    if (!navigator.mediaDevices?.getUserMedia || !ctx.audioWorklet) throw Error('secure')
    this.registered ??= ctx.audioWorklet.addModule('/pcm.js').catch((error) => {
      this.registered = undefined
      throw error
    })
    await this.registered
    signal.throwIfAborted()
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      video: false,
    })
    if (signal.aborted) {
      stream.getTracks().forEach((track) => track.stop())
      return
    }
    this.mic = stream
    stream.getAudioTracks()[0].onended = onEnded
    this.node = new AudioWorkletNode(ctx, 'mate-pcm')
    this.node.port.onmessage = (e) => onFrame(e.data)
    this.input = ctx.createMediaStreamSource(stream)
    this.input.connect(this.node)
    this.node.connect(ctx.destination)
  }
  close() {
    this.input?.disconnect()
    this.input = undefined
    this.node?.port.postMessage('stop')
    this.node?.port.close()
    this.node?.disconnect()
    this.node = undefined
    this.mic?.getTracks().forEach((track) => {
      track.onended = null
      track.stop()
    })
    this.mic = undefined
  }
}
