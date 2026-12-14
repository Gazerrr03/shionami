import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, statSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { clauses, context, createJournal, messages, situation } from '../server/agent.mjs'
import { readEvents, provider } from '../server/model.mjs'
import { serial } from '../server/serial.mjs'
import { herDay, storyLines } from '../server/stories.mjs'
import { presence } from '../server/presence.mjs'

test("let the mate speak about the current home, without claiming a shared event that didn't happen", () => {
  const text = '我今天不太想说话，换你说一会儿吧。'
  const heard = (extra = {}, recent = [], story = 'beach') =>
    herDay({ text, place: 'room', ...extra }, { recent, story })
  const guitar = heard()
  assert.equal(guitar.lines[0].look, 'music')
  assert.equal(guitar.lines[1].sound, 'duet')
  assert.equal(guitar.text, guitar.lines.map((s) => s.text).join(''))
  assert.match(heard({ seated: true }).text, /杯子/)
  assert.equal(heard({ playing: true }).lines[0].look, 'record')
  assert.match(heard({ companion: 'studio' }).text, /饭团/)
  assert.doesNotMatch(heard({ place: 'deck' }, [], 'bag').text, /海玻璃/)
  assert.match(heard({ place: 'deck' }, [], 'chime').text, /海玻璃/)
  assert.equal(heard({ text: '还有吗？' }), undefined)
  assert.equal(heard({ text: '还有吗？' }, [guitar]).lines[0].look, 'record')
  for (const extra of [
    { held: true },
    { reference: 'card' },
    { text: '他说，换你说一会儿吧。' },
    { text: '我不想听你讲你的事。' },
  ]) {
    assert.equal(heard(extra), undefined)
  }
  for (const line of storyLines) assert.ok(line.text.length < 40)
})

