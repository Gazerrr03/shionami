// Re-run a small paired trial using the current recognizer. Both conditions
// use synthetic, gated speech. Reflections are added after endpointing.
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync, mkdirSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
const extra = process.argv.includes('--activities')
const clean = extra ? '.work/activities-clean' : '.work/synthetic1',
  room = extra ? '.work/activities-room' : '.work/acoustics'
const results = []
function trial(dir, voice) {
  const out = join(dir, voice ? 'system.json' : 'melo.json')
  const args = ['--experimental-strip-types', 'tests/voice.mjs', '--fixtures', dir, '--out', out]
  if (extra) args.push('--activities')
  if (voice) args.push('--voice', voice)
  execFileSync(process.execPath, args, { stdio: 'inherit' })
  const { summary } = JSON.parse(readFileSync(out))
  results.push({ environment: dir === room ? 'synthetic reflections + 18 dB SNR' : 'clean', ...summary })
}
const voices = [null, 'Tingting (Chinese (China mainland))']
for (const voice of voices) trial(clean, voice)
mkdirSync(room, { recursive: true })
let seed = 83938
for (const name of readdirSync(clean).sort()) {
  if (!name.endsWith('.pcm')) continue
  const b = readFileSync(join(clean, name))
  const src = new Int16Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length))
  const power = Math.sqrt(src.reduce((sum, x) => sum + x * x, 0) / src.length)
  const y = new Int16Array(src.length)
  for (let i = 0; i < src.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    const noise = (seed / 4294967296 - 0.5) * Math.sqrt(12) * power * 0.1259
    const out =
      0.7 *
      (src[i] +
        (src[i - 288] ?? 0) * 0.21 +
        (src[i - 1232] ?? 0) * 0.132 +
        (src[i - 2096] ?? 0) * 0.086 +
        noise)
    y[i] = Math.max(-32767, Math.min(32767, out))
  }
  writeFileSync(join(room, name), y)
}
for (const voice of voices) trial(room, voice)
writeFileSync(
  extra ? 'output/qa/activities.json' : 'output/qa/acoustics.json',
  JSON.stringify(results, null, 2) + '\n',
)
console.table(results)
