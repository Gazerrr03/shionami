// 风停以前 · original 16-bar instrumental. MIDI pitches, one row per bar.
// [bass, chord voicing, melody in eighths]. Zero sustains, -1 is a rest.
import { execFileSync } from 'node:child_process'
import { mkdirSync, renameSync } from 'node:fs'

const score = [
  [38, [54, 57, 61, 64], [-1, 69, 73, 0, 76, 0, 73, 69]], // Dmaj9
  [37, [52, 57, 59, 64], [71, 0, 0, 69, 64, 0, 0, -1]], // Aadd9/C#
  [35, [50, 57, 61, 66], [66, 0, 69, 71, 0, 73, 0, 69]], // Bm9
  [33, [50, 54, 57, 61], [64, 0, 0, -1, -1, 64, 66, 69]],
  [31, [47, 54, 57, 62], [71, 0, 0, 73, 74, 0, 0, 69]], // Gmaj9
  [30, [50, 57, 61, 64], [66, 0, 0, 64, 62, 0, 0, -1]],
  [28, [47, 54, 55, 62], [-1, 59, 62, 66, 69, 0, 67, 0]], // Em9
  [33, [49, 55, 59, 66], [64, 0, 0, 0, -1, 64, 66, 0]], // A13
  [38, [54, 57, 61, 64], [69, 0, 73, 0, 76, 0, 78, 76]],
  [37, [52, 57, 59, 64], [73, 0, 71, 0, 69, 0, 64, 0]],
  [35, [50, 57, 61, 66], [66, 0, 69, 71, 0, 73, 0, 76]],
  [33, [50, 54, 57, 61], [78, 0, 0, 76, 73, 0, 69, 0]],
  [31, [47, 54, 57, 62], [71, 0, 0, 69, 67, 0, 66, 62]],
  [30, [50, 57, 61, 64], [64, 0, 0, -1, -1, 62, 64, 66]],
  [33, [50, 55, 59, 64], [69, 0, 0, 71, 0, 69, 0, 64]],
  [38, [50, 54, 57, 61, 64], [62, 0, 0, 0, 0, 0, 0, 0]],
]
const rate = 32000,
  beat = 60 / 82,
  size = Math.ceil(rate * (score.length * 4 * beat + 3))
const left = new Float32Array(size),
  right = new Float32Array(size)
const { sin, cos, PI, exp, min, tanh } = Math
const circle = 2 * PI
let seed = 808
const noise = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2147483648 - 1
const keys = (phase, t) =>
  sin(phase + 1.03 * exp(-4 * t) * sin(phase * 2.002)) +
  0.28 * sin(phase * 1.0021) +
  0.126 * exp(-8 * t) * sin(phase * 6.968)
const bass = (phase, t) =>
  sin(phase) + 0.42 * sin(phase * 2) * exp(-1.2 * t) + 0.12 * sin(3 * phase) * exp(-4 * t)
const lead = (phase, t) =>
  sin(phase + 0.14 * sin(29 * t) * min(1, t * 2) + 0.74 * sin(phase) * exp(-3 * t)) +
  0.217 * sin(phase * 0.997 + 0.35) +
  0.092 * exp(-2.5 * t) * sin(phase * 3.002)
function note(instrument, midi, when, beats, level, pan) {
  const start = Math.floor((0.198 + when * beat) * rate)
  const hold = beats * beat,
    release = instrument === bass ? 0.091 : 0.348
  const length = min(size - start, Math.floor((hold + release * 5) * rate))
  const step = (circle * 440 * 2 ** ((midi - 69) / 12)) / rate
  const l = cos(((pan + 1) * PI) / 4) * level,
    r = sin(((pan + 1) * PI) / 4) * level
  for (let i = 0; i < length; i++) {
    const t = i / rate,
      attack = 1 - exp(-t * (instrument === lead ? 120 : 260))
    const x =
      instrument(i * step, t) *
      attack *
      exp(-t * (instrument === bass ? 1.43 : 0.93) - Math.max(0, t - hold) / release)
    left[i + start] += x * l
    right[i + start] += x * r
  }
}
function brush(when, level, kick = false) {
  const start = Math.floor((0.198 + when * beat) * rate)
  let high = 0,
    low = 0
  for (let i = 0; i < rate * 0.5; i++) {
    const t = i / rate,
      w = noise()
    high += 0.49 * (w - high)
    low += 0.173 * (high - low)
    const x = kick
      ? sin(circle * (52 * t + 0.94 * (1 - exp(-40 * t)))) * exp(-13 * t)
      : (high - low) * exp(-23 * t) + 0.147 * sin(1173 * t) * exp(-44 * t)
    left[start + i] += level * x
    right[start + i] += level * x * 0.93
  }
}
for (const [bar, [root, chord, melody]] of score.entries()) {
  const at = 4 * bar
  const full = bar >= 4 && bar < 15
  const intensity = full ? 1 : 0.82
  note(bass, root, at, 1.82, 0.28 * intensity, 0)
  if (full) {
    note(bass, root + 12, at + 2.55, 1, 0.16, 0.04)
    brush(at, 0.166, true)
    brush(at + 1.015, 0.101)
    brush(at + 2.53, 0.126, true)
    brush(at + 3.017, 0.099)
    for (let i = 0; i < 4; i++) brush(at + i + 0.55, 0.021)
  }
  for (const [i, pitch] of chord.entries()) {
    const pan = i % 2 ? 0.26 : -0.44
    note(keys, pitch, at + 0.04 * i, bar === 15 ? 4 : 1.87, 0.092 * intensity, pan)
    if (bar < 15) note(keys, chord[(i + 1) % chord.length], at + 2.017 + i * 0.48, 0.69, 0.066, -pan)
  }
  for (const [i, pitch] of melody.entries()) {
    if (pitch < 1) continue
    let length = 1
    while (melody[i + length] === 0) length++
    note(
      lead,
      pitch,
      at + 0.5 * i + (i % 2 ? 0.052 : 0) + 0.013 * noise(),
      length * 0.473,
      0.18 + noise() * 0.011,
      0.08,
    )
  }
}
// A small stereo room, followed by a soft peak limiter and the run-out groove.
const interleaved = Buffer.alloc(size * 4)
const taps = [0.092, 0.169, 0.275, 0.379].map((s) => Math.floor(rate * s))
let peak = 0
for (let i = 0; i < size; i++) {
  for (const [index, delay] of taps.entries()) {
    if (i > delay) {
      const amount = 0.115 / (1 + index * 0.27)
      left[i] += right[i - delay] * amount
      right[i] += left[i - delay + 251] * amount
    }
  }
  const crackle = noise() * (noise() > 0.9992 ? 0.025 : 0.00072)
  const envelope = min(1, i / 768, (size - i) / (rate * 2.3))
  for (const [c, y] of [left[i], right[i]].entries()) {
    const pcm = 0.98 * envelope * tanh(1.46 * y + crackle)
    peak = Math.max(peak, Math.abs(pcm))
    interleaved.writeInt16LE(Math.round(pcm * 32767), i * 4 + 2 * c)
  }
}
mkdirSync('public/audio', { recursive: true })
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
    '-c:a',
    'libmp3lame',
    '-b:a',
    '160k',
    '-metadata',
    'title=风停以前',
    '-metadata',
    'album=潮间',
    'public/audio/record.tmp.mp3',
  ],
  { input: interleaved },
)
renameSync('public/audio/record.tmp.mp3', 'public/audio/record.mp3')
console.log('风停以前', (size / rate).toFixed(2) + ' s', (20 * Math.log10(peak)).toFixed(1) + ' dBFS')
