import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { defaultMateConfig, spPresets } from '../server/mate-config.mjs'
import { api } from '../server/api.mjs'
import { saveByokConfig } from '../server/byok.mjs'
import { response, call } from './fixtures/pi-stream.mjs'

const invite = '我们比谁先笑，嘴角动就算，好不好？'
const report = '朋友昨天提议比谁先笑。'
const stop = '先停，我是认真的，别笑我。'
const reply = (text, finish) => response([{ content: '[soft]' }, { content: text }], finish)

// Real HTTP handler, Pi adapter, clause review and journal. Replace only the
// provider SSE. No startup warm-up, user model settings, saves or fixed port.
async function game(t, profile) {
  mkdirSync('.work', { recursive: true })
  const dir = mkdtempSync('.work/agreements-')
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const statePath = join(dir, 'saves.json')
  const byokPath = join(dir, 'model.json')
  saveByokConfig({ version: 1, activeId: 'stub', profiles: [
    { id: 'stub', name: 'offline', baseUrl: 'https://example.invalid/v1', model: 'stub' },
  ] }, byokPath)
  const settingsPath = join(dir, 'profile.json')
  if (profile) writeFileSync(settingsPath, JSON.stringify(profile))
  const route = api({ statePath, byokPath, config: null, settingsPath })
  const server = createServer((req, res) => route(req, res, req.url))
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => new Promise(done => server.close(done)))
  const url = 'http://127.0.0.1:' + server.address().port
  const send = globalThis.fetch
  const requests = [], traffic = [], answers = []
  t.mock.method(globalThis, 'fetch', async (path, options) => {
    if (path.startsWith('/api/')) {
      traffic.push({ path, data: JSON.parse(options.body) })
      if (path === '/api/say') return new Response('synthetic')
      return send(url + path, options)
    }
    assert.equal(path, 'https://example.invalid/v1/chat/completions')
    const body = JSON.parse(options.body)
    requests.push(body)
    const next = answers.shift()
    if (typeof next === 'function') return next(body, options.signal)
    return reply(next ?? '我在听。')
  })
  const post = (path, data) => fetch('/api/' + path, { method: 'POST', body: JSON.stringify(data) })
  const present = async (dialogue, receipt) => (await (await post('dialogue', { op: 'presented', dialogue, receipt })).json()).applied
  const state = async () => (await send(url + '/api/state')).json()
  function session() {
    const id = crypto.randomUUID()
    let turn = 0
    return async (text, answer, extra = {}) => {
      const dialogue = { id, turn: ++turn }
      if (answer) answers.push(answer)
      const start = requests.length
      const result = await post('talk', { text, dialogue, language: 'zh', ...extra })
      assert.equal(result.status, 200)
      const records = (await result.text()).trim().split('\n').filter(Boolean).map(s => JSON.parse(s))
      const last = records.at(-1)
      const prompts = requests.slice(start).map(r => r.messages)
      return { records, last, dialogue, prompts, system: prompts[0]?.[0].content,
        show: () => present(dialogue, last.receipt) }
    }
  }
  return { session, present, post, state, statePath, traffic, requests, answers }
}

test('same continuation after 13 turns of chat distinguishes an agreement, a report and a missing receipt', async t => {
  const home = await game(t)
  for (const mode of ['accepted', 'reported', 'undelivered', 'declined']) {
    const say = home.session()
    const first = await say(mode === 'reported' ? report : invite, mode === 'declined' ? '我不同意。' : '我同意。')
    if (mode === 'reported') {
      assert.equal(first.last.receipt, undefined)
      assert.doesNotMatch(first.system, /本次互动约定/)
    } else {
      assert.match(first.system, /尚未开局.*玩家提出.*嘴角动就算.*尚未生效/)
      assert.ok(first.last.receipt)
      if (mode !== 'undelivered') assert.ok(await first.show())
    }
    const check = result => {
      assert.equal(result.last.agent.runtime, 'pi')
      assert.equal(result.last.agent.steps, 1)
      assert.deepEqual(result.last.agent.tools, [])
      assert.equal(/双方已说定.*嘴角动就算/.test(result.system), mode === 'accepted', mode)
      assert.equal(result.system.includes('尚未开局'), mode === 'undelivered', mode)
    }
    check(await say('那我开始讲了。'))
    if (mode === 'undelivered') assert.equal(await first.show(), false)
    for (let i = 1; i <= 13; i++) check(await say('今天是第' + i + '天。', '嗯，接着说。'))
    const rules = await say('我们到底怎么比？')
    check(rules)
    assert.doesNotMatch(JSON.stringify(rules.prompts[0].slice(1)), /笑|嘴角|同意/)
    assert.equal(rules.prompts[0].length, 14) // system, 6 user and Mate pairs, current input
    const snapshot = await home.state()
    assert.equal(snapshot.recent.length, 12)
    assert.deepEqual(snapshot.saved, [])
    assert.doesNotMatch(JSON.stringify(snapshot), /receipt|dialogue|agreement|比谁先笑/)
  }
  assert.equal(existsSync(home.statePath), false)
})

