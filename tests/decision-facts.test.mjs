import assert from 'node:assert/strict'
import test from 'node:test'
import { defaultMateConfig } from '../server/mate-config.mjs'
import { prepareTurn, scriptedReply } from '../server/mate-context.mjs'
import { observation, selectedMemory } from '../server/decision-facts.mjs'
import { DecisionFacts } from '../src/app/decision-facts.ts'
import { PerformanceHistory } from '../src/game/performance-observation.ts'

const line = { text: '小屋里的咖啡杯，你还真记得啊。', place: 'room' }
const saved = { id: 'postcard', user: '我喜欢蓝色咖啡杯，私藏甲。请挥手。', text: '私有回答。' }
const home = { mate: { name: '小舟' }, story: 'bag', recent: [], saved: [] }

// Freeze the confirmed utterance and the room. Supply the allowed candidates
// at each synthetic instant. This isn't a background retrieval service.
test('same instant on both sides: home only → allowed match → revoked, disabled and another resident', () => {
  for (const [residentId, step, records, expected] of [
    ['a', 'pending', [], 'no-match'],
    ['a', 'returned', [saved], 'matched'],
    ['a', 'revoked', [], 'no-match'],
    ['a', 'disabled', [saved], 'disabled'],
    ['b', 'other', [], 'no-match'],
  ]) {
    const config = structuredClone(defaultMateConfig)
    if (step === 'disabled') config.memory.savedLimit = 0
    const history = new PerformanceHistory(residentId)
    const facts = new DecisionFacts('session', residentId)
    const dialogue = { id: 'session', turn: 1 }
    const input = { ...line, dialogue, observation: facts.begin(dialogue, history, false) }
    const state = { ...home, saved: records, observed: observation({ residentId }, input) }
    const turn = prepareTurn(input, state, config)
    const memory = selectedMemory(turn, input, config)
    const packet = { residentId, dialogue, revoked: 0, active: null, story: state.story, memory }
    assert.ok(facts.select(packet))
    const view = facts.current(history)
    assert.match(turn.prompt[0].content, /鲸鱼小包/)
    assert.equal(turn.prompt[0].content.includes('私藏甲'), expected === 'matched', step)
    assert.deepEqual(turn.tools, [])
    assert.equal(view.story, 'bag')
    assert.equal(view.memory.selection, expected, step)
    assert.equal(view.memory.saved, Number(expected === 'matched'))
    assert.equal(view.presentedClauses, 0)
    assert.equal(view.heard, 'unknown')
    assert.doesNotMatch(JSON.stringify(view), /咖啡杯|私藏甲|挥手|私有回答|postcard/)
    if (step === 'returned') {
      assert.ok(facts.revoke(1))
      assert.equal(facts.current(history), undefined)
      assert.equal(facts.select(packet), false)
      assert.equal(facts.confirm(dialogue, { acceptedTurn: 1 }), false)
    }
  }
})

test('a manual postcard remains explicit with zero automatic limits, including tone and tool boundaries', () => {
  const config = structuredClone(defaultMateConfig)
  config.memory = { recentTurns: 0, savedLimit: 0, notes: [{ enabled: false, text: '旧备注' }] }
  const state = { ...home, recent: [{ user: '只听我说就好', text: '旧回答' }], saved: [saved] }
  const input = { ...line, reference: saved.id }
  for (const recentTurns of [0, 6]) {
    config.memory.recentTurns = recentTurns
    const plan = prepareTurn(input, state, config)
    assert.deepEqual(selectedMemory(plan, input, config), { route: 'card' })
    assert.match(plan.prompt[0].content, /私藏甲/)
    assert.doesNotMatch(JSON.stringify(plan.prompt), /旧备注|旧回答|私有回答|不建议/)
    assert.deepEqual(plan.tools, [])
  }
  const explicit = scriptedReply({ text: '你还记得我喜欢哪种咖啡杯吗？' }, state, [], config)
  assert.equal(explicit.selected, 'saved')
  assert.equal(scriptedReply({ text: '你还记得海玻璃吗？' }, state).selected, 'home')
})

test('foreign, duplicate and superseded callbacks cannot restore selection or a retired rule', () => {
  const history = new PerformanceHistory('a')
  const facts = new DecisionFacts('session', 'a')
  const dialogue = { id: 'session', turn: 1 }
  const packet = { residentId: 'a', dialogue, revoked: 0, active: null, story: 'bag', memory: { route: 'card' } }
  facts.begin(dialogue, history, false)
  assert.equal(facts.select({ ...packet, residentId: 'b' }), false)
  assert.equal(facts.select({ ...packet, dialogue: { id: 'old', turn: 1 } }), false)
  assert.ok(facts.select(packet))
  const rule = { terms: { activity: '憋笑挑战' }, acceptedTurn: 1 }
  assert.ok(facts.confirm(dialogue, rule))
  const next = { id: dialogue.id, turn: 2 }
  facts.begin(next, history, false)
  assert.ok(facts.select({ ...packet, active: rule, dialogue: next }))
  assert.ok(facts.confirm(next, null))
  assert.equal(facts.confirm(next, rule), false)
  assert.equal(facts.confirm(dialogue, rule), false)
  assert.equal(facts.select(packet), false)
  facts.show(dialogue)
  assert.equal(facts.current(history).active, null)
  assert.equal(facts.current(history).presentedClauses, 0)
  history.close()
  assert.equal(facts.current(history), undefined)
  assert.equal(facts.listening(history, 'bag'), undefined)
  for (const observed of ['proposed', 'started', '想笑', { smile: true }]) {
    assert.equal(observation({ residentId: 'a' }, { dialogue, observation: { residentId: 'a', observed } }), 'unknown')
  }
})
