import assert from 'node:assert/strict'
import test from 'node:test'
import { replayJoy, joyCases } from './fixtures/joy-replays.mjs'
import {
  RestraintState,
  compareYieldCounterfactual,
  decideExpression,
  defaultPersonality,
} from '../src/game/expression-decision.mjs'
import {
  composeExpressionTake,
  composeOralShowTake,
  describeCapabilities,
  detectOralRequest,
} from '../src/game/expression-composer.mjs'
import { PartArbitration } from '../src/game/part-arbitration.ts'
import { repertoire } from '../src/game/expression-library.mjs'
import { createContextualRouter } from '../src/game/contextual-router.mjs'
import { checkSkill, samplePerformance } from '../src/game/performance.mjs'
import { composeDeepSeekFace } from '../src/game/deepseek-face.ts'
import { DeepSeekPerformance, layerFace, mouthCueFromAccent } from '../src/game/deepseek-performance.ts'
import { PerformanceHistory } from '../src/game/performance-observation.ts'

test('#64 passes all 20 independent #60 joy and restraint replay cases', async () => {
  const results = await replayJoy((input) => decideExpression(input), joyCases)
  const failed = results.filter((r) => !r.ok)
  assert.deepEqual(failed, [], JSON.stringify(failed, null, 2))
  assert.equal(results.length, 20)
})

test('#64 separates four natural outcomes from the same joke and proves counterfactual yield', () => {
  const joke = { kind: 'amused', level: 4, cause: '把耳鳍比作雨刷', novelty: 1 }

  // A. Truly held: high effort keeps mirth within capacity.
  const stateA = new RestraintState({ mirth: 0.35, load: 0.1 })
  const outA = stateA.apply({
    feeling: { ...joke, level: 3 },
    intent: { stance: 'restrain', effort: 0.9 },
    evidenceKey: 'joke-1',
    personality: defaultPersonality,
  })
  assert.equal(outA.action, 'hide')
  assert.equal(outA.motive, 'held')
  assert.equal(outA.couldHold, true)

  // B. Involuntary leak: accumulated load + strong mirth breaks through even under high effort.
  const stateB = new RestraintState({ mirth: 0.78, load: 0.65 })
  const outB = stateB.apply({
    feeling: { ...joke, level: 5 },
    intent: { stance: 'restrain', effort: 0.9 },
    evidenceKey: 'joke-punchline',
    personality: defaultPersonality,
  })
  assert.equal(outB.action, 'leak')
  assert.equal(outB.motive, 'involuntary')
  assert.equal(outB.couldHold, false)

  // C. Voluntary yield: counterfactual confirms she WOULD have held if effort stayed high.
  const proved = compareYieldCounterfactual({
    feeling: { ...joke, level: 3 },
    stateSnapshot: { mirth: 0.35, load: 0.1 },
    evidenceKey: 'joke-soft',
    personality: defaultPersonality,
  })
  assert.equal(proved.provedVoluntaryYield, true)
  assert.equal(proved.branchA.action, 'hide')
  assert.equal(proved.branchB.action, 'leak')
  assert.equal(proved.branchB.motive, 'voluntary-yield')

  // Counterfactual negative: when pressure already exceeds peak hold capacity,
  // claiming "yield" cannot fabricate a voluntary concession.
  const unproved = compareYieldCounterfactual({
    feeling: { ...joke, level: 5 },
    stateSnapshot: { mirth: 0.85, load: 0.75 },
    evidenceKey: 'joke-overwhelming',
    personality: defaultPersonality,
  })
  assert.equal(unproved.provedVoluntaryYield, false)
  assert.equal(unproved.branchA.action, 'leak')
  assert.equal(unproved.branchB.motive, 'involuntary')

  // D. Post-leak release: after leaking, choosing release transitions cleanly to full open smile.
  const outD = stateB.apply({
    feeling: { ...joke, level: 4 },
    intent: { stance: 'release', effort: 0 },
    observed: 'corners-raised',
    evidenceKey: 'joke-release',
  })
  assert.equal(outD.action, 'beam')
  assert.equal(outD.motive, 'after-leak-release')
})