test('a refusal answers the delivered invitation without reopening it on the same turn', async t => {
  const home = await game(t)
  const say = home.session()
  assert.ok(await (await say('你想玩什么？', invite)).show())
  const no = await say('我不同意这个玩法。', invite)
  assert.match(no.system, /玩家刚拒绝/)
  assert.doesNotMatch(no.system, /双方已说定|尚未生效/)
  assert.equal(no.last.receipt, undefined)
  const next = await say('好。')
  assert.doesNotMatch(JSON.stringify(next.prompts), /本次互动约定|玩家刚拒绝|比谁先笑/)
})

test('live prompts, a required Pi tool and a new page see only their own effective terms', async t => {
  const home = await game(t)
  const say = home.session()
  const first = await say(invite, '我同意。')
  assert.ok(await first.show())
  assert.equal(await first.show(), false)
  const another = await home.session()('我们到底怎么比？')
  assert.doesNotMatch(JSON.stringify(another.prompts), /本次互动约定|比谁先笑|嘴角动就算/)
  const edit = await say('改成露齿才算。', '我同意。')
  assert.match(edit.system, /当前只按「比谁先笑，嘴角动就算」。玩家提出「比谁先笑，露齿才算」，尚未生效/)
  const later = await say('我们到底怎么比？')
  assert.match(later.system, /当前只按「比谁先笑，嘴角动就算」/)
  assert.equal(await edit.show(), false)
  const agreed = await say('把嘴角动就算改成露齿才算。', '好呀，就这么定了！')
  assert.ok(await agreed.show())
  const rules = await say('还记得我们到底怎么比吗？')
  assert.match(rules.system, /当前只按「比谁先笑，露齿才算」/)
  assert.doesNotMatch(JSON.stringify(rules.prompts), /嘴角动就算/)
  home.answers.push(() => call('read_clock', 'clock'), body => reply(body.messages.at(-1).content))
  const tool = await say('现在几点了？')
  assert.equal(tool.prompts.length, 2)
  for (const messages of tool.prompts) {
    assert.match(messages[0].content, /双方已说定.*露齿才算/)
    assert.doesNotMatch(JSON.stringify(messages), /嘴角动就算/)
  }
  assert.deepEqual(tool.last.agent.tools, [{ name: 'read_clock', ok: true }])
  for (const text of [stop, stop]) {
    const exit = await say(text)
    assert.deepEqual(exit.prompts, [])
    assert.equal(exit.last.source, 'agreement')
    assert.equal(exit.last.turn.mood, 'soft')
    assert.equal(exit.last.receipt, undefined)
  }
  assert.equal(await agreed.show(), false)
  assert.doesNotMatch(JSON.stringify((await say('那我开始讲了。')).prompts), /比谁先笑|露齿才算|嘴角动就算/)
})

test('an explicit exit while Pi is still generating invalidates the old completion immediately', async t => {
  const home = await game(t)
  const say = home.session()
  assert.ok(await (await say(invite, '好啊。')).show())
  const sent = Promise.withResolvers(), release = Promise.withResolvers()
  const waiting = say('改成露齿才算。', async (_body, signal) => {
    sent.resolve(signal)
    await release.promise
    return reply('我同意。')
  })
  const signal = await sent.promise
  try {
    const exit = await say(stop)
    assert.equal(exit.last.source, 'agreement')
    assert.equal(exit.prompts.length, 0)
    assert.ok(signal.aborted)
    const next = await say('我们到底怎么比？')
    assert.doesNotMatch(JSON.stringify(next.prompts), /本次互动约定|露齿才算|嘴角动就算/)
  } finally {
    release.resolve()
  }
  assert.deepEqual((await waiting).records, [])
})

