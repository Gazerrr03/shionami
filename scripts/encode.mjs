// Encode only a complete sequence from the same packed Blender film.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { strict as assert } from 'node:assert'
import { join } from 'node:path'

const selection = process.argv[2] || 'evening'
assert.ok(['evening', 'window'].includes(selection), 'Choose evening or window')
const name = selection === 'window' ? 'Window' : 'Evening'
const suffix = selection === 'window' ? '-window' : ''
const source = '.work/cinema' + suffix
const meta = JSON.parse(readFileSync(join(source, 'current.json'), 'utf8'))
const { count, fps, folder } = meta
assert.match(folder, /^[a-f0-9]{16}$/)
assert.ok(Number.isInteger(count) && count > 0 && fps === 24)
const sha = (file) => createHash('sha256').update(readFileSync(file)).digest('hex')
assert.equal(
  meta.scene,
  sha('studio/' + name + '.blend'),
  'The film has changed. Render the current scene before encoding.',
)
const frames = join(source, folder)
for (let i = 1; i <= count; i++) {
  const name = join(frames, String(i).padStart(4, '0') + '.jpg')
  const jpg = readFileSync(name)
  assert.ok(
    jpg.length > 4 && jpg.readUInt16BE(0) === 0xffd8 && jpg.readUInt16BE(jpg.length - 2) === 0xffd9,
    'Unfinished frame ' + name,
  )
}
// End the sequence at EOF. A video frame limit can truncate the sound by
// the encoder's look-ahead even when the audio mix is exactly the right length.
assert.ok(!existsSync(join(frames, String(count + 1).padStart(4, '0') + '.jpg')), 'Extra frame after end')
const encoded = join(frames, name + '.mp4')
const out = 'output/showcase/' + name + '.mp4'
const run = (args) =>
  execFileSync('scripts/ffmpeg.sh', ['-nostdin', '-loglevel', 'error', '-xerror', ...args], {
    stdio: 'inherit',
  })
run([
  '-y',
  '-framerate',
  String(fps),
  '-start_number',
  '1',
  '-i',
  join(frames, '%04d.jpg'),
  '-i',
  join(frames, 'audio.wav'),
  '-vf',
  'scale=in_range=full:out_range=tv:out_color_matrix=bt709,format=yuv420p',
  '-colorspace',
  'bt709',
  '-color_primaries',
  'bt709',
  '-color_trc',
  'bt709',
  '-c:v',
  'libx264',
  '-threads',
  '4',
  '-preset',
  'medium',
  '-crf',
  '16',
  '-c:a',
  'aac',
  '-b:a',
  '160k',
  '-movflags',
  '+faststart',
  encoded,
])
run(['-i', encoded, '-map', '0:v', '-map', '0:a', '-f', 'null', '-'])
const duration = count / fps
const sound = execFileSync(
  'scripts/ffmpeg.sh',
  [
    '-nostdin',
    '-v',
    'error',
    '-xerror',
    '-i',
    encoded,
    '-vn',
    '-ac',
    '1',
    '-ar',
    '16000',
    '-f',
    's16le',
    '-',
  ],
  { maxBuffer: (duration + 2) * 32000 },
)
const audioSeconds = sound.length / 32000
assert.ok(Math.abs(audioSeconds - duration) < 1 / fps, 'Decoded sound must end within one video frame')
mkdirSync('output/showcase', { recursive: true })
mkdirSync('output/qa', { recursive: true })
renameSync(encoded, out)
writeFileSync(
  'output/qa/movie' + suffix + '.json',
  JSON.stringify({ ...meta, audioSeconds, sha256: sha(out), bytes: statSync(out).size }, null, 2) + '\n',
)
console.log(out, count + ' frames', meta.width + '×' + meta.height)