test('restraint is non-monotonic: duplicate revisions do not stack, repeats adapt, pauses recover, serious settles', () => {
  const state = new RestraintState()
  const joke = {
    speaker: 'user',
    text: '那只海鸥又在学你走路啦。',
    agreement: '双方已经约好比谁先笑，嘴角动就算。',
  }

  // Duplicate identical ASR revisions must NOT stack mirth.
  const first = decideExpression(joke, { state })
  const mirthAfterFirst = state.mirth
  decideExpression(joke, { state })
  decideExpression(joke, { state })
  assert.equal(state.mirth, mirthAfterFirst)
  assert.equal(first.action, 'hide')

  // Pausing recovers accumulated load and cools mirth.
  const loadBeforePause = state.load
  state.tick(4.0)
  assert.ok(state.load < loadBeforePause)
  assert.ok(state.mirth < mirthAfterFirst)

  // Serious boundary immediately settles and clears mirth/load.
  const stopped = decideExpression(
    { speaker: 'user', text: '先停，我是认真的，别笑我。', active: true, agreement: joke.agreement },
    { state },
  )
  assert.equal(stopped.action, 'settle')
  assert.equal(state.mirth, 0)
  assert.equal(state.load, 0)
})

test('novel unseen joke uses async semantic Layer 1/2 while local safety boundaries retain veto power', () => {
  const state = new RestraintState()
  const agreement = { terms: { activity: '比谁先笑', rule: '嘴角动就算' } }

  // Unseen novel premise without local cues asks for semantic model.
  const bare = decideExpression(
    { speaker: 'user', text: '我昨天拿你的耳鳍试了一下识图，它说是车前灯。', facts: { active: agreement } },
    { state },
  )
  assert.equal(bare.needsModel, true)

  // With semantic Layer 1+2 judgment from /api/express, engages restraint immediately.
  const semantic = {
    feeling: { kind: 'amused', level: 3, cause: '猜到对方要拿耳鳍开玩笑', novelty: 0.95 },
    intent: { stance: 'natural', effort: 0 },
  }
  const judged = decideExpression(
    { speaker: 'user', text: '我昨天拿你的耳鳍试了一下识图，它说是车前灯。', facts: { active: agreement } },
    { state, semantic },
  )
  assert.equal(judged.source, 'semantic')
  assert.equal(judged.action, 'hide')

  // Hard safety veto: even if a noisy model outputs amusement on a quoted/serious line, local veto wins.
  const vetoed = decideExpression(
    { speaker: 'user', text: '朋友说「它说是车前灯」，我只是在转述。', facts: { active: agreement } },
    { state, semantic },
  )
  assert.equal(vetoed.source, 'local')
  assert.equal(vetoed.action, 'none')
})

