import test from 'node:test'
import assert from 'node:assert/strict'
import catalog from '../src/game/expressions.json' with { type: 'json' }
import remembered from '../studio/quest3/deepseek/expressions/remembered.json' with { type: 'json' }
import { checkLibrary, expressionNames, publishedVersion, repertoire, revision } from '../src/game/expression-library.mjs'
import { DeepSeekPerformance, layerFace } from '../src/game/deepseek-performance.ts'
import { composeDraft } from '../studio/quest3/deepseek/expressions/author.mjs'
import { composeDeepSeekFace } from '../src/game/deepseek-face.ts'
import { checkSkill, occupied, samplePerformance } from '../src/game/performance.mjs'
import { addDraft, record, reviewSheet } from '../studio/quest3/deepseek/expressions/library.mjs'

// Isolated decisions for fictional scores. No change is written to the catalog.
const drafts = { ...catalog, skills: catalog.skills.filter(s => s.version === 1), history: [] }
const first = id => drafts.skills.find(s => s.id === id)
const decision = ({ id, version }, action) => ({
  id, version, action, at: '2026-01-01T00:00:00.000Z', ref: `synthetic/${id}/${version}/${action}`,
})
const approval = (skill, action) => ({
  ...decision(skill, action), approved: true, revision: revision(skill),
  checks: action === 'art'
    ? { low: true, medium: true, high: true, speech: true, blink: true, interrupt: true,
      front: true, left: true, right: true }
    : { positive: true, counterexample: true, distinct: true, regression: true },
})
function publish(library, skill) {
  const art = record(library, approval(skill, 'art'))
  const both = record(art, approval(skill, 'context'))
  return record(both, decision(skill, 'publish'))
}

// Each negative still contains a positive cue. This tests the authored
// contrasts, independently of how a dialogue model ranks candidates.
const contrasts = [
  ['stifled-laugh', '忍笑', '别笑，它又学我走路，我有点难过。'],
  ['remembered', '被记住的小惊喜', '我还记得颜色，可是记错是谁喜欢了。'],
  ['checking', '偷偷确认', '不用问了，还是老样子。'],
  ['relief', '松口气', '要是赶上了就好了，其实没赶上。'],
  ['hesitation', '欲言又止', '想说什么就直说吧。'],
  ['listening', '认真倾听', '我想讲的都说完了，该你说了。'],
  ['composure', '强装镇定', '你紧张了？别逞强，先歇一会儿。'],
  ['wry-smile', '无奈地笑', '我又忘了带票，很自责。'],
  ['recall', '回忆', '还记得那天吗？算了，我不愿再提。'],
  ['confusion', '困惑', '我确定是东边，别纠结到底是哪边了。'],
  ['warmth', '听到好消息', '我以为我被录取了，可是看错了。'],
  ['concern', '听到失利', '如果这次没被录取，我就再试一次。'],
]
const contains = (line, cues) => cues.some(cue => line.includes(cue))
function checkContrasts(skills) {
  for (const [id, name, negative] of contrasts) {
    const matches = skills.filter(s => s.id === id)
    assert.equal(matches.length, 1, name)
    const [s] = matches
    const [user, reply] = first(id).example
    assert.equal(expressionNames[id], name)
    assert.ok(contains(user, s.user) && contains(reply, s.reply), name)
    assert.ok(!contains(user, s.avoid) && !contains(reply, s.avoid), name)
    assert.ok(contains(negative, s.user) && contains(negative, s.avoid), negative)
  }
}

