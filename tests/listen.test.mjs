import assert from 'node:assert/strict'
import test from 'node:test'
import { Utterance } from '../src/app/listen.ts'
import { Monologue } from '../src/app/monologue.ts'

// Same 20 ms packets as the worklet. Control ASR separately to force races.
const voice = new Int16Array(320).fill(3100)
const silence = new Int16Array(320)
function feed(gate, recognize, count, packet = voice) {
  let state
  for (let i = 0; i < count; i++) state = gate.accept(packet, recognize)
  return state
}

test('corrections replace a prefix, only the complete PCM has a final reading', async () => {
  const events = [],
    reads = []
  const gate = new Utterance((event) => events.push(event))
  const lines = ['我们去海边', '我们去海边吧', '不对，我不想去海边', '不对，我不想去海边，我要留在这里']
  const hear = async (pcm, signal) => {
    reads.push({ pcm: new Int16Array(pcm), signal })
    return lines[reads.length - 1]
  }
  feed(gate, hear, 110)
  await Promise.resolve()
  assert.equal(gate.takeReading(), undefined)
  assert.equal(feed(gate, hear, 27, silence).end, false)
  await Promise.resolve()
  feed(gate, hear, 63)
  await Promise.resolve()
  assert.ok(reads[1].signal.aborted)
  assert.equal(gate.takeReading(), undefined)
  assert.equal(feed(gate, hear, 40).end, false)
  feed(gate, hear, 22, silence)
  await Promise.resolve()
  assert.equal(feed(gate, hear, 15, silence).end, true)
  const reading = gate.takeReading()
  const full = gate.finish()
  assert.equal(await reading.result, lines[3])
  assert.equal(reads.length, 4)
  assert.equal(full.length, (110 + 27 + 103 + 11) * 320)
  for (const { pcm } of reads) assert.deepEqual(pcm, full.subarray(0, pcm.length))
  assert.deepEqual(reads.at(-1).pcm, full)
  assert.ok(events.every((event) => event.utteranceId === 1))
  assert.deepEqual(events.map((e) => [e.kind, e.revision, e.audioMs, e.text ?? e.reason]), [
    ['tentative', 1, 2000, lines[0]],
    ['update', 2, 2420, lines[1]],
    ['revoke', 2, 2420, 'resume'],
    ['update', 3, 3760, lines[2]],
    ['update', 4, 5020, lines[3]],
    ['revoke', 4, 5020, 'finish'],
  ])
})

test('short breaths do not keep postponing a preview', async () => {
  const events = []
  const gate = new Utterance((event) => events.push(event))
  const hear = async () => '我还想说'
  for (let i = 0; i < 2; i++) {
    feed(gate, hear, 32)
    feed(gate, hear, 13, silence)
  }
  feed(gate, hear, 10)
  await Promise.resolve()
  assert.equal(events.length, 1)
  assert.equal(events[0].audioMs, 2000)
  assert.equal(gate.takeReading(), undefined)
})

test('reset on mute, pause or cancel clears once and ignores both kinds of late ASR', async () => {
  const events = [],
    pending = []
  const gate = new Utterance((event) => events.push(event))
  const slow = (_, signal) => new Promise((resolve) => pending.push({ signal, resolve }))
  feed(gate, slow, 100)
  pending[0].resolve('先听我说')
  await Promise.resolve()
  feed(gate, slow, 340)
  assert.equal(pending.length, 2) // A slow prefix still owns the only slot.
  feed(gate, slow, 22, silence)
  assert.ok(pending[1].signal.aborted)
  gate.reset()
  gate.reset()
  assert.ok(pending[2].signal.aborted)
  assert.equal(gate.finish(), null)
  feed(gate, async () => '新的一句', 100)
  pending[2].resolve('我想')
  pending[1].resolve('一起去海边')
  await Promise.resolve()
  assert.deepEqual(events.map((e) => [e.utteranceId, e.revision, e.text ?? e.reason]), [
    [1, 1, '先听我说'],
    [1, 1, 'reset'],
    [2, 1, '新的一句'],
  ])
})

