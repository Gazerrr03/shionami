// Only raw PCM reaches the recognizer. No microphone recordings are saved.
import { existsSync, readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import sherpa from 'sherpa-onnx-node'

const dir = '.local/speech'
const zipformer = join(dir, 'sherpa-onnx-zipformer-ctc-zh-int8-2025-07-03')
const small = join(dir, 'sherpa-onnx-paraformer-zh-small-2024-03-09')
const asr = existsSync(join(zipformer, 'model.int8.onnx')) ? zipformer : small
const tts = join(dir, 'vits-melo-tts-zh_en')
const { OfflineRecognizer, OfflineTts } = sherpa
let recognizer, voice
export const hasSpeech = [
  join(asr, 'model.int8.onnx'),
  join(asr, 'tokens.txt'),
  join(tts, 'model.onnx'),
  join(tts, 'tokens.txt'),
  join(tts, 'lexicon.txt'),
].every((f) => existsSync(f))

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

function openVoice() {
  return OfflineTts.createAsync({
    model: {
      vits: {
        model: join(tts, 'model.onnx'),
        tokens: join(tts, 'tokens.txt'),
        lexicon: join(tts, 'lexicon.txt'),
        noiseScale: 0.52,
        noiseScaleW: 0.67,
      },
      numThreads: 4,
      provider: 'cpu',
    },
    ruleFsts: ['date', 'phone', 'number'].map((n) => join(tts, n + '.fst')).join(','),
    maxNumSentences: 1,
  })
}

export function warmup() {
  if (!hasSpeech) return
  recognizer ??= openRecognizer()
  voice ??= openVoice()
  return Promise.all([recognizer, voice])
}

export async function recognize(samples, model = recognizer) {
  const engine = await model
  const stream = engine.createStream()
  stream.acceptWaveform({ sampleRate: 16000, samples })
  const { text } = await engine.decodeAsync(stream)
  return text.trim()
}

// The bundled Chinese voice defaults to dàn and diào for isolated characters.
// Give only the voice a reading hint. Never rewrite dialogue, captions or ASR.
export function pronunciation(text) {
  return text
    .replace(/调(?=弦)/g, '条')
    .replace(/弹(?=给|错|过|琴|奏|吉他|一小?段|一遍|一会|一?首|两下|几个音|，琴)/g, '谈')
}

export async function synthesize(text, speed = 1) {
  voice ??= openVoice()
  const engine = await voice
  const spoken = pronunciation(text)
    .replace(/[—–]+/g, '，')
    .replace(/[^\p{Script=Han}A-Za-z0-9，。？！.,!?：；…\s]/gu, ' ')
    .trim()
  if (!spoken) throw Error('unsupported')
  const { sampleRate, samples } = await engine.generateAsync({ text: spoken, sid: 0, speed })
  return { sampleRate, samples }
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
    .update([tts, pace(mood), pronunciation(text)].join('/'))
    .digest('hex')
  return '.local/lines/' + hash + '.wav'
}

export function preset(line) {
  const path = presetPath(line)
  return existsSync(path) ? readFileSync(path) : null
}
