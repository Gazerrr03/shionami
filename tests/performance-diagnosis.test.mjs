import assert from 'node:assert/strict'
import test from 'node:test'
import { Acting } from '../src/app/acting.ts'
import { DiagnosisLog, diagnoseMoment } from '../src/app/performance-diagnosis.ts'
import { DeepSeekPerformance } from '../src/game/deepseek-performance.ts'
import draft from '../studio/quest3/deepseek/expressions/remembered.json' with { type: 'json' }

const flush = () => new Promise((resolve) => setImmediate(resolve))
const live = { ...draft, status: 'live', reply: ['记得'] }

test('#79 separates three causes for the same joke: not-selected, cancelled-or-expired, and played-but-subtle', () => {
  const log = new DiagnosisLog()

  // Case 1: No matching reaction selected.
  const m1 = log.record({
    source: 'audio',
    atMs: 1000,
    delayMs: 2,
    hasAgreement: true,
    decisionAction: 'none',
    decisionReason: 'no-match',
    playbackResult: 'no-match',
    displayed: false,
    yieldedBy: ['speech'],
    device: 'simulation',
  })

  // Case 2: Selected, but cancelled before visible display (interrupted/expired).
  const m2 = log.record({
    source: 'audio',
    atMs: 6000,
    delayMs: 255,
    hasAgreement: true,
    decisionAction: 'play',
    decisionReason: 'contextual-hide',
    skillId: 'composed-hide',
    playbackResult: 'expired',
    displayed: false,
    yieldedBy: ['speech'],
    device: 'simulation',
  })

  // Case 3: Actually played during speech with measurable control, yet viewer felt it was faint or misread it.
  const m3 = log.record({
    source: 'audio',
    atMs: 12000,
    delayMs: 4,
    hasAgreement: true,
    decisionAction: 'play',
    decisionReason: 'contextual-leak',
    skillId: 'composed-leak',
    playbackResult: 'started',
    displayed: true,
    peakControl: 0.28,
    yieldedBy: ['speech'],
    device: 'desktop',
  })

  // Case 4: Clearly played with strong control, viewer disliked meaning (e.g. smirk vs stifled laugh).
  const m4 = log.record({
    source: 'audio',
    atMs: 18000,
    delayMs: 3,
    hasAgreement: true,
    decisionAction: 'play',
    decisionReason: 'contextual-leak',
    skillId: 'composed-leak',
    playbackResult: 'started',
    displayed: true,
    peakControl: 0.85,
    yieldedBy: [],
    device: 'desktop',
  })

  const records = log.all()
  const r1 = diagnoseMoment(records, { momentIndex: m1.momentIndex, feedback: 'faint' })
  const r2 = diagnoseMoment(records, { momentIndex: m2.momentIndex, feedback: 'faint' })
  const r3 = diagnoseMoment(records, { momentIndex: m3.momentIndex, feedback: 'faint' })
  const r4 = diagnoseMoment(records, { momentIndex: m4.momentIndex, feedback: 'dislike' })

  assert.equal(r1.earliestStage, 'not-selected')
  assert.equal(r2.earliestStage, 'cancelled-or-expired')
  assert.equal(r3.earliestStage, 'yielded-by-part')
  assert.equal(r4.earliestStage, 'played-but-subtle')
  assert.ok(r4.unknowns.includes('viewer-perception-unverified'))
})

test('#79 preserves ambiguity when multiple moments fall in the same time window and never leaks private text', async () => {
  let time = 100
  const actor = new DeepSeekPerformance()
  const acting = new Acting(actor, () => [live], undefined, () => time)

  acting.present({
    speaker: 'mate',
    history: [{ speaker: 'user', text: '绝密私人对话内容' }],
    text: '绝密回复',
  }, 'audio', actor.token)
  await flush()

  time = 600
  acting.present({
    speaker: 'mate',
    history: [{ speaker: 'user', text: '我还记得你喜欢蓝色' }],
    text: '原来你记得',
  }, 'audio', actor.token)
  await flush()

  const records = acting.diagnosis.all()
  assert.equal(records.length, 2)
  assert.doesNotMatch(JSON.stringify(records), /绝密|蓝色|记得/)

  const report = diagnoseMoment(records, { atMs: 350, windowMs: 400, feedback: 'unclear' })
  assert.equal(report.ambiguous, true)
  assert.equal(report.candidates.length, 2)

  // Missing timestamp returns unknown without inventing a cause.
  const empty = diagnoseMoment(records, { atMs: 99_000, windowMs: 500, feedback: 'faint' })
  assert.equal(empty.earliestStage, 'unknown')
})
