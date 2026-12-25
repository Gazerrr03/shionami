import assert from 'node:assert/strict'
import test from 'node:test'
import { Acting } from '../src/app/acting.ts'
import { ListeningReaction } from '../src/app/listening-reaction.ts'
import { DeepSeekPerformance, layerFace } from '../src/game/deepseek-performance.ts'
import { composeDeepSeekFace } from '../src/game/deepseek-face.ts'
import { PerformanceHistory } from '../src/game/performance-observation.ts'
import catalog from '../src/game/expressions.json' with { type: 'json' }

// A fixed one-second take: brow first, then corners. Use the same title
// and prompts on both paths without changing the published repertoire.
const draft = catalog.skills.find(s => s.id === 'stifled-laugh')
const score = { ...draft, status: 'live', strength: [1, 1], duration: [1, 1],
  beats: [[.2, { brow: .6 }], [.45, { smile: .8 }]], release: .14 }
const listening = { ...score, speaker: 'listener' }
const [user, text] = score.example
const input = { speaker: 'mate', text, history: [{ speaker: 'user', text: user }] }
const event = { kind: 'tentative', utteranceId: 1, revision: 1, audioMs: 2000, text: user }
const empty = { smile: 'unknown', attempts: [] }
const flush = () => new Promise(resolve => setImmediate(resolve))

function playback(source) {
  let time = 0
  const now = () => time
  const actor = new DeepSeekPerformance()
  const history = new PerformanceHistory('a', now)
  const acting = new Acting(actor, () => [score], undefined, now)
  const listener = new ListeningReaction(actor, [listening], history)
  const start = async () => {
    if (source === 'listener') return listener.update(event)
    acting.present(input, source, actor.token, history)
    await flush()
    return acting.trace.at(-1).result
  }
  const stop = () => source === 'listener'
    ? listener.update({ ...event, kind: 'revoke', reason: 'finish' }) : acting.cancel()
  const step = (ms, reduced) => {
    time += ms
    return actor.step(ms / 1000, reduced)
  }
  return { actor, history, listener, start, stop, step, read: () => history.read('a') }
}

for (const source of ['listener', 'audio', 'caption']) {
  test(source + ': a proposal, a refused request and an expired token have no smile evidence', async () => {
    const { history, read, actor, start, step } = playback(source)
    assert.deepEqual(read(), empty)
    const pending = history.propose(source, score)
    assert.equal(read().attempts[0].state, 'proposed')
    assert.equal(read().smile, 'unknown')
    const token = actor.token
    actor.reset()
    assert.equal(actor.play({ skill: score }, token, 'fresh', pending), 'expired')
    assert.equal(actor.rehearse(draft), true)
    assert.equal(await start(), 'occupied')
    assert.ok(step(250).smile > 0) // Unrelated preview cannot substantiate this request.
    actor.reset()
    assert.deepEqual(read().attempts.map(a => a.state), ['expired', 'rejected'])
    assert.equal(read().smile, 'unknown')
    assert.ok(read().attempts.every(a => a.firstChangeAtMs === undefined && a.smileAtMs === undefined))
  })

  test(source + ': the same intention can stop before the first frame, after a brow lift or after a smile', async () => {
    for (const stopAt of [0, 200, 450]) {
      const { actor, start, stop, step, read } = playback(source)
      assert.equal(await start(), 'started')
      const accepted = read()
      assert.equal(accepted.attempts[0].state, 'started')
      assert.equal(accepted.smile, 'unknown')
      if (stopAt >= 200) assert.deepEqual(step(200), { brow: .6 })
      if (stopAt >= 450) assert.deepEqual(step(250), { smile: .8 })
      stop()
      stop()
      assert.equal(read().attempts[0].state, 'releasing')
      if (stopAt === 450) assert.ok(step(40).smile > 0)
      assert.deepEqual(step(150), {})
      assert.equal(actor.busy, false)
      const result = read()
      assert.equal(result.attempts.length, 1)
      const [attempt] = result.attempts
      assert.equal(attempt.source, source)
      assert.equal(attempt.state, 'cancelled')
      assert.equal(attempt.firstChangeAtMs, stopAt ? 200 : undefined)
      assert.equal(attempt.smileAtMs, stopAt === 450 ? 450 : undefined)
      assert.equal(attempt.endedAtMs, stopAt + (stopAt === 450 ? 190 : 150))
      assert.equal(result.smile, stopAt === 450 ? 'corners-raised' : 'unknown')
      assert.equal(accepted.attempts[0].state, 'started')
      actor.reset()
      assert.deepEqual(read(), result)
    }
  })

  test(source + ': natural completion preserves the first output without double counting later frames', async () => {
    const { actor, start, step, read, stop } = playback(source)
    await start()
    assert.deepEqual(step(0), {})
    assert.ok(step(1).brow > 0)
    assert.equal(read().attempts[0].firstChangeAtMs, undefined)
    step(199)
    step(250)
    assert.ok(step(250).smile > 0)
    assert.deepEqual(step(300), {})
    stop()
    actor.reset()
    assert.deepEqual(read(), { smile: 'corners-raised', attempts: [{
      attemptId: 1, source, smile: 'corners-raised', skillId: score.id, version: score.version, state: 'completed',
      proposedAtMs: 0, firstChangeAtMs: 200, smileAtMs: 450, endedAtMs: 1000,
    }] })
  })
}