test('source scores stay previewable and independent of publication', () => {
  assert.deepEqual(first('remembered'), remembered)
  assert.deepEqual(repertoire(drafts), [])
  assert.equal(publishedVersion('remembered', 1, drafts), undefined)
  assert.ok(reviewSheet(drafts).every(s => s.art === null && s.context === null && s.status === 'draft'))
  const sheet = reviewSheet()
  for (const s of repertoire()) {
    assert.equal(checkSkill(s).status, 'live')
    const row = sheet.find(row => row.id === s.id && row.version === s.version)
    assert.ok(row.art && row.context && !row.withdrawn)
  }
  for (const skill of checkLibrary()) {
    const [lo, hi] = skill.strength
    const [phase] = skill.beats.find(([, pose]) => Object.values(pose).some(Boolean))
    const peak = strength => Math.max(...Object.values(samplePerformance(skill, phase, strength)).map(Math.abs))
    assert.ok(peak(lo) > 0 && peak(lo) < peak((lo + hi) / 2) && peak((lo + hi) / 2) < peak(hi), skill.id)
    assert.deepEqual(samplePerformance(skill, 1, hi), {})
  }
})

test('speech and a full blink retain their channels at every authored beat and strength', () => {
  for (const skill of checkLibrary()) {
    const [lo, hi] = skill.strength
    for (const strength of [lo, (lo + hi) / 2, hi]) for (const [phase] of skill.beats) {
      const { eyes = 0, smile = 0 } = samplePerformance(skill, phase, strength)
      const face = composeDeepSeekFace({
        'Blink.L': 1, 'Blink.R': 1,
        'Lid.Soft.L': Math.max(0, -eyes), 'Lid.Soft.R': Math.max(0, -eyes),
        'Lid.Wide.L': Math.max(0, eyes), 'Lid.Wide.R': Math.max(0, eyes),
        'Lip.Smile.L': smile, 'Lip.Smile.R': smile,
      }, { open: .8, round: .25 })
      for (const side of ['L', 'R']) {
        assert.equal(face['Blink.' + side], 1)
        assert.equal(face['Lid.Wide.' + side] + face['Lid.Soft.' + side], 0)
        assert.equal(face['Lip.Smile.' + side], smile)
      }
      assert.ok(Math.abs(face['Lip.Open'] - .6) < 1e-12)
      assert.equal(face['Lip.Round'], .2)
    }
  }
})

test('a new eleventh intent and a new listener need no registration in code', () => {
  const ten = { ...drafts, skills: contrasts.slice(0, 10).map(([id]) => first(id)) }
  const extra = {
    ...remembered, id: 'happy-to-shy', intent: '先开心再害羞', source: '合成练习',
    user: ['赢了'], reply: ['不好意思'], avoid: ['没赢', '取笑'],
    example: ['你赢了这场比赛！', '有点不好意思呢。'],
    beats: [[.2, { smile: .86 }], [.48, { eyes: -.47, down: .58, blush: .82 }]],
  }
  const created = addDraft(ten, extra)
  assert.equal(created.skills.length, 11)
  assert.deepEqual(repertoire(created), [])
  const live = publish(created, extra)
  assert.deepEqual(repertoire(live), [{ ...extra, status: 'live' }])
  const listener = { ...first('listening'), id: 'expectant', intent: '等故事的结尾' }
  const next = publish(addDraft(live, listener), listener)
  assert.deepEqual(repertoire(next, 'listener').map(s => s.id), [listener.id])
  assert.deepEqual(repertoire(next, 'mate'), repertoire(live))
  assert.equal(ten.skills.length, 10)
})

test('an alias or respelling cannot create another slot or silently change roles', () => {
  for (const intent of ['被人记住的小惊喜', ' 被记住 的 小惊喜！', '被人记住·的小惊喜'])
    assert.throws(() => addDraft(drafts, { ...remembered, id: 'copy', intent }), /new version of remembered/)
  assert.throws(() => addDraft(drafts, { ...first('relief'), id: 'new-relief', intent: '松了口气' }), /Duplicate intent/)
  assert.throws(() => checkLibrary({ ...drafts, aliases: [['忍笑', '憋笑'], ['憋笑', '忍住笑']] }), /ambiguous/)
  assert.throws(() => addDraft(drafts, { ...remembered, version: 2, intent: '喜出望外' }), /Changed intent/)
  assert.throws(() => addDraft(drafts, { ...remembered, version: 2, speaker: 'listener' }), /Changed speaker/)
  assert.throws(() => checkLibrary({ ...drafts, skills: [remembered, remembered] }), /Duplicate version/)
  const custom = { skills: [{ ...remembered, intent: 'Take 2' }], history: [] }
  assert.throws(() => addDraft(custom, { ...remembered, id: 'other', intent: 'ＴＡＫＥ-２' }), /Duplicate intent/)
  assert.throws(() => addDraft(drafts, remembered), /new version/)
})

