// macOS: node --experimental-strip-types tests/listen-replay.mjs [zipformer-directory]
// Synthetic speech only. No microphone, dialogue model, server or journal.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, rmSync } from 'node:fs'
import { setTimeout as wait } from 'node:timers/promises'
import sherpa from 'sherpa-onnx-node'
import { Utterance } from '../src/app/listen.ts'
import { openRecognizer, recognize } from '../server/speech.mjs'

const engine = process.argv[2]
  ? await openRecognizer(process.argv[2], 'zipformerCtc')
  : await openRecognizer()
// Native decoding can finish after cancellation. The gate must ignore it.
const hear = (pcm) => recognize(Float32Array.from(new Int16Array(pcm), (n) => n / 32768), engine)
function speak(text) {
  mkdirSync('.work', { recursive: true })
  const file = '.work/prefix-' + process.pid + '.wav'
  try {
    execFileSync('/usr/bin/say', ['-v', 'Tingting', '--data-format=LEI16@16000', '-o', file, text])
    const { samples, sampleRate } = sherpa.readWave(file)
    assert.equal(sampleRate, 16000)
    const voiced = (n) => Math.abs(n) > 0.012
    const clip = samples.subarray(samples.findIndex(voiced), samples.findLastIndex(voiced) + 1)
    return Int16Array.from(clip, (s) => Math.round(32767 * s))
  } finally {
    rmSync(file, { force: true })
  }
}

const first = speak('我们今天一起去海边吧')
const last = speak('不对，我改主意了，今天我不想去海边，我想留在这里休息一会儿。')
const resume = first.length + 16000 * 0.56
const pcm = new Int16Array(resume + last.length + 2 * 16000)
pcm.set(first)
pcm.set(last, resume)
const spokenEndMs = (resume + last.length) / 16
console.log({ resumeMs: resume / 16, spokenEndMs })

for (const cancel of [false, true]) {
  const events = []
  const start = performance.now()
  const record = (event) => events.push({ ms: Math.round(performance.now() - start), ...event })
  const gate = new Utterance(record)
  let cancelled = false
  for (let i = 320; i <= pcm.length; i += 320) {
    await wait(Math.max(0, start + i / 16 - performance.now()))
    const state = gate.accept(pcm.subarray(i - 320, i), hear)
    if (cancel && !cancelled && i >= first.length + 16000 * 0.48) {
      cancelled = true
      gate.cancel()
    }
    if (state.end) {
      const reading = gate.takeReading()
      const full = gate.finish()
      const text = (await reading?.result) ?? (await hear(full.buffer))
      record({ kind: 'final', text, audioMs: full.length / 16 })
      break
    }
  }
  if (cancel) await wait(350)
  console.table(events)
  assert.ok(events.some((e) => e.kind === 'tentative' && e.ms < spokenEndMs && /海边/.test(e.text)))
  if (cancel) {
    assert.equal(events.at(-1).reason, 'reset')
    assert.ok(!events.some((e) => e.kind === 'final'))
  } else {
    assert.ok(events.some((e) => e.reason === 'resume'))
    assert.ok(events.some((e) => e.kind === 'update' && e.ms < spokenEndMs && /不想去海边/.test(e.text)))
    assert.equal(events.at(-1).kind, 'final')
    assert.match(events.at(-1).text, /去海边.*不想去海边.*休息/)
  }
}