test('blind-test calibration: composed hide vs bilateral leak has ZERO unilateral Lip.Slip.L and clean V5.1 geometry', () => {
  const caps = describeCapabilities()
  assert.ok(caps.length >= 8)

  const hideTake = composeExpressionTake({
    action: 'hide',
    motive: 'held',
    feeling: { level: 3 },
    state: { mirth: 0.5 },
  })
  const leakTake = composeExpressionTake({
    action: 'leak',
    motive: 'involuntary',
    feeling: { level: 4 },
    state: { mirth: 0.85 },
  })
  const yieldTake = composeExpressionTake({
    action: 'leak',
    motive: 'voluntary-yield',
    feeling: { level: 3 },
    state: { mirth: 0.5 },
  })
  const beamTake = composeExpressionTake({
    action: 'beam',
    motive: 'after-leak-release',
    feeling: { level: 4 },
    state: { mirth: 0.85 },
  })

  for (const take of [hideTake, leakTake, yieldTake, beamTake]) {
    assert.ok(take)
    assert.doesNotThrow(() => checkSkill(take.skill))
  }

  // Verify hide: firm symmetric pinch, ZERO smile leakage, ZERO unilateral slipL, #62 observes unknown smile.
  const hideActor = new DeepSeekPerformance()
  const hideHistory = new PerformanceHistory('resident-01')
  const hideObs = hideHistory.propose('audio', hideTake.skill)
  assert.equal(hideActor.play(hideTake, hideActor.token, 'fresh', hideObs), 'started')
  let maxHidePinch = 0
  for (let i = 0; i < 160; i++) {
    const accent = hideActor.step(1 / 60)
    assert.equal(accent.slipL ?? 0, 0)
    const pose = layerFace({ 'Lip.Smile.L': 0.8, 'Lip.Smile.R': 0.8 }, accent, true)
    const cue = mouthCueFromAccent(accent, { kind: 0.7, burst: 0.8, width: 0.7, show: 0.3 })
    const weights = composeDeepSeekFace(pose, { open: 0.35, round: 0.2 }, cue)
    assert.equal(weights['Lip.Slip.L'], 0)
    assert.equal(weights['Lip.Slip.R'], 0)
    if (accent.pinch) maxHidePinch = Math.max(maxHidePinch, accent.pinch)
  }
  assert.ok(maxHidePinch >= 0.7)
  assert.equal(hideHistory.read('resident-01').smile, 'unknown')
  // V5.1 MouthCue check: beam with open speech drives Teeth.Show & Tongue.Lift.
  const beamSample = samplePerformance(beamTake.skill, beamTake.skill.beats[1][0], beamTake.strength)
  const beamCue = mouthCueFromAccent(beamSample)
  const beamFace = composeDeepSeekFace(layerFace({}, beamSample, true), { open: 0.65, round: 0.15 }, beamCue)
  assert.ok(beamFace['Teeth.Show'] > 0.1, 'V5.1 beam should drive Teeth.Show')
  assert.ok(beamFace['Tongue.Lift'] > 0.2, 'V5.1 beam should drive Tongue.Lift')

  // Verify leak: ZERO unilateral Lip.Slip.L (no smirk!), symmetric bilateral smile overflow,
  // clean pinch/smile separation, and #62 observes corners-raised!
  const leakActor = new DeepSeekPerformance()
  const leakHistory = new PerformanceHistory('resident-01')
  const leakObs = leakHistory.propose('audio', leakTake.skill)
  assert.equal(leakActor.play(leakTake, leakActor.token, 'fresh', leakObs), 'started')
  let maxBilateralSmile = 0
  let maxFins = 0
  for (let i = 0; i < 170; i++) {
    const accent = leakActor.step(1 / 60)
    assert.equal(accent.slipL ?? 0, 0, 'leak must never emit unilateral slipL smirk')
    const pose = layerFace({ 'Lip.Smile.L': 0.7, 'Lip.Smile.R': 0.7 }, accent, true)
    const weights = composeDeepSeekFace(pose, { open: 0.3, round: 0.15 })
    assert.equal(weights['Lip.Slip.L'], 0)
    assert.equal(weights['Lip.Slip.R'], 0)
    assert.ok(Math.abs(weights['Lip.Smile.L'] - weights['Lip.Smile.R']) < 1e-9, 'smile must stay bilateral')
    assert.equal(weights['Lip.Pinch'] * weights['Lip.Smile.L'], 0, 'pinch and smile must never collide')
    if (accent.smile) maxBilateralSmile = Math.max(maxBilateralSmile, accent.smile)
    if (accent.fins) maxFins = Math.max(maxFins, accent.fins)
  }
  assert.ok(maxBilateralSmile > 0.3, 'bilateral stifled-laugh leak should be observable')
  assert.ok(maxFins > 0.2, 'ear fins should subtly betray the stifled laugh')
  assert.equal(leakHistory.read('resident-01').smile, 'corners-raised')

  // Verify all other composed actions pass V5.1 speech+blink coordination cleanly.
  for (const action of ['soften', 'warm', 'shy', 'burst', 'pause']) {
    const take = composeExpressionTake({ action, motive: 'natural', feeling: { level: 3 }, state: { mirth: 0.6 } })
    assert.ok(take, action)
    assert.doesNotThrow(() => checkSkill(take.skill))
    const sample = samplePerformance(take.skill, take.skill.beats[0][0], take.strength)
    const face = composeDeepSeekFace(
      layerFace({ 'Blink.L': 1, 'Blink.R': 1 }, sample, true),
      { open: 0.6, round: 0.2 },
    )
    assert.equal(face['Blink.L'], 1)
    assert.equal(face['Lip.Slip.L'], 0)
  }
})

