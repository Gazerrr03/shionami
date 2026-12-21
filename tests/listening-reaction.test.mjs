import assert from 'node:assert/strict'
import test from 'node:test'
import { ListeningReaction } from '../src/app/listening-reaction.ts'
import { DeepSeekPerformance } from '../src/game/deepseek-performance.ts'
import catalog from '../src/game/expressions.json' with { type:'json' }

function rehearsal() {
  const actor = new DeepSeekPerformance()
  const pool = catalog.skills.filter(s => s.speaker === 'listener').map(s => ({ ...s, status:'live' }))
  const listener = new ListeningReaction(actor, pool)
  const event = (text, revision = 1) => listener.update({ kind:'update', text,
    revision, utteranceId: 1, audioMs: 2000 * revision })
  return { actor, listener, event }
}
const good = '今天去面试了……以为没戏……结果录取了'
const bad = '今天去面试了……以为能过……结果没被录取了'

test('a listening reaction follows the outcome, not the prediction', () => {
  for (const [text, id] of [[good,'warmth'],[bad,'concern']]) {
    const { actor, listener, event } = rehearsal()
    assert.equal(event('今天去面试了'), 'listen')
    assert.equal(event('我以为被录取了', 2), 'listen')
    assert.equal(event(text, 3), 'started')
    assert.equal(actor.active, id)
    actor.step(.2)
    assert.equal(event(text, 4), 'hold')
    const heard = listener.handoff(1)
    const reply = text === good ? '真替你开心' : '这样啊'
    assert.ok(heard(text,reply))
    assert.ok(!heard(text,'原来你还记得'))
    assert.ok(!listener.handoff(2)(text,reply))
    assert.ok(!heard(text === good ? bad : good,reply))
    listener.update({ kind:'revoke', utteranceId:1, revision:4, reason:'finish' })
    assert.equal(event(text, 5), 'stale')
    actor.step(.2)
    assert.equal(actor.busy, false)
  }
})

test('correction fades the prior reaction, with no replay of stale samples', () => {
  const { actor, listener, event } = rehearsal()
  event(good)
  assert.ok(actor.step(.25).smile > 0)
  assert.equal(event(bad, 2), 'started')
  assert.equal(actor.displaying, false)
  assert.ok(actor.step(.04).smile > 0)
  assert.deepEqual(actor.step(.2), {})
  assert.equal(event(good), 'stale')
  assert.ok(actor.step(.12).brow < 0)
  assert.equal(event(bad, 3), 'hold')
  assert.equal(actor.active, 'concern')
  listener.update({kind:'revoke', utteranceId:1, revision:3, reason:'reset'})
  assert.deepEqual(actor.step(.3), {})
})

test('do not infer a personal outcome from reported, conditional or quiet speech', () => {
  for (const text of ['如果结果录取了','她说结果录取了','先听我说完，结果录取了',
    '我还以为最后我被录取了','我不知道最后谁被录取了','别笑，结果我被录取了',
    '我只是举个例子，结果录取了','安静一下，录取了','没说我被录取了','我被录取了吗','以为我没被录取了']) {
    const { event, actor } = rehearsal()
    event(text)
    assert.equal(actor.busy, false, text)
  }
})

test('only a direct listening request takes the existing let-me-finish path', async () => {
  const { intention } = await import('../src/game/intent.ts')
  for (const text of ['你先只听就好','只听我说就行','听着就好']) assert.equal(intention(text, false), 'listen')
  for (const text of ['他说只听我说就行','如果你只听我说','昨天只听了两首歌'])
    assert.notEqual(intention(text,false), 'listen')
})

test('the fallback voice gate shows captions with or without a listening repertoire, without dispatching dialogue', async () => {
  const { createServer } = await import('vite')
  const server = await createServer({ configFile:false, appType:'custom',
    server:{ middlewareMode:true, watch:null, hmr:false, ws:false }, optimizeDeps:{ noDiscovery:true } })
  try {
    const { Conversation } = await server.ssrLoadModule('/src/app/conversation.ts')
    for (const ready of [false, true]) {
      const actor = new DeepSeekPerformance()
      const captions = []
      const library = () => ready ? catalog.skills.map(s => ({...s,status:'live'})) : []
      const chat = new Conversation({}, { performance:actor, gesture:{ release() {} } },
        { status() {}, glance() {}, caption: (...args) => captions.push(args), action(){ assert.fail('partial action') } }, library)
      chat.live = true
      let reads = 0
      for (let i = 0; i < 106; i++) chat.gate.accept(new Int16Array(320).fill(3800), async () => {
        reads++
        return good
      })
      await new Promise(done => setImmediate(done))
      assert.equal(reads, 1)
      assert.equal(actor.active, ready ? 'warmth' : undefined)
      assert.deepEqual(captions, [['player', good, 0]])
      assert.equal(chat.busy, false)
      chat.pauseMic(true)
      assert.deepEqual(actor.step(.25), {})
      assert.deepEqual(captions.at(-1), ['', ''])
    }
  } finally {
    await server.close()
  }
})

test('cancel and a short next turn cannot consume an unrelated answer', () => {
  const { actor, listener, event } = rehearsal()
  event(good)
  actor.step(.24)
  listener.update({kind:'revoke', utteranceId:1, revision:1, reason:'reset'})
  actor.step(.24)
  for (const id of [1,2]) assert.equal(listener.handoff(id)(good,'好开心'), false)
})

