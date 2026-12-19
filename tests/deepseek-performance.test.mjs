import test from 'node:test'
import assert from 'node:assert/strict'
import draft from '../studio/quest3/deepseek/expressions/remembered.json' with { type: 'json' }
import { DeepSeekPerformance, layerFace } from '../src/game/deepseek-performance.ts'
import { composeDeepSeekFace } from '../src/game/deepseek-face.ts'
const take = { skill: { ...draft, status: 'live' }, duration: 1.2, strength: .7 }

test('an interrupted accent settles at any phase and never restarts on a late callback', () => {
  for (const n of [2, 21, 49]) {
    const actor = new DeepSeekPerformance()
    const token = actor.token
    assert.equal(actor.play({ ...take, skill: draft }, token), 'unpublished')
    assert.equal(actor.play(take, token), 'started')
    assert.equal(actor.play(take, token), 'occupied')
    let active
    for (let j=0;j<n;j++) active = actor.step(.02)
    assert.ok(active.curl > 0)
    actor.release()
    assert.deepEqual(actor.step(0), active)
    assert.ok(actor.step(.08).curl < active.curl)
    actor.release()
    assert.deepEqual(actor.step(.11), {})
    assert.equal(actor.play(take, token), 'expired')
    assert.equal(actor.play(take, actor.token), 'started')
    assert.deepEqual(actor.step(1/60, true), {})
    assert.equal(actor.busy, false)
  }
})

test('a busy gaze, blink and speech keep priority without changing the base or requiring hair', () => {
  const base = Object.freeze({ 'Blink.L': 1, LookSide: -.5, 'Iris.Soft': .55 })
  const overlay = { eyes: .8, smile: .7, avert: .7, down: .5, fins: 1 }
  const f = composeDeepSeekFace(layerFace(base, overlay, false), { open: 1, round: 1 })
  assert.equal(f.LookSide, -.5)
  assert.equal(f.LookDown, 0)
  assert.equal(f['Lid.Wide.L'], 0)
  assert.equal(f['Iris.Soft'], .55)
  assert.equal(f['Lip.Round'], 1)
  assert.equal(f['Lip.Smile.L'], .7)
  assert.equal(layerFace(base, overlay, true).LookDown, .5)
  assert.deepEqual(composeDeepSeekFace(layerFace(base, {}, true)), composeDeepSeekFace(base))
})

test('a conversation cancel and a voice interruption invalidate the actual playback token', async () => {
  const { createServer } = await import('vite')
  const server = await createServer({ configFile: false, appType: 'custom',
    server: { middlewareMode: true, watch: null, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true } })
  try {
    const { Conversation } = await server.ssrLoadModule('/src/app/conversation.ts')
    for (const interrupt of [false, true]) {
      const actor = new DeepSeekPerformance()
      const token = actor.token
      const chat = new Conversation({}, { performance: actor, gesture: { release() {} } },
        { glance() {}, status() {} })
      actor.play(take, token)
      actor.step(.2)
      chat.cancel(interrupt)
      assert.equal(actor.play(take, token), 'expired')
      assert.deepEqual(actor.step(.2), {})
    }
  } finally {
    await server.close()
  }
})