test('player oral requests (吐舌头 / 嘴张大) retract during speech and display cleanly post-speech', () => {
  assert.equal(detectOralRequest('吐个舌头试试', '好吧，就给你看一眼。喏，就这样。'), 'tongue-out')
  assert.equal(detectOralRequest('吐舌头，嘴张大', '行吧行吧，嘴张开了。你看够了没啊。'), 'tongue-out')
  assert.equal(detectOralRequest('嘴张大给我看看', '啊——这样可以吗？'), 'open-mouth')
  assert.equal(detectOralRequest('别吐舌头'), null)
  assert.equal(detectOralRequest('她说“吐个舌头试试”'), null)
  assert.equal(detectOralRequest('吐个舌头试试', '才不要呢，不给看。'), null)

  for (const kind of ['tongue-out', 'open-mouth']) {
    const take = composeOralShowTake(kind)
    assert.ok(take)
    assert.doesNotThrow(() => checkSkill(take.skill))
    const actor = new DeepSeekPerformance()
    const parts = new PartArbitration()
    assert.equal(actor.play(take, actor.token, 'correction'), 'started')

    // First 0.2s: simulate lingering speech -> Tongue.Out MUST stay retracted while speech is active.
    let speakingTongue = 0
    for (let i = 0; i < 12; i++) {
      const a = actor.step(1 / 60)
      const w = parts.face(1 / 60, layerFace({}, a, true), 0, { active: true, open: 0.5, round: 0.2 })
      speakingTongue = Math.max(speakingTongue, w['Tongue.Out'])
    }
    assert.equal(speakingTongue, 0, 'tongue must never protrude during active speech')

    // Post-speech silent window: speech stops -> mouth opens & tongue extends clearly.
    let maxTongue = 0
    let maxOpen = 0
    let maxJaw = 0
    for (let i = 0; i < 140; i++) {
      const a = actor.step(1 / 60)
      const w = parts.face(1 / 60, layerFace({}, a, true), 0, { active: false, open: 0, round: 0 })
      maxTongue = Math.max(maxTongue, w['Tongue.Out'])
      maxOpen = Math.max(maxOpen, w['Lip.Open'])
      maxJaw = Math.max(maxJaw, w['Jaw.Open'])
    }
    assert.ok(maxOpen > 0.75, `${kind} should open mouth visibly`)
    assert.ok(maxJaw > 0.45, `${kind} should open jaw visibly`)
    if (kind === 'tongue-out') assert.ok(maxTongue > 0.85, 'tongue-out should extend tongue clearly post-speech')
    else assert.equal(maxTongue, 0, 'open-mouth should not protrude tongue')
  }
})

test('#10 publishes all 12 catalog skills while #64 dynamic restraint keeps priority under active smile agreement', () => {
  const live = repertoire()
  assert.equal(live.length, 12)
  assert.equal(live.filter((s) => s.speaker === 'listener').length, 3)
  assert.equal(live.filter((s) => s.speaker === 'mate').length, 9)

  const router = createContextualRouter({ state: new RestraintState() })
  // Everyday non-game skill uses published catalog directly.
  const relief = router({
    speaker: 'mate',
    history: [{ speaker: 'user', text: '最后一班船，我赶上了！' }],
    text: '那就好，我放心了。',
  }, live)
  assert.equal(relief.action, 'play')
  assert.equal(relief.skill.id, 'relief')

  // Active smile-restraint agreement routes through #64 dynamic restraint instead of static stifled-laugh.
  const game = router({
    speaker: 'mate',
    history: [{ speaker: 'user', text: '你看，那只海鸥又学我走路。' }],
    text: '我没笑，真的。',
    facts: { active: { terms: { activity: '比谁先笑', rule: '嘴角动就算' } } },
  }, live)
  assert.equal(game.action, 'play')
  assert.ok(game.skill.id.startsWith('composed-'), `expected composed restraint take, got ${game.skill.id}`)
})
