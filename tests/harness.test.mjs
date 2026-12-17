import assert from 'node:assert/strict'
import test from 'node:test'
import { cpSync, mkdtempSync, rmSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { obj } from '@earendil-works/pi-schema'
import { prepareTurn, runTurn } from '../agent/index.mjs'
import { response, call } from './fixtures/pi-stream.mjs'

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

function provider(request) {
  return {
    id: 'demo', name: 'offline', url: 'https://example.invalid/chat/completions',
    request, sampling: () => ({ temperature: 0 }),
  }
}

test('a standalone host can run Pi with its own capability and transport', async (t) => {
  const root = mkdtempSync(join(tmpdir(), 'shionami-agent-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  cpSync('agent', join(root, 'agent'), { recursive: true })
  symlinkSync(resolve('node_modules'), join(root, 'node_modules'), 'junction')
  const harness = await import(pathToFileURL(join(root, 'agent/index.mjs')))
  const request = fixture()
  let reads = 0
  request.candidates = [{
    name: 'look_up', label: '查收信件', description: '查收信件', required: true, parameters: obj({}),
    async execute() {
      reads++
      return { content: [{ type: 'text', text: '已寄出。' }], details: { delivered: false } }
    },
  }]
  const turn = harness.prepareTurn(request)
  const original = structuredClone(turn.prompt)
  const requests = []
  const model = provider(async (body) => {
    requests.push(JSON.parse(body))
    return requests.length === 1
      ? call('look_up', 'mail')
      : response([{ content: '[soft]已经寄出啦。' }])
  })
  const events = []
  const trace = { steps: 0, tools: [] }
  const output = harness.runTurn({
    turn, model, trace, signal: new AbortController().signal,
    onTool: (name, details) => events.push([name, details]),
  })
  assert.deepEqual(await Array.fromAsync(output), ['[soft]已经寄出啦。'])
  assert.equal(reads, 1)
  assert.deepEqual(events, [['look_up', { delivered: false }]])
  assert.deepEqual(trace, { steps: 2, tools: [{ name: 'look_up', ok: true }] })
  assert.equal(requests[0].messages[0].content, turn.selection)
  assert.equal(requests[1].messages[0].content, original[0].content)
  assert.equal(requests[1].messages.at(-1).content, '已寄出。')
  assert.deepEqual(turn.prompt, original)
})

test('an early stop cancels only the current host transport', async () => {
  const turn = prepareTurn(fixture())
  const signals = []
  const model = provider(async (_, signal) => {
    signals.push(signal)
    return response([{ content: '[smile]第一句。' }, { content: '第二句。' }])
  })
  const signal = new AbortController().signal
  const first = runTurn({ turn, model, signal })
  assert.equal((await first.next()).value, '[smile]第一句。')
  await first.return()
  assert.ok(signals[0].aborted)
  assert.equal(signal.aborted, false)
  const second = runTurn({ turn, model, signal })
  assert.deepEqual(await Array.fromAsync(second), ['[smile]第一句。', '第二句。'])
  assert.equal(signals.length, 2)
})

test('a cancelled turn never calls its provider', async () => {
  const model = provider(() => assert.fail('provider reached'))
  const stream = runTurn({ turn: prepareTurn(fixture()), model, signal: AbortSignal.abort() })
  await assert.rejects(stream.next(), { name: 'AbortError' })
})
