import test from 'node:test'
import assert from 'node:assert/strict'
import { Acting } from '../src/app/acting.ts'
import { DeepSeekPerformance } from '../src/game/deepseek-performance.ts'
import draft from '../studio/quest3/deepseek/expressions/remembered.json' with { type: 'json' }

const live = { ...draft, status: 'live', reply:['记得'] }
const input = { speaker: 'mate', history: [{ speaker:'user', text:'我还记得你喜欢蓝色' }], text:'原来你记得' }
const flush = () => new Promise(done => setImmediate(done))

test('at caption and audio onset only the final clause can trigger a score', async () => {
  for (const source of ['caption','audio']) {
    const actor = new DeepSeekPerformance()
    const a = new Acting(actor, () => [live])
    const done = a.present({ ...input, text: '以为你忘了……' }, source, actor.token)
    await flush()
    assert.equal(actor.busy, false)
    done()
    a.present(input, source, actor.token)
    assert.equal(actor.active, undefined)
    await flush()
    assert.equal(actor.active, live.id)
    assert.equal(a.trace.at(-1).precision, 'clause')
    assert.equal(a.trace.at(-1).source, source)
    assert.ok(!JSON.stringify(a.trace).includes('记得'))
    a.cancel(true)
    assert.deepEqual(actor.step(.016), {})
  }
})

test('playback never waits for a decision and expired or withdrawn work is dropped', async () => {
  for (const reason of ['late', 'interrupted', 'muted', 'relocated', 'ended', 'replaced', 'withdrawn', 'failure']) {
    let time = 0, pool = [live]
    const actor = new DeepSeekPerformance()
    const pending = Promise.withResolvers()
    const a = new Acting(actor, () => pool, () => pending.promise, () => time)
    const end = a.present(input, 'audio', actor.token)
    await flush()
    if (reason === 'ended') end()
    if (reason === 'late') time += 241
    if (reason === 'withdrawn') pool = []
    if (reason === 'interrupted') a.cancel()
    if (reason === 'muted') a.cancel(true)
    if (reason === 'relocated') actor.reset()
    if (reason === 'replaced') a.present(input,'caption',actor.token)()
    if (reason === 'failure') pending.reject(new Error('offline'))
    else pending.resolve({ action:'play', skill:live, strength:.8, duration:1.5 })
    await flush()
    assert.equal(actor.busy, false, reason)
    assert.ok(['expired', 'withdrawn', 'unavailable'].includes(a.trace.at(-1).result))
  }
})

test('a semantic stop leaves the next clause of the same turn playable', async () => {
  const actor = new DeepSeekPerformance()
  const other = { ...live, id:'other', intent:'另一段', reply:['谢谢你'] }
  const acting = new Acting(actor, () => [live, other])
  const token = actor.token
  for (const [text, expected] of [['原来你记得',live.id],['先等一下',undefined],['谢谢你','other']]) {
    acting.present({...input, text},'audio',token)
    await flush()
    actor.step(.24)
    assert.equal(actor.active, expected)
  }
})

test('missing audio onset keeps a timed caption and skips the accent', async () => {
  const { createServer } = await import('vite')
  const server = await createServer({ configFile:false, server:{ middlewareMode:true, watch:null, hmr:false, ws:false }, optimizeDeps:{ noDiscovery:true } })
  try {
    const { Conversation } = await server.ssrLoadModule('/src/app/conversation.ts')
    for (const fail of [false,true]) {
      const captions = []
      const chat = new Conversation({ speech:true, mate:{name:'海音'} }, { performance:new DeepSeekPerformance() }, {
        caption: (...args) => captions.push(args), toast(){}, status(){},
      }, () => [live])
      chat.audio.play = async () => { if (fail) throw Error('decode failed') }
      const start = performance.now()
      await chat.read({text:'嗯',mood:'soft'}, Promise.resolve(new Response('invalid')),
        new AbortController().signal, false, {token:0, place:'room', user:'我还记得你喜欢蓝色'})
      assert.ok(performance.now() - start >= 400)
      assert.deepEqual(captions, [['mate','嗯',0], ['mate','嗯',5500]])
      assert.deepEqual(chat.acting.trace, [])
    }
  } finally { await server.close() }
})
