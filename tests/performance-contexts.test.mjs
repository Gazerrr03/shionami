import test from 'node:test'
import assert from 'node:assert/strict'
import { clauses } from '../server/agent.mjs'
import { presence, spoken } from '../server/presence.mjs'
import { performanceCases } from './fixtures/performance-contexts.mjs'

const cases = Object.fromEntries(performanceCases.map((c) => [c.id, c]))
const starts = (choices) => choices.filter((c) => c.action === 'start').map((c) => c.name)

test('synthetic cases have distinct inputs, multiple choices and explicit exclusions', () => {
  assert.deepEqual(JSON.parse(JSON.stringify(performanceCases)), performanceCases)
  assert.equal(Object.keys(cases).length, performanceCases.length)
  const inputs = performanceCases.map((c) => JSON.stringify(c.input))
  assert.equal(new Set(inputs).size, inputs.length)
  const kinds = new Set(performanceCases.map((c) => c.kind))
  for (const kind of ['反讽', '否定', '转述', '倾诉', '停顿', '重复', '打断', '普通对话'])
    assert.ok(kinds.has(kind), kind)

  const names = (key) => new Set(performanceCases.flatMap((c) => starts(c.expected[key])))
  assert.deepEqual(names('allow'), names('forbid'), 'each named performance needs both contrasts')
  for (const { id, input, expected } of performanceCases) {
    const { allow, forbid, allowHold, maxIntensity, why } = expected
    assert.ok(allow.length >= 2 && forbid.length > 0, id)
    assert.equal(typeof allowHold, 'boolean', id)
    assert.ok(['subtle', 'normal'].includes(maxIntensity), id)
    assert.ok(why.trim(), id)
    assert.ok(['line', 'pause', 'interrupt'].includes(input.event), id)
    for (const line of [...input.history, input]) {
      assert.ok(['user', 'mate'].includes(line.speaker), id)
      assert.match(line.text, /\p{Script=Han}/u, id)
    }
    const seen = new Set()
    for (const { action, name } of [...allow, ...forbid]) {
      if (action === 'start') assert.ok(name?.trim(), id)
      else {
        assert.ok(['continue', 'stop'].includes(action), id)
        assert.equal(input.lastPlayed?.state, 'active', id)
      }
      const key = action === 'start' ? name : action
      assert.ok(!seen.has(key), id + ' repeats or contradicts ' + key)
      seen.add(key)
    }
  }
})

test('the same words can require opposite reactions when the speaker or context changes', () => {
  const heard = cases['tea-user'].input
  const said = cases['tea-mate'].input
  assert.equal(heard.speaker, 'user')
  assert.equal(heard.history[0].speaker, 'mate')
  assert.deepEqual(said, {
    ...heard,
    speaker: 'mate',
    history: [{ speaker: 'user', text: heard.history[0].text }],
  })
  for (const id of [
    'tea-user', 'tea-mate', 'tea-pause', 'tea-active', 'tea-repeat', 'quoted-answer',
    'missed-boat', 'drawer-reminder', 'fog-horn',
  ]) assert.equal(cases[id].input.text, '嗯，我记得', id)
  assert.equal(cases['timing-praise'].input.text, cases['timing-irony'].input.text)
  for (const [positive, negative, name] of [
    ['tea-user', 'tea-mate', '被记住的小惊喜'],
    ['tea-mate', 'tea-user', '回忆'],
    ['tea-user', 'quoted-answer', '被记住的小惊喜'],
    ['fog-horn', 'missed-boat', '忍笑'],
    ['timing-praise', 'timing-irony', '忍笑'],
    ['letter-sent', 'letter-unsent', '松口气'],
  ]) {
    assert.ok(starts(cases[positive].expected.allow).includes(name), positive)
    assert.ok(starts(cases[negative].expected.forbid).includes(name), negative)
  }
})

test('pause, replay, correction and interruption distinguish holding, continuing and stopping', () => {
  const first = cases['tea-user']
  const active = cases['tea-active']
  assert.deepEqual(cases['tea-pause'].input, { ...first.input, event: 'pause' })
  assert.deepEqual(active.input, {
    ...first.input,
    lastPlayed: { name: '被记住的小惊喜', state: 'active' },
  })
  assert.equal(first.expected.allowHold, false)
  for (const id of ['tea-pause', 'tea-active', 'tea-repeat']) {
    assert.equal(cases[id].expected.allowHold, true, id)
    assert.equal(cases[id].expected.maxIntensity, 'subtle', id)
    assert.ok(starts(cases[id].expected.forbid).includes('被记住的小惊喜'), id)
  }
  assert.equal(cases['tea-repeat'].input.lastPlayed.state, 'finished')
  assert.ok(active.expected.allow.some((c) => c.action === 'continue'))
  assert.ok(cases['tea-correction'].input.text.startsWith(first.input.text))
  assert.equal(cases['interrupted-memory'].input.event, 'interrupt')
  for (const id of ['tea-correction', 'interrupted-memory']) {
    const { expected } = cases[id]
    assert.equal(expected.allowHold, false, id)
    assert.ok(expected.allow.some((c) => c.action === 'stop'), id)
    assert.ok(expected.forbid.some((c) => c.action === 'continue'), id)
  }
})

test('fixed five-tag controls survive speech review and silence never adds a performance', async () => {
  const moods = new Set()
  for (const { id, input, baselines } of performanceCases) {
    const { fiveTag, silence } = baselines
    assert.deepEqual(silence, { action: 'hold' }, id)
    if (input.speaker === 'user') {
      assert.deepEqual(fiveTag, silence, id)
      continue
    }
    assert.equal(fiveTag.action, 'mood', id)
    const { mood } = fiveTag
    moods.add(mood)
    const users = input.history.filter((line) => line.speaker === 'user')
    const recent = users.slice(0, -1).map(({ text }) => ({ user: text }))
    const style = presence(users.at(-1), recent)
    const review = style.tender || style.justListen || style.denied.length > 0
    const stream = clauses(['[' + mood + ']', input.text], review)
    const lines = await Array.fromAsync(spoken(stream, style))
    assert.equal(lines.map((line) => line.text).join(''), input.text, id)
    assert.ok(lines.every((line) => line.mood === mood), id)
  }
  assert.deepEqual(moods, new Set(['soft', 'smile', 'bright', 'think', 'care']))
})

test('distinguish semantic expectations from missing actor capabilities', async t => {
  const { expressionNames, checkLibrary } = await import('../src/game/expression-library.mjs')
  const roles = new Set(checkLibrary().map(s => s.speaker + '/' + expressionNames[s.id]))
  const gaps = []
  for (const { id, input, expected } of performanceCases) {
    const role = input.speaker === 'user' ? 'listener' : 'mate'
    for (const decision of expected.allow) {
      if (decision.action !== 'start') continue
      assert.ok(Object.values(expressionNames).includes(decision.name))
      if (!roles.has(role + '/' + decision.name)) gaps.push(id + '/' + decision.name)
    }
  }
  t.diagnostic('Allowed interpretations without a matching speaker in the rehearsal library: ' + gaps.join(', '))
})
