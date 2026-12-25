import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { performanceCases } from './fixtures/performance-contexts.mjs'
import { assess, compare, replay, summarize } from '../scripts/performance-eval.mjs'
import { modelRequest } from '../scripts/performance-qwen.mjs'
import { ballot, describe } from '../scripts/performance-blind.mjs'

const sample = (id) => performanceCases.find((c) => c.id === id)
const hold = { action: 'hold' }
const start = (name, intensity = 'subtle') => ({ action: 'start', name, intensity })

test('candidates see independent inputs, never labels, case hints, controls or scores', async () => {
  const seen = []
  const rows = await replay((input) => {
    seen.push(structuredClone(input))
    input.history.length = 0
    return { ...hold, debug: 'drop' }
  })
  assert.deepEqual(seen, performanceCases.map((c) => c.input))
  assert.ok(rows.every((r) => !r.failure && !('debug' in r.decision)))
  for (const format of ['qwen', 'qwenNameFirst']) {
    const fixed = modelRequest(seen[0], format)
    for (const { input, id, kind, expected, baselines } of performanceCases) {
      const request = modelRequest({ ...input, id, kind, expected, baselines }, format)
      assert.equal(request.messages.length, 2)
      assert.deepEqual(request.messages[0], fixed.messages[0])
      assert.deepEqual(JSON.parse(request.messages[1].content), input)
      assert.equal(request.grammar, fixed.grammar)
      const body = JSON.stringify(request)
      assert.ok(!body.includes(id) && !body.includes(expected.why))
      assert.doesNotMatch(body, /allowHold|forbid|maxIntensity|fiveTag|silence/)
    }
  }
})

test('controls keep unknown moods for review and never invent timing or human votes', () => {
  const { summary, cases } = compare()
  const { silence, fiveTag } = summary
  assert.equal(cases.length, performanceCases.length)
  for (const { id, results } of cases) {
    for (const name of ['silence', 'fiveTag'])
      assert.deepEqual(results[name].decision, sample(id).baselines[name])
  }
  assert.equal(silence.important, 5)
  assert.equal(silence.missed, 5)
  assert.equal(silence.falseTriggers, 0)
  assert.equal(silence.residual, 1)
  assert.equal(fiveTag.missed, 3)
  assert.equal(fiveTag.importantReview, 2)
  assert.equal(fiveTag.review, 5)
  for (const metric of [silence, fiveTag]) {
    assert.equal(metric.firstAudioMs, null)
    assert.equal(metric.decisionMs, null)
    assert.equal(metric.blind, null)
  }
  assert.throws(() => compare({ silence: [] }), /fixed controls/)
})

test('distinguish a wrong response, excess intensity, and an unlisted choice', () => {
  const wrong = assess(sample('tea-user'), start('回忆'))
  assert.ok(wrong.forbidden && wrong.missed && wrong.falseTrigger && !wrong.review)
  const big = assess(sample('missed-boat'), start('回忆', 'normal'))
  assert.ok(big.tooStrong && big.falseTrigger && !big.missed && !big.review)
  const unknown = assess(sample('tea-correction'), start('回忆'))
  assert.ok(unknown.review && !unknown.missed && !unknown.falseTrigger)
  const right = assess(sample('tea-user'), start('偷偷确认'))
  assert.ok(!right.review && !right.falseTrigger && !right.missed)
})

test('restarting differs from extending, holding or clearing an active reaction', () => {
  const interrupted = sample('interrupted-memory')
  for (const decision of [hold, { action: 'continue' }, start('回忆')])
    assert.ok(assess(interrupted, decision).residual)
  for (const decision of [{ action: 'stop' }, start('认真倾听')])
    assert.ok(!assess(interrupted, decision).residual)
  for (const id of ['tea-active', 'tea-repeat']) {
    assert.ok(assess(sample(id), start('被记住的小惊喜')).repeat)
    assert.ok(!assess(sample(id), hold).repeat)
  }
  assert.ok(!assess(sample('tea-active'), { action: 'continue' }).repeat)
})

test('late, malformed and failed decisions leave dialogue intact and replay continues', async () => {
  const before = structuredClone(performanceCases)
  let late, cancelled
  const rows = await replay((input, signal) => {
    if (input.event === 'interrupt' || input.speaker === 'mate') throw Error('unavailable')
    if (!late) {
      cancelled = signal
      return new Promise((resolve) => { late = resolve })
    }
    if (input.event === 'pause') return { action: 'start', name: '回忆' }
    return hold
  }, { timeoutMs: 10 })
  late(start('回忆'))
  assert.deepEqual(performanceCases, before)
  assert.ok(cancelled.aborted)
  assert.equal(rows[0].failure, 'timeout')
  assert.deepEqual(rows[0].decision, hold)
  const row = (id) => rows.find((r) => r.id === id)
  assert.ok(row('tea-pause').failure)
  assert.ok(row('tea-mate').failure)
  assert.deepEqual(row('interrupted-memory').decision, { action: 'stop' })
  assert.ok(!row('letter-sent').failure)
  const summary = summarize(rows)
  assert.equal(summary.residual, 0)
  assert.equal(summary.decisionMs.n + summary.fallbacks, performanceCases.length)
  assert.equal(summary.includingFallbackMs.n, performanceCases.length)
})