test('a correction made during a fade is also cancellable without another ASR update', () => {
  const { actor, listener, event } = rehearsal()
  event(good)
  actor.step(.25)
  listener.update({kind:'revoke',utteranceId:1,revision:1,reason:'empty'})
  assert.equal(event(bad, 2), 'started')
  listener.update({kind:'revoke',utteranceId:1,revision:2,reason:'reset'})
  assert.deepEqual(actor.step(.2),{})
  assert.deepEqual(actor.step(.2),{})
})

test('a handoff captured before correction or reset cannot suppress a later reply', () => {
  for (const reason of ['update', 'resume', 'empty', 'reset', 'finish']) {
    const { actor, listener, event } = rehearsal()
    event(good)
    actor.step(.25)
    const heard = listener.handoff(1)
    if (reason === 'update') event(bad, 2)
    else listener.update({ kind: 'revoke', utteranceId: 1, revision: 1, reason })
    assert.equal(heard(good, '真替你开心'), reason === 'finish', reason)
  }
})

test('microphone stream stops on pause, close or cancel even in the caption gap after resume', async () => {
  const { createServer } = await import('vite')
  const server = await createServer({ configFile:false, appType:'custom',
    server:{ middlewareMode:true, watch:null, hmr:false, ws:false }, optimizeDeps:{ noDiscovery:true } })
  const original = globalThis.fetch
  try {
    const { Conversation } = await server.ssrLoadModule('/src/app/conversation.ts')
    for (const stop of ['pauseMic','closeMic','cancel']) {
      const captions = [], requests = []
      let frame
      const chat = new Conversation({speech:true, streamingSpeech:true},
        {performance:new DeepSeekPerformance(), gesture:{release(){}}, acknowledge(){}},
        {status(){}, glance(){}, caption:(...args) => captions.push(args)})
      chat.audio = {open:async (_, receive) => { frame = receive }, close(){}, stop(){}}
      globalThis.fetch = async (path, options) => {
        requests.push([path, options.body.byteLength])
        return Response.json(path === '/api/hear' ? {text:'整句'} : {id:'stream',text:'预览'})
      }
      await chat.mic()
      chat.echoUntil = 0 // synthetic frames start after the echo guard
      const send = (n, value) => {
        for (let i=0; i<n; i++) frame(new Int16Array(320).fill(value))
      }
      send(8, 3800)
      await new Promise(done => setImmediate(done))
      assert.deepEqual(captions, [['player','预览',0]])
      send(12, 0)
      await new Promise(done => setImmediate(done))
      send(1, 3800)
      if (stop === 'pauseMic') chat.pauseMic(true)
      else chat[stop]()
      send(110, 3800)
      await new Promise(done => setImmediate(done))
      assert.deepEqual(captions.at(-1), ['', ''])
      assert.deepEqual(requests, [['/api/hear-preview',5120],['/api/hear',12160],['/api/hear-preview',0]])
      assert.equal(chat.busy, false)
    }
  } finally {
    globalThis.fetch = original
    await server.close()
  }
})

test('streaming player captions survive acting off, muted output and corrections without submitting drafts', async t => {
  const { createServer } = await import('vite')
  const server = await createServer({ configFile: false, appType: 'custom',
    server: { middlewareMode: true, watch: null, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true } })
  t.after(() => server.close())
  const { Conversation } = await server.ssrLoadModule('/src/app/conversation.ts')
  const { fetch, location } = globalThis
  t.after(() => {
    globalThis.fetch = fetch
    if (location) globalThis.location = location
    else delete globalThis.location
  })
  for (const acting of [true, false]) for (const muted of [true, false]) {
    globalThis.location = new URL('http://localhost/?acting=' + (acting ? 'on' : 'off'))
    const captions = [], actions = [], requests = []
    const chat = new Conversation({ speech: true, streamingSpeech: true, mate: { name: '小晴' } },
      { performance: new DeepSeekPerformance(), gesture: { release() {} }, acknowledge() {} },
      { status() {}, glance() {}, caption: (...args) => captions.push(args), collect: () => false,
        action: text => () => actions.push(text) })
    chat.live = true
    chat.audio.enable = () => {}
    chat.soundOff(muted)
    globalThis.fetch = async (path, options) => {
      requests.push([path, options.headers['X-Frame']])
      return Response.json({ id: 'test', text: requests.length === 1 ? good : bad })
    }
    const feed = async (n, level) => {
      for (let i = 0; i < n; i++) chat.gate.accept(new Int16Array(320).fill(level), async () => '最后的整句')
      await new Promise(resolve => setImmediate(resolve))
    }
    await feed(8, 3800)
    await feed(16, 3800)
    assert.deepEqual(captions, [['player', good, 0], ['player', bad, 0]])
    assert.deepEqual(actions, [])
    assert.equal(chat.busy, false)
    await feed(12, 0)
    assert.deepEqual(actions, [])
    await chat.sendVoice()
    assert.deepEqual(actions, ['最后的整句'])
    assert.deepEqual(captions.at(-1), ['player', '最后的整句', 5500])
    assert.deepEqual(requests, ['0', '8', '24'].map(n => ['/api/hear-preview', n]))
  }
})
