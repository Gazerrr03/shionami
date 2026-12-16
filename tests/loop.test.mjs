import assert from 'node:assert/strict'
import test from 'node:test'
import { response, call } from './fixtures/pi-stream.mjs'
import { expressionStudio } from '../server/expression-studio.mjs'
import { mateLoop } from '../server/loop.mjs'
import { mateTools, wantsChime } from '../server/mate-tools.mjs'
import { provider } from '../server/model.mjs'

const model = provider({ DEEPSEEK_API_KEY: 'synthetic-test-key' })
const state = { mate: { name: '晴子' }, recent: [], saved: [], story: 'chime' }
const atHome = { text: '帮我摇一下风铃吧。', place: 'room' }

function scenario(t, input, send, snapshot = () => state, studio) {
  const requests = []
  const stop = new AbortController()
  const trace = { steps: 0, tools: [] }
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const body = JSON.parse(options.body)
    requests.push(body)
    assert.equal(url, model.url)
    assert.equal(options.redirect, 'error')
    assert.equal(options.headers.Authorization, 'Bearer ' + model.key)
    assert.doesNotMatch(options.body, /synthetic-test-key|audio-sample|untrusted-device-name/)
    return send(requests.length, body, options.signal)
  })
  const output = mateLoop(model, input, snapshot, stop.signal, trace, undefined, studio)
  return { requests, stop, trace, output, reply: async () => (await Array.fromAsync(output)).join('') }
}

test('Pi streams an ordinary response, hides provider reasoning and gets the name from the journal', async (t) => {
  const run = scenario(
    t,
    {
      text: '我今天去公园了。',
      mate: { name: 'untrusted-device-name' },
      samples: 'audio-sample',
    },
    () => response([{ reasoning_content: 'private' }, { content: '[smile]' }, { content: '有遇见猫吗？' }]),
  )
  assert.deepEqual(await Array.fromAsync(run.output), ['[smile]', '有遇见猫吗？'])
  assert.equal(run.requests.length, 1)
  assert.equal(run.requests[0].tools, undefined)
  assert.deepEqual(run.requests[0].thinking, { type: 'disabled' })
  assert.match(run.requests[0].messages[0].content, /晴子/)
  assert.deepEqual(run.trace, { steps: 1, tools: [] })
})

test('Pi can consult two tools in sequence and only the final answer reaches speech', async (t) => {
  const input = { text: '现在几点了，风铃上的海玻璃是哪来的？', place: 'deck' }
  let current = { ...state, story: 'bag' }
  const run = scenario(
    t,
    input,
    (step, body) => {
      if (step === 1) {
        current = state
        return call('inspect_keepsake', 'glass_id')
      }
      if (step === 2) return call('read_clock', 'clock_id')
      const facts = body.messages.filter((m) => m.role === 'tool').map((m) => m.content)
      return response([{ content: '[smile]' + facts.reverse().join('') }])
    },
    () => current,
  )
  const text = await run.reply()
  assert.match(text, /\d+:\d+.*海边捡/)
  assert.doesNotMatch(text, /计划|鲸鱼包|clock_id/)
  assert.equal(run.requests.length, 3)
  assert.deepEqual(run.requests[0].tools.map((t) => t.function.name).sort(), [
    'inspect_keepsake',
    'read_clock',
  ])
  assert.doesNotMatch(JSON.stringify(run.requests[0].messages), /现在还在|挂在鲸鱼包|一起在海边捡/)
  assert.equal(run.requests[1].messages.at(-1).tool_call_id, 'glass_id')
  assert.match(run.requests[1].messages.at(-1).content, /风铃下/)
  assert.equal(run.requests[2].messages.at(-1).tool_call_id, 'clock_id')
  assert.equal(run.requests[2].tool_choice, 'none')
  assert.deepEqual(run.trace, {
    steps: 3,
    tools: [
      { name: 'inspect_keepsake', ok: true },
      { name: 'read_clock', ok: true },
    ],
  })
})

test('the model can decline an available tool when talking about a wind chime', async (t) => {
  const run = scenario(t, { text: '我觉得风铃的声音挺温柔的。' }, () =>
    response([{ content: '[smile]嗯，像很小的雨。' }]),
  )
  assert.equal(await run.reply(), '[smile]嗯，像很小的雨。')
  assert.equal(run.requests[0].tools[0].function.name, 'inspect_keepsake')
  assert.equal(run.requests[0].tool_choice, undefined)
  assert.deepEqual(run.trace.tools, [])
})

test('only a current, direct request within reach can make the chime available', () => {
  assert.equal(wantsChime(atHome), true)
  assert.equal(wantsChime({ place: 'deck', text: '晴子，请轻轻拨一下风铃。' }, '晴子'), true)
  for (const input of [
    { held: true },
    { reference: 'a' },
    { place: 'coast' },
    { invite: 'tea' },
    ...[
      '她说帮我摇一下风铃吧。',
      '别摇风铃',
      '如果我说摇一下风铃',
      '「摇一下风铃」',
      '明天帮我摇一下风铃',
      '我不想听风铃',
      '我只是想听你讲风铃的故事',
    ].map((text) => ({ text })),
  ]) {
    const tools = mateTools({ ...atHome, ...input }, '晴子', () => state)
    assert.ok(!tools.some((tool) => tool.name === 'ring_chime'), JSON.stringify(input))
  }
})

