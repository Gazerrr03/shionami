// Regression for review 5086241906 and PR 86 acceptance:
// - readiness() and the installer share one verdict for every resource class.
// - The non-Windows guard is only exercised on non-Windows hosts; on real Windows
//   the CLI itself runs --check inside a copied, fully temporary project tree with
//   overridden USERPROFILE/HOME/HOMEDRIVE/HOMEPATH. No real .local, user cache,
//   model download or Windows machine is required to read this file.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import {
  copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync, writeFileSync,
} from 'node:fs'
import { tmpdir, homedir } from 'node:os'
import { dirname, join, parse, resolve } from 'node:path'
import { after, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { readiness } from '../windows/setup-models.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const REPO = resolve(HERE, '..')
const SCRIPT = join(REPO, 'windows', 'setup-models.mjs')
const IS_WINDOWS = process.platform === 'win32'

const SPEECH = [
  { name: 'sherpa-onnx-zipformer-ctc-zh-int8-2025-07-03', file: 'model.int8.onnx' },
  { name: 'vits-melo-tts-zh_en', file: 'model.onnx' },
  { name: 'sherpa-onnx-paraformer-zh-small-2024-03-09', file: 'model.int8.onnx' },
]
const SOVITS = [
  'gsv-v2final-pretrained/s1bert25hz-5kh-longer-epoch=12-step=369668.ckpt',
  'gsv-v2final-pretrained/s2G2333k.pth',
  'chinese-hubert-base/pytorch_model.bin',
  'chinese-hubert-base/config.json',
  'chinese-hubert-base/preprocessor_config.json',
]
const QWEN_REV = '50f45ef0047cde7e84c2ef04326acb8ada2436a7'
const QWEN = [
  '.gitattributes', 'README.md', 'config.json', 'generation_config.json', 'merges.txt',
  'model.safetensors.index.json', 'preprocessor_config.json',
  'speech_tokenizer/config.json', 'speech_tokenizer/configuration.json',
  'speech_tokenizer/preprocessor_config.json', 'tokenizer_config.json', 'vocab.json',
  'model.safetensors', 'speech_tokenizer/model.safetensors',
]

function tempTree() {
  const dir = mkdtempSync(join(tmpdir(), 'setup-models-readiness-'))
  after(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}

function write(root, relative, bytes = 'fixture-bytes') {
  const target = join(root, relative)
  mkdirSync(join(target, '..'), { recursive: true })
  writeFileSync(target, bytes)
}

function fillEverything(root, home) {
  for (const model of SPEECH) {
    write(root, `.local/speech/${model.name}/${model.file}`)
    write(root, `.local/speech/${model.name}/tokens.txt`)
  }
  for (const path of SOVITS) write(root, `.local/speech/gpt-sovits/weights/${path}`)
  for (const path of QWEN) {
    write(home, `.cache/huggingface/hub/models--mlx-community--Qwen3-TTS-12Hz-0.6B-Base-8bit/snapshots/${QWEN_REV}/${path}`)
  }
  write(root, '.local/llama/llama-server.exe', 'MZ fixture')
}

// Recursively list every file under a directory (posix-style relative paths).
function listFiles(root) {
  const out = []
  const walk = (dir, prefix) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const rel = prefix ? `${prefix}/${entry.name}` : entry.name
      const full = join(dir, entry.name)
      if (entry.isDirectory()) walk(full, rel)
      else if (entry.isFile()) out.push(rel)
    }
  }
  if (existsSync(root)) walk(root, '')
  return out
}

test('fully populated temporary tree is ready', () => {
  const root = tempTree()
  const home = tempTree()
  fillEverything(root, home)
  const result = readiness({ root, home })
  assert.deepEqual(result.missing, [])
  assert.equal(result.ready, true)
})

