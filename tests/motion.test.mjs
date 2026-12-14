import test from 'node:test'
import assert from 'node:assert/strict'
import { Vector3 } from 'three'
import { source } from '../scripts/rex/format.mjs'
import { Body } from '../src/game/body.ts'
import { locations } from '../src/game/home.ts'
import { motionAccess, validPlan, stopMotion } from '../src/game/motion.mjs'
import { mateLoop } from '../server/loop.mjs'
import { prepareTurn, scriptedReply } from '../server/mate-context.mjs'
import { defaultMateConfig, readMateConfig, spPresets } from '../server/mate-config.mjs'
import { provider } from '../server/model.mjs'
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

const state = { mate: { name: '岚' }, recent: [], saved: [], story: 'beach' }
const romantic = {
  ...defaultMateConfig,
  profile: 'adult-romance',
  systemPrompt: spPresets.find((p) => p.id === 'adult-romance').systemPrompt,
}
const input = (text, adult = false) => ({
  place: 'room',
  text,
  voice: true,
  body: { version: 1, free: true, status: 'idle', distance: 1.3, adult },
})
const tool = (line, adult = false) =>
  prepareTurn(input(line, adult), state).tools.find((t) => t.name === 'compose_motion')
const root = await source('mio')
const step = (part, to, path = 'still', options) => ({ part, to, path, ...options })

// Acceptance fixtures only. None of these plans are available to the game.
const ordinary = [
  ['请走到我身边', step('feet', 'near')],
  ['挥挥左手', step('left', 'high', 'across')],
  ['击掌吧', step('right', 'high')],
  ['伸出右手握手', step('right', 'palm', 'vertical')],
  ['牵我的手', step('left', 'palm')],
  ['抱抱我吧', step('both', 'shoulder')],
  ['用右手在胸前画一个心', step('right', 'chest', 'heart')],
  ['点点头吧', step('head', 'player', 'vertical')],
  ['摇摇头', step('head', 'player', 'across')],
  ['鞠个躬，行吗', step('torso', 'front')],
  ['举起双手', step('both', 'high')],
  [
    '左手画个圈，再把右手放在胸前',
    step('left', 'front', 'circle'),
    step('right', 'chest', 'still', { at: 0.65 }),
  ],
]
const personal = [
  ['凑到我耳边讲悄悄话', step('head', 'ear')],
  ['亲一下我的脸颊', step('head', 'cheek')],
  ['和我额头贴额头', step('head', 'brow')],
  ['搂住我的腰一起慢舞', step('both', 'waist', 'sway')],
  ['用双手抱紧我', step('both', 'back')],
  ['和我接吻吧', step('head', 'lips')],
]
function scene(adult = false) {
  const { feet, partner } = locations.room
  const eyes = new Vector3(...feet)
  eyes.y += 1.54
  const actor = root.clone()
  actor.position.set(...partner)
  actor.rotation.y = Math.atan2(eyes.x - actor.position.x, eyes.z - actor.position.z)
  const body = new Body(actor)
  const motion = body.motion
  motion.adult = adult
  const forward = actor.position.clone().sub(eyes).setY(0).normalize()
  const start = (plan, line) => motion.start(plan, line, eyes, feet[1], forward)
  const frame = () => {
    body.update(1 / 72, eyes, false, undefined, feet[1])
    actor.updateMatrixWorld(true)
  }
  const tick = (seconds) => {
    for (let i = 0; i < Math.round(seconds * 72); i++) frame()
  }
  tick(0.5)
  return { body, actor, eyes, forward, motion, frame, tick, start }
}

function reply(steps, text = '[smile]好呀。') {
  const delta = steps
    ? {
        tool_calls: [
          {
            index: 0,
            id: 'm1',
            type: 'function',
            function: { name: 'compose_motion', arguments: JSON.stringify({ steps }) },
          },
        ],
      }
    : { content: text }
  const data = [
    { delta, finish_reason: null },
    { delta: {}, finish_reason: steps ? 'tool_calls' : 'stop' },
  ]
    .map((c) => 'data: ' + JSON.stringify({ choices: [{ index: 0, ...c }] }) + '\n\n')
    .join('')
  return new Response(data + 'data: [DONE]\n\n', { headers: { 'content-type': 'text/event-stream' } })
}