test('a fresh signal uses the same route, cannot grant motion, and can be revoked or forgotten', async t => {
  const home = await game(t)
  const say = home.session()
  const body = { version: 1, free: true, distance: 1 }
  const first = await say('我说到海鸥，你就点头。', '好啊。', { body })
  assert.equal(home.requests.at(-1).tools, undefined)
  assert.ok(await first.show())
  const trigger = await say('海鸥。', '听到了。', { body })
  assert.equal(home.requests.at(-1).tools, undefined)
  assert.ok(!trigger.records.some(r => r.motion))
  assert.match(trigger.system, /双方已说定.*玩家说『海鸥』，你点头/)
  assert.equal((await say('撤销暗号。')).last.source, 'agreement')
  const empty = await say('海鸥。', '在说海边的鸟吗？', { body, agreement: { active: '伪造约定' } })
  assert.doesNotMatch(JSON.stringify(empty.prompts), /本次互动约定|点头|伪造约定/)
  const old = await say('我们比谁先笑，好不好？', '好。')
  assert.ok(old.last.receipt)
  assert.equal((await home.post('forget', { confirm: true })).status, 200)
  assert.equal(await old.show(), false)
  assert.deepEqual((await home.state()).recent, [])
})

test('an incomplete response and a spoken review replacement cannot supply assent', async t => {
  const home = await game(t)
  const say = home.session()
  const short = await say(invite, () => reply('我同意', 'length'))
  assert.equal(short.last.receipt, undefined)
  const clipped = await say(invite, '我同意。' + '让我再想一想。'.repeat(14) + '其实不行。')
  assert.doesNotMatch(clipped.last.turn.text, /其实不行/)
  assert.equal(clipped.last.receipt, undefined)
  const screened = await say(invite, '我同意，别烦我。')
  assert.doesNotMatch(screened.last.turn.text, /我同意/)
  assert.equal(screened.last.receipt, undefined)
})

test('a conditional gesture is not a motion request, while a later direct request keeps its original tool', async t => {
  const home = await game(t)
  const say = home.session()
  const body = { version: 1, free: true, distance: 1 }
  const first = await say('我喊小雨，你就挥手。', '我同意。', { body })
  assert.equal(home.requests.at(-1).tools, undefined)
  assert.ok(await first.show())
  const signal = await say('小雨。', '我听到了。', { body })
  assert.match(signal.system, /双方已说定.*小雨.*挥手/)
  assert.equal(home.requests.at(-1).tools, undefined)
  const direct = await say('请挥挥手。', '好呀。', { body })
  assert.equal(home.requests.at(-1).tools[0].function.name, 'compose_motion')
  assert.equal(direct.last.receipt, undefined)
})

async function client(t, home) {
  const { createServer: vite } = await import('vite')
  const server = await vite({ configFile: false, appType: 'custom',
    server: { middlewareMode: true, watch: null, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true } })
  t.after(() => server.close())
  const { Conversation } = await server.ssrLoadModule('/src/app/conversation.ts')
  const { DeepSeekPerformance } = await import('../src/game/deepseek-performance.ts')
  const { default: catalog } = await import('../src/game/expressions.json', { with: { type: 'json' } })
  const library = () => catalog.skills.filter(s => s.speaker === 'listener').map(s => ({ ...s, status: 'live' }))
  const captions = [], errors = []
  const body = {
    performance: new DeepSeekPerformance(), palm: {}, gait: {}, gesture: { release() {}, start() {} },
    acknowledge() {},
  }
  const chat = new Conversation({ selection: (await home.state()).selection, version: 1, cleared: 0, speech: true, recent: [], mate: { name: '小晴' } }, body, {
    glance() {}, status() {}, action() {}, change() {}, cleared() {}, replyFinished() {}, collect: () => false,
    context: () => ({ place: 'room' }), toast: message => errors.push(message),
    caption(speaker, text, ttl) {
      if (speaker === 'mate' && ttl === 0) captions.push(text)
    },
  }, library)
  chat.audio.enable = () => {}
  chat.audio.play = async (_clip, _signal, onset) => onset()
  const posted = path => home.traffic.filter(r => r.path === '/api/' + path).map(r => r.data)
  t.after(() => assert.deepEqual(errors, []))
  return { chat, captions, posted }
}