test('zero-byte tokens.txt and zero-byte speech model files are not ready', () => {
  const root = tempTree()
  const home = tempTree()
  fillEverything(root, home)

  // Zero-byte vocabulary for the first Zipformer model.
  const tokens = join(root, '.local/speech', SPEECH[0].name, 'tokens.txt')
  writeFileSync(tokens, '')
  let result = readiness({ root, home })
  assert.equal(result.ready, false)
  assert.match(result.missing.join('\n'), new RegExp(`${SPEECH[0].name}.*tokens\\.txt`))

  // Zero-byte model for the MeloTTS entry as well.
  writeFileSync(join(root, '.local/speech', SPEECH[1].name, SPEECH[1].file), '')
  result = readiness({ root, home })
  assert.equal(result.ready, false)
  assert.match(result.missing.join('\n'), /vits-melo-tts-zh_en.*model\.onnx/)
  // Every zero-byte item is reported, not just the first.
  assert.ok(result.missing.length >= 2, result.missing.join('\n'))
})

test('missing vocabulary file is not ready even when the model exists', () => {
  const root = tempTree()
  const home = tempTree()
  fillEverything(root, home)
  rmSync(join(root, '.local/speech', SPEECH[2].name, 'tokens.txt'))
  const result = readiness({ root, home })
  assert.equal(result.ready, false)
  assert.match(result.missing.join('\n'), /paraformer.*tokens\.txt/)
})

test('missing speech/GPT-SoVITS/Qwen files and missing llama exe are reported', () => {
  const root = tempTree()
  const home = tempTree()
  fillEverything(root, home)
  rmSync(join(root, '.local/speech', SPEECH[0].name, SPEECH[0].file))
  rmSync(join(root, '.local/speech/gpt-sovits/weights', SOVITS[0]))
  rmSync(join(home, '.cache/huggingface/hub/models--mlx-community--Qwen3-TTS-12Hz-0.6B-Base-8bit/snapshots', QWEN_REV, QWEN[12]))
  rmSync(join(root, '.local/llama/llama-server.exe'))
  const result = readiness({ root, home })
  assert.equal(result.ready, false)
  const text = result.missing.join('\n')
  assert.match(text, /Zipformer|zipformer/)
  assert.match(text, /s1bert25hz/)
  assert.match(text, /Qwen3-TTS.*model\.safetensors/)
  assert.match(text, /llama-server\.exe/)
})

test('a directory masquerading as a speech model file is not a non-empty regular file', () => {
  const root = tempTree()
  const home = tempTree()
  fillEverything(root, home)
  const fake = join(root, '.local/speech', SPEECH[0].name, SPEECH[0].file)
  rmSync(fake)
  mkdirSync(fake, { recursive: true })
  const result = readiness({ root, home })
  assert.equal(result.ready, false)
  assert.match(result.missing.join('\n'), /zipformer.*model\.int8\.onnx/)
})

test('zero-byte GPT-SoVITS/Qwen/llama placeholders match installer existsSync semantics', () => {
  // Option A for PR 86 acceptance: the installer skips sovits()/qwenTts()/llama()
  // entries whose path already exists (existsSync), so readiness() must use the same
  // existence verdict. A zero-byte placeholder the installer would not re-download
  // must not become a new hard failure that --check alone cannot repair.
  const root = tempTree()
  const home = tempTree()
  fillEverything(root, home)
  writeFileSync(join(root, '.local/speech/gpt-sovits/weights', SOVITS[0]), '')
  writeFileSync(
    join(home, '.cache/huggingface/hub/models--mlx-community--Qwen3-TTS-12Hz-0.6B-Base-8bit/snapshots', QWEN_REV, QWEN[12]),
    '',
  )
  writeFileSync(join(root, '.local/llama/llama-server.exe'), '')
  const result = readiness({ root, home })
  assert.deepEqual(result.missing, [])
  assert.equal(result.ready, true)
})