test('a slow final reading taken at the endpoint cannot publish another preview', async () => {
  const events = []
  const gate = new Utterance((event) => events.push(event))
  let release
  const hear = () => new Promise((resolve) => (release = resolve))
  feed(gate, hear, 50)
  assert.ok(feed(gate, hear, 52, silence).end)
  const reading = gate.takeReading()
  gate.finish()
  release('我还没说完')
  assert.equal(await reading.result, '我还没说完')
  assert.deepEqual(events, [])
})

test('failed previews and a throwing observer cannot cost the user their final words', async () => {
  const gate = new Utterance(() => {
    throw Error('observer')
  })
  let calls = 0
  const hear = async () => {
    calls++
    if (calls === 1) throw Error('busy')
    return '我不想去海边'
  }
  feed(gate, hear, 100)
  await Promise.resolve()
  feed(gate, hear, 22, silence)
  await Promise.resolve()
  assert.ok(feed(gate, hear, 15, silence).end)
  const reading = gate.takeReading()
  assert.equal(gate.finish().length, 111 * 320)
  assert.equal(await reading.result, '我不想去海边')
})

test('long speech has bounded optional reads and no promotion at the hard stop', async () => {
  for (const enabled of [false, true]) {
    const gate = new Utterance(enabled ? () => {} : undefined)
    const durations = []
    const hear = async (pcm) => {
      durations.push(pcm.byteLength / 32)
      return '临时'
    }
    for (let i = 0; i < 1498; i++) {
      assert.equal(gate.accept(voice, hear).end, false)
      await Promise.resolve()
    }
    assert.equal(gate.accept(voice, hear).end, true)
    assert.deepEqual(durations, enabled ? [2000, 3600, 5200, 7200, 10400, 16000] : [])
    assert.equal(gate.takeReading(), undefined)
    assert.equal(gate.finish().length, 1499 * 320)
  }
})

test('segmented listening keeps drafts and discarded audio out of subsequent previews', async () => {
  const events = [],
    sent = []
  const gate = new Utterance((event) => events.push(event))
  const draft = new Monologue({
    hear: async () => '我们去海边吧',
    preview: () => {},
    submit: (text) => sent.push(text),
  })
  feed(gate, undefined, 140)
  assert.ok(feed(gate, undefined, 37, silence).end)
  await draft.receive(gate.finish().buffer)
  assert.deepEqual([events, sent], [[], []])
  await draft.receive('其实我不想去')
  await draft.receive('我说完了')
  assert.deepEqual(sent, ['我们去海边吧\n其实我不想去'])

  feed(gate, undefined, 105, new Int16Array(320).fill(5000))
  let prefix
  const hear = async (pcm) => {
    prefix = new Int16Array(pcm)
    return '下一句'
  }
  feed(gate, hear, 100)
  await Promise.resolve()
  assert.ok(prefix.every((sample) => sample === voice[0]))
  assert.equal(events.length, 1)
})

test('cancel discards continued speech without retaining frames until the next quiet boundary', async () => {
  const events = [], reads = []
  const gate = new Utterance(event => events.push(event))
  const hear = async pcm => { reads.push(pcm.byteLength); return '去海边吧' }
  feed(gate, hear, 110)
  await Promise.resolve()
  gate.cancel()
  gate.cancel()
  for (const frame of [...Array(120).fill(voice), ...Array(37).fill(silence)])
    assert.deepEqual(gate.accept(frame, hear), { talking:false, pause:false, end:false })
  await Promise.resolve()
  assert.equal(reads.length, 1)
  assert.equal(gate.takeReading(), undefined)
  assert.equal(gate.finish(), null)
  assert.deepEqual(events.map(e => e.kind), ['tentative', 'revoke'])
  feed(gate, hear, 100)
  await Promise.resolve()
  assert.equal(reads.length,2)
  assert.equal(events.at(-1).utteranceId, 2)
})

test('empty ASR withdraws a stale prefix without closing the turn', async () => {
  const events = []
  const gate = new Utterance(e => events.push(e))
  const texts = ['我被录取了','  ','我没被录取']
  const hear = async () => texts.shift()
  for (const frames of [100,100,200]) {
    feed(gate,hear,frames)
    await Promise.resolve()
  }
  assert.deepEqual(events.map(e => e.text ?? e.reason), ['我被录取了','empty','我没被录取'])
  assert.equal(events[2].utteranceId,events[0].utteranceId)
})