test('the real voice gate revokes tentative consent before only the corrected final reaches Pi', async t => {
  const home = await game(t)
  const { chat, posted } = await client(t, home)
  home.answers.push(invite)
  await chat.say('来提个玩法吧。')
  assert.equal(posted('dialogue').length, 1)
  chat.live = true
  const reads = []
  function feed(count, level) {
    let result
    const packet = new Int16Array(320).fill(level)
    for (let i = 0; i < count; i++) result = chat.gate.accept(packet, async (_, signal) => {
      reads.push(signal)
      return reads.length < 3 ? '我同意。' : '我不同意。'
    })
    return result
  }
  feed(105, 3000)
  await Promise.resolve()
  assert.equal(feed(20, 0).end, false)
  await Promise.resolve()
  assert.equal(reads.length, 2)
  assert.equal(posted('talk').length, 1)
  feed(35, 3000)
  assert.ok(reads[1].aborted)
  feed(12, 0)
  await Promise.resolve()
  assert.ok(feed(25, 0).end)
  await chat.sendVoice()
  assert.deepEqual(posted('talk').map(r => r.text), ['来提个玩法吧。', '我不同意。'])
  assert.equal(posted('talk')[1].voice, true)
  assert.doesNotMatch(home.requests.at(-1).messages[0].content, /本次互动约定|双方已说定/)
  assert.equal(posted('dialogue').length, 1)
})

test('the client waits for all captions, cancels an unseen ending and acknowledges subtitle-only delivery', async t => {
  const home = await game(t)
  const { chat, captions, posted } = await client(t, home)
  const waiting = Promise.withResolvers(), release = Promise.withResolvers()
  const complete = Promise.withResolvers()
  chat.hooks.change = () => complete.resolve()
  chat.audio.play = async (_clip, _signal, onset) => {
    if (captions.length) {
      waiting.resolve()
      await release.promise
    }
    onset()
  }
  home.answers.push('好呀。我同意。')
  const first = chat.say(invite)
  await Promise.all([waiting.promise, complete.promise])
  assert.deepEqual(captions, ['好呀。'])
  assert.equal(posted('dialogue').length, 0)
  chat.interrupt()
  release.resolve()
  await first
  assert.deepEqual(captions, ['好呀。'])
  assert.equal(posted('dialogue').length, 0)
  chat.audio.play = async (_clip, _signal, onset) => onset()
  await chat.say('那我开始讲了。')
  const pending = home.requests.at(-1).messages
  assert.match(pending[0].content, /尚未开局/)
  assert.doesNotMatch(JSON.stringify(pending.slice(1)), /我同意/)
  chat.soundOff(true)
  home.answers.push('我同意。')
  await chat.say(invite)
  assert.equal(posted('dialogue').length, 1)
  assert.equal(captions.at(-1), '我同意。')
  chat.soundOff(false)
  await chat.say('那我开始讲了。')
  assert.match(home.requests.at(-1).messages[0].content, /双方已说定.*嘴角动就算/)
  assert.doesNotMatch(JSON.stringify(home.requests), /dialogue|receipt/)
  const previous = posted('talk').at(-1).dialogue
  chat.body.motion = { active: true, stop() { this.active = false } }
  await chat.say(stop)
  assert.equal(chat.body.motion.active, false)
  assert.deepEqual(posted('dialogue').at(-1), { op: 'close', dialogue: previous })
  await chat.say('那我开始讲了。')
  assert.notEqual(posted('talk').at(-1).dialogue.id, previous.id)
  assert.doesNotMatch(JSON.stringify(home.requests.at(-1)), /双方已说定|嘴角动就算/)
})

test('a call keeps the agreement across turns and reconnect clears it', async t => {
  const home = await game(t)
  const { chat, posted } = await client(t, home)
  home.answers.push('我同意。')
  await chat.say(invite)
  chat.cancel()
  chat.closeMic()
  await chat.say('那我开始讲了。')
  const before = posted('talk').at(-1)
  assert.match(home.requests.at(-1).messages[0].content, /双方已说定.*嘴角动就算/)
  chat.endSession()
  assert.deepEqual(posted('dialogue').at(-1), { op: 'close', dialogue: before.dialogue })
  chat.startSession()
  await chat.say('那我开始讲了。')
  const after = posted('talk').at(-1)
  assert.notEqual(after.dialogue.id, before.dialogue.id)
  assert.equal(after.dialogue.turn, 1)
  assert.doesNotMatch(home.requests.at(-1).messages[0].content, /双方已说定|嘴角动就算/)
})

