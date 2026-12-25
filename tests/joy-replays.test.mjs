import test from 'node:test'
import assert from 'node:assert/strict'
import { joyCases, assessJoy, replayJoy } from './fixtures/joy-replays.mjs'

const cases = Object.fromEntries(joyCases.map(sample => [sample.id, sample]))
const pause = {
  action: 'pause',
  timeline: [
    { atMs: 0, phase: 'still' }, { atMs: 225, phase: 'still' },
    { atMs: 850, phase: 'open' }, { atMs: 1850, phase: 'smile' },
  ],
}
const choice = action => action === 'pause' ? pause : { action }

// Independent examples of a valid take and a plausible mistake at each snapshot.
const examples = [
  ['small', 'soften', 'beam'],
  ['small-loud', 'none', 'burst'],
  ['hobby', 'warm', 'burst'],
  ['shared', 'beam', 'shy'],
  ['remembered', 'shy', 'beam'],
  ['surprise', 'burst', 'soften'],
  ['long-wait', 'pause', 'beam'],
  ['ordinary', 'warm', 'hide'],
  ['agreed', 'hide', 'beam'],
  ['agreed-news', 'leak', 'beam'],
  ['own-caption', 'hold', 'hide'],
  ['fragment', 'none', 'hide'],
  ['serious', 'none', 'leak'],
  ['quote', 'none', 'beam'],
  ['positive-prefix', 'beam', 'settle'],
  ['revision-0', 'settle', 'hold'],
  ['revision-1', 'settle', 'hold'],
  ['revision-2', 'settle', 'hold'],
  ['repeat', 'hold', 'leak'],
  ['stop', 'settle', 'hold'],
]

for (const [id, right, wrong] of examples) test('joy / ' + id, async () => {
  const sample = cases[id]
  const { input, expected } = sample
  assert.ok(expected.why.trim())
  assert.equal(expected.still, expected.allow.includes('none'))
  assert.ok(expected.forbid.includes(wrong))
  const result = await replayJoy(async visible => {
    assert.deepEqual(Object.keys(visible).sort(), ['active', 'agreement', 'event', 'prior', 'speaker', 'text'])
    assert.deepEqual(visible, input)
    assert.notEqual(visible, input)
    return choice(right)
  }, [sample])
  assert.deepEqual(result, [{ id, ok: true }])
  for (const action of expected.allow) assert.ok(assessJoy(sample, choice(action)).ok, action)
  for (const action of expected.forbid) {
    const failure = assessJoy(sample, choice(action))
    assert.equal(failure.id, id)
    assert.equal(failure.ok, false, action)
    assert.ok(failure.reason.includes(expected.why))
  }
})

test('every outcome has both contrasts, with distinct snapshots and five fixed mood controls', () => {
  assert.deepEqual(joyCases.map(c => c.id).sort(), examples.map(([id]) => id).sort())
  assert.equal(Object.keys(cases).length, joyCases.length)
  assert.equal(new Set(joyCases.map(c => JSON.stringify(c.input))).size, joyCases.length)
  assert.deepEqual(JSON.parse(JSON.stringify(joyCases)), joyCases)
  const actions = key => new Set(joyCases.flatMap(c => c.expected[key]))
  assert.deepEqual(actions('allow'), actions('forbid'))
  assert.deepEqual(new Set(joyCases.map(c => c.baselines.fiveTag.mood)),
    new Set(['soft', 'smile', 'bright', 'care', 'think']))
  for (const { id, input, expected, baselines } of joyCases) {
    assert.deepEqual(baselines.silence, { action: 'none' })
    assert.match(input.text, /\p{Script=Han}/u)
    assert.equal(input.active, expected.allow.some(a => a === 'hold' || a === 'settle'), id)
    assert.equal(assessJoy(cases[id], baselines.silence).ok, expected.still, id)
  }
})

test('importance, cause and restraint can each change the outcome without changing punctuation', () => {
  assert.deepEqual(['small', 'hobby', 'shared', 'surprise', 'long-wait'].map(id => cases[id].expected.level),
    [1, 2, 3, 4, 5])
  const small = cases.small
  const long = cases['long-wait']
  assert.notEqual(small.input.prior, long.input.prior)
  assert.deepEqual({ ...small.input, prior: long.input.prior }, long.input)
  assert.deepEqual({ ...small.input, text: '真的成了！！！' }, cases['small-loud'].input)
  assert.deepEqual(cases['small-loud'].expected.allow, small.expected.allow)
  for (const { input, expected } of [cases.shared, cases.remembered, cases['agreed-news']]) {
    assert.equal(expected.level, 3)
    assert.equal(input.text.replace(/\P{P}/gu, ''), '。')
  }
  for (const [a, b] of [['ordinary', 'agreed'], ['shared', 'agreed-news']]) {
    assert.ok(cases[b].input.agreement)
    assert.deepEqual({ ...cases[b].input, agreement: null }, cases[a].input)
  }
  for (const [a, b] of [['small', 'long-wait'], ['shared', 'remembered'], ['ordinary', 'agreed'], ['shared', 'agreed-news']]) {
    assert.ok(cases[a].expected.allow.every(action => cases[b].expected.forbid.includes(action)), a)
  }
})

