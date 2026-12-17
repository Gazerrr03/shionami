// Speech synthesis for the desk pet, in the main process.
//
// The pet must sound like the character in the room, so it does not carry its
// own copy of the voice: both resolve the published anchors through
// server/voices.mjs and synthesise with server/tts-worker.py. Three engines,
// best first, chosen per language:
//
//   zh  qwen3    Qwen3-TTS 0.6B on MLX + assets/mates/<mate>/voices/whale-zh-v1
//   ja  sovits   GPT-SoVITS v2        + assets/mates/<mate>/voices/whale-ja-v1
//   *   say      macOS built-in voice, always available, no downloads
//
// A language only reports an engine when its weights, python and reference
// audio are all present; otherwise it falls back to `say` instead of failing.
// Lines are cached by text *and* voice, so changing the voice never replays the
// previous timbre. Nothing leaves the machine.
import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  existsSync, mkdirSync, readFileSync, readdirSync,
  renameSync, statSync, unlinkSync, writeFileSync,
} from 'node:fs'
import { join } from 'node:path'
import { pcmToWav, wavDuration } from '../server/wav.mjs'
import { openWorker } from '../server/tts-worker-client.mjs'

const SAY_RATE = 195
const SAY_VOICE = { zh: process.env.PET_VOICE || 'Tingting', ja: process.env.PET_VOICE_JA || 'Kyoko' }
const SAMPLE = {
  zh: '今天海风好舒服呀，如果累了就先坐下来休息一会儿吧。',
  ja: 'ふふっ、今日はどんな一日だったの？',
}
const LABEL = {
  zh: '少女音色 · 中文',
  ja: '少女音色 · 日语',
  'zh:say': '系统音色 · 婷婷',
  'ja:say': '系统音色 · Kyoko',
}

// One voice binding, one set of anchors: the room owns the resolution rules
// (bundled anchor, .local override, team mount, legacy path), so the pet simply
// asks the room instead of guessing paths.
let room = null
try {
  const [voices, project] = await Promise.all([
    import('../server/voices.mjs'),
    import('../server/project.mjs'),
  ])
  room = { ...voices, mate: project.active.mate }
} catch (error) {
  console.warn('[pet] 房间语音配置未载入，只在系统音色上运行：' + (error?.message ?? error))
}

function anchorFor(mate, language, root) {
  if (!mate || typeof room?.voiceFiles !== 'function') return null
  let files
  try {
    files = room.voiceFiles(mate, language, root)
  } catch (error) {
    return null
  }
  if (!room.installed(files?.audio)) return null
  // Legacy Japanese recordings use the worker's default transcript.
  const id = files.meta
    ? room.referenceId(files.audio, files.meta)
    : createHash('sha256').update(readFileSync(files.audio)).digest('hex')
  if (!id) return null
  return { ...files, id, name: files.meta ? voiceName(files.meta, language) : LABEL[language] }
}

function voiceName(meta, language) {
  try {
    const spec = JSON.parse(readFileSync(meta, 'utf8'))
    return spec.name || LABEL[language]
  } catch {
    return LABEL[language]
  }
}

// A resident python worker. The handshake, the base64 PCM decode and the
// cancellation rules live in server/tts-worker-client.mjs, because the room's
// speech service needs exactly the same protocol.
class Worker {
  constructor({ python, script, args, cwd, label, log }) {
    this.python = python
    this.script = script
    this.args = args
    this.cwd = cwd
    this.label = label
    this.log = log
    this.handle = null
    this.warmed = false
  }

  ready() {
    if (this.handle) return this.handle
    const handle = openWorker({
      python: this.python,
      script: this.script,
      args: this.args,
      cwd: this.cwd,
      onClose: () => {
        if (this.handle !== handle) return
        this.handle = null
        this.warmed = false
      },
      onStderr: (text) => this.log(`[voice:${this.label}] ` + text.slice(0, 200)),
    }).then((worker) => {
      if (this.handle === handle) this.warmed = true
      return worker
    })
    this.handle = handle
    return handle
  }

  synth(text, timeoutMs) {
    return this.ready().then(async (worker) => {
      const { sampleRate, samples } = await worker.synthesize(text, { timeout: timeoutMs })
      return { wav: pcmToWav({ sampleRate, samples }), rate: sampleRate, parts: 1 }
    })
  }