test('align by case and count only measured audio with nearest-rank quantiles', () => {
  const rows = performanceCases.map(({ id }, i) => ({ id, decision: hold, decisionMs: 17 - i }))
  const row = (id) => rows.find((r) => r.id === id)
  row('tea-mate').firstAudioMs = 50
  row('drawer-reminder').firstAudioMs = 10
  const { summary, cases } = compare({ local: rows.reverse() })
  assert.deepEqual(summary.local.firstAudioMs, { n: 2, min: 10, p50: 10, p95: 50, max: 50 })
  assert.equal(summary.local.decisionMs.p50, 9)
  assert.equal(cases[0].results.local.decisionMs, 17)
  assert.throws(() => summarize(rows.slice(1)), /exactly one/)
  assert.throws(() => summarize([...rows.slice(1), rows[1]]), /exactly one/)
  row('tea-mate').firstAudioMs = -1
  assert.throws(() => summarize(rows), /invalid latency/)
  row('tea-user').firstAudioMs = 0
  assert.throws(() => summarize(rows), /spoken Mate/)
})

test('the published decisions reproduce the report and the ballot hides the scoring key', () => {
  const path = new URL('../docs/performance-eval/run.jsonl', import.meta.url)
  const [{ metadata }, { summary }, ...cases] = readFileSync(path, 'utf8').trim().split('\n').map(JSON.parse)
  assert.equal(metadata.qwen.transport, 'loopback')
  assert.equal(metadata.Jev, null)
  assert.equal(metadata.cloud, null)
  const extra = {}
  for (const method of ['qwen', 'qwenNameFirst'])
    extra[method] = cases.map(({ id, results }) => ({ id, ...results[method] }))
  assert.deepEqual(compare(extra), { summary, cases })
  assert.throws(() => ballot(cases.slice(1)), /exactly one/)
  const { sheet, key } = ballot(cases)
  assert.doesNotMatch(sheet, /qwen|silence|fiveTag|decisionMs|why|forbid|failure/)
  assert.equal(key.length, cases.length)
  for (const { id, choices } of key) {
    const { input, expected } = sample(id)
    assert.ok(sheet.includes(input.text) && !sheet.includes(id) && !sheet.includes(expected.why))
    const methods = Object.values(choices).flat()
    assert.deepEqual(methods.sort(), Object.keys(summary).sort())
    const { results } = cases.find((item) => item.id === id)
    const unique = new Set(methods.map((m) => JSON.stringify(results[m].decision)))
    assert.equal(Object.keys(choices).length, unique.size)
  }
})

test('neither returning on abort nor blocking the timer wins a timeout race', async () => {
  for (const judge of [
    (_, signal) => new Promise(done => signal.addEventListener('abort', () => done(hold))),
    () => {
      const end = performance.now() + 3
      while (performance.now() < end) { /* simulate synchronous work */ }
      return hold
    },
  ]) {
    const rows = await replay(judge, {timeoutMs:1})
    assert.equal(rows.length,performanceCases.length)
    assert.ok(rows.every(r => r.failure === 'timeout'))
  }
})

test('the saved blind sheet and its shuffled key still match every method and input', () => {
  const read = path => readFileSync(new URL('../docs/performance-eval/'+path,import.meta.url),'utf8')
  const saved = read('run.jsonl').trim().split('\n').slice(2).map(JSON.parse)
  const questions = read('ballot/blind.md').split('\n## ').slice(1)
  const key = read('ballot/key.jsonl').trim().split('\n').map(JSON.parse)
  assert.equal(questions.length,saved.length)
  assert.deepEqual(key.map(row => row.id).sort(), saved.map(row => row.id).sort())
  for (const [index,{id,choices}] of key.entries()) {
    const question = questions[index]
    const { results } = saved.find(row => row.id === id)
    assert.ok(question.includes(sample(id).input.text))
    assert.deepEqual(Object.values(choices).flat().sort(),Object.keys(results).sort())
    const labels = question.split('\n').filter(line => line.startsWith('- [ ] '))
    assert.equal(labels.length,Object.keys(choices).length)
    for (const [letter,methods] of Object.entries(choices)) {
      for (const method of methods)
        assert.ok(labels.includes('- [ ] '+letter+'　'+describe(results[method].decision)), id)
    }
  }
})
