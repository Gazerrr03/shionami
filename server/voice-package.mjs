// Only an explicit role binding can add a public recording to a distribution.
import { createHash } from 'node:crypto'
import { readFileSync, realpathSync } from 'node:fs'
import { resolve } from 'node:path'

export function publishedVoice(mate, language, root = '.') {
  const binding = mate.voices[language]
  if (binding?.bundled !== true) return
  const slug = value => typeof value === 'string' && /^[a-z][a-z0-9-]{0,62}$/.test(value)
  if (!slug(mate.id) || !slug(binding.id)) throw Error('Invalid voice path')
  const base = realpathSync(root)
  const folder = 'assets/mates/' + mate.id + '/voices/' + binding.id
  const read = path => {
    const file = resolve(base, path)
    if (realpathSync(file) !== file) throw Error('Redirected voice file ' + path)
    return readFileSync(file)
  }
  const meta = folder + '/voice.json'
  const spec = JSON.parse(read(meta))
  if (spec.version !== 1 || spec.id !== binding.id || spec.language !== language ||
      spec.engine !== binding.engine || spec.distribution !== 'public' ||
      typeof spec.audio !== 'string' || !/^[\p{L}\p{N}_-]+\.wav$/u.test(spec.audio) ||
      typeof spec.ref_text !== 'string' || !spec.ref_text.trim() ||
      !Number.isSafeInteger(spec.seed ?? 27))
    throw Error('Invalid public voice manifest ' + meta)
  const audio = folder + '/' + spec.audio
  const bytes = read(audio)
  if (createHash('sha256').update(bytes).digest('hex') !== spec.sha256)
    throw Error('Voice checksum mismatch ' + audio)
  // Published anchors are canonical 16-bit, mono PCM WAV without metadata chunks.
  const rate = bytes.length >= 44 ? bytes.readUInt32LE(24) : 0
  const duration = (bytes.length - 44) / (rate * 2)
  if (!rate || bytes.toString('ascii', 0, 4) !== 'RIFF' || bytes.readUInt32LE(4) !== bytes.length - 8 ||
      bytes.toString('ascii', 8, 16) !== 'WAVEfmt ' || bytes.readUInt32LE(16) !== 16 ||
      bytes.readUInt16LE(20) !== 1 || bytes.readUInt16LE(22) !== 1 ||
      bytes.readUInt32LE(28) !== rate * 2 || bytes.readUInt16LE(32) !== 2 || bytes.readUInt16LE(34) !== 16 ||
      bytes.toString('ascii', 36, 40) !== 'data' || bytes.readUInt32LE(40) !== bytes.length - 44 ||
      bytes.length <= 44 || bytes.length % 2 || rate !== spec.sampleRate ||
      (language === 'zh' ? rate !== 24000 : duration < 3 || duration > 10))
    throw Error('Invalid voice WAV ' + audio)
  return { audio, meta }
}
