import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { openWorker } from '../server/tts-worker-client.mjs'

const options = { python: process.execPath, script: 'tests/fixtures/tts-worker.mjs' }

test('an idle synthesizer lets the CLI exit with inherited or captured diagnostics', () => {
  for (const capture of [true, false]) {
    const result = spawnSync(process.execPath, ['--input-type=module', '-e', `
      import { openWorker } from './server/tts-worker-client.mjs'
      const worker = await openWorker({
        python: process.execPath, script: 'tests/fixtures/tts-worker.mjs',
        args: ['--log'], onStderr: ${capture ? '() => {}' : 'null'},
      })
      console.log((await worker.synthesize('test')).samples.length)
    `], { timeout: 5000, encoding: 'utf8' })
    assert.equal(result.status, 0, result.error?.message || result.stderr.slice(-250))
    assert.equal(result.stdout.trim(), '2')
  }
})

test('timeout, explicit shutdown and child exit settle every caller and release the handle once', { timeout: 5000 }, async t => {
  await assert.rejects(openWorker({ ...options, readyTimeout: 60, args: ['--silent'] }), /timed out/)
  for (const mode of ['timeout', 'close', 'exit']) {
    let closes = 0
    const worker = await openWorker({ ...options, onClose: () => closes++ })
    t.after(() => worker.close())
    const first = worker.synthesize('stall', { timeout: mode === 'timeout' ? 50 : 3000 })
    const second = worker.synthesize(mode === 'exit' ? 'exit' : 'stall')
    if (mode === 'close') worker.close()
    const reason = { close: /closed/, timeout: /timed out/, exit: /exited/ }[mode]
    await Promise.all([assert.rejects(first, reason), assert.rejects(second, reason)])
    await assert.rejects(worker.synthesize('test'), reason)
    worker.close()
    assert.equal(closes, 1)
  }
})

test('streaming, cancellation and whole lines can share a worker', async t => {
  const worker = await openWorker(options)
  t.after(() => worker.close())
  const controller = new AbortController()
  const line = worker.synthesize('stall', { signal: controller.signal })
  controller.abort()
  await assert.rejects(line, { name: 'AbortError' })
  const chunks = []
  await worker.synthesize('hello', { onChunk: chunk => chunks.push(chunk) })
  assert.equal(chunks.length, 2)
  const take = await worker.synthesize('hello')
  assert.equal(take.sampleRate, 24000)
  assert.equal(take.samples.length, 2)
})
