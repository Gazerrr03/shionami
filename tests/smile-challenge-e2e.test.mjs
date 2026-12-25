import assert from 'node:assert/strict'
import test from 'node:test'
import { DeepSeekPerformance } from '../src/game/deepseek-performance.ts'
import { PerformanceHistory } from '../src/game/performance-observation.ts'
import { DecisionFacts } from '../src/app/decision-facts.ts'
import { ListeningReaction } from '../src/app/listening-reaction.ts'
import { Acting } from '../src/app/acting.ts'
import { createContextualRouter } from '../src/game/contextual-router.mjs'
import { RestraintState } from '../src/game/expression-decision.mjs'

const flush = () => new Promise((resolve) => setImmediate(resolve))

test('#65 + #66 full smile-restraint challenge: listen -> restrain -> speak -> observe -> stop + variant', async () => {
  const actor = new DeepSeekPerformance()
  const history = new PerformanceHistory('resident-01')
  const facts = new DecisionFacts('challenge-1', 'resident-01')
  const restraint = new RestraintState()

  // Turn 1: agreement confirmed via #61/#63.
  const d1 = { id: 'challenge-1', turn: 1 }
  facts.begin(d1, history, false)
  const rule = {
    terms: { activity: '比谁先笑', rule: '嘴角动就算' },
    by: 'player',
    turn: 1,
    acceptedBy: 'mate',
    acceptedTurn: 1,
  }
  assert.ok(facts.select({
    residentId: 'resident-01',
    dialogue: d1,
    revoked: 0,
    active: null,
    story: 'beach',
    room: { place: 'room', companion: 'room', night: false, holdingHand: false },
    memory: { route: 'ordinary', recentTurns: 1, saved: 0, notes: 0, selection: 'no-match' },
  }))
  assert.ok(facts.confirm(d1, rule))

  // Async semantic judge handles a brand-new joke unseen by local heuristics.
  const judgeCalls = []
  const listener = new ListeningReaction(
    actor,
    [],
    history,
    (phase) => (phase === 'confirmed' ? facts.current(history) : facts.listening(history, 'beach', 'room')),
    {
      state: restraint,
      contextual: true,
      judge: async (payload, signal) => {
        judgeCalls.push(payload)
        if (signal.aborted) return null
        if (payload.text.includes('雨刷')) {
          return {
            feeling: { kind: 'amused', level: 3, cause: '把耳鳍比作雨刷', novelty: 0.95 },
            intent: { stance: 'restrain', effort: 0.85 },
          }
        }
        return null
      },
    },
  )

  // Step 1: Player speaks an unseen joke mid-utterance -> async judge triggers composed-hide while listening!
  listener.update({
    kind: 'tentative',
    utteranceId: 1,
    revision: 1,
    audioMs: 1400,
    text: '我昨天拿你的耳鳍试了一下识图，它说这是一对雨刷',
  })
  await flush()
  assert.equal(judgeCalls.length, 1)
  assert.equal(actor.active, 'composed-hide')

  // Advance playback during listening; #62 confirms no mouth-corner smile occurred during hold!
  for (let i = 0; i < 30; i++) actor.step(1 / 60)
  assert.equal(history.read('resident-01').smile, 'unknown')

  // Handoff to mate's opening reply "我才没笑" avoids double-triggering the first clause.
  const handoff = listener.handoff(1)
  listener.update({ kind: 'revoke', utteranceId: 1, revision: 1, audioMs: 1400, reason: 'finish' })
  for (let i = 0; i < 20; i++) actor.step(1 / 60)
  assert.equal(handoff('我昨天拿你的耳鳍试了一下识图，它说这是一对雨刷', '我才没笑'), true)

  // Step 2: Turn 2 — player drops an even funnier punchline; restraint overflows into bilateral leak!
  const d2 = { id: 'challenge-1', turn: 2 }
  facts.begin(d2, history, false)
  facts.select({
    residentId: 'resident-01',
    dialogue: d2,
    revoked: 0,
    active: rule,
    story: 'beach',
    room: { place: 'room', companion: 'room', night: false, holdingHand: false },
    memory: { route: 'ordinary', recentTurns: 2, saved: 0, notes: 0, selection: 'no-match' },
  })
  facts.show(d2)

  // Push accumulated mirth+load so the next punchline breaks restraint organically.
  restraint.mirth = 0.8
  restraint.load = 0.65

  const acting = new Acting(actor, () => [], createContextualRouter({ state: restraint }))
  // Acting.present returns synchronously without ever blocking voice onset!
  const before = performance.now()
  acting.present({
    speaker: 'mate',
    place: 'room',
    text: '哪有，你继续讲！',
    mood: 'smile',
    history: [{ speaker: 'user', text: '那只海鸥又在学你走路啦，太好笑了！' }],
    facts: facts.current(history),
  }, 'audio', actor.token, history)
  assert.ok(performance.now() - before < 25, 'voice onset must never block on expression decision')

  await flush()
  assert.equal(actor.active, 'composed-leak')
  for (let i = 0; i < 120; i++) {
    const pose = actor.step(1 / 60)
    assert.equal(pose.slipL ?? 0, 0, 'no unilateral smirk during challenge')
  }

  // Step 3: Player asks "你刚才是不是笑了？" -> #62/#63 reports concrete 'corners-raised' evidence!
  const d3 = { id: 'challenge-1', turn: 3 }
  const observedForTurn3 = facts.begin(d3, history, false)
  assert.equal(observedForTurn3.observed, 'corners-raised')

  // Step 4: Player gets serious & stops -> immediate settle!
  const d4 = { id: 'challenge-1', turn: 4 }
  facts.begin(d4, history, true)
  facts.select({
    residentId: 'resident-01',
    dialogue: d4,
    revoked: 0,
    active: null,
    story: 'beach',
    room: { place: 'room', companion: 'room', night: false, holdingHand: false },
    memory: { route: 'ordinary', recentTurns: 3, saved: 0, notes: 0, selection: 'no-match' },
  })
  acting.present({
    speaker: 'mate',
    place: 'room',
    text: '好，我不闹了。',
    mood: 'care',
    history: [{ speaker: 'user', text: '先停，我是认真的，别笑我。' }],
    facts: facts.current(history),
  }, 'audio', actor.token, history)
  await flush()
  assert.equal(actor.active, undefined)
  assert.equal(restraint.mirth, 0)
})

test('#65 stale or superseded async semantic judgment is cancelled and never plays', async () => {
  const actor = new DeepSeekPerformance()
  const history = new PerformanceHistory('resident-01')
  const pending = Promise.withResolvers()
  const listener = new ListeningReaction(actor, [], history, undefined, {
    contextual: true,
    judge: async (_payload, signal) => {
      const value = await pending.promise
      return signal.aborted ? null : value
    },
  })

  listener.update({ kind: 'tentative', utteranceId: 1, revision: 1, audioMs: 1200, text: '它说这是一对自动雨刷' })
  // Utterance is revoked before the slow model finishes.
  listener.update({ kind: 'revoke', utteranceId: 1, revision: 1, audioMs: 1200, reason: 'reset' })
  pending.resolve({
    feeling: { kind: 'amused', level: 4, cause: '雨刷', novelty: 1 },
    intent: { stance: 'natural', effort: 0 },
  })
  await flush()
  assert.equal(actor.busy, false)
})