test('running the script on non-Windows exits 1 with the platform message (no downloads)', {
  skip: IS_WINDOWS,
}, () => {
  // The CLI guard runs before any network or .local work on macOS/Linux. On Windows
  // this case is skipped and the isolated Windows subprocess cases below run instead.
  const done = spawnSync(process.execPath, [SCRIPT, '--check'], { encoding: 'utf8' })
  assert.notEqual(done.status, 0)
  assert.match(done.stderr + done.stdout, /Windows/)
})

// Build an isolated copy of the script in its own temporary project root. Keeping the
// windows/ layout preserves `resolve(dirname(import.meta.url), '..')` -> temp root.
function copyScriptIntoTempRoot() {
  const root = tempTree()
  const windowsDir = join(root, 'windows')
  mkdirSync(windowsDir, { recursive: true })
  const copied = join(windowsDir, 'setup-models.mjs')
  copyFileSync(SCRIPT, copied)
  return { root, script: copied }
}

// Windows-only: execute the real CLI --check against temp root/home with a scrubbed
// user-profile environment. This never runs on macOS/Linux (the platform guard would
// exit first); Windows CI is the host that executes these two cases.
function isolatedWindowsEnv(home) {
  const parsed = parse(home)
  // e.g. C:\Users\foo\Temp -> HOMEDRIVE=C: , HOMEPATH=\Users\foo\Temp
  const homePath = parsed.root ? '\\' + home.slice(parsed.root.length) : home
  return {
    ...process.env,
    USERPROFILE: home,
    HOME: home,
    // Node's os.homedir() ultimately relies on USERPROFILE, but override the
    // legacy drive/path pair as well so no code path can resolve the real profile.
    HOMEDRIVE: parsed.root ? parsed.root.slice(0, 2) : process.env.HOMEDRIVE,
    HOMEPATH: homePath,
  }
}

test('Windows --check on an empty isolated tree reports missing and exits 1 without downloads', {
  skip: !IS_WINDOWS,
}, () => {
  const { root, script } = copyScriptIntoTempRoot()
  const home = tempTree()
  const cwd = tempTree()
  const done = spawnSync(process.execPath, [script, '--check'], {
    cwd,
    env: isolatedWindowsEnv(home),
    encoding: 'utf8',
  })

  assert.notEqual(done.status, 0, done.stdout + done.stderr)
  const combined = done.stdout + done.stderr
  assert.match(combined, /缺少/)
  // Check-only must not create archives, parts or downloaded weights.
  const files = listFiles(root)
  assert.deepEqual(files.filter((name) => !name.startsWith('windows/')), [])
  assert.equal(existsSync(join(home, '.cache')), false)
  assert.deepEqual(listFiles(cwd), [])
  // The child must reference the copied temp project, never this checkout.
  assert.ok(!combined.includes(realpathSync(REPO)), combined)
  assert.ok(!combined.includes(homedir()), combined)
})

test('Windows --check on a complete isolated fixture reports ready and exits 0', {
  skip: !IS_WINDOWS,
}, () => {
  const { root, script } = copyScriptIntoTempRoot()
  const home = tempTree()
  const cwd = tempTree()
  fillEverything(root, home)

  const done = spawnSync(process.execPath, [script, '--check'], {
    cwd,
    env: isolatedWindowsEnv(home),
    encoding: 'utf8',
  })

  assert.equal(done.status, 0, done.stdout + done.stderr)
  assert.match(done.stdout + done.stderr, /模型齐全/)
  // Nothing was downloaded or written outside the pre-populated fixture.
  assert.deepEqual(listFiles(cwd), [])
  const rootReal = realpathSync(root)
  const homeReal = realpathSync(home)
  for (const name of listFiles(root)) {
    assert.ok(realpathSync(join(root, name)).startsWith(rootReal), name)
  }
  for (const name of listFiles(home)) {
    assert.ok(realpathSync(join(home, name)).startsWith(homeReal), name)
  }
  assert.ok(!(done.stdout + done.stderr).includes(realpathSync(REPO)))
})