  close() {
    this.handle?.then((worker) => worker.close()).catch(() => {})
    this.handle = null
    this.warmed = false
  }
}

export function createVoice({ cacheDir, repo, log = () => {} }) {
  mkdirSync(cacheDir, { recursive: true })
  const snapshot = room?.chineseSnapshot()
  const python = join(repo, '.local/speech/tts-venv/bin/python')
  const sovitsRoot = join(repo, '.local/speech/gpt-sovits')
  const sovitsPython = join(sovitsRoot, '.venv/bin/python')
  const anchors = {
    zh: anchorFor(room?.mate, 'zh', repo),
    ja: anchorFor(room?.mate, 'ja', repo),
  }
  const sovitsModel = Boolean(anchors.ja && room.japaneseModelInstalled(sovitsRoot))
  const hasSay = process.platform === 'darwin' && existsSync('/usr/bin/say')
  const engines = {
    zh: anchors.zh && snapshot && room.installed(python) ? 'qwen3' : hasSay ? 'say' : null,
    ja: anchors.ja && sovitsModel ? 'sovits' : hasSay ? 'say' : null,
  }
  const forced = process.env.PET_TTS // auto | system — a quick way to A/B the voice

  const workers = new Map()
  let queue = Promise.resolve()
  let lastError = ''

  function engineFor(language) {
    const engine = engines[language] || null
    if (!engine) return null
    return forced === 'system' ? (hasSay ? 'say' : null) : engine
  }

  function voiceFor(language) {
    const engine = engineFor(language)
    if (engine === 'qwen3' || engine === 'sovits') return anchors[language]?.name || LABEL[language]
    if (engine === 'say') return SAY_VOICE[language]
    return null
  }

  function languageOf(text, requested) {
    if (requested === 'zh' || requested === 'ja') return requested
    // Kana only appear in Japanese: the pet's own lines are Chinese, so this
    // stays out of the way unless a Japanese line is spoken.
    return /[\u3040-\u30ff]/.test(String(text || '')) ? 'ja' : 'zh'
  }

  function workerFor(language) {
    const engine = engineFor(language)
    if (engine !== 'qwen3' && engine !== 'sovits') return null
    if (workers.has(language)) return workers.get(language)
    const script = join(repo, 'server', 'tts-worker.py')
    const args =
      engine === 'qwen3'
        ? ['zh', snapshot, anchors.zh.audio, anchors.zh.meta, '--warm']
        : ['ja', sovitsRoot, anchors.ja.audio, anchors.ja.meta ?? '']
    const worker = new Worker({
      python: engine === 'qwen3' ? python : sovitsPython,
      script,
      args,
      cwd: repo,
      label: language + ':' + engine,
      log,
    })
    workers.set(language, worker)
    return worker
  }

  function name(text, language, engine, voice) {
    return (
      createHash('sha256')
        .update(JSON.stringify([engine, engine === 'say' ? voice : anchors[language].id, language, text]))
        .digest('hex')
        .slice(0, 32) + '.wav'
    )
  }

  function speakSay(text, language, file) {
    const voice = SAY_VOICE[language]
    return new Promise((resolve, reject) => {
      const temp = file + '.tmp.wav'
      execFile(
        '/usr/bin/say',
        ['-v', voice, '-r', String(SAY_RATE), '--file-format=WAVE', '--data-format=LEI16@22050', '-o', temp, text],
        { timeout: 15000 },
        (error) => {
          if (error) return reject(error)
          try {
            renameSync(temp, file)
            resolve(file)
          } catch (renameError) {
            reject(renameError)
          }
        },
      )
    })
  }

  async function synth(text, language, force = null) {
    const engine = force || engineFor(language)
    if (!engine) return null
    const voice = engine === 'say' ? SAY_VOICE[language] : voiceFor(language)
    const file = join(cacheDir, name(text, language, engine, voice))
    const existing = statSync(file, { throwIfNoEntry: false })
    if (existing?.isFile() && existing.size > 44) {
      return { file: name(text, language, engine, voice), duration: wavDuration(file) }
    }
    if (engine === 'say') {
      await speakSay(text, language, file)
    } else {
      const worker = workerFor(language)
      // The first line on a cold worker waits for the weights; after that a
      // missing packet for 30 s is a real stall.
      const result = await worker.synth(text, worker.warmed ? 30_000 : 120_000)
      writeFileSync(file, result.wav)
    }
    return { file: name(text, language, engine, voice), duration: wavDuration(file) }
  }

  function resultFor(text, language, engine) {
    const voice = engine === 'say' ? SAY_VOICE[language] : voiceFor(language)
    const file = name(text, language, engine, voice)
    const path = join(cacheDir, file)
    return {
      url: '/voice/' + file,
      duration: wavDuration(path),
      provider: engine,
      voice,
      language,
    }
  }

  function cacheInfo() {
    let files = 0
    let bytes = 0
    try {
      for (const entry of readdirSync(cacheDir)) {
        if (!entry.endsWith('.wav')) continue
        const info = statSync(join(cacheDir, entry), { throwIfNoEntry: false })
        if (!info?.isFile()) continue
        files += 1
        bytes += info.size
      }
    } catch {}
    return { files, bytes, dir: cacheDir }
  }

  const status = () => ({
    engines: { zh: engineFor('zh'), ja: engineFor('ja') },
    voices: { zh: voiceFor('zh'), ja: voiceFor('ja') },
    languages: {
      zh: {
        language: 'zh',
        engine: engineFor('zh'),
        voice: voiceFor('zh'),
        source: anchors.zh?.source ?? null,
        reference: anchors.zh?.audio ?? null,
        model: Boolean(snapshot),
        weights: snapshot,
        warm: workers.get('zh')?.warmed ?? false,
      },
      ja: {
        language: 'ja',
        engine: engineFor('ja'),
        voice: voiceFor('ja'),
        source: anchors.ja?.source ?? null,
        reference: anchors.ja?.audio ?? null,
        model: sovitsModel,
        weights: sovitsModel ? sovitsRoot : null,
        warm: workers.get('ja')?.warmed ?? false,
      },
    },
    fallback: { available: hasSay, voices: { ...SAY_VOICE } },
    cache: cacheInfo(),
    sample: { ...SAMPLE },
    lastError,
    forced: forced || 'auto',
  })

  const api = {
    get provider() {
      return engineFor('zh')
    },
    get voice() {
      return voiceFor('zh')
    },
    get ready() {
      return Boolean(engineFor('zh') || engineFor('ja'))
    },
    status,
    // One synthesis at a time: two at once would race on the cache and on the
    // single warmed decoder.
    speak(text, { language } = {}) {
      const clean = String(text || '').trim().slice(0, 160)
      if (!clean) return Promise.resolve(null)
      const target = languageOf(clean, language)
      const engine = engineFor(target)
      if (!engine) return Promise.resolve(null)
      const job = queue.then(() => synth(clean, target))
      queue = job.catch(() => {})
      return job
        .then((result) => (result ? resultFor(clean, target, engine) : null))
        .catch((error) => {
          lastError = String(error?.message || error)
          log('[voice] failed: ' + lastError)
          // A broken clone must never leave her mute: retry the same line on
          // the system voice once.
          if (engine === 'say' || !hasSay) return null
          const retry = queue.then(() => synth(clean, target, 'say'))
          queue = retry.catch(() => {})
          return retry.then(() => resultFor(clean, target, 'say')).catch(() => null)
        })
    },
    // Load the weights before the first line so she can answer immediately.
    prewarm(language = 'zh') {
      const worker = workerFor(language)
      if (!worker) return Promise.resolve(false)
      if (worker.warmed) return Promise.resolve(true)
      return worker.ready().then(
        () => {
          log(`[voice] ${language} 语音已就绪：${voiceFor(language)}`)
          return true
        },
        (error) => {
          lastError = String(error?.message || error)
          log('[voice] 预热失败：' + lastError)
          return false
        },
      )
    },
    clearCache() {
      const before = cacheInfo()
      try {
        for (const entry of readdirSync(cacheDir)) {
          if (entry.endsWith('.wav') || entry.endsWith('.tmp.wav')) unlinkSync(join(cacheDir, entry))
        }
      } catch {}
      return before
    },
    close() {
      for (const worker of workers.values()) worker.close()
      workers.clear()
    },
  }
  return api
}
