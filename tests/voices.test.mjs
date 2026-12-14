import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chineseSnapshot, referenceId } from '../server/voices.mjs'
import { outputTime, speechOnset, speechWait, records, voiceBuffers } from '../src/app/stream.ts'

test('a partial Qwen Base cache is not a ready voice', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'mate-voice-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  assert.equal(chineseSnapshot(dir), undefined)
  const id = 'a'.repeat(40)
  mkdirSync(join(dir, 'refs'))
  writeFileSync(join(dir, 'refs/main'), id)
  const root = join(dir, 'snapshots', id)
  mkdirSync(join(root, 'speech_tokenizer'), { recursive: true })
  for (const f of [
    'config.json', 'generation_config.json', 'tokenizer_config.json', 'vocab.json', 'merges.txt',
    'model.safetensors', 'speech_tokenizer/config.json', 'speech_tokenizer/preprocessor_config.json',
  ]) writeFileSync(join(root, f), 'example')
  assert.equal(chineseSnapshot(dir), undefined)
  writeFileSync(join(root, 'speech_tokenizer/model.safetensors'), '')
  assert.equal(chineseSnapshot(dir), undefined)
  writeFileSync(join(root, 'speech_tokenizer/model.safetensors'), 'example')
  assert.equal(chineseSnapshot(dir), root)
})

test('a changed speech anchor cannot replay a fixed line in the previous voice', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'mate-anchor-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const audio = join(dir, 'test.wav')
  const meta = join(dir, 'test.json')
  const key = () => referenceId(audio, meta)
  writeFileSync(audio, 'first voice')
  writeFileSync(meta, '{}')
  assert.equal(key(), undefined)
  writeFileSync(meta, JSON.stringify({ ref_text: '你好', seed: 27 }))
  const first = key()
  assert.ok(first)
  writeFileSync(meta, JSON.stringify({ seed: 27, ref_text: '你好', source: 'alias.wav' }))
  assert.equal(key(), first)
  writeFileSync(audio, 'other voice')
  assert.notEqual(key(), first)
  const second = key()
  writeFileSync(meta, JSON.stringify({ ref_text: '您好', seed: 27 }))
  assert.notEqual(key(), second)
})

test('short first audio packets do not mask a slow producer', () => {
  const text = '我在听呢，慢慢说就好。'
  assert.equal(speechWait(text, 0.42, 0.1, 0.18), 0)
  assert.ok(speechWait(text, 0.42, 0.1, 0.43) > 0.43)
  assert.equal(speechWait(text, 1.38, 0.1, 1.56), 0)
  // Two 320 ms packets in 960 ms. The 155 ms deficit can be made up
  // before the next packet arrives in another 480 ms.
  assert.ok(Math.abs(speechWait('好呀，我在呢。', 0.74, 0.1, 0.96) - 0.155) < 0.001)
})

test('a caption ignores silent packets and accounts for playback speed', () => {
  const data = new Float32Array(4800)
  const audio = { sampleRate: 24000, getChannelData: () => data }
  data[0] = 0.0001
  assert.equal(speechOnset(audio, 1), Infinity)
  data[2400] = -0.03
  assert.equal(speechOnset(audio, 1), 0.1)
  assert.equal(speechOnset(audio, 2), 0.05)
})

test('the playhead follows the output device without reading past the audio graph', () => {
  const ctx = { currentTime: 10 }
  assert.equal(outputTime(ctx), 10)
  ctx.getOutputTimestamp = () => ({ contextTime: 0, performanceTime: 0 })
  assert.equal(outputTime(ctx), 10)
  ctx.getOutputTimestamp = () => ({ contextTime: 8, performanceTime: performance.now() })
  const time = outputTime(ctx)
  assert.ok(time >= 8 && time < 8.1)
  ctx.getOutputTimestamp = () => ({ contextTime: 11, performanceTime: performance.now() })
  assert.equal(outputTime(ctx), 10)
})

test('split UTF-8, multiple packets and the final unterminated record survive transport', async () => {
  const bytes = new TextEncoder().encode('{"text":"在"}\n{"id":2}\n{"id":3}')
  const res = new Response(new ReadableStream({
    start(controller) {
      controller.enqueue(bytes.slice(0, 10))
      controller.enqueue(bytes.slice(10))
      controller.close()
    },
  }))
  assert.deepEqual(await Array.fromAsync(records(res)), [{ text: '在' }, { id: 2 }, { id: 3 }])
})

test('truncated float samples fail before reaching the audio device', async () => {
  const res = new Response(JSON.stringify({ sampleRate: 24000, pcm: 'AQI=' }), {
    headers: { 'content-type': 'application/x-ndjson' },
  })
  await assert.rejects(Array.fromAsync(voiceBuffers({}, res)), /invalid audio/)
})