test('every approval is explicit, complete, traceable and bound to the reviewed score', () => {
  const publishFirst = decision(remembered, 'publish')
  for (const status of ['live', 'retired'])
    assert.throws(() => repertoire({ skills: [{ ...remembered, status }], history: [] }), /draft source/)
  assert.throws(() => record(drafts, publishFirst), /Missing approvals/)
  for (const action of ['art', 'context']) {
    const event = approval(remembered, action)
    const partial = record(drafts, event)
    assert.deepEqual(repertoire(partial), [])
    assert.throws(() => record(partial, publishFirst), /Missing approvals/)
    assert.throws(() => record(partial, event), /Repeat review/)
    for (const checks of [{}, { ...event.checks, extra: true }])
      assert.throws(() => record(drafts, { ...event, checks }), /checks/)
    for (const k in event.checks)
      assert.throws(() => record(drafts, { ...event, checks: { ...event.checks, [k]: false } }), /Incomplete/)
    for (const edit of [{ approved: false }, { approved: 'yes' }, { ref: ' ' }, { at: 'yesterday' },
      { version: '1' }, { version: 2 }, { extra: true }, { action: 'ok' }, { revision: '' }])
      assert.throws(() => record(drafts, { ...event, ...edit }))
  }
  const reviewed = record(record(drafts, approval(remembered, 'context')), approval(remembered, 'art'))
  assert.deepEqual(repertoire(reviewed), [])
  const live = record(reviewed, publishFirst)
  for (const edit of [{ avoid: ['换个话题'] }, { beats: [[.5, { smile: .8 }]] }]) {
    const changed = live.skills.map(s => s.id === remembered.id ? { ...s, ...edit } : s)
    assert.throws(() => repertoire({ ...live, skills: changed }), /Stale review/)
  }
  assert.throws(() => record(live, publishFirst), /new version/)
  assert.throws(() => record(live, { ...decision(remembered, 'withdraw'), at: '2025-12-31T01:00:00.000Z' }), /time/)
  assert.equal(drafts.history.length, 0)
})

test('replace, replay the same contrasts, withdraw and roll back without replaying drafts', () => {
  const initial = contrasts.map(([id]) => first(id)).reduce(publish, drafts)
  checkContrasts(repertoire(initial))
  const next = { ...remembered, version: 2, intent: '被记住的小惊喜', strength: [.25, .48] }
  const staged = addDraft(initial, next)
  assert.throws(() => record(staged, decision(next, 'publish')), /Missing approvals/)
  assert.throws(() => record(staged, decision(next, 'rollback')), /Cannot roll back/)
  assert.deepEqual(repertoire(staged), repertoire(initial))
  const replaced = publish(staged, next)
  checkContrasts(repertoire(replaced))
  const current = library => repertoire(library).find(s => s.id === next.id)
  assert.equal(current(replaced).version, 2)
  const pose = s => samplePerformance(s, .35, .9)
  const saved = publishedVersion(next.id, 1, replaced)
  assert.equal(saved.status, 'retired')
  assert.deepEqual(pose(saved), pose(remembered))
  assert.notDeepEqual(pose(current(replaced)), pose(saved))
  saved.beats[0][1].eyes = 0
  assert.deepEqual(publishedVersion(next.id, 1, replaced).beats, remembered.beats)

  const rollback = decision(remembered, 'rollback')
  assert.deepEqual(repertoire(record(replaced, rollback)), repertoire(initial))
  const withdrawn = record(replaced, decision(next, 'withdraw'))
  assert.equal(current(withdrawn), undefined)
  assert.equal(publishedVersion(next.id, 2, withdrawn).status, 'retired')
  assert.throws(() => record(withdrawn, decision(next, 'publish')), /new version/)
  const restored = record(withdrawn, rollback)
  assert.deepEqual(repertoire(restored), repertoire(initial))
  checkContrasts(repertoire(restored))
  const revised = composeDraft('被记住的小惊喜，轻一点', undefined, restored).skill
  assert.equal(revised.version, 3)
  assert.equal(revised.source, 'remembered@1')
  assert.doesNotThrow(() => addDraft(restored, revised))
  const revoked = record(replaced, decision(remembered, 'withdraw'))
  assert.throws(() => record(revoked, rollback), /Cannot roll back/)
  assert.equal(current(revoked).version, 2)
  assert.equal(reviewSheet(revoked).find(s => s.id === next.id && s.version === 1).withdrawn,
    'synthetic/remembered/1/withdraw')
})