for (const steps of [[], [step('both', 'shoulder')]]) {
  test('local Pi may choose to invite or just speak, tracks=' + steps.length, async (t) => {
    const config = { ...provider({ DEEPSEEK_API_KEY: 'synthetic' }), local: true }
    const trace = { steps: 0, tools: [] }
    const proposals = [],
      requests = []
    t.mock.method(globalThis, 'fetch', async (_, options) => {
      requests.push(JSON.parse(options.body))
      return requests.length === 1 ? reply(steps) : reply(null, '[care][high+across]辛苦啦。')
    })
    const run = mateLoop(
      config,
      input('今天一个人搬家累了，现在特别想要一点安慰。'),
      () => state,
      AbortSignal.timeout(3000),
      trace,
      defaultMateConfig,
      undefined,
      (plan) => proposals.push(plan),
    )
    assert.equal((await Array.fromAsync(run)).join(''), '[care]辛苦啦。')
    assert.deepEqual(
      requests.map((r) => r.tool_choice),
      ['required', 'none'],
    )
    assert.deepEqual(proposals, steps.length ? [steps] : [])
    assert.equal(!!trace.tools[0].skipped, !steps.length)
  })
}

test('the tool list is read from live settings, without performing an action', () => {
  const q = input('你能调用什么工具？')
  const config = structuredClone(defaultMateConfig)
  const read = () => scriptedReply(q, state, [], config).matched.text
  assert.match(read(), /挥手.*查时间.*纪念物.*风铃/)
  config.skills.read_clock.enabled = false
  assert.doesNotMatch(read(), /时间/)
  q.body.free = false
  assert.doesNotMatch(read(), /挥手/)
  q.body.free = true
  config.skills.compose_motion.enabled = false
  assert.doesNotMatch(read(), /挥手/)
  q.language = 'ja'
  assert.match(read(), /風鈴/)
  assert.equal(scriptedReply(input('你可以给我挥挥手吗？'), state), null)
})

