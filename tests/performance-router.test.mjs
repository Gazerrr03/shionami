import test from 'node:test'
import assert from 'node:assert/strict'
import { routePerformance } from '../src/game/performance-router.mjs'
import { performanceCases } from './fixtures/performance-contexts.mjs'
import draft from '../studio/quest3/deepseek/expressions/remembered.json' with { type: 'json' }

// Test editions are never part of the shipped repertoire.
const answer = { ...draft, id: 'tea', status: 'live', user: ['喝茶的习惯'], reply: ['我记得'] }
const listener = { ...answer, id: 'listener', speaker: 'listener', user: ['我记得'] }
const snapshot = id => performanceCases.find(c => c.id === id).input

test('identical words follow the speaker, prior line, interruption and actual history', () => {
  const select = id => routePerformance(snapshot(id), [answer, listener])
  assert.equal(select('tea-user').skill.id, 'listener')
  assert.equal(select('tea-mate').skill.id, 'tea')
  assert.equal(select('tea-active').action, 'hold')
  assert.equal(select('tea-correction').action, 'release')
  assert.equal(select('quoted-answer').reason, 'quoted')
  assert.equal(select('interrupted-memory').reason, 'interrupted')
  assert.equal(select('drawer-reminder').action, 'none')
})

test('approval, final wording and confidence gate a new score independently of its strength', () => {
  const input = snapshot('tea-mate')
  const choose = (patch, pool = [answer]) => routePerformance({ ...input, ...patch }, pool)
  for (const status of ['draft','retired']) assert.equal(choose({}, [{...answer,status}]).action, 'none')
  assert.equal(choose({}, [{...answer, release: 2}]).reason, 'invalid-score')
  assert.equal(choose({}, [answer, {...answer, id: 'almost'}]).reason, 'ambiguous')
  assert.equal(choose({text: '先等一下'}).action, 'release')
  assert.equal(choose({text: '我记错了'}).action, 'release')
  assert.equal(choose({text: '今天好吗'}).action, 'none')
  assert.equal(choose({ageMs: 241}).reason, 'expired')
  assert.equal(choose({lastPlayed: {...answer, state:'active'}}, []).reason, 'withdrawn')
  assert.equal(choose({lastPlayed: {id: 'tea', state: 'recent', ageMs: 5400}}).action, 'hold')
  const deck = choose({place: 'deck'})
  assert.equal(deck.confidence, choose({}).confidence)
  assert.ok(deck.strength > choose({}).strength)
  assert.equal(choose({text: '好久不见'}, [{...answer, id:'new', reply:['好久不见']}]).skill.id, 'new')
  assert.equal(choose({text:'我记得呀'}, [{...answer, reply:['我记得呀啊唔'], example:['端茶给我','嗯呢']}]).action, 'none')
})

test('each catalog example and all its counterexamples work through the same route', async () => {
  const { checkLibrary } = await import('../src/game/expression-library.mjs')
  const pool = checkLibrary().filter(s => s.version === 1).map(s => ({ ...s, status: 'live' }))
  for (const skill of pool) {
    const listen = skill.speaker === 'listener'
    const [user, reply] = skill.example
    const say = text => ({ speaker: listen ? 'user' : 'mate', text: listen ? text : reply,
      history: listen ? [] : [{ speaker: 'user', text }] })
    assert.equal(routePerformance(say(user), pool).skill?.id, skill.id, skill.intent)
    for (const negative of skill.avoid) {
      assert.notEqual(routePerformance(say(user + '，' + negative), pool).skill?.id, skill.id, negative)
    }
  }
})

test('pauses and a replay under another display name never start a fresh take', () => {
  for (const id of ['tea-pause', 'tea-repeat']) {
    assert.equal(routePerformance(snapshot(id), [listener]).action, 'hold')
  }
  const stale = { ...snapshot('tea-user'), text:'朋友说我记得', lastPlayed: { ...listener, state:'active' } }
  assert.equal(routePerformance(stale, []).reason, 'withdrawn')
})

test('negative or uncertain news is not evidence of a positive result', async () => {
  const { checkLibrary } = await import('../src/game/expression-library.mjs')
  const pool = checkLibrary().map(s => ({ ...s, status:'live' }))
  for (const text of ['没有好消息','这不是好消息','这是好消息吗？','也许我被录取了','没搞定了','没拿到了']) {
    assert.notEqual(routePerformance({speaker:'user',text}, pool).action, 'play', text)
  }
})