test('the browser can only name known places and events', () => {
  assert.deepEqual(context({ place: '__proto__', event: 'untrusted', night: 1 }), {
    place: 'room',
    event: '',
    night: false,
  })
  assert.match(
    messages({ text: '刚才', night: true, place: 'deck', event: 'tea' }, [], [], 'bag')[0].content,
    /阳台.+夜里.+喝了茶.+鲸鱼小包/,
  )
  assert.equal(messages({ text: 'hi' }, [], []).at(-1).role, 'user')
})
test('recent context is bounded, stars and the physical object survive reopening', (t) => {
  const folder = mkdtempSync(join(tmpdir(), 'shionami-'))
  t.after(() => rmSync(folder, { recursive: true }))
  const path = join(folder, 'data.json')
  const book = createJournal(path)
  const first = book.add({ text: '我喜欢淡蓝色', place: 'deck' }, '好呀。', 'smile')
  book.star(first.id, true)
  book.star(first.id, true)
  for (let i = 0; i < 21; i++) book.add({ text: '今晚' + i }, '嗯。', 'soft')
  const { saved, recent } = book.snapshot()
  assert.equal(recent.length, 12)
  assert.equal(saved.length, 1)
  assert.equal(messages({ text: '你好' }, recent, saved).length, 14)
  assert.equal(statSync(path).mode & 0o777, 0o600)
  assert.equal(book.advance('hang'), false)
  assert.ok(book.advance('pick'))
  const again = createJournal(path)
  assert.equal(again.snapshot().story, 'bag')
  assert.equal(again.snapshot().recent.length, 0)
  assert.equal(again.snapshot().saved[0].user, first.user)
  assert.ok(again.advance('hang'))
  assert.equal(createJournal(path).snapshot().story, 'chime')
  again.star(first.id, false)
  assert.equal(createJournal(path).snapshot().saved.length, 0)
  again.forget()
  assert.deepEqual(createJournal(path).snapshot(), {
    mate: { name: 'mate' },
    saved: [],
    recent: [],
    story: 'beach',
  })
})
test('remove one turn from both histories without losing independent memories or the glass', (t) => {
  const folder = mkdtempSync(join(tmpdir(), 'shionami-'))
  t.after(() => rmSync(folder, { recursive: true }))
  const path = join(folder, 'data.json')
  const book = createJournal(path)
  const a = book.add({ text: '请记住，以后叫我小雨。' }, '记下吗？', 'soft')
  const b = book.add({ text: '我喜欢沿海骑行。' }, '这样能听到海浪呀。', 'smile')
  const c = book.add({ text: '今天心情不错。' }, '太好啦。', 'smile')
  book.star(a.id, true)
  book.star(b.id, true)
  book.advance('pick')
  record(book.moments, 'tea')
  assert.equal(greetingName(book.snapshot()), '小雨')
  assert.ok(book.remove(a.id))
  assert.equal(book.remove(a.id), false)
  book.star(a.id, true)
  assert.equal(greetingName(book.snapshot()), undefined)
  assert.ok(book.remove(c.id))
  assert.deepEqual(book.snapshot(), { mate: { name: 'mate' }, saved: [b], recent: [b], story: 'bag' })
  assert.deepEqual(book.moments, ['tea'])
  const more = createJournal(path)
  assert.deepEqual(more.snapshot(), { mate: { name: 'mate' }, saved: [b], recent: [], story: 'bag' })
  assert.ok(more.remove(b.id))
  assert.deepEqual(createJournal(path).snapshot(), {
    mate: { name: 'mate' },
    saved: [],
    recent: [],
    story: 'bag',
  })
})
test('streaming works when protocol frames and emotion tags are fragmented', async () => {
  const lines = ['[ca', 're]今天累坏了，', '我们坐会儿。']
  const records =
    lines
      .map((content) => 'data: ' + JSON.stringify({ choices: [{ delta: { content } }] }) + '\r\n\r\n')
      .join('') + 'data: [DONE]\n'
  const bytes = Array.from(records)
  const got = await Array.fromAsync(clauses(readEvents(bytes)))
  assert.deepEqual(got, [
    { mood: 'care', text: '今天累坏了，' },
    { mood: 'care', text: '我们坐会儿。' },
  ])
  await assert.rejects(Array.fromAsync(readEvents(['data: {}\n'])), /interrupted/)
  const fallback = await Array.fromAsync(clauses(['[angry]', '（低头）嗯。', '我在呢。']))
  assert.equal(fallback[0].mood, 'soft')
  assert.doesNotMatch(fallback.map((r) => r.text).join(''), /低头|angry/)
})
test('local override never sends the configured credential to the local model', () => {
  const key = 'synthetic-value'
  const local = provider({ DEEPSEEK_API_KEY: key, COMPANION_LOCAL: '1' })
  assert.notEqual(local?.key, key)
  const cloud = provider({ DEEPSEEK_API_KEY: key })
  assert.equal(cloud.name, 'DeepSeek')
  assert.equal(new URL(cloud.url).host, 'api.deepseek.com')
})
test('cancelled queued speech is skipped without failing the next voice', async () => {
  const queue = serial(2),
    ok = new AbortController(),
    abort = new AbortController()
  const events = []
  let finish
  const first = queue(
    () =>
      new Promise((r) => {
        finish = r
      }),
    ok.signal,
  )
  const second = queue(() => events.push('discard'), abort.signal)
  const last = queue(() => events.push('play'), ok.signal)
  await assert.rejects(
    queue(() => {}, ok.signal),
    /busy/,
  )
  abort.abort()
  await assert.rejects(second, { name: 'AbortError' })
  finish()
  await first
  await last
  assert.deepEqual(events, ['play'])
})

import { recall, record } from '../server/recall.mjs'
test('a direct memory question is grounded in user words or physical events', () => {
  const state = { saved: [], recent: [], story: 'beach' },
    moments = []
  const ask = (text) => recall({ text }, state, moments)?.text
  assert.match(ask('你会记得我们一起做过的事吗？'), /没有记下/)
  record(moments, 'music')
  assert.match(ask('你会记得我们一起做过的事吗？'), /听过/)
  assert.equal(record(moments, 'made_up'), false)
  state.story = 'chime'
  assert.match(ask('还记得我们在海边一起做过什么吗？'), /海玻璃.+风铃/)
  state.saved.push({ user: '我最喜欢的颜色是苍蓝色。', text: '我们在厨房做饭。' })
  assert.match(ask('你还记得我喜欢什么颜色吗？'), /苍蓝色/)
  assert.doesNotMatch(ask('还记得我喜欢什么颜色吗'), /做饭/)
  assert.match(ask('还记得我的名字吗？'), /记不清/)
  assert.equal(ask('我刚才在想明天要干嘛'), undefined)
  assert.doesNotMatch(messages({ text: '最近在忙工作' }, [], state.saved)[0].content, /苍蓝色/)
})