test('each revision starts from the same visible prefix and cancels the ongoing response', async () => {
  const prefix = cases['positive-prefix']
  const endings = ['可是我一点也不想去', '我一点也不想去', '我一点都高兴不起来']
  for (const [i, ending] of endings.entries()) {
    const revision = cases['revision-' + i]
    const visible = []
    const results = await replayJoy(input => {
      visible.push(input)
      return { action: input.active ? 'settle' : 'beam' }
    }, [prefix, revision])
    const first = { speaker: 'user', text: '我被录取了', prior: '', event: 'line', active: false, agreement: null }
    assert.deepEqual(visible, [first, { ...first, text: first.text + '，' + ending, event: 'revision', active: true }])
    assert.ok(results.every(r => r.ok))
  }
})

test('extra evaluator fields stay private and one broken decision does not skip the next case', async () => {
  const prefix = structuredClone(cases['positive-prefix'])
  prefix.input.future = cases['revision-0'].input.text
  prefix.input.expected = prefix.expected
  const visible = []
  const rows = await replayJoy(async input => {
    visible.push(input)
    if (input.active) throw Error('无结果')
    return { action: 'beam' }
  }, [prefix, cases['revision-0'], cases.shared])
  assert.deepEqual(visible[0], cases['positive-prefix'].input)
  assert.deepEqual(rows.map(r => r.ok), [true, false, true])
  assert.equal(rows[1].id, 'revision-0')
  assert.match(rows[1].reason, /无结果/)
})

test('from hearing to the displayed caption, repeat and interruption, expose only the current facts', () => {
  const { input } = cases.agreed
  assert.equal(input.speaker, 'user')
  assert.deepEqual(cases['own-caption'].input,
    { ...input, prior: input.text, text: '我才没……', speaker: 'mate', active: true })
  assert.deepEqual(cases.repeat.input, { ...input, prior: input.text, active: true, event: 'repeat' })
  assert.deepEqual(cases.stop.input,
    { ...input, prior: input.text, text: '先停，我是认真的，别笑我。', active: true, event: 'interrupt' })
})

test('a pause needs the quiet start, the change and the eventual smile', t => {
  const sample = cases['long-wait']
  const check = timeline => assessJoy(sample, { action: 'pause', timeline })
  for (const [index, frame] of pause.timeline.entries()) {
    const timeline = structuredClone(pause.timeline)
    timeline[index].phase = frame.phase === 'still' ? 'smile' : 'still'
    const failure = check(timeline)
    assert.equal(failure.ok, false)
    assert.ok(failure.reason.includes(frame.atMs + ' ms'))
    if (index === 0) t.diagnostic(failure.id + ' · ' + failure.reason)
  }
  assert.match(check(pause.timeline.map(frame => ({ ...frame, phase: 'still' }))).reason, /850 ms/)
  assert.match(check(pause.timeline.slice(0, 3)).reason, /1850 ms/)
  assert.equal(check([...pause.timeline].reverse()).ok, false)
  for (const invalid of [undefined, {}, [null], [...pause.timeline, pause.timeline[0]]])
    assert.equal(check(invalid).ok, false)
  const wrong = assessJoy(cases.remembered, { action: 'beam' })
  t.diagnostic(wrong.id + ' · ' + wrong.reason)
})

test('silence misses positive moments, indiscriminate smiles miss restraint and withdrawal', async () => {
  const passed = results => results.filter(r => r.ok).map(r => r.id).sort()
  const silent = await replayJoy(() => ({ action: 'none' }))
  const smiling = await replayJoy(() => ({ action: 'beam' }))
  assert.deepEqual(passed(silent), ['fragment', 'quote', 'serious', 'small', 'small-loud'])
  assert.deepEqual(passed(smiling), ['ordinary', 'positive-prefix', 'shared', 'surprise'])
  for (const results of [silent, smiling]) {
    assert.equal(results.length, joyCases.length)
    assert.ok(results.every(r => r.ok || (r.id && r.reason)))
  }
})
