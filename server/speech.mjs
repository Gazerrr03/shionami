// Only raw PCM reaches the recognizer. No microphone recordings are saved.
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import {
  chineseModel, chinesePython, chinesePath, chineseAnchor, hasChineseVoice, chineseRefAudio, chineseRefMeta,
  japanesePath, japanesePython, hasJapaneseVoice, japaneseRefAudio, japaneseRefMeta,
} from './voices.mjs'
import { active } from './project.mjs'
import { dirname, join } from 'node:path'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'
import sherpa from 'sherpa-onnx-node'
import { pronunciation, speechLanguage } from './language.mjs'

const dir = '.local/speech'
const zipformer = join(dir, 'sherpa-onnx-zipformer-ctc-zh-int8-2025-07-03')
const small = join(dir, 'sherpa-onnx-paraformer-zh-small-2024-03-09')
const asr = existsSync(join(zipformer, 'model.int8.onnx')) ? zipformer : small
const server = dirname(fileURLToPath(import.meta.url))
const worker = join(server, 'tts-worker.py')
const chinese = { python: chinesePython, language: 'zh', path: chinesePath, audio: chineseRefAudio, meta: chineseRefMeta }
const japanese = { python: japanesePython, language: 'ja', path: japanesePath, audio: japaneseRefAudio, meta: japaneseRefMeta }
const voices = new Map()
const { OfflineRecognizer } = sherpa
let recognizer
export const hasRecognizer = [join(asr, 'model.int8.onnx'), join(asr, 'tokens.txt')].every((f) => existsSync(f))

export { hasRecognizer as hasSpeech }

export function openRecognizer(
  folder = asr,
  kind = folder === zipformer ? 'zipformerCtc' : 'paraformer',
) {
  return OfflineRecognizer.createAsync({
    featConfig: { sampleRate: 16000, featureDim: 80 },
    modelConfig: {
      [kind]: { model: join(folder, 'model.int8.onnx') },
      tokens: join(folder, 'tokens.txt'),
      numThreads: 3,
      provider: 'cpu',
    },
    decodingMethod: 'greedy_search',
  })
}

function openVoice({ python, language, path, audio, meta }, onClose, warm) {
  const args = [worker, language, path, audio, meta ?? '']
  if (warm) args.push('--warm')
  const child = spawn(python, args, { stdio: ['pipe', 'pipe', 'inherit'] })
  const pending = new Map()
  let nextId = 1

  // A ready, idle worker must not keep a CLI script (or a test) alive.
  function retain(active) {
    const method = active ? 'ref' : 'unref'
    for (const handle of [child, child.stdin, child.stdout]) handle[method]?.()
  }
  return new Promise((resolve, reject) => {
    const timeout = () => fail(Error(`${worker} timed out`))
    const loading = setTimeout(timeout, 120_000)
    const fail = (error) => {
      clearTimeout(loading)
      onClose()
      for (const item of pending.values()) {
        item.dispose()
        item.reject(error)
      }
      pending.clear()
      reject(error)
      if (child.exitCode === null && !child.killed) child.kill()
    }
    const ready = {
      synthesize(text, { onChunk, signal } = {}) {
        signal?.throwIfAborted()
        const id = nextId++
        retain(true)
        return new Promise((resolve, reject) => {
          const timer = setTimeout(timeout, 90_000)
          const cancel = () => child.stdin.write(JSON.stringify({ cancel: id }) + '\n')
          const dispose = () => {
            clearTimeout(timer)
            signal?.removeEventListener('abort', cancel)
          }
          pending.set(id, { resolve, reject, dispose, onChunk, signal })
          signal?.addEventListener('abort', cancel, { once: true })
          child.stdin.write(JSON.stringify({ id, text, stream: !!onChunk }) + '\n')
        })
      },
    }
    createInterface({ input: child.stdout }).on('line', (line) => {
      let msg
      try {
        msg = JSON.parse(line)
      } catch {
        return
      }
      if (msg.ready) {
        clearTimeout(loading)
        retain(false)
        resolve(ready)
        return
      }
      const req = pending.get(msg.id)
      if (!req) return
      if (req.onChunk && msg.pcm) {
        if (!req.signal?.aborted) req.onChunk({ sampleRate: msg.sampleRate, pcm: msg.pcm })
        return
      }
      pending.delete(msg.id)
      req.dispose()
      if (!pending.size) retain(false)
      if (req.signal?.aborted) return req.reject(req.signal.reason)
      if (msg.error) return req.reject(Error(msg.error))
      if (msg.done && req.onChunk) return req.resolve()
      const buf = Buffer.from(msg.pcm || '', 'base64')
      if (!buf.length || buf.length % 4 || !Number.isInteger(msg.sampleRate))
        return req.reject(Error('invalid audio'))
      const samples = new Float32Array(buf.buffer, buf.byteOffset, buf.byteLength / 4)
      req.resolve({ sampleRate: msg.sampleRate, samples })
    })
    child.stdin.on('error', fail)
    child.on('error', fail)
    child.on('close', (code) => fail(Error(`${worker} exited with code ${code}`)))
  })
}