test('similar wording cannot substitute an unrelated topic or experience', () => {
  const state = { saved: [{ user: '我最喜欢蓝色。' }], recent: [], story: 'chime' }
  const ask = (text) => recall({ text }, state, ['tea', 'music'])?.text
  assert.match(ask('你还记得我最喜欢什么歌吗？'), /记不清/)
  assert.match(ask('你知道我喜欢什么颜色吗？'), /蓝色/)
  assert.match(ask('还记得我们一起喝茶吗？'), /喝过茶/)
  assert.match(ask('还记得我们一起登山吗？'), /记不清/)
  assert.match(ask('你还记得上次的海玻璃吗？'), /风铃/)
  assert.equal(ask('我们上次说到的音乐节要开幕了'), undefined)
})

test('repeated emotion control words cannot leak into subtitles or speech', async () => {
  const parts = ['[bri', 'ght]做到了！[sm', 'ile]我为你高兴。', '[care]']
  const lines = await Array.fromAsync(clauses(parts))
  assert.equal(lines.map((l) => l.text).join(''), '做到了！我为你高兴。')
  assert.equal(lines[0].mood, 'bright')
})
test('the game knows a pose only at an aligned station', () => {
  const q = { text: '你身后有什么？', place: 'studio', companion: 'room', backdrop: 'room' }
  assert.match(situation(q).text, /阳台/)
  assert.match(situation({ ...q, backdrop: undefined }).text, /不太确定/)
  assert.match(situation({ ...q, companion: 'coast' }).text, /不太确定/)
  assert.doesNotMatch(messages({ ...q, backdrop: 'invalid' }, [], [])[0].content, /invalid/)
  assert.match(situation({ text: '你能看见我吗？' }).text, /没开摄像头/)
  assert.equal(situation({ text: '有时我在人群中好像谁也看不见我' }), null)
  assert.match(situation({ text: '一起去看看夜光浪吧', invite: 'coast' }).text, /去看看/)
  assert.equal(situation({ text: '我最近有点累' }), null)
})
test('recent food preference quotes keep both likes and dislikes', () => {
  const state = { saved: [], recent: [{ user: '我喜欢海盐冰淇淋，不喜欢巧克力。' }] }
  assert.match(recall({ text: '我刚才说的冰淇淋喜欢哪种？' }, state).text, /海盐.*不喜欢巧克力/)
  assert.match(recall({ text: '我最喜欢什么颜色，还记得吗？' }, state).text, /记不清/)
})

test('ordinary turns can reuse the system prompt and do not import examples as shared history', () => {
  const first = messages({ text: '你好' }, [], [])
  const previous = { user: '今天有点累。', text: '辛苦了。', mood: 'care' }
  const now = messages({ text: '我明天想在家待着。', voice: true }, [previous], [])
  assert.deepEqual(now[0], first[0])
  assert.deepEqual(now.slice(1), [
    { role: 'user', content: previous.user },
    { role: 'assistant', content: '[care]' + previous.text },
    { role: 'user', content: '我明天想在家待着。' },
  ])
  const input = { text: '刚才打了个电话', held: true }
  const held = messages(input, [], [])
  const style = presence(input)
  assert.ok(style.justListen && style.note && held[0].content.includes(style.note))
  assert.doesNotMatch(held[0].content, /看展|坐了两小时|休馆|那么早就出门/)
  assert.notDeepEqual(held[0], first[0])
})