for (const fixture of [...ordinary, ...personal]) {
  const [text, ...steps] = fixture
  const adult = personal.includes(fixture)
  test('Pi → body: ' + text, async (t) => {
    const config = provider({ DEEPSEEK_API_KEY: 'synthetic' })
    const { body, actor, motion, frame, start, eyes, forward } = scene(adult)
    let calls = 0,
      proposed = 0
    const trace = { steps: 0, tools: [] }
    t.mock.method(globalThis, 'fetch', async (_, options) => {
      const request = JSON.parse(options.body)
      const first = !calls++
      if (first) assert.equal(request.tools[0].function.name, 'compose_motion')
      else {
        assert.equal(proposed, 1, 'the body starts before final text')
        assert.equal(request.messages.at(-1).role, 'tool')
      }
      return reply(first ? steps : null)
    })
    const stream = mateLoop(
      config,
      input(text, adult),
      () => state,
      AbortSignal.timeout(3000),
      trace,
      adult ? romantic : defaultMateConfig,
      undefined,
      (plan) => {
        assert.deepEqual(plan, steps)
        assert.ok(start(plan, text))
        proposed++
      },
    )
    assert.equal((await Array.fromAsync(stream)).join(''), '[smile]好呀。')
    assert.equal(calls, 2)
    assert.equal(proposed, 1)
    assert.deepEqual(trace.tools, [{ name: 'compose_motion', ok: true }])
    assert.ok(motion.active)
    const begin = actor.position.clone()
    const peak = { left: 0, right: 0, roll: 0, head: 0, chest: 0 }
    const pos = new Vector3()
    const mark = new Set()
    for (let i = 0; i < 72 * 10; i++) {
      if (motion.status === 'waiting' && steps[0].to === 'shoulder') eyes.addScaledVector(forward, 0.012)
      if (motion.status === 'waiting' && steps[0].to === 'high') {
        assert.ok(motion.acceptsTap('L'))
        assert.equal(motion.acceptsTap('R'), false)
        body.react('hand')
      }
      if (body.palm.ready && !body.palm.connected) body.palm.press()
      frame()
      mark.add(motion.status)
      if (body.palm.connected && i > 72 * 3) body.palm.release()
      peak.left = Math.max(peak.left, body.handCenter('R', pos).y - feetY())
      peak.right = Math.max(peak.right, body.handCenter('L', pos).y - feetY())
      const head = actor.getObjectByName('Head').rotation
      peak.head = Math.max(peak.head, Math.abs(head.x), Math.abs(head.y))
      peak.roll = Math.max(peak.roll, Math.abs(head.z))
      peak.chest = Math.max(peak.chest, Math.abs(actor.getObjectByName('Chest').rotation.x))
      if (!motion.active && !body.gait.moving) break
    }
    function feetY() {
      return actor.position.y
    }
    assert.ok(
      ['completed', 'released'].includes(motion.status),
      JSON.stringify({ text, mark: [...mark], status: motion.status, peak }),
    )
    if (steps[0].to === 'high') {
      if (steps[0].part !== 'right') assert.ok(peak.left > 1.56)
      if (steps[0].part !== 'left') assert.ok(peak.right > 1.56)
    }
    if (steps[0].to === 'palm' || steps[0].to === 'shoulder') assert.ok(mark.has('contact'))
    if (steps[0].part === 'head' && !adult) assert.ok(peak.head > 0.17)
    if (steps[0].part === 'torso') assert.ok(peak.chest > 0.4)
    if (steps[0].part === 'feet') assert.ok(actor.position.distanceTo(begin) > 0.22)
    if (adult) {
      assert.ok(!tool(text))
      assert.ok(!validPlan(steps, motionAccess(text, false)))
      if (steps[0].part === 'head') assert.ok(peak.chest > 0.28)
      assert.ok(motion.snapshot(eyes).distance >= 0.7)
    }
  })
}

test('withdrawals stop an active gesture and cannot authorize the next proposal', () => {
  const { start, motion } = scene()
  for (const text of ['不抱了', '我不抱了', '先不握手', '不握手', '不牵了', '不靠近我',
    '我们不拥抱了', '请你不要再抱我', '不要过来了', '停一停', '放开我的手', '不要再走近了',
    '手をつながないで', 'ハグしないで', '近づかないで']) {
    assert.equal(stopMotion(text), true, text)
    assert.equal(tool(text), undefined, text)
    for (const s of [step('both', 'shoulder'), step('right', 'palm'), step('feet', 'near')]) {
      assert.equal(start([s], text), false, text)
      assert.equal(motion.active, false)
    }
  }
})

test('a mention of contact is not an invitation to approach', () => {
  for (const text of ['我在抱猫', '我拥抱了朋友', '我家猫喜欢抱着玩偶睡觉', '我握着杯子', '你还牵着我的手吗？',
    '我说“不抱了”', '昨天我和同学握手了', '你已经抱着我了吗？']) {
    assert.equal(tool(text), undefined, text)
    assert.equal(stopMotion(text), false, text)
  }
  for (const text of ['抱抱我吧', '能不能给我一个拥抱？', '我想抱抱你', '走过来抱我一下', 'ハグして'])
    assert.ok(validPlan([step('both', 'shoulder')], motionAccess(text)), text)
  for (const text of ['请伸出左手牵我的手', '握个手吧', '把手给我握一下', '能不能和我握手', '手をつないで'])
    assert.ok(validPlan([step('left', 'palm')], motionAccess(text)), text)
})