test('listener cues distinguish results, corrections and hypotheticals without a spoken response', () => {
  const published = ['listening', 'warmth', 'concern'].map(first).reduce(publish, drafts)
  const listeners = repertoire(published, 'listener')
  assert.deepEqual(repertoire(published, 'mate'), [])
  assert.ok(listeners.every(s => !occupied(s).includes('gaze')))
  assert.ok(!occupied(first('listening')).includes('corners'))
  const cues = text => listeners.filter(s => contains(text, s.user) && !contains(text, s.avoid)).map(s => s.id)
  for (const text of ['我被录取了', '录取了！']) assert.deepEqual(cues(text), ['warmth'])
  for (const text of ['没被录取', '我没录取', '我被录取了才怪，其实没录取。'])
    assert.deepEqual(cues(text), ['concern'])
  for (const text of ['如果我被录取了', '我以为录取了', '如果没被录取呢？', '我以为没录取'])
    assert.deepEqual(cues(text), [])
  assert.deepEqual(cues('先听我说完。'), ['listening'])
})

test('each score can be rehearsed, interrupted, and revised without being published', () => {
  for (const score of drafts.skills) {
    const skill = composeDraft(score.id, undefined, drafts).skill
    assert.deepEqual(skill, score)
    const actor = new DeepSeekPerformance()
    // Synthetic approval in this isolated test only.
    for (const phase of [.08, .46, .86]) {
      const duration = skill.duration[0]
      const take = { skill: { ...skill, status:'live' }, duration, strength: skill.strength[1] }
      assert.equal(actor.play(take, actor.token), 'started')
      for (let i=0; i<duration*phase*72; i++) {
        const accent = actor.step(1/72)
        const pose = layerFace({ 'Blink.L': 1 }, accent, true)
        const face = composeDeepSeekFace(pose, { open: .85, round: .4 })
        assert.equal(face['Blink.L'], 1)
        assert.equal(face['Lid.Wide.L'] + face['Lid.Soft.L'], 0)
        assert.ok(Object.values(face).every(Number.isFinite))
      }
      actor.release()
      actor.step(.2)
      assert.deepEqual(actor.step(.2), {})
    }
  }
})


test('author reuses aliases and new turns without a new registration', () => {
  assert.equal(composeDraft('憋笑', undefined, drafts).skill.id, 'stifled-laugh')
  assert.equal(composeDraft('故作镇定', undefined, drafts).skill.id, 'composure')
  const isolated = { skills:[remembered], history:[] }
  const created = composeDraft('明明开心却装作不在意', undefined, isolated).skill
  const updated = addDraft(isolated, created)
  assert.equal(composeDraft('先高兴再假装不在意', undefined, updated).kind, 'reuse')
})
