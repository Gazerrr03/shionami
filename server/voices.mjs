// Startup and synthesis must check the same local files. A partial download
// already creates the hub directory, long before the weights are usable.
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { publishedVoice } from './voice-package.mjs'
import { active } from './project.mjs'

export const chineseModel = 'mlx-community/Qwen3-TTS-12Hz-0.6B-Base-8bit'
export const chinesePython = '.local/speech/tts-venv/bin/python'
// A present but incomplete override must not silently use somebody else's voice.
// Team installations may mount a read-only directory outside the public repository.
export function voiceFiles(mate, lang, root = '.', team = process.env.SHIONAMI_VOICE_DIR) {
  const binding = mate.voices[lang]
  if (!binding) return
  const local = join(root, '.local/voices', mate.id, binding.id)
  const reference = (dir, source) => ({
    source, audio: join(dir, 'voice-ref.wav'), meta: join(dir, 'voice-ref.json'),
  })
  if (existsSync(local)) return reference(local, 'local')
  if (mate.id === 'whale-01' && binding.id === 'whale-' + lang + '-v1') {
    const legacy = join(root, '.local/speech')
    if (lang === 'zh') {
      const files = reference(legacy, 'legacy')
      if (existsSync(files.audio) || existsSync(files.meta)) return files
    } else {
      for (const audio of [join(legacy, 'voice-D.wav'), join(root, 'server/voice-D.wav')])
        if (existsSync(audio)) return { source: 'legacy', audio }
    }
  }
  if (team) {
    const folder = join(team, mate.id, binding.id)
    if (existsSync(folder)) return reference(folder, 'team')
  }
  if (binding.bundled) {
    try {
      const { audio, meta } = publishedVoice(mate, lang, root)
      return { source: 'bundled', audio: join(root, audio), meta: join(root, meta) }
    } catch (error) {
      // A missing install can still use subtitles. Release checks report the precise cause.
      if (error.code !== 'ENOENT') return { source: 'invalid' }
    }
  }
  return reference(local, 'missing')
}

const zh = voiceFiles(active.mate, 'zh')
const ja = voiceFiles(active.mate, 'ja')
export const chineseRefAudio = zh.audio
export const chineseRefMeta = zh.meta
export const japaneseRefAudio = ja?.audio
export const japaneseRefMeta = ja?.meta
const hub = process.env.HF_HUB_CACHE || join(process.env.HF_HOME || join(homedir(), '.cache/huggingface'), 'hub')
export const chineseCache = join(hub, 'models--' + chineseModel.replace('/', '--'))

export function installed(path) {
  if (!path) return false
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
export const chineseAnchor = zh.audio && referenceId()
export const hasChineseVoice = hasChineseModel && Boolean(chineseAnchor)

// Japanese is installed separately and first loaded when used. The absence
// of this add-on never triggers a download on the normal launch path.
export const japanesePath = '.local/speech/gpt-sovits'
export const japanesePython = join(japanesePath, '.venv/bin/python')
export function japaneseModelInstalled(folder = japanesePath) {
  return [
    join(folder, '.venv/bin/python'),
    join(folder, 'source/GPT_SoVITS/module/models.py'),
    join(folder, 'weights/chinese-hubert-base/config.json'),
    join(folder, 'weights/chinese-hubert-base/pytorch_model.bin'),
    join(folder, 'weights/gsv-v2final-pretrained/s1bert25hz-5kh-longer-epoch=12-step=369668.ckpt'),
    join(folder, 'weights/gsv-v2final-pretrained/s2G2333k.pth'),
    join(folder, '.ready'),
  ].every(installed)
}
export const hasJapaneseModel = japaneseModelInstalled()
function referenceReady(files) {
  return Boolean(files?.audio && (files.meta ? referenceId(files.audio, files.meta) : installed(files.audio)))
}

export const hasJapaneseVoice = hasJapaneseModel && referenceReady(ja)

export function voiceStatus(mate) {
  return Object.entries(mate.voices).map(([language, binding]) => {
    const files = voiceFiles(mate, language)
    const reference = referenceReady(files)
    const model = language === 'zh' ? hasChineseModel : hasJapaneseModel
    return { mateId: mate.id, language, voiceId: binding.id, source: files.source, reference, model, ready: reference && model }
  })
}
