// Startup and synthesis must check the same local files. A partial download
// already creates the hub directory, long before the weights are usable.
import { createHash } from 'node:crypto'
import { readFileSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

export const chineseModel = 'mlx-community/Qwen3-TTS-12Hz-0.6B-Base-8bit'
export const chinesePython = '.local/speech/tts-venv/bin/python'
export const chineseRefAudio = '.local/speech/voice-ref.wav'
export const chineseRefMeta = '.local/speech/voice-ref.json'
const hub = process.env.HF_HUB_CACHE || join(process.env.HF_HOME || join(homedir(), '.cache/huggingface'), 'hub')
export const chineseCache = join(hub, 'models--' + chineseModel.replace('/', '--'))

export function installed(path) {
  const file = statSync(path, { throwIfNoEntry: false })
  return Boolean(file?.isFile() && file.size > 0)
}

export function chineseSnapshot(cache = chineseCache) {
  const main = join(cache, 'refs/main')
  if (!installed(main)) return
  const revision = readFileSync(main, 'utf8').trim()
  if (!/^[a-f0-9]{40}$/.test(revision)) return
  const root = join(cache, 'snapshots', revision)
  const files = [
    'config.json', 'generation_config.json', 'model.safetensors',
    'tokenizer_config.json', 'vocab.json', 'merges.txt',
    'speech_tokenizer/config.json', 'speech_tokenizer/model.safetensors',
    'speech_tokenizer/preprocessor_config.json',
  ]
  if (files.every((name) => installed(join(root, name)))) return root
}

// Anchor changes must invalidate pre-recorded lines, including changes of
// transcript or seed. This identifier is local and never sent to clients.
export function referenceId(audio = chineseRefAudio, metadata = chineseRefMeta) {
  if (!installed(audio) || !installed(metadata)) return
  try {
    const { ref_text, seed = 27 } = JSON.parse(readFileSync(metadata, 'utf8'))
    if (typeof ref_text !== 'string' || !ref_text.trim() || !Number.isSafeInteger(seed)) return
    return createHash('sha256').update(readFileSync(audio))
      .update(JSON.stringify([ref_text.trim(), seed])).digest('hex')
  } catch {
    return undefined
  }
}

export const chinesePath = chineseSnapshot()
export const hasChineseModel = installed(chinesePython) && Boolean(chinesePath)
export const chineseAnchor = referenceId()
export const hasChineseVoice = hasChineseModel && Boolean(chineseAnchor)
