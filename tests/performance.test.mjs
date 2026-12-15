import test from 'node:test'
import assert from 'node:assert/strict'
import draft from '../studio/quest3/deepseek/expressions/remembered.json' with { type: 'json' }
import { checkSkill, occupied, performanceTake, samplePerformance } from '../src/game/performance.mjs'

test('validate authoring data before playback and pinpoint the invalid field', () => {
  assert.equal(checkSkill(draft), draft)
  for (const [field, value] of Object.entries({
    speaker: 'visitor', release: 3, duration: [2,1], strength: [-1,1], avoid: [], reply: [],
    user: [''], example: ['one'], source: '', version: 0, hook: 'turn', beats: [[.9,{eyes:.7}]],
  })) assert.throws(() => checkSkill({ ...draft, [field]: value }), new RegExp(field))
  for (const pose of [{smile:2},{eyes:NaN},{arm:.4},{blink:.4},{smile:0}])
    assert.throws(() => checkSkill({ ...draft, beats: [[.3, pose]] }), /remembered.beats/)
})

test('timing, occupancy and strength follow the score independently of its name', () => {
  const short = performanceTake(draft, -1, 0)
  const long = performanceTake({ ...draft, id:'second' }, 10, 10)
  assert.equal(short.duration, draft.duration[0])
  assert.equal(long.duration, draft.duration[1])
  assert.deepEqual(occupied(draft), ['brows','cheeks','corners','fins','hair','lids'])
  for (let frame=0; frame<=100; frame++) {
    const phase = frame / 100
    const small = samplePerformance(short.skill, phase, short.strength)
    const big = samplePerformance(long.skill, phase, long.strength)
    assert.deepEqual(small, samplePerformance(draft, phase, -1))
    for (const [key,value] of Object.entries(big)) {
      assert.ok(Math.abs(value) <= draft.strength[1])
      assert.ok(Math.abs(small[key]) <= Math.abs(value))
    }
  }
  for (const phase of [-1, 0, 1, 2, NaN]) assert.deepEqual(samplePerformance(draft, phase, .7), {})
})

test('an exact 120/1000 interval is valid and editing a draft cannot alter a running take', () => {
  const edit = structuredClone(draft)
  edit.beats = [[.17, {eyes:1}], [.29, {eyes:-1}], [.45, {eyes:1}], [.57, {eyes:-1}]]
  const { skill } = performanceTake(edit, .8, 1.4)
  edit.beats[0][1].eyes = 3
  assert.equal(samplePerformance(skill, .17, .8).eyes, .8)
  edit.beats[0][1].eyes = 1
  edit.beats[1][0] = .289
  assert.throws(() => checkSkill(edit), /beats.1/)
})