function voice(profile, warm = false) {
  if (!voices.has(profile)) {
    const loading = openVoice(profile, () => {
      if (voices.get(profile) === loading) voices.delete(profile)
    }, warm)
    voices.set(profile, loading)
  }
  return voices.get(profile)
}

export function warmJapanese() {
  if (hasJapaneseVoice) return voice(japanese)
}

function microphone() {
  recognizer ??= openRecognizer().catch((error) => {
    recognizer = undefined
    throw error
  })
  return recognizer
}

export function warmup() {
  return Promise.all([hasRecognizer && microphone(), hasChineseVoice && voice(chinese, true)])
}

export async function recognize(samples, model) {
  const engine = await (model ?? microphone())
  const stream = engine.createStream()
  stream.acceptWaveform({ sampleRate: 16000, samples })
  const { text } = await engine.decodeAsync(stream)
  return text.trim()
}

export { pronunciation }

export async function synthesize(text, _speed = 1, language = speechLanguage(text), options) {
  const spoken = pronunciation(text, language)
  if (!/[\p{L}\d]/u.test(spoken)) throw Error('unsupported')
  if (language === 'ja') {
    if (!hasJapaneseVoice) throw Error('missing Japanese voice')
    return (await voice(japanese)).synthesize(spoken, options)
  }
  if (!hasChineseVoice) throw Error('missing voice')
  return (await voice(chinese)).synthesize(spoken, options)
}

export function wav({ sampleRate, samples, channels = 1 }) {
  const data = Buffer.alloc(44 + samples.length * 2)
  data.write('RIFF')
  data.writeUInt32LE(data.length - 8, 4)
  data.write('WAVEfmt ', 8)
  data.writeUInt32LE(16, 16)
  data.writeUInt16LE(1, 20)
  data.writeUInt16LE(channels, 22)
  data.writeUInt32LE(sampleRate, 24)
  data.writeUInt32LE(sampleRate * 2 * channels, 28)
  data.writeUInt16LE(channels * 2, 32)
  data.writeUInt16LE(16, 34)
  data.write('data', 36)
  data.writeUInt32LE(samples.length * 2, 40)
  for (let i = 0; i < samples.length; ++i) {
    data.writeInt16LE(32767 * Math.max(-1, Math.min(1, samples[i])), 44 + i * 2)
  }
  return data
}

export const pace = (mood) => (mood === 'care' ? 0.947 : mood === 'bright' ? 1.069 : 1)
// Files are created only from the public screenplay by scripts/prepare-lines.mjs.
export function presetPath({ text, mood }) {
  const hash = createHash('sha256')
    .update([active.mateId, active.mate.voices.zh.id, chineseModel, chineseAnchor, pace(mood), text].join('/'))
    .digest('hex')
  return '.local/lines/' + hash + '.wav'
}

export function preset(line) {
  if (!chineseAnchor || speechLanguage(line.text, line.language) !== 'zh') return null
  const path = presetPath(line)
  return existsSync(path) ? readFileSync(path) : null
}