for (const boundary of ['hangup', 'clear', 'resident']) {
  test('agreement and sampled smile share a session boundary: ' + boundary, async t => {
    const home = await game(t)
    const { chat, posted } = await client(t, home)
    home.answers.push('我同意。')
    await chat.say(invite)
    await chat.say('那我开始讲了。')
    const old = posted('talk').at(-1).dialogue
    assert.match(home.requests.at(-1).messages[0].content, /双方已说定.*嘴角动就算/)
    const event = { kind: 'tentative', utteranceId: 1, revision: 1, audioMs: 2000, text: '我被录取了！' }
    const listener = chat.listener
    assert.equal(listener.update(event), 'started')
    chat.body.performance.step(.25)
    chat.interrupt()
    chat.closeMic()
    assert.equal(chat.recentPerformances().smile, 'corners-raised')
    assert.equal(posted('dialogue').some(d => d.op === 'close'), false)
    if (boundary === 'hangup') {
      chat.endSession()
      chat.apply({ version: 2, cleared: 1 })
      assert.equal(chat.listener, listener)
      chat.startSession()
    } else if (boundary === 'clear') {
      chat.apply({ version: 2, cleared: 1 })
    } else {
      chat.apply({ version: 2, selection: { residentId: 'another' } })
    }
    assert.deepEqual(posted('dialogue').filter(d => d.op === 'close'), [{ op: 'close', dialogue: old }])
    assert.equal(listener.update({ ...event, utteranceId: 2 }), 'stale')
    assert.deepEqual(chat.recentPerformances(), { smile: 'unknown', attempts: [] })
    if (boundary === 'resident') {
      // This server hosts only the original resident. Mismatched clients
      // must not receive even the original resident's ordinary reply.
      const foreign = await home.post('talk', { text: '那我开始讲了。',
        dialogue: { id: crypto.randomUUID(), turn: 1 }, observation: { residentId: 'another' } })
      assert.equal(foreign.status, 409)
      chat.apply({ version: 3, selection: (await home.state()).selection })
    }
    await chat.say('那我开始讲了。')
    const fresh = posted('talk').at(-1).dialogue
    assert.notEqual(fresh.id, old.id)
    assert.equal(fresh.turn, 1)
    assert.doesNotMatch(home.requests.at(-1).messages[0].content, /双方已说定|嘴角动就算/)
    assert.equal(chat.listener.update(event), 'started')
    chat.body.performance.step(.25)
    assert.equal(chat.recentPerformances().smile, 'corners-raised')
  })
}

test('only a delivered yes to switching removes the old challenge from subsequent model requests', async t => {
  const home = await game(t)
  for (const mode of ['offer', 'report', 'decline', 'cancel', 'confirmed']) {
    const say = home.session()
    assert.ok(await (await say(invite, '我同意。')).show())
    const change = await say(mode === 'report' ? '朋友说，咱们换个玩法吧。' : '行，那咱们换个玩法吧',
      mode === 'decline' ? '先不换，接着玩吧。' : mode === 'offer' ? '想玩什么呢？' : '我同意。')
    assert.match(change.system, /当前只按「比谁先笑，嘴角动就算」/)
    assert.equal(change.system.includes('玩家提出'), mode !== 'report')
    if (mode === 'offer' || mode === 'report') assert.equal(change.last.receipt, undefined)
    else if (mode !== 'cancel') assert.ok(await change.show())
    else assert.ok(change.last.receipt)
    for (let i = 0; i < 14; i++) {
      const next = await say(i === 13 ? '我们到底怎么比？' : '刚才起风了。')
      assert.equal(next.system.includes('当前已约定玩憋笑'), mode !== 'confirmed', mode)
      assert.equal(next.system.includes('尚未生效'), mode === 'offer' || mode === 'cancel', mode)
      if (mode === 'confirmed') assert.doesNotMatch(JSON.stringify(next.prompts), /本次互动约定|比谁先笑|嘴角动就算/)
    }
    if (change.last.receipt) assert.equal(await change.show(), false)
  }
})