for (const [label, name, args, finish] of [
  ['unregistered tool', 'open_camera', '{}', 'tool_calls'],
  ['extra arguments', 'ring_chime', '{"times":2}', 'tool_calls'],
  ['broken arguments', 'ring_chime', '{x', 'tool_calls'],
  ['truncated response', 'ring_chime', '{}', 'length'],
]) {
  test('Pi rejects ' + label + ' with no usable cue', async (t) => {
    const run = scenario(t, atHome, () => call(name, 'bad', args, finish))
    assert.match(await run.reply(), /没能确认/)
    assert.equal(run.trace.tools[0]?.ok, false)
    assert.equal(run.requests.length, 1)
    assert.ok(run.trace.fallback)
  })
}

test('a repeated call cannot loop forever or queue two chimes', async (t) => {
  const run = scenario(t, atHome, (index) => call('ring_chime', 'ring' + index))
  assert.match(await run.reply(), /没能确认/)
  assert.equal(run.requests.length, 2)
  assert.deepEqual(
    run.trace.tools.map((item) => item.ok),
    [true, false],
  )
  assert.ok(run.trace.fallback)
})

test('a stale guess cannot override the inspected souvenir', async (t) => {
  const run = scenario(t, { text: '风铃上的海玻璃从哪来的？' }, (index) =>
    index === 1 ? call('inspect_keepsake', 'q') : response([{ content: '还在你的包上呢。' }]),
  )
  assert.match(await run.reply(), /风铃下.*海边/)
  assert.ok(run.trace.fallback)
})

test('aborting while waiting for a second model call cancels delivery', async (t) => {
  const waiting = Promise.withResolvers()
  const run = scenario(t, atHome, (step, _body, signal) => {
    if (step === 1) return call('ring_chime', 'ring')
    waiting.resolve()
    return new Promise((_, reject) =>
      signal.addEventListener('abort', () => reject(signal.reason), { once: true }),
    )
  })
  const result = run.reply()
  await waiting.promise
  run.stop.abort()
  await assert.rejects(result, { name: 'AbortError' })
  assert.equal(run.requests.length, 2)
})

test('Pi does not retry a rejected cloud request or fall back to a different provider', async (t) => {
  const run = scenario(t, atHome, () => new Response('denied', { status: 401 }))
  await assert.rejects(run.reply(), /credentials/)
  assert.equal(run.requests.length, 1)
})

test('a Pi expression request writes only a validated draft and needs an explicit rehearsal', async (t) => {
  const studio = expressionStudio()
  const line = { text: '设计一个表情，明明开心却装作不在意' }
  const plan = { intent:'故作镇定', when:'收到礼物', reply:'谢谢你呀', avoid:'我不要',
    start:'抬眉', turn:'垂眸', settle:'微笑' }
  const run = scenario(t, line, (_, body) => {
    assert.deepEqual(body.tools.map(item => item.function.name), ['compose_expression'])
    return call('compose_expression', 'sample', JSON.stringify(plan))
  }, undefined, studio)
  assert.match(await run.reply(), /草稿写好了/)
  assert.equal(run.trace.steps, 1)
  assert.equal(run.trace.expression.skill.status,'draft')
  assert.equal(studio.rehearse({text:'试演刚才的表情'}, '晴子').rehearsal.id,run.trace.expression.skill.id)
})

for (const [text, steps] of [
  ['挥挥手', [{ part: 'right', to: 'high', path: 'across' }]],
  ['我今天好累', []],
]) {
  test('local gesture planning preserves the spoken prompt and dispatches only proposed steps · ' + text, async (t) => {
    const local = { ...model, local: true, model: 'local', name: 'test', url: 'http://127.0.0.1/test' }
    const input = { text, language: 'zh', place: 'room', body: { version: 1, free: true, distance: 0.8 } }
    const requests = []
    const trace = { steps: 0, tools: [] }
    const motions = []
    t.mock.method(globalThis, 'fetch', async (url, options) => {
      assert.equal(url, local.url)
      requests.push(JSON.parse(options.body))
      return requests.length === 1
        ? call('compose_motion', 'plan', JSON.stringify({ steps }))
        : response([{ content: '[soft][nod]我在这里。' }])
    })
    const out = mateLoop(local, input, () => state, new AbortController().signal, trace, undefined, undefined,
      (proposal) => motions.push(proposal))
    assert.deepEqual(await Array.fromAsync(out), ['[soft]我在这里。'])
    assert.deepEqual(motions, steps.length ? [steps] : [])
    assert.equal(requests.length, 2)
    const [plan, reply] = requests
    assert.equal(plan.tool_choice, 'required')
    assert.equal(plan.max_tokens, 192)
    assert.equal(plan.temperature, steps.length ? 0 : 0.25)
    assert.equal(plan.messages.at(-1).content, text)
    assert.match(reply.messages.find((m) => m.role === 'user').content, /请只用中文/)
    assert.equal(reply.tool_choice, 'none')
    assert.equal(reply.max_tokens, 80)
    assert.equal(!!trace.tools[0].skipped, !steps.length)
  })
}
