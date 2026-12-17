import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, copyFileSync, symlinkSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { setImmediate as tick, setTimeout as delay } from 'node:timers/promises'
import { Voice } from '../renderer/voice.js'

test('muting cancels a line at synthesis or decode time, including after re-enabling', async t => {
  const fetch = globalThis.fetch
  t.after(() => {
    delete globalThis.window
    globalThis.fetch = fetch
  })
  for (const step of ['synthesis', 'decode']) {
    const pending = Promise.withResolvers()
    const result = { url: '/voice/test.wav', provider: 'say' }
    globalThis.window = { deepseekPet: { speak: () => step === 'synthesis' ? pending.promise : result } }
    globalThis.fetch = async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(4) })
    const voice = new Voice()
    let starts = 0
    let ends = 0
    voice.onEnd = () => ends++
    voice.ctx = {
      decodeAudioData: () => step === 'decode' ? pending.promise : { duration: 1 },
      createBufferSource: () => ({ connect() {}, start() { starts++ } }),
    }
    voice.speak('test')
    await tick()
    voice.setEnabled(false)
    voice.setEnabled(true)
    pending.resolve(step === 'synthesis' ? result : { duration: 1 })
    await tick()
    assert.equal(starts, 0)
    voice.speak('new')
    await tick()
    assert.equal(starts, 1)
    assert.equal(voice.provider, 'say')
    voice.setEnabled(false)
    assert.equal(voice.playing, false)
    assert.equal(ends, 1)
  }
})

test('a restarted worker uses the current reference even with the same voice name', { timeout: 10000 }, async t => {
  const repo = mkdtempSync(join(tmpdir(), 'pet-voice-'))
  t.after(() => rmSync(repo, { recursive: true, force: true }))
  const file = (name, data) => {
    const path = join(repo, name)
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(path, data)
  }
  const hub = 'models--mlx-community--Qwen3-TTS-12Hz-0.6B-Base-8bit/'
  const version = 'a'.repeat(40)
  file(hub + 'refs/main', version)
  for (const f of ['config.json', 'generation_config.json', 'model.safetensors',
    'tokenizer_config.json', 'vocab.json', 'merges.txt', 'speech_tokenizer/config.json',
    'speech_tokenizer/model.safetensors', 'speech_tokenizer/preprocessor_config.json']) {
    file(hub + 'snapshots/' + version + '/' + f, 'test')
  }
  const bin = join(repo, '.local/speech/tts-venv/bin')
  mkdirSync(bin, { recursive: true })
  symlinkSync(process.execPath, join(bin, 'python'))
  mkdirSync(join(repo, 'server'))
  copyFileSync(new URL('../../tests/fixtures/tts-worker.mjs', import.meta.url), join(repo, 'server/mock.mjs'))
  symlinkSync('mock.mjs', join(repo, 'server/tts-worker.py'))
  process.env.HF_HUB_CACHE = repo
  process.env.PET_TTS = 'auto'
  const { createVoice } = await import('../voice.mjs')
  const ref = '.local/voices/whale-01/whale-zh-v1/voice-ref.'
  const synth = async (seed, audio) => {
    file(ref + 'wav', audio)
    file(ref + 'json', JSON.stringify({ name: 'same', ref_text: 'fixture', seed }))
    const voice = createVoice({ repo, cacheDir: join(repo, 'cache') })
    try {
      const line = await voice.speak('last')
      assert.equal(line?.provider, 'qwen3')
      for (let i = 0; i < 200 && voice.status().languages.zh.warm; i++) await delay(10)
      assert.equal(voice.status().languages.zh.warm, false)
      assert.equal((await voice.speak('next'))?.provider, 'qwen3')
      return line.url
    } finally {
      voice.close()
    }
  }
  const first = await synth(21, 'A')
  assert.equal(first, await synth(21, 'A'))
  assert.notEqual(first, await synth(22, 'A'))
  assert.notEqual(first, await synth(21, 'B'))
})