test('the base smile survives cancellation and cannot supply a missing performance frame', async () => {
  const { start, step, stop, read } = playback('caption')
  const base = { 'Lip.Smile.L': .22, 'Lip.Smile.R': .22 }
  const face = ms => composeDeepSeekFace(layerFace(base, step(ms), true))
  await start()
  assert.equal(face(200)['Lip.Smile.L'], .22)
  assert.equal(read().smile, 'unknown')
  const raised = face(250)
  assert.ok(raised['Lip.Smile.L'] > .22 && raised['Lip.Smile.R'] > .22)
  assert.equal(read().smile, 'corners-raised')
  stop()
  assert.equal(face(150)['Lip.Smile.L'], .22)
  assert.equal(read().attempts[0].state, 'cancelled')
})

test('unbound playback and private cues do not supply evidence for a resident', () => {
  const history = new PerformanceHistory()
  const actor = new DeepSeekPerformance()
  const listener = new ListeningReaction(actor, [listening], history)
  assert.equal(listener.update(event), 'started')
  actor.step(.2)
  assert.equal(actor.step(.25).smile, .8)
  assert.deepEqual(history.read(undefined), empty)
  assert.deepEqual(history.read('a'), empty)
  actor.reset()
  assert.ok(actor.express('warmth', 1))
  assert.ok(actor.step(.25).smile > 0)
  assert.deepEqual(history.read('a'), empty)
})

test('two attempts at the same score keep separate conclusions within the recall window', () => {
  const { actor, listener, step, read } = playback('listener')
  listener.update(event)
  step(200)
  step(250)
  actor.reset()
  listener.update({ ...event, utteranceId: 2 })
  actor.reset()
  const { smile, attempts } = read()
  assert.equal(smile, 'corners-raised')
  assert.deepEqual(attempts.map(a => [a.attemptId, a.skillId, a.state, a.smile]), [
    [1, score.id, 'cancelled', 'corners-raised'],
    [2, score.id, 'cancelled', 'unknown'],
  ])
})

test('a revised prefix cannot inherit the smile still fading from the previous reaction', () => {
  const { actor, history, step, read } = playback('listener')
  const concern = { ...catalog.skills.find(s => s.id === 'concern'), status: 'live' }
  const listener = new ListeningReaction(actor, [listening, concern], history)
  assert.equal(listener.update(event), 'started')
  assert.equal(listener.update(event), 'stale')
  step(200)
  assert.equal(step(250).smile, .8)
  const revision = { ...event, kind: 'update', revision: 2, text: '更正一下，我没被录取了' }
  assert.equal(listener.update(revision), 'started')
  assert.ok(step(50).smile > 0)
  assert.deepEqual(read().attempts.map(a => a.state), ['releasing', 'started'])
  listener.update({ ...revision, kind: 'revoke', reason: 'reset' })
  assert.deepEqual(step(150), {})
  const [first, next] = read().attempts
  assert.equal(first.smileAtMs, 450)
  assert.equal(first.endedAtMs, 650)
  assert.equal(next.endedAtMs, 500)
  assert.equal(next.firstChangeAtMs, undefined)
  assert.equal(next.smileAtMs, undefined)
  assert.equal(actor.busy, false)
})