test('an exit with an invitation reaches Pi free of the old rules, without authorizing the walk', async t => {
  const home = await game(t)
  for (const mode of ['decline', 'cancel', 'confirmed']) {
    const say = home.session()
    assert.ok(await (await say(invite, '好。')).show())
    const old = await say('改成露齿才算。', '好。')
    const change = await say('这轮到此为止，一起去海边走一走好吗？',
      mode === 'decline' ? '我不想去散步。' : '好啊，一起去散步吧！')
    assert.match(change.system, /尚未开局.*玩家提出「散步」.*尚未生效/)
    assert.doesNotMatch(JSON.stringify(change.prompts), /憋笑|比谁先笑|嘴角|露齿/)
    assert.deepEqual(change.last.agent.tools, [])
    assert.ok(change.last.receipt)
    if (mode !== 'cancel') assert.ok(await change.show())
    assert.equal(await old.show(), false)
    const next = await say('那我们说好了吗？')
    assert.equal(next.system.includes('当前只按「散步」'), mode === 'confirmed')
    assert.equal(next.system.includes('尚未生效'), mode === 'cancel')
    assert.doesNotMatch(JSON.stringify(next.prompts), /憋笑|比谁先笑|嘴角|露齿/)
    assert.equal(await change.show(), false)
  }
})

// #63. Observe the two actual decision inputs, not the journal or the
// model's interpretation. No skill is published and the fake actor is silent.
function decisions(chat) {
  const speaking = [], listening = []
  chat.acting.decide = input => {
    speaking.push(input)
    return { action: 'none', reason: 'no-match' }
  }
  const route = chat.listener.decide
  chat.listener.decide = (input, pool) => {
    listening.push(input)
    return route(input, pool)
  }
  chat.audio.play = async (_clip, _signal, onset) => {
    onset()
    await new Promise(resolve => setImmediate(resolve))
  }
  return { speaking, listening }
}

test('shared inputs follow delivery, revisions and emitted controls, without treating plans as smiles', async t => {
  const home = await game(t)
  const { chat, posted } = await client(t, home)
  const { speaking, listening } = decisions(chat)
  const same = '你还真记得啊。'
  const preview = (revision, text) => chat.listener.update({
    utteranceId: 1, revision, audioMs: 1800, kind: 'update', text,
  })
  const ask = async () => {
    await chat.say(same)
    assert.equal(speaking.at(-1).history[0].text, same)
    return [home.requests.at(-1).messages[0].content, speaking.at(-1).facts]
  }
  const [before, first] = await ask()
  assert.doesNotMatch(before, /双方已说定|实际采样/)
  assert.equal(first.active, null)
  assert.equal(first.place, 'room')
  assert.equal(first.companion, 'room')
  assert.equal(first.holdingHand, false)
  home.answers.push('我同意。')
  await chat.say(invite)
  assert.equal(speaking.at(-1).facts.active, null)
  await chat.presented
  assert.equal(preview(1, '我同意。'), 'listen')
  assert.equal(preview(2, '我不同意。'), 'listen')
  assert.equal(preview(1, '我同意。'), 'stale')
  assert.deepEqual(listening.map(i => [i.text, i.facts.phase, i.facts.revision]),
    [['我同意。', 'tentative', 1], ['我不同意。', 'tentative', 2]])
  assert.equal(listening[1].facts.active.terms.rule, '嘴角动就算')
  assert.equal(listening[1].facts.memory, undefined)
  assert.equal(posted('talk').length, 2)
  const proposal = chat.performances.propose('listener', { id: 'pretend-smile', version: 1 })
  proposal.start()
  const [agreed, plan] = await ask()
  assert.match(agreed, /双方已说定.*嘴角动就算/)
  assert.doesNotMatch(agreed, /实际采样/)
  assert.equal(plan.observed, 'unknown')
  assert.deepEqual(plan.active, listening[1].facts.active)
  assert.equal(preview(3, '我被录取了！'), 'started')
  chat.body.performance.step(.25)
  const [after, actual] = await ask()
  assert.match(after, /实际采样到你的嘴角上扬/)
  assert.equal(actual.observed, 'corners-raised')
  assert.doesNotMatch(JSON.stringify(home.requests), /pretend-smile|attemptId|utteranceId|我被录取了/)
  home.answers.push('我同意。')
  await chat.say('行，那咱们换个玩法吧。')
  assert.deepEqual(speaking.at(-1).facts.active, plan.active)
  await chat.presented
  preview(4, same)
  assert.equal(listening.at(-1).facts.active, null)
  const [changed, ended] = await ask()
  assert.doesNotMatch(changed, /嘴角动就算|双方已说定/)
  assert.equal(ended.active, null)
})

