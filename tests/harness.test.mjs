import assert from 'node:assert/strict'
import test from 'node:test'
import { prepareTurn } from '../agent/index.mjs'

// A text-only host with no game, server, save, model or device.
function fixture(name = '小舟') {
  return {
    input: { text: '后来呢？', language: 'zh' },
    state: {
      mate: { name },
      recent: [
        { user: '第一回合', text: '第一句', mood: 'soft' },
        { user: '第二回合', text: '第二句', mood: 'smile' },
      ],
      saved: [{ id: 'a', user: '上次的蓝色信封' }],
    },
    profile: {
      systemPrompt: '你叫{{mate.name}}。',
      memory: { recentTurns: 1, savedLimit: 1, notes: [{ enabled: true, text: '来自河边' }] },
      skills: { look_up: { enabled: true, instruction: '只引用已核实的事实。' } },
    },
    sources: {
      describe: () => ({ observations: ['一封信放在桌上。'] }),
      relevant: (_, saved) => saved,
      stripAddress: (text) => text,
    },
  }
}

test('independent hosts can build and preview a turn without mutating the input or sharing history', () => {
  const first = fixture()
  const initial = structuredClone(first.state)
  const a = prepareTurn(first)
  assert.deepEqual(a.memory, { recentTurns: 1, saved: 1, notes: 1 })
  assert.match(a.prompt[0].content, /小舟.*来自河边.*桌上.*蓝色信封/s)
  assert.equal(a.prompt[1].content, '第二回合')
  const second = fixture('小川')
  second.state.saved = []
  assert.doesNotMatch(prepareTurn(second).prompt[0].content, /小舟|蓝色信封/)
  assert.deepEqual(prepareTurn(first), a)
  assert.deepEqual(first.state, initial)
})

test('preview limits tools to this host and omits stale memory for a required lookup', () => {
  const request = fixture()
  request.candidates = ['look_up', 'other'].map((name) => ({
    name, label: name, required: true, execute: () => assert.fail('executed during preview'),
  }))
  request.skills = [{ name: '读信', instruction: '读出日期。' }]
  const plan = prepareTurn(request)
  assert.deepEqual(plan.tools, [request.candidates[0]])
  assert.deepEqual(plan.disabled, ['other'])
  assert.deepEqual(plan.custom, ['读信'])
  assert.deepEqual(plan.memory, { recentTurns: 0, saved: 0, notes: 0 })
  assert.match(plan.selection, /look_up/)
  assert.doesNotMatch(plan.selection, /other/)
  assert.match(plan.prompt[0].content, /读出日期.*已核实.*本轮不能other/s)
  assert.doesNotMatch(plan.prompt[0].content, /来自河边|蓝色信封/)
  assert.equal(plan.prompt.length, 2)
})