test('a late or withdrawn speaking decision cannot emit a pose', async () => {
  for (const state of ['expired', 'rejected']) {
    let time = 0, pool = [score]
    const actor = new DeepSeekPerformance()
    const history = new PerformanceHistory('a', () => time)
    const pending = Promise.withResolvers()
    const acting = new Acting(actor, () => pool, () => pending.promise, () => time)
    acting.present(input, 'audio', actor.token, history)
    await flush()
    assert.deepEqual(history.read('a'), empty)
    if (state === 'expired') time = 241
    else pool = []
    pending.resolve({ action: 'play', skill: score })
    await flush()
    assert.deepEqual(actor.step(.25), {})
    const result = history.read('a')
    assert.equal(result.attempts[0].state, state)
    assert.equal(result.smile, 'unknown')
  }
})

test('only sampled corner lift counts, including on an unrelated title, never inferred from the name', () => {
  for (const [id, beats, expected] of [
    [score.id, [[.2, { brow: .7 }]], 'unknown'],
    [score.id, [[.2, { smile: .001 }]], 'unknown'],
    ['checking', [[.2, { smile: .45 }]], 'corners-raised'],
  ]) {
    const { history, actor, read, step } = playback('audio')
    const skill = { ...score, id, intent: id === score.id ? '忍笑' : '确认一下', beats }
    actor.play({ skill }, actor.token, 'fresh', history.propose('audio', skill))
    assert.deepEqual(step(200), beats[0][1])
    assert.deepEqual(step(20, true), {})
    assert.equal(read().smile, expected)
    assert.equal(read().attempts[0].state, 'cancelled')
  }
})

test('recall expires by elapsed time even with a frozen player, and by number of attempts', () => {
  let time = 0
  const actor = new DeepSeekPerformance()
  const history = new PerformanceHistory('a', () => time)
  const listener = new ListeningReaction(actor, [listening], history)
  listener.update(event)
  actor.step(.2)
  actor.step(.25)
  actor.reset()
  assert.deepEqual(history.read('b'), empty)
  assert.deepEqual(history.read(undefined), empty)
  const prior = history.read('a')
  prior.attempts[0].skillId = 'faked'
  prior.attempts[0].smileAtMs = undefined
  time = 29_999
  assert.equal(history.read('a').smile, 'corners-raised')
  assert.equal(history.read('a').attempts[0].skillId, score.id)
  time++
  assert.deepEqual(history.read('a'), empty)
  listener.update({ ...event, utteranceId: 2 })
  actor.step(.2)
  actor.step(.25)
  actor.release()
  for (let i = 1; i <= 12; i++) {
    time++
    history.propose('audio', score).end('rejected')
  }
  actor.step(.2)
  assert.equal(history.read('a').attempts.length, 12)
  assert.equal(history.read('a').smile, 'unknown')
  history.close()
  history.propose('listener', listening)
  assert.deepEqual(history.read('a'), empty)
})

async function loadConversation(t) {
  const { createServer } = await import('vite')
  const server = await createServer({ configFile: false, server: {
    middlewareMode: true, watch: null, hmr: false, ws: false,
  }, optimizeDeps: { noDiscovery: true } })
  t.after(() => server.close())
  return (await server.ssrLoadModule('/src/app/conversation.ts')).Conversation
}

test('leaving private mode does not carry the current utterance into ordinary recall', async t => {
  const Conversation = await loadConversation(t)
  const actor = new DeepSeekPerformance()
  const body = { performance: actor, motion: { adult: true, stop() {} }, gesture: { release() {}, reset() {} } }
  const chat = new Conversation({ selection: { residentId: 'a' } }, body, {
    status() {}, glance() {}, caption() {}, toast() {},
  }, () => [listening])
  chat.live = true
  const feed = async volume => {
    for (let i = 0; i < 106; i++) chat.gate.accept(new Int16Array(320).fill(volume), async () => user)
    await flush()
  }
  await feed(3800)
  actor.step(.2)
  assert.equal(actor.step(.25).smile, .8)
  assert.deepEqual(chat.recentPerformances(), empty)
  chat.setAdult(false)
  await feed(3800)
  assert.equal(actor.busy, false)
  assert.deepEqual(chat.recentPerformances(), empty)
  await feed(0)
  await feed(3800)
  actor.step(.2)
  actor.step(.25)
  assert.equal(chat.recentPerformances().smile, 'corners-raised')
})

