// 《给窗留一条缝》. Render a clean electric guitar once for all devices.
// Each note has two pickups, an initial pitch bend, a little pick noise
// and independent decay for each partial. No samples or network requests.
import { execFileSync } from 'node:child_process'
import { mkdirSync, renameSync } from 'node:fs'
import { length, score } from '../src/game/recital.ts'

const { sin, cos, PI, exp, min, max, tanh } = Math
const rate = 48000,
  tau = PI * 2,
  frames = Math.round(rate * length)
const dry = new Float32Array(frames)
let seed = 782
const noise = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 2147483648 - 1

function pluck({ string, fret, midi, time, chord, bar }, index) {
  const start = Math.round(time * rate)
  const after = score.slice(index + 1)
  const next = after.find((n) => n.string === string)
  const change = after.find((n) => n.chord !== chord)
  // Open bass strings are allowed to ring across chord changes.
  const stop = min((next?.time ?? length) - 0.017, change && fret ? change.time - 0.099 : length) - time
  const n = min(frames - start, Math.ceil(rate * (stop + 0.33)))
  const f = 440 * 2 ** ((midi - 69) / 12) * (1 + 0.00145 * noise())
  const voice =
    (string <= 2 ? 1.29 : string === 5 ? 0.905 : string === 4 ? 0.805 : 0.736) *
    (1 + noise() * 0.102) *
    [0.88, 0.94, 1, 0.85, 1, 1.03, 1.12, 0.86][bar]
  const ratio = 2 ** (fret / 12),
    pick = (0.144 + noise() * 0.011) * ratio
  const tone = new Float32Array(n)
  for (let h = 1; h * f < 8300; h++) {
    // A triangular initial displacement, measured as velocity at both pickups.
    const pickup = 0.74 * sin(PI * h * 0.216 * ratio) + 0.26 * sin(PI * h * 0.063 * ratio)
    const amp = (sin(PI * h * pick) * pickup) / (h ** 1.47 * (1 + ((f * h) / 2450) ** 2))
    const pitch = tau * f * h * (1 + 0.000052 * h * h)
    const decay = exp(-(1.02 + 0.266 * h + 0.011 * h * h) / rate)
    let level = amp,
      bend = 0.0083
    const relax = exp(-19 / rate)
    for (let k = 0, phase = 0; k < n; k++) {
      phase += (pitch / rate) * (1 + bend)
      tone[k] += level * (0.86 * cos(phase) + 0.236 * cos(1.0028 * phase + 0.34 * h))
      level *= decay
      bend *= relax
    }
  }
  // Fractional delay line for the short rasp of the actual string.
  const period = rate / f - 0.5,
    lag = Math.floor(period),
    part = period - lag
  const grain = new Float32Array(n)
  let texture = 0,
    avg = 0
  for (let i = 0; i < lag + 2; i++) {
    texture += 0.53 * (noise() - texture)
    grain[i] = texture
    avg += texture / (lag + 2)
  }
  for (let i = 0; i < lag + 2; i++) grain[i] -= avg
  for (let i = lag + 2; i < n; i++) {
    const j = i - lag
    grain[i] = 0.495 * ((1 - part) * grain[j] + grain[j - 1] + part * grain[j - 2])
  }
  let soft = 0,
    sharp = 0
  for (let k = 0; k < n; k++) {
    const t = k / rate,
      v = noise()
    soft += 0.085 * (v - soft)
    sharp += 0.39 * (v - sharp)
    const tap = 0.142 * (sharp - soft) * exp(-103 * t) + 0.319 * grain[k] * exp(-8 * t)
    const attack = (1 - exp(-782 * t)) * (1 + 0.14 * exp(-32 * t))
    dry[start + k] += voice * (tone[k] + tap) * attack * exp(-15 * max(0, t - stop))
  }
  // Light finger slide in the space before a new chord.
  const previous = score[index - 1]
  if (!previous || previous.chord === chord) return
  const duration = min(0.16, (time - previous.time) * 0.43)
  const from = start - Math.round(rate * (duration + 0.037))
  const fretDelta = chord - previous.chord
  for (let k = 0; k < duration * rate; k++) {
    const t = k / rate,
      u = t / duration
    const chirp = sin(tau * t * (820 + u * 61 * fretDelta))
    dry[from + k] += 0.011 * sin(PI * u) ** 2 * (noise() + chirp * 0.52)
  }
}

score.forEach(pluck)

// Early reflections from the walls followed by a soft stereo room tail.
const left = new Float32Array(frames),
  right = new Float32Array(frames)
for (const [i, delay] of [593, 1147, 1871, 2543, 2969, 3617, 4327, 5119].entries()) {
  let filtered = 0
  const send = i % 2 ? left : right
  const echo = new Float32Array(delay)
  for (let k = 0; k < frames; k++) {
    const tap = k % delay
    filtered += 0.42 * (echo[tap] - filtered)
    echo[tap] = dry[k] + filtered * 0.738
    send[k] += filtered * (0.222 - 0.01 * i)
  }
}
const pcm = Buffer.alloc(frames * 4)
let peak = 0,
  energy = 0
for (let i = 0; i < frames; i++) {
  const fade = min(1, (frames - i) / (0.87 * rate))
  const sample = (room) => {
    const y = 0.91 * tanh(0.715 * (dry[i] + room)) * fade
    peak = max(peak, Math.abs(y))
    energy += y * y
    return Math.round(y * 32767)
  }
  pcm.writeInt16LE(sample(left[i]), 4 * i)
  pcm.writeInt16LE(sample(right[i]), 4 * i + 2)
}
mkdirSync('public/audio', { recursive: true })
mkdirSync('.work', { recursive: true })
const temp = 'public/audio/guitar.tmp.mp3'
execFileSync(
  'scripts/ffmpeg.sh',
  [
    '-y',
    '-loglevel',
    'error',
    '-f',
    's16le',
    '-ar',
    String(rate),
    '-ac',
    '2',
    '-i',
    'pipe:0',
    '-map',
    '0:a',
    '-c:a',
    'pcm_s16le',
    '.work/recital.wav',
    '-map',
    '0:a',
    '-c:a',
    'libmp3lame',
    '-b:a',
    '192k',
    '-metadata',
    'title=给窗留一条缝',
    '-metadata',
    'album=潮间',
    temp,
  ],
  { input: pcm },
)
renameSync(temp, 'public/audio/guitar.mp3')
console.log(
  '给窗留一条缝',
  score.length + ' notes',
  length + ' s',
  (20 * Math.log10(peak)).toFixed(2) + ' dBFS peak',
  (10 * Math.log10(energy / (2 * frames))).toFixed(2) + ' dBFS rms',
)