test('live policy, L2 invitations, quotes, withdrawals and invalid plans', () => {
  for (const line of [
    '别抱我',
    '我不想牵手',
    '昨天她说抱我',
    '抱歉，让你久等了',
    '能教我掌握英语吗',
    '明天来我身边',
    '「请吻我」',
    '如果我说亲我的脸颊',
    '我腰疼',
    '不要和我接吻',
  ]) {
    assert.equal(tool(line, true), undefined, line)
  }
  assert.equal(tool('今天好累呀').required, false)
  assert.equal(tool('你能调用什么工具？'), undefined)
  assert.match(prepareTurn(input('你能调用什么工具？'), state).prompt[0].content, /握手.*摇风铃/)
  assert.ok(!validPlan([step('feet', 'near')], motionAccess('挥挥手')))
  assert.ok(!validPlan([step('both', 'shoulder')], motionAccess('挥挥手')))
  assert.ok(!validPlan([step('right', 'palm')], motionAccess('挥挥手')))
  assert.ok(!validPlan([step('both', 'waist')], motionAccess('抱抱我')))
  const invited = motionAccess('今天好累呀', true)
  assert.ok(validPlan([step('both', 'shoulder')], invited))
  assert.ok(!validPlan([step('both', 'waist')], invited))
  const access = motionAccess('亲亲我的脸颊', true)
  for (const plan of [
    [step('head', 'lips')],
    [step('head', 'cheek', 'still', { x: 1 })],
    [step('head', 'cheek'), step('left', 'back')],
    [step('head', 'cheek', 'still', { unexpected: true })],
    [step('head', 'cheek', 'still', { at: -1 })],
    [step('head', 'cheek', 'still', { size: Infinity })],
    Array(7).fill(step('head', 'cheek')),
  ]) {
    assert.ok(!validPlan(plan, access))
  }
  for (const line of ['停！', '马上松手', '放开我', 'やめて', '離して']) assert.ok(stopMotion(line), line)
  const disabled = structuredClone(defaultMateConfig)
  disabled.skills.compose_motion.enabled = false
  assert.equal(prepareTurn(input('挥手'), state, disabled).tools.length, 0)
  assert.equal(prepareTurn({ ...input('挥手'), recital: 'playing' }, state).tools.length, 0)
  const { motion, eyes, tick, start, body } = scene(true)
  assert.ok(start([step('head', 'cheek')], '亲亲我的脸颊'))
  tick(0.45)
  motion.adult = false
  tick(0.1)
  assert.equal(motion.status, 'cancelled')
  tick(2)
  assert.ok(!start([step('head', 'cheek')], '亲亲我的脸颊'))
  assert.ok(start([step('both', 'shoulder')], '今天好累呀'))
  tick(7)
  assert.equal(motion.status, 'expired')
  assert.ok(!body.palm.connected)
  assert.ok(start([step('left', 'palm')], '牵手'))
  tick(1)
  assert.equal(body.palm.side, 'R')
  const hand = body.handCenter('R', new Vector3())
  body.palm.touch(hand, hand)
  tick(0.07)
  assert.equal(motion.status, 'contact')
  tick(0.35)
  assert.equal(motion.status, 'released')
  assert.ok(start([step('feet', 'near'), step('both', 'high', 'still', { at: 3 })], '走过来举起双手'))
  motion.stop()
  tick(6)
  assert.equal(motion.status, 'cancelled')
  assert.equal(body.gait.moving, false)
  assert.ok(motion.snapshot(eyes).free)
})

test('ordinary gestures and invalid plans remain constrained', () => {
  const access = motionAccess('点点头')
  for (const plan of [
    [step('head', 'lips')],
    [step('head', 'player', 'still', { x: 1 })],
    [step('head', 'cheek'), step('left', 'back')],
    [step('head', 'player', 'still', { unexpected: true })],
    [step('head', 'player', 'still', { at: -1 })],
    [step('head', 'player', 'still', { size: Infinity })],
    Array(7).fill(step('head', 'cheek')),
  ]) {
    assert.ok(!validPlan(plan, access))
  }
})

test('v1 config gains motion without replacing notes, revision or the file', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'body-profile-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const path = join(dir, 'config.json')
  const old = structuredClone(defaultMateConfig)
  delete old.skills.compose_motion
  delete old.profile
  old.memory.notes.push({ enabled: true, text: '喜欢喝茶' })
  writeFileSync(path, JSON.stringify(old))
  const { config } = readMateConfig(path)
  assert.ok(config.skills.compose_motion.enabled)
  assert.deepEqual(config.memory.notes, old.memory.notes)
  assert.equal(readFileSync(path, 'utf8'), JSON.stringify(old))
})