test('everyday requests for advice are not distracted by unrelated props', () => {
  const input = { text: '明天要搬家，有什么小建议吗？', place: 'room', event: 'wave', backdrop: 'room' }
  const instructions = messages(input, [{ user: '听我说说就好。', text: '嗯。', mood: 'soft' }], [])[0]
    .content
  assert.doesNotMatch(instructions, /吉他|茶杯|风铃/)
  assert.match(instructions, /主动询问建议/)
  assert.match(situation({ text: '你手里拿的是什么', seated: true }).text, /蓝色杯子/)
  const context = (text, held = false) => messages({ text, held, subject: 'mug' }, [], [])[0].content
  assert.doesNotMatch(context('刚才在会上说错话了。'), /场景信息|茶杯/)
  assert.doesNotMatch(context('我该怎么和朋友聊这件事呢？'), /杯沿|茶杯/)
  assert.doesNotMatch(context('今天我把用了八年的吉他送走了。', true), /场景信息/)
  assert.doesNotMatch(context('我在会议上一句话也没说，我准备了很久'), /没机会/)
  assert.match(context('我在会议上一句话也没说，我准备了很久'), /一句话也没说/)
  assert.match(context('我们窗外是什么景色？'), /场景信息.*大?海/)
})

import { introduction, wantsStar } from '../server/recall.mjs'
test('an explicit save request is just a proposal until accepted, with recall after a real restart', (t) => {
  const folder = mkdtempSync(join(tmpdir(), 'shionami-'))
  t.after(() => rmSync(folder, { recursive: true }))
  const path = join(folder, 'data.json')
  const book = createJournal(path)
  const question = { text: '你还记得我叫什么吗？' }
  const input = { text: '请记住，以后叫我小树。' }
  assert.equal(introduction(input.text), '小树')
  assert.equal(introduction('我叫你过来。'), undefined)
  assert.equal(introduction('我叫小树吗？'), undefined)
  assert.ok(situation(input).offerSave)
  const turn = book.add(input, '我肯定会叫你小草。', 'smile')
  assert.equal(book.snapshot().saved.length, 0)
  assert.match(recall(question, createJournal(path).snapshot()).text, /记不清/)
  book.star(turn.id, true)
  const after = createJournal(path)
  assert.match(recall(question, after.snapshot()).text, /小树/)
  assert.doesNotMatch(recall(question, after.snapshot()).text, /小草/)
  after.star(turn.id, false)
  assert.match(recall(question, createJournal(path).snapshot()).text, /记不清/)
  for (const s of [
    '别记住这句话',
    '你记住了什么',
    '你能记住多久',
    '如果我让你记住我是谁',
    '我不想你记住我的名字',
    '告诉我你记住了什么',
  ]) {
    assert.equal(wantsStar(s), false, s)
  }
})

import { greetingName } from '../server/recall.mjs'
test('only greet by the latest approved nickname, and stop after a correction', () => {
  const nickname = { id: 'first', at: 10, user: '请记住，以后叫我小树。' }
  const second = { id: 'next', at: 20, user: '以后叫我小叶吧。' }
  const state = { saved: [], recent: [nickname] }
  assert.equal(greetingName(state), undefined)
  state.saved.push(nickname)
  assert.equal(greetingName(state), '小树')
  state.recent.push(second)
  assert.equal(greetingName(state), undefined)
  state.saved.unshift(second)
  assert.equal(greetingName(state), '小叶')
  assert.equal(greetingName({ ...state, recent: [] }), '小叶')
  state.recent.push({ id: 'stop', at: 32, user: '别再叫我小叶了。' })
  assert.equal(greetingName(state), undefined)
  assert.equal(greetingName({ recent: [], saved: [{ user: '我叫小叶。' }] }), undefined)
})

test('name the original record when it is playing, never fabricate a listening memory', () => {
  const question = { text: '这首歌叫什么名字？' }
  assert.equal(situation(question), null)
  assert.match(situation({ ...question, playing: true }).text, /风停以前/)
  const state = { recent: [], saved: [], story: 'beach' }
  const ask = { text: '你还记得我们一起听过什么唱片吗？' }
  assert.match(recall(ask, state).text, /记不清/)
  assert.match(recall(ask, state, ['record']).text, /风停以前/)
})

