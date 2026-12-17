// Only raw PCM reaches the recognizer. No microphone recordings are saved.
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import {
  chineseModel, chinesePython, chinesePath, chineseAnchor, hasChineseVoice, chineseRefAudio, chineseRefMeta,
  japanesePath, japanesePython, hasJapaneseVoice, japaneseRefAudio, japaneseRefMeta,
} from './voices.mjs'
import { active } from './project.mjs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import sherpa from 'sherpa-onnx-node'
import { pronunciation, speechLanguage } from './language.mjs'
import { pcmToWav } from './wav.mjs'
import { openWorker } from './tts-worker-client.mjs'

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
  const args = [language, path, audio, meta ?? '']
  if (warm) args.push('--warm')
  return openWorker({ python, script: worker, args, onClose })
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

// Kept as the name the callers already use; the writer lives in wav.mjs.
export const wav = pcmToWav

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
