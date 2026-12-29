// Regression for review 5086241906: the final "complete" verdict and --check exit
// code must use the same non-empty-file readiness as speech(). All fixtures live in
// temporary directories; no real .local, user cache, model download or Windows run.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { readiness } from '../windows/setup-models.mjs'

const SCRIPT = fileURLToPath(new URL('../windows/setup-models.mjs', import.meta.url))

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

test('fully populated temporary tree is ready', () => {
  const root = tempTree()
  const home = tempTree()
  fillEverything(root, home)
  const result = readiness({ root, home })
  assert.deepEqual(result.missing, [])
  assert.equal(result.ready, true)
})

test('zero-byte tokens.txt and zero-byte model files are not ready', () => {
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

test('missing model, missing GPT-SoVITS/Qwen files and missing llama exe are reported', () => {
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

test('a directory masquerading as a model file is not a non-empty regular file', () => {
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

test('running the script on non-Windows exits 1 with the platform message (no downloads)', () => {
  // The CLI guard runs before any network or .local work on macOS/Linux.
  const done = spawnSync(process.execPath, [SCRIPT, '--check'], { encoding: 'utf8' })
  assert.notEqual(done.status, 0)
  assert.match(done.stderr + done.stdout, /Windows/)
})
