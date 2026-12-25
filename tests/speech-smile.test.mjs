import assert from 'node:assert/strict'
import test from 'node:test'
import { Object3D } from 'three'
import { createServer } from 'vite'
import { expressionStudio } from '../server/expression-studio.mjs'
import { bindHair } from '../src/game/deepseek-hair.ts'
import { composeDeepSeekFace } from '../src/game/deepseek-face.ts'
import { DeepSeekPerformance, layerFace } from '../src/game/deepseek-performance.ts'
import { occupied } from '../src/game/performance.mjs'
import { repertoire } from '../src/game/expression-library.mjs'
import { draft, replay } from './fixtures/speech-smile.mjs'

const face = ({ pose, speech }) => composeDeepSeekFace(pose, speech)
const line = expressionStudio().rehearse({ text: '试演忍笑表情' }, 'Mate')

test('only an explicit rehearsal can play the smile draft', () => {
  assert.equal(line.rehearsal, draft)
  assert.equal(draft.status, 'draft')
  assert.deepEqual(occupied(draft), ['brows', 'cheeks', 'corners', 'lids'])
  assert.ok(!repertoire().some(s => s.id === draft.id))
  for (const text of ['我才没笑。', '不要试演忍笑表情']) {
    assert.equal(expressionStudio().rehearse({ text }, 'Mate'), undefined)
  }
  const actor = new DeepSeekPerformance()
  assert.equal(actor.play({ skill: draft }, actor.token), 'unpublished')
})

test('restraint, left leak and release follow the current base, independently of vowels', () => {
  for (const smile of [.22, 1]) {
    const silent = replay({ smile, voiced: false }).map(face)
    const talking = replay({ smile }).map(face)
    assert.equal(silent[30]['Lip.Pinch'], 1)
    assert.equal(silent[30]['Lip.Smile.L'], 0)
    assert.equal(silent[30]['Lip.Smile.R'], 0)
    assert.equal(silent[97]['Lip.Slip.L'], .95)
    assert.equal(silent[97]['Lip.Slip.R'], 0)
    assert.equal(talking[57]['Blink.L'], 1)
    assert.equal(talking[57]['Lid.Squint.L'], 0)
    assert.ok(talking[62]['Lid.Squint.L'] > 0)
    assert.ok(talking[97]['Lip.Slip.L'] > .4)
    assert.ok(talking[137]['Lid.Happy.L'] > .75)
    assert.equal(talking[137]['Lip.Smile.R'], smile)
    assert.equal(talking.at(-1)['Lip.Smile.L'], smile)
    for (const [i, w] of talking.entries()) {
      for (const key of ['Lid.Squint.L', 'Brow.Worry.L', 'Lid.Happy.R', 'Brow.Warm.R', 'Cheek.Raise.R'])
        assert.equal(w[key], silent[i][key])
      assert.equal(w['Lip.Pinch'] * w['Lip.Slip.L'], 0)
      assert.equal(w['Lip.Pinch'] * w['Lip.Smile.R'], 0)
    }
    const changed = replay({ smile, seriousAt: 60, stop: 60 }).map(face)
    for (const w of changed.slice(60)) {
      assert.equal(w['Lip.Smile.L'] + w['Lip.Smile.R'] + w['Lip.Slip.L'], 0)
    }
    assert.equal(replay({ smile, seriousAt: 85 }).map(face)[140]['Lip.Smile.R'], 0)
  }
})

test('interrupt at entry, hold, leak or release fades only the visible accent and expires late callbacks', () => {
  for (const stop of [10, 35, 97, 129, 150]) {
    const actor = new DeepSeekPerformance()
    assert.ok(actor.rehearse(draft))
    const token = actor.token
    for (let i = 0; i < stop; i++) actor.step(1/60)
    const visible = actor.step(0)
    assert.ok(Object.keys(visible).length)
    actor.release()
    assert.deepEqual(actor.step(0), visible)
    assert.equal(actor.rehearse(draft, token), false)
    for (let i = 0; i < 180; i++) {
      const pose = actor.step(1/60)
      for (const [key, value] of Object.entries(pose)) assert.ok(Math.abs(value) <= Math.abs(visible[key]))
      if (i >= 12) assert.deepEqual(pose, {})
    }
  }
})

async function loadConversation(t) {
  const server = await createServer({ configFile: false, server: {
    middlewareMode: true, watch: null, hmr: false, ws: false,
  }, optimizeDeps: { noDiscovery: true } })
  t.after(() => server.close())
  return (await server.ssrLoadModule('/src/app/conversation.ts')).Conversation
}

test('an earlier reply cannot reset the mood during the next release', async t => {
  const Conversation = await loadConversation(t)
  const body = { performance: new DeepSeekPerformance(), gesture: { release() {} } }
  const chat = new Conversation({}, body, { status() {}, glance() {} })
  chat.audio.enable = () => {}
  t.mock.timers.enable({ apis: ['setTimeout'] })
  chat.end(chat.begin())
  t.mock.timers.tick(1000)
  const next = chat.begin()
  body.mood = 'smile'
  chat.end(next)
  t.mock.timers.tick(1700)
  assert.equal(body.mood, 'smile')
  t.mock.timers.tick(1000)
  assert.equal(body.mood, 'soft')
})

test('speech still owns opening and rounding with no fins or with acting disabled', async t => {
  const Conversation = await loadConversation(t)
  const hair = bindHair({ Head: new Object3D(), Neck: new Object3D() })
  const original = globalThis.location
  t.after(() => {
    if (original) globalThis.location = original
    else delete globalThis.location
  })
  for (const enabled of [true, false]) {
    globalThis.location = { search: enabled ? '' : '?acting=off' }
    const actor = new DeepSeekPerformance()
    const body = { performance: actor }
    const chat = new Conversation({ mate: { name: 'Mate' } }, body, { status() {}, caption() {} })
    const delivered = []
    chat.audio.play = async (_, __, onset) => {
      onset()
      delivered.push([body.speaking, actor.active])
    }
    const cue = () => ({ token: actor.token, user: '试演忍笑表情', place: 'room' })
    const read = line => chat.read(line, Promise.resolve(new Response()), new AbortController().signal, false, cue())
    await read(line)
    actor.step(.2)
    const pose = actor.step(.2)
    hair.update(1/60, pose, 0, false, false)
    const layered = layerFace({}, pose, false)
    assert.equal(layered['Lip.Pinch'] ?? 0, enabled ? 1 : 0)
    for (const speech of [{ open: 0, round: .5 }, { open: 1, round: .9 }, { open: .35, round: .2 }]) {
      const w = composeDeepSeekFace(layered, speech)
      assert.equal(w['Lip.Round'], speech.open * speech.round)
      assert.equal(w['Lip.Open'], speech.open * (1 - speech.round))
    }
    actor.release()
    actor.step(.25)
    await read({ text: '我才没笑。', mood: 'soft' })
    assert.deepEqual(delivered, [[true, enabled ? draft.id : undefined], [true, undefined]])
  }
})