test('a selected postcard supplies only the chosen user quote and no unrelated turns', () => {
  const saved = [
    { id: 'a', user: '我喜欢听唱片。', text: '上一轮模型的猜测。' },
    { id: 'b', user: '我写了一封没寄出去的信。' },
  ]
  const recent = [{ user: '明天我要去搬家。', text: '一个无关的回复。', mood: 'soft' }]
  const request = messages({ text: '后来寄出去了。', reference: 'b' }, recent, saved)
  assert.equal(request.length, 2)
  assert.match(request[0].content, /没寄出去的信/)
  assert.doesNotMatch(request[0].content, /喜欢听唱片|模型的猜测|搬家/)
  assert.equal(request[1].content, '后来寄出去了。')
})

test('a shared point is specific to an object and the current state of the glass', () => {
  const ask = (subject) => ({ text: '你看，这个是什么呀？', subject })
  assert.match(situation(ask('pin')).text, /发夹/)
  assert.match(situation(ask('chime'), 'beach').text, /海风/)
  assert.match(situation(ask('chime'), 'chime').text, /捡/)
  assert.match(situation(ask('glass'), 'bag').text, /鲸鱼包/)
  assert.match(situation(ask('__proto__')).text, /哪一个/)
  assert.match(situation({ text: '我指的这个叫做什么名字', subject: 'bag' }).text, /鲸鱼包/)
  assert.equal(situation({ text: '我不知道这个是什么原因', subject: 'mug' }), null)
  assert.equal(situation({ ...ask('pin'), held: true }), null)
  assert.ok(!messages({ text: '我今天好累', subject: 'mug' }, [], [])[0].content.includes('杯沿'))
  assert.match(messages({ text: '它为什么是蓝色的？', subject: 'mug' }, [], [])[0].content, /杯沿/)
})

import { changes } from '../server/changes.mjs'
test('a change wakes paired screens without sending their private messages in the notification', async () => {
  const clock = changes(),
    controller = new AbortController()
  const { version } = clock.state()
  const both = Promise.all([1, 2].map(() => clock.wait(String(version), controller.signal)))
  clock.publish()
  await both
  assert.deepEqual(clock.state(), { version: version + 1, cleared: version })
  assert.equal(clock.wait(String(version), controller.signal), undefined)
  const next = clock.wait(String(version + 1), controller.signal)
  controller.abort()
  await next
  clock.publish(true)
  assert.deepEqual(clock.state(), { version: version + 2, cleared: version + 2 })
})

test('the guitar, cup and record have mutually consistent answers', () => {
  const input = { place: 'room', seated: true, recital: 'playing' }
  const ask = (text, props = {}) => situation({ ...input, text, ...props })?.text
  for (const text of ['你手里拿的是什么', '你抱着什么呀', '你手上是什么']) assert.match(ask(text), /吉他/)
  for (const text of ['你弹的这首叫什么？', '曲子叫什么名字', '你在弹什么歌', '刚才弹的是哪首曲子'])
    assert.match(ask(text), /给窗留一条缝/)
  assert.match(ask('你在弹吉他吗？', { recital: 'rest' }), /没弹/)
  assert.match(ask('这首歌叫什么？', { recital: 'rest', playing: true }), /风停以前/)
  assert.match(ask('你手里拿的是什么', { recital: undefined }), /茶杯|蓝色杯子/)
  assert.equal(ask('我的吉他用了八年，坏掉了'), undefined)
  const state = { recent: [], saved: [], story: 'beach' }
  const during = herDay({ ...input, text: '换你说一会儿' }, state)
  assert.match(during.text, /窗缝/)
  assert.equal(during.lines[1].sound, undefined)
  const moments = [],
    question = { text: '你还记得上次给我弹过哪首歌吗' }
  assert.doesNotMatch(recall(question, state, moments)?.text ?? '', /给窗留一条缝/)
  record(moments, 'recital')
  assert.match(recall(question, state, moments).text, /给窗留一条缝/)
})