test('granted recall precedes presentation, interruption hides the unsaid suffix, withdrawal wins over queued audio', { timeout: 12000 }, async t => {
  const home = await game(t)
  const seed = await home.session()('我喜欢蓝色咖啡杯，私藏甲，帮我摇一下风铃。', '只在档案里的回答。')
  const id = seed.last.turn.id
  await home.post('star', { id, value: true })
  await home.post('moment', { action: 'pick' })
  const { chat, captions, posted } = await client(t, home)
  Object.assign(chat.info, await home.state(), { speech: true, chineseVoice: true })
  const { speaking } = decisions(chat)
  const same = '小屋里的咖啡杯，你还真记得啊。'
  const blocked = Promise.withResolvers(), later = Promise.withResolvers(), recorded = Promise.withResolvers()
  chat.hooks.change = () => recorded.resolve()
  const play = chat.audio.play
  chat.audio.play = async (...args) => {
    if (captions.length) {
      blocked.resolve()
      await later.promise
    }
    await play(...args)
  }
  home.answers.push('嗯，我记得。还有那盏橙灯。')
  const pending = chat.say(same)
  await Promise.all([blocked.promise, recorded.promise])
  assert.deepEqual(captions, ['嗯，我记得。'])
  assert.equal(speaking.length, 1)
  const { facts } = speaking[0]
  const request = home.requests.at(-1)
  assert.match(request.messages[0].content, /私藏甲/)
  assert.match(request.messages[0].content, /鲸鱼小包/)
  assert.equal(request.tools, undefined)
  assert.equal(facts.story, 'bag')
  assert.equal(facts.memory.saved, 1)
  assert.equal(facts.presentedClauses, 1)
  assert.equal(facts.heard, 'unknown')
  assert.doesNotMatch(JSON.stringify([speaking, chat.acting.trace]), /私藏甲|只在档案|橙灯|摇一下风铃|receipt|residentId/)
  chat.interrupt()
  later.resolve()
  await pending
  assert.equal(speaking.length, 1)
  chat.audio.play = play
  await chat.say(same)
  assert.doesNotMatch(JSON.stringify(home.requests.at(-1)), /橙灯/)
  assert.equal(posted('talk').at(-1).observation.presentedTurn, undefined)
  const queued = Promise.withResolvers(), resume = Promise.withResolvers()
  chat.audio.play = async (...args) => {
    queued.resolve()
    await resume.promise
    await play(...args)
  }
  const next = chat.say(same)
  await queued.promise
  assert.equal(chat.facts.current(chat.performances).presentedClauses, 0)
  assert.equal(chat.facts.current(chat.performances).memory.saved, 1)
  await chat.memory(id, false)
  resume.resolve()
  await next
  assert.equal(chat.facts.current(chat.performances), undefined)
  assert.equal(speaking.length, 2)
  chat.audio.play = play
  await chat.say(same)
  assert.equal(speaking.at(-1).facts.memory.saved, 0)
  assert.equal(speaking.at(-1).facts.story, 'bag')
  assert.doesNotMatch(home.requests.at(-1).messages[0].content, /私藏甲/)
  assert.match(JSON.stringify(home.requests.at(-1).messages.slice(1)), /私藏甲/) // independently recent
  await chat.erase({ id })
  await chat.say(same)
  assert.doesNotMatch(JSON.stringify(home.requests.at(-1)), /私藏甲|橙灯/)
  assert.equal(speaking.at(-1).facts.memory.saved, 0)
})

