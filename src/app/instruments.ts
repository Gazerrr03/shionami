// Small in-memory instruments keep interactions immediate and repeatable.
type Destination = AudioNode

export function palmTap(ctx: AudioContext, out: Destination) {
  const length = Math.round(0.102 * ctx.sampleRate)
  const audio = ctx.createBuffer(1, length, ctx.sampleRate)
  const pcm = audio.getChannelData(0)
  for (let i = 0; i < length; i++) {
    const t = i / ctx.sampleRate
    pcm[i] =
      (0.6 * Math.random() - 0.3) * Math.exp(-t * 100) + 0.173 * Math.sin(1210 * t) * Math.exp(-t * 73)
  }
  const source = ctx.createBufferSource(),
    filter = ctx.createBiquadFilter()
  filter.type = 'lowpass'
  filter.frequency.value = 3100
  source.buffer = audio
  source.connect(filter).connect(out)
  source.start()
}

function string(ctx: AudioContext, out: Destination, frequency: number, at: number, volume: number) {
  const rate = ctx.sampleRate
  const samples = ctx.createBuffer(1, Math.ceil(rate * 2.61), rate)
  const sound = samples.getChannelData(0)
  const period = rate / frequency - 0.5,
    lag = Math.floor(period),
    mix = period - lag
  // Karplus–Strong. The initial pick noise circulates through a low-pass filter.
  for (let i = 0; i <= lag + 1; i++) sound[i] = Math.random() * 1.6 - 0.8
  let low = 0
  for (let i = lag + 2; i < sound.length; i++) {
    const j = i - lag
    const a = (sound[j] + sound[j - 1]) * 0.5
    const b = (sound[j - 1] + sound[j - 2]) * 0.5
    low = 0.995 * (a + (b - a) * mix)
    sound[i] = low
  }
  const gain = ctx.createGain(),
    source = ctx.createBufferSource()
  const body = ctx.createBiquadFilter()
  body.type = 'lowpass'
  body.frequency.value = 2480
  gain.gain.setValueAtTime(0.001, at)
  gain.gain.exponentialRampToValueAtTime(volume, at + 0.007)
  gain.gain.exponentialRampToValueAtTime(0.003, at + 2.51)
  source.buffer = samples
  source.connect(body).connect(gain).connect(out)
  source.start(at)
}
export function playGuitar(ctx: AudioContext, out: Destination) {
  // Original Dmaj9 arpeggio. Slightly late upper notes and alternating bass.
  const pitches = [
    146.83, 220, 293.66, 369.99, 440, 554.37, 329.63, 440, 123.47, 246.94, 369.99, 440, 493.88, 369.99,
    293.66,
  ]
  const start = ctx.currentTime + 0.014
  for (const [i, f] of pitches.entries())
    string(ctx, out, f, start + 0.228 * i + 0.016 * Math.sin(i * 1.83), i % 4 === 0 ? 0.247 : 0.172)
  return start + pitches.length * 0.228
}

export function bell(ctx: AudioContext, out: Destination, notes: number[], volume = 0.046) {
  for (const [i, f] of notes.entries()) {
    const at = ctx.currentTime + i * 0.067
    for (const [multiple, level] of [
      [1, 1],
      [2.091, 0.183],
      [3.275, 0.074],
    ]) {
      const gain = ctx.createGain(),
        osc = ctx.createOscillator()
      osc.frequency.value = f * multiple
      gain.gain.setValueAtTime(0.0001, at)
      gain.gain.exponentialRampToValueAtTime(volume * level, at + 0.008)
      gain.gain.exponentialRampToValueAtTime(0.0001, at + 2.39 / multiple)
      osc.connect(gain).connect(out)
      osc.start(at)
      osc.stop(at + 2.41)
    }
  }
}
