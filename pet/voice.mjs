// Speech synthesis for the desk pet, in the main process.
//
// Two providers, best first:
//   qwen3  the game's own Qwen3-TTS clone. Needs `.local/speech/voice-ref.wav`
//          (and `voice-ref.json`) plus the installed weights, i.e. the same
//          reference voice the room uses.
//   say    macOS built-in Chinese voice. Always available, no downloads.
// Lines are cached by content, so a repeated phrase costs nothing after the
// first play. Nothing leaves the machine.
import { execFile, spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, readSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

const SAY_RATE = 195
const QWEN_MODEL = 'mlx-community/Qwen3-TTS-12Hz-0.6B-Base-8bit'
const QWEN_FILES = [
  'config.json', 'generation_config.json', 'model.safetensors',
  'tokenizer_config.json', 'vocab.json', 'merges.txt',
  'speech_tokenizer/config.json', 'speech_tokenizer/model.safetensors',
  'speech_tokenizer/preprocessor_config.json',
]

function qwenModelPath() {
  const hub = process.env.HF_HUB_CACHE || join(process.env.HF_HOME || join(homedir(), '.cache/huggingface'), 'hub')
  const cache = join(hub, 'models--' + QWEN_MODEL.replace('/', '--'))
  const refs = join(cache, 'refs/main')
  if (!existsSync(refs)) return null
  const revision = readFileSync(refs, 'utf8').trim()
  if (!/^[a-f0-9]{40}$/.test(revision)) return null
  const root = join(cache, 'snapshots', revision)
  return QWEN_FILES.every((name) => existsSync(join(root, name))) ? root : null
}

function wavFromFloat32(parts, sampleRate) {
  let total = 0
  for (const part of parts) total += part.length
  const buffer = Buffer.alloc(44 + total * 2)
  buffer.write('RIFF', 0)
  buffer.writeUInt32LE(36 + total * 2, 4)
  buffer.write('WAVE', 8)
  buffer.write('fmt ', 12)
  buffer.writeUInt32LE(16, 16)
  buffer.writeUInt16LE(1, 20)
  buffer.writeUInt16LE(1, 22)
  buffer.writeUInt32LE(sampleRate, 24)
  buffer.writeUInt32LE(sampleRate * 2, 28)
  buffer.writeUInt16LE(2, 32)
  buffer.writeUInt16LE(16, 34)
  buffer.write('data', 36)
  buffer.writeUInt32LE(total * 2, 40)
  let offset = 44
  for (const part of parts) {
    for (let i = 0; i < part.length; i++) {
      const value = Math.max(-1, Math.min(1, part[i]))
      buffer.writeInt16LE(Math.round(value * 32767), offset)
      offset += 2
    }
  }
  return buffer
}

// Read just the header of a WAV to get its exact play time.
export function wavDuration(file) {
  let fd
  try {
    fd = openSync(file, 'r')
    const head = Buffer.alloc(4096)
    const read = readSync(fd, head, 0, head.length, 0)
    const buffer = head.subarray(0, read)
    let offset = 12
    let rate = 22050
    let bits = 16
    let channels = 1
    while (offset + 8 <= buffer.length) {
      const id = buffer.toString('ascii', offset, offset + 4)
      const size = buffer.readUInt32LE(offset + 4)
      if (id === 'fmt ') {
        channels = buffer.readUInt16LE(offset + 10)
        rate = buffer.readUInt32LE(offset + 12)
        bits = buffer.readUInt16LE(offset + 22)
      } else if (id === 'data') {
        const bytesPerFrame = (bits / 8) * channels
        return bytesPerFrame ? size / bytesPerFrame / rate : 0
      }
      offset += 8 + size + (size % 2)
    }
    return 0
  } catch {
    return 0
  } finally {
    if (fd !== undefined) closeSync(fd)
  }
}

export function createVoice({ cacheDir, repo, log = () => {} }) {
  mkdirSync(cacheDir, { recursive: true })
  const sayVoice = process.env.PET_VOICE || 'Tingting'
  const sayRate = Number(process.env.PET_VOICE_RATE) || SAY_RATE
  const modelPath = qwenModelPath()
  const python = join(repo, '.local/speech/tts-venv/bin/python')
  const refAudio = join(repo, '.local/speech/voice-ref.wav')
  const refMeta = join(repo, '.local/speech/voice-ref.json')
  const hasQwen = Boolean(modelPath) && existsSync(python) && existsSync(refAudio) && existsSync(refMeta)
  const hasSay = process.platform === 'darwin' && existsSync('/usr/bin/say')
  const provider = hasQwen ? 'qwen3' : hasSay ? 'say' : null

  let worker = null
  let workerReady = null
  let counter = 0
  let queue = Promise.resolve()

  function name(text) {
    return (
      createHash('sha256')
        .update(JSON.stringify([provider, sayVoice, sayRate, text]))
        .digest('hex')
        .slice(0, 32) + '.wav'
    )
  }

  function startQwen() {
    if (workerReady) return workerReady
    const child = spawn(python, [join(repo, 'server/tts-worker.py'), 'zh', modelPath], {
      cwd: repo,
      stdio: ['pipe', 'pipe', 'pipe'],
    })
    const pending = new Map()
    let readyResolve
    let readyReject
    workerReady = new Promise((resolve, reject) => {
      readyResolve = resolve
      readyReject = reject
    })
    worker = { child, pending }

    let buffer = ''
    child.stdout.on('data', (chunk) => {
      buffer += chunk.toString('utf8')
      let index
      while ((index = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, index).trim()
        buffer = buffer.slice(index + 1)
        if (!line) continue
        let message
        try {
          message = JSON.parse(line)
        } catch {
          continue
        }
        if (message.ready) {
          readyResolve(true)
          continue
        }
        const item = pending.get(message.id)
        if (!item) continue
        if (message.error) {
          pending.delete(message.id)
          item.fail(new Error(message.error))
        } else if (message.pcm) {
          item.push(message.pcm)
          if (message.sampleRate) item.rate = message.sampleRate
        }
        if (message.done) {
          pending.delete(message.id)
          item.done()
        }
      }
    })
    child.stderr.on('data', (chunk) => log('[voice] ' + chunk.toString().trim().slice(0, 200)))
    child.on('error', (error) => readyReject(error))
    child.on('exit', () => {
      worker = null
      workerReady = null
      for (const item of pending.values()) item.fail(new Error('tts worker exited'))
      pending.clear()
    })
    return workerReady
  }

  function speakQwen(text) {
    return startQwen().then(
      () =>
        new Promise((resolve, reject) => {
          const id = ++counter
          const parts = []
          const item = {
            rate: 24000,
            push: (b64) => {
              const raw = Buffer.from(b64, 'base64')
              parts.push(new Float32Array(raw.buffer, raw.byteOffset, raw.length >> 2))
            },
            done: () => {
              clearTimeout(timer)
              try {
                resolve(wavFromFloat32(parts, item.rate))
              } catch (error) {
                reject(error)
              }
            },
            fail: (error) => {
              clearTimeout(timer)
              reject(error)
            },
          }
          const timer = setTimeout(() => {
            if (worker?.pending.delete(id)) reject(new Error('tts timeout'))
          }, 25000)
          worker.pending.set(id, item)
          worker.child.stdin.write(JSON.stringify({ id, text, stream: false }) + '\n')
        }),
    )
  }

  function speakSay(text, file) {
    return new Promise((resolve, reject) => {
      const temp = file + '.tmp.wav'
      execFile(
        '/usr/bin/say',
        ['-v', sayVoice, '-r', String(sayRate), '--file-format=WAVE', '--data-format=LEI16@22050', '-o', temp, text],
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

  async function synth(text) {
    if (!provider) return null
    const name_ = name(text)
    const file = join(cacheDir, name_)
    const existing = statSync(file, { throwIfNoEntry: false })
    if (existing?.isFile() && existing.size > 44) return { name: name_, duration: wavDuration(file) }
    if (provider === 'qwen3') writeFileSync(file, await speakQwen(text))
    else await speakSay(text, file)
    return { name: name_, duration: wavDuration(file) }
  }

  return {
    provider,
    voice: provider === 'qwen3' ? 'voice-ref' : provider === 'say' ? sayVoice : null,
    get ready() {
      return Boolean(provider)
    },
    // One synthesis at a time: two at once would overlap and race on the cache.
    speak(text) {
      const clean = String(text || '').trim().slice(0, 160)
      if (!provider || !clean) return Promise.resolve(null)
      const job = queue.then(() => synth(clean))
      queue = job.catch(() => {})
      return job
        .then((result) =>
          result ? { url: '/voice/' + result.name, duration: result.duration, provider } : null,
        )
        .catch((error) => {
          log('[voice] failed: ' + error.message)
          return null
        })
    },
    close() {
      if (worker) {
        try {
          worker.child.stdin.end()
          worker.child.kill()
        } catch {}
        worker = null
        workerReady = null
      }
    },
  }
}