test('Conversation shares player facts across turns but discards them and pending work at session boundaries', async t => {
  const Conversation = await loadConversation(t)
  const actor = new DeepSeekPerformance()
  const info = { selection: { residentId: 'a' }, mate: { name: 'mate' }, version: 1, cleared: 0 }
  const chat = new Conversation(info, { performance: actor, gesture: { release() {} } }, {
    status() {}, glance() {}, caption() {}, change() {}, cleared() {},
  }, () => [score, listening])
  const speak = () => chat.read({ text, mood: 'soft' }, Promise.resolve(new Response()),
    new AbortController().signal, false, { token: actor.token, user, place: 'room' })
  chat.audio.play = async (_, __, onset) => {
    onset()
    onset()
    await flush()
  }
  await speak()
  assert.equal(chat.recentPerformances().attempts.length, 1)
  actor.step(.2)
  actor.step(.25)
  chat.interrupt()
  actor.step(.2)
  // A partial state update (e.g. rename) does not change the resident.
  chat.apply({ version: 2, mate: { name: 'new name' } })
  assert.equal(chat.recentPerformances().smile, 'corners-raised')
  assert.equal(chat.recentPerformances().attempts[0].state, 'cancelled')
  chat.live = true
  for (let i = 0; i < 106; i++) chat.gate.accept(new Int16Array(320).fill(3800), async () => user)
  await flush()
  actor.step(.2)
  actor.step(.25)
  const before = chat.recentPerformances()
  assert.deepEqual(before.attempts.map(a => a.source), ['audio', 'listener'])
  assert.ok(before.attempts.every(a => a.smileAtMs !== undefined))
  assert.doesNotMatch(JSON.stringify(before), /海鸥|没笑|忍笑|音频|text|history|pcm|audioMs|winner|visible/)
  const previous = chat.listener
  const heard = previous.handoff(chat.gate.currentId)
  assert.ok(heard(user, '我没笑'))
  const pending = Promise.withResolvers()
  const transcript = Promise.withResolvers()
  chat.gate.reset()
  for (let i = 0; i < 106; i++) chat.gate.accept(new Int16Array(320).fill(3800), () => transcript.promise)
  const decide = chat.acting.decide
  chat.acting.decide = () => pending.promise
  await speak()
  chat.apply({ selection: { residentId: 'b' }, version: 3 })
  assert.deepEqual(chat.recentPerformances(), empty)
  assert.equal(actor.busy, false)
  assert.ok(!heard(user, '我没笑'))
  assert.equal(previous.update({ ...event, utteranceId: 200 }), 'stale')
  chat.live = true
  transcript.resolve(user)
  pending.resolve({ action: 'play', skill: score })
  await flush()
  assert.deepEqual(chat.acting.trace, [])
  assert.deepEqual(actor.step(.25), {})
  assert.deepEqual(chat.recentPerformances(), empty)
  chat.acting.decide = decide
  await speak()
  assert.equal(chat.recentPerformances().attempts[0].state, 'started')
  chat.apply({ version: 4, cleared: 4 })
  assert.deepEqual(chat.recentPerformances(), empty)
  assert.equal(chat.listener.update(event), 'started')
  const oldListener = chat.listener
  actor.step(.2)
  actor.step(.25)
  assert.equal(chat.recentPerformances().smile, 'corners-raised')
  const delayed = Promise.withResolvers()
  chat.acting.decide = () => delayed.promise
  await speak()
  chat.endSession()
  assert.deepEqual(chat.recentPerformances(), empty)
  chat.apply({ version: 5, cleared: 5 })
  assert.equal(chat.listener.update(event), 'stale')
  chat.startSession()
  delayed.resolve({ action: 'play', skill: score })
  await flush()
  assert.deepEqual(chat.acting.trace, [])
  assert.equal(oldListener.update({ ...event, utteranceId: 2 }), 'stale')
  assert.deepEqual(actor.step(.25), {})
  assert.deepEqual(chat.recentPerformances(), empty)
  assert.equal(chat.listener.update(event), 'started')
  chat.apply({ selection: { residentId: 'a' }, version: 6 })
  assert.deepEqual(chat.recentPerformances(), empty)
})