test('the model can combine walking, independent arms and a later beat without a gesture id', async () => {
  const { motion, start, body, actor, eyes, tick } = scene()
  const text = '走到我左边，再举起右手画个圈'
  const { details } = await tool(text).execute('m', {
    steps: [
      step('feet', 'left'),
      step('right', 'high', 'circle'),
      step('left', 'front', 'still', { at: 1.2 }),
    ],
  })
  assert.ok(start(details.steps, text))
  tick(6)
  assert.equal(motion.status, 'completed')
  const delta = actor.position.clone().sub(eyes)
  const view = new Vector3(...locations.room.partner).sub(eyes)
  assert.ok(delta.x * view.z - delta.z * view.x > 0.4, 'stop to the left without crossing the table')
  const v = await tool('走到我身边').execute('m', { steps: [step('feet', 'player')] })
  assert.equal(v.details.steps[0].to, 'near')
  const h = await tool('把手给我握一下').execute('m', { steps: [step('left', 'player')] })
  assert.equal(h.details.steps[0].to, 'palm')
  assert.ok(!validPlan([step('head', 'down'), step('head', 'left')], motionAccess('点点头')))
  assert.ok(
    validPlan(
      [step('head', 'down', 'still', { seconds: 1 }), step('head', 'left', 'still', { at: 1.2 })],
      motionAccess('点点头'),
    ),
  )
  body.relocate()
  assert.equal(motion.status, 'idle')
})

test('only the designated adult profile plus the current opt-in can offer an invited target', () => {
  const line = '和我接吻吧'
  const can = (config, enabled) =>
    prepareTurn(input(line, enabled), state, config).tools.some((t) => t.name === 'compose_motion')
  assert.equal(can(defaultMateConfig, true), false)
  assert.equal(can(romantic, false), false)
  assert.equal(can(romantic, true), true)
  assert.equal(can({ ...romantic, systemPrompt: '未成年' }, true), false)
  for (const text of [
    '聊聊接吻',
    '接吻是什么感觉',
    '电影里两个人接吻',
    '我怕你和我接吻',
    '接吻很浪漫',
    '我不同意你和我接吻',
    '不要吻我的嘴唇',
    '我还没准备好接吻',
    '昨天他亲了我的脸',
    '我腰疼',
    '他让我和你接吻',
  ]) {
    assert.equal(prepareTurn(input(text, true), state, romantic).tools.length, 0, text)
  }
  const { motion, start, eyes, forward, tick } = scene(true)
  assert.ok(start([step('head', 'lips')], line))
  tick(1.55)
  eyes.addScaledVector(forward, -0.22)
  tick(0.05)
  assert.equal(motion.status, 'cancelled')
  tick(4)
  assert.ok(!motion.active)
})

test('a failed or forged plan never emits a motion event', async (t) => {
  const config = provider({ DEEPSEEK_API_KEY: 'synthetic' })
  const trace = { steps: 0, tools: [] }
  t.mock.method(globalThis, 'fetch', async () => {
    const delta = {
      tool_calls: [
        {
          index: 0,
          id: 'wrong',
          type: 'function',
          function: { name: 'compose_motion', arguments: JSON.stringify({ steps: [step('head', 'lips')] }) },
        },
      ],
    }
    return new Response(
      [
        { delta, finish_reason: null },
        { delta: {}, finish_reason: 'tool_calls' },
      ]
        .map((row) => 'data: ' + JSON.stringify({ choices: [{ index: 0, ...row }] }) + '\n\n')
        .join('') + 'data: [DONE]\n\n',
      { headers: { 'content-type': 'text/event-stream' } },
    )
  })
  let started = false
  await Array.fromAsync(
    mateLoop(
      config,
      input('挥挥手'),
      () => state,
      AbortSignal.timeout(3000),
      trace,
      defaultMateConfig,
      undefined,
      () => {
        started = true
      },
    ),
  )
  assert.equal(started, false)
  assert.equal(trace.tools[0]?.ok, false)
})
