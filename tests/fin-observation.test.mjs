import assert from 'node:assert/strict'
import test from 'node:test'
import { FinObserver, countIntendedFinPulses } from '../src/game/fin-observation.ts'
import { PartArbitration } from '../src/game/part-arbitration.ts'
import { samplePerformance } from '../src/game/performance.mjs'

const twoPulseSkill = {
  id: 'fin-double',
  version: 1,
  status: 'live',
  speaker: 'mate',
  intent: '耳鳍轻抖两下',
  source: 'test · two distinct fin pulses',
  user: ['测试'],
  reply: ['测试'],
  avoid: ['禁用'],
  example: ['测试', '测试'],
  strength: [0.5, 1],
  duration: [1.6, 2.0],
  beats: [
    [0.18, { fins: 0.9 }],
    [0.36, { fins: 0 }],
    [0.58, { fins: 0.9 }],
    [0.78, { fins: 0 }],
  ],
  release: 0.16,
}

function simulate(observer, {
  fps = 60,
  pat = () => 0,
  stopAt = Infinity,
  cancelBeforeStart = false,
  hasBones = true,
  walking = false,
} = {}) {
  const parts = new PartArbitration()
  const intended = countIntendedFinPulses(twoPulseSkill.beats)
  assert.equal(intended, 2)
  const id = observer.begin(intended, !cancelBeforeStart)
  if (cancelBeforeStart) return observer.read('resident-01')

  const duration = 1.8
  const dt = 1 / fps
  const totalSteps = Math.ceil(duration / dt)
  let interrupted = false
  for (let i = 0; i < totalSteps; i++) {
    const t = i * dt
    const p = pat(t)
    if (t >= stopAt) {
      interrupted = true
      // Fade out active cue after interruption, keep stepping to confirm rebound doesn't count.
      observer.step(dt, {}, parts.hair({}, p, true), p, hasBones, walking)
      continue
    }
    const raw = samplePerformance(twoPulseSkill, Math.min(1, t / duration), 1)
    const effective = parts.hair(raw, p, false)
    observer.step(dt, raw, effective, p, hasBones, walking)
  }
  observer.finish(id, interrupted ? 'interrupted' : 'completed')
  // Duplicate completion / late receipt must never double-count.
  observer.finish(id, 'completed')
  // Post-pat release rebound and walking bounce must never count as a new active pulse.
  for (let i = 0; i < 45; i++) {
    const p = Math.max(0, 1 - i / 15)
    observer.step(dt, {}, parts.hair({}, p, false), p, hasBones, true)
  }
  return observer.read('resident-01')
}

test('#82 normal two-pulse playback confirms 2 active pulses across 30/72/120 Hz', () => {
  for (const fps of [30, 72, 120]) {
    let clock = 1000
    const observer = new FinObserver('resident-01', () => clock)
    const result = simulate(observer, { fps })
    assert.equal(result.status, 'confirmed', `fps=${fps}`)
    assert.equal(result.confirmedPulses, 2, `fps=${fps}`)
    assert.equal(result.records.length, 1)
    assert.equal(result.records[0].unrealizedPulses, 0)
    assert.ok(result.records[0].peakActiveRad > 0.08)
  }
})

test('#82 patting head suppresses active fin pulses and rebound never counts as active', () => {
  const observer = new FinObserver('resident-01', () => 1000)
  const result = simulate(observer, { pat: () => 1 })
  assert.equal(result.status, 'suppressed')
  assert.equal(result.confirmedPulses, 0)
  assert.equal(result.records[0].reason, 'touch-occupied')
  assert.equal(result.records[0].externalMotion, 'touch')
  assert.equal(result.records[0].unrealizedPulses, 2)
})

test('#82 interrupting after beat 1 reports 1 confirmed pulse instead of planned 2', () => {
  const observer = new FinObserver('resident-01', () => 1000)
  const result = simulate(observer, { stopAt: 0.68 })
  assert.equal(result.status, 'partial')
  assert.equal(result.confirmedPulses, 1)
  assert.equal(result.records[0].intendedPulses, 2)
  assert.equal(result.records[0].unrealizedPulses, 1)
  assert.equal(result.records[0].reason, 'interrupted')
})

test('#82 cancel before start, missing bones, expiry, and resident boundary are strictly isolated', () => {
  // 1. Cancelled before start
  let clock = 1000
  const cancelled = new FinObserver('resident-01', () => clock)
  const cRes = simulate(cancelled, { cancelBeforeStart: true })
  assert.equal(cRes.status, 'cancelled')
  assert.equal(cRes.confirmedPulses, 0)
  assert.equal(cRes.records[0].reason, 'cancelled-before-start')

  // 2. Missing fin bones -> unknown
  const missing = new FinObserver('resident-01', () => clock)
  const mRes = simulate(missing, { hasBones: false })
  assert.equal(mRes.status, 'unknown')
  assert.equal(mRes.confirmedPulses, 0)
  assert.equal(mRes.records[0].reason, 'missing-bones')

  // 3. Foreign resident cannot read another resident's fin facts
  const normal = new FinObserver('resident-01', () => clock)
  simulate(normal)
  assert.equal(normal.read('resident-02').status, 'unknown')
  assert.equal(normal.read('resident-02').records.length, 0)

  // 4. 30s expiry clears stale fin records
  clock += 31_000
  assert.equal(normal.read('resident-01').status, 'unknown')
  assert.equal(normal.read('resident-01').records.length, 0)

  // 5. Close on session boundary prevents late updates
  normal.close()
  assert.equal(normal.begin(2, true), 0)
})