test('card, explicit lookup and required tool keep distinct scopes on both real paths', async t => {
  const home = await game(t)
  const seed = home.session()
  const a = (await seed('我喜欢蓝色咖啡杯。')).last.turn.id
  const b = (await seed('我喜欢红色咖啡杯。')).last.turn.id
  for (const id of [a,b]) await home.post('star', { id, value: true })
  const { chat } = await client(t, home)
  const { speaking } = decisions(chat)
  chat.hooks.context = () => ({ place: 'room', reference: a })
  await chat.say('还记得我喜欢的咖啡杯吗？')
  assert.deepEqual(speaking.at(-1).facts.memory, { route: 'card' })
  assert.match(JSON.stringify(home.requests.at(-1)), /蓝色咖啡杯/)
  assert.doesNotMatch(JSON.stringify(home.requests.at(-1)), /红色咖啡杯/)
  chat.hooks.context = () => ({ place: 'room' })
  await chat.say('还记得我喜欢的咖啡杯吗？')
  assert.deepEqual(speaking.at(-1).facts.memory, { route: 'explicit', selected: 'recent' })
  home.answers.push(() => call('read_clock', 'clock'), body => reply(body.messages.at(-1).content))
  await chat.say('现在几点了？')
  assert.deepEqual(speaking.at(-1).facts.memory, { route: 'direct' })
  assert.doesNotMatch(JSON.stringify(home.requests.slice(-2)), /咖啡杯/)
  assert.doesNotMatch(JSON.stringify(speaking.map(i => i.facts)), /咖啡杯|蓝色|红色/)
})

test('private session rejects ordinary observations and cannot read ordinary notes, stars or rules', async t => {
  const profile = structuredClone(defaultMateConfig)
  profile.profile = 'adult-romance'
  profile.systemPrompt = spPresets.find(p => p.id === profile.profile).systemPrompt
  profile.memory.notes = [{ enabled: true, text: '常驻乙' }]
  const home = await game(t, profile)
  const say = home.session()
  const star = await say('我喜欢蓝色咖啡杯，私藏甲。')
  await home.post('star', { id: star.last.turn.id, value: true })
  const agreed = await say(invite, '我同意。')
  assert.ok(await agreed.show())
  const { token } = await (await home.post('adult', { op: 'open', confirm: true })).json()
  assert.ok(token)
  const data = {
    text: '聊聊咖啡杯吧。', body: { version: 1, adult: true, free: true, distance: 1.4 },
    adultSession: token, dialogue: agreed.dialogue,
    observation: { residentId: (await home.state()).selection.residentId, observed: 'corners-raised' },
  }
  const count = home.requests.length
  const res = await home.post('talk', data)
  const records = (await res.text()).trim().split('\n').map(s => JSON.parse(s))
  assert.equal(records.at(-1).private, true)
  assert.ok(records.every(r => !r.facts))
  assert.ok(home.requests.length > count)
  assert.doesNotMatch(JSON.stringify(home.requests.slice(count)), /私藏甲|常驻乙|实际采样|双方已说定/)
  assert.equal((await home.post('adult', { op: 'close', token })).status, 200)
  assert.doesNotMatch(JSON.stringify((await home.state()).recent), /聊聊咖啡杯/)
})

test('a late receipt after removal cannot reopen a challenge, and no actor is needed to chat', async t => {
  const home = await game(t)
  const say = home.session()
  const pending = await say(invite, '我同意。')
  assert.equal((await home.post('remove', { id: pending.last.turn.id, confirm: true })).status, 200)
  assert.equal(await pending.show(), false)
  const { chat } = await client(t, home)
  chat.actingEnabled = false
  chat.acting.decide = () => assert.fail('disabled actor')
  await chat.say('你还真记得啊。')
  assert.doesNotMatch(JSON.stringify(home.requests.at(-1)), /嘴角动就算|双方已说定|实际采样/)
  assert.equal(chat.info.recent.at(-1).text, '我在听。')
  assert.deepEqual(chat.acting.trace, [])
})

test('revoking a saved source cancels a pending Pi answer before it can publish a line or a receipt', { timeout: 8000 }, async t => {
  const home = await game(t)
  const say = home.session()
  const seed = await say('我喜欢蓝色咖啡杯。')
  const id = seed.last.turn.id
  await home.post('star', { id, value: true })
  const started = Promise.withResolvers(), finish = Promise.withResolvers()
  const residentId = (await home.state()).selection.residentId
  const waiting = say('聊聊咖啡杯。', async (_, signal) => {
    started.resolve(signal)
    await finish.promise
    return reply(invite)
  }, { observation: { residentId, observed: 'unknown' } })
  const signal = await started.promise
  try {
    await home.post('star', { id, value: false })
    assert.ok(signal.aborted)
  } finally {
    finish.resolve()
  }
  const { records } = await waiting
  assert.equal(records.length, 1)
  assert.equal(records[0].facts.memory.saved, 1)
  assert.equal((await home.state()).recent.length, 1)
})
