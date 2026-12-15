import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { checkSkill, samplePerformance } from '../src/game/performance.mjs'
import { composeDraft as author } from '../studio/quest3/deepseek/expressions/author.mjs'
import { previewPlan } from '../studio/quest3/deepseek/expressions/preview.mjs'
import remembered from '../studio/quest3/deepseek/expressions/remembered.json' with { type: 'json' }

const fixed = { skills: [remembered], history: [] }
const composeDraft = (text,base) => author(text, base, fixed)
const direction = '明明开心却装作不在意'

test('a new turn shows the smile, hides it, then lets a little through', () => {
  const { kind, reason, skill } = composeDraft(direction)
  assert.equal(kind, 'new')
  assert.match(reason, /开心.*不在意/)
  assert.equal(checkSkill(skill).status, 'draft')
  assert.equal(skill.intent, direction)
  const [first, turn, end] = skill.beats.map(([, pose]) => pose)
  assert.ok(first.smile > end.smile && end.smile > turn.smile)
  assert.ok(turn.avert > end.avert && end.avert > 0)
  assert.ok(skill.user.some(cue => skill.example[0].includes(cue)))
  assert.ok(skill.reply.some(cue => skill.example[1].includes(cue)))
  assert.ok(skill.avoid.every(cue => !skill.example.join('').includes(cue)))
  assert.notDeepEqual(composeDraft('先惊讶，再害羞').skill.beats, skill.beats)
  first.smile = 0
  assert.ok(composeDraft(direction).skill.beats[0][1].smile > 0)
})

test('reuse by intent, id or equivalent direction preserves the original revision', () => {
  const draft = composeDraft(direction).skill
  assert.throws(() => composeDraft('复用' + direction), /--base/)
  for (const [text, base] of [
    ['复用被人记住的小惊喜', remembered], ['remembered', remembered], ['先高兴再假装不在意', draft],
  ]) {
    const result = composeDraft(text, base)
    assert.equal(result.kind, 'reuse')
    assert.ok(result.reason.includes(base.id + '@' + base.version))
    assert.deepEqual(result.skill, base)
  }
})

test('small revisions only change the requested range and never publish or mutate a source', () => {
  const lighter = composeDraft('被人记住的小惊喜，轻一点')
  assert.equal(lighter.kind, 'variation')
  assert.match(lighter.reason, /remembered@1/)
  assert.deepEqual(lighter.skill, { ...remembered, source: 'remembered@1', version: 2, strength: [.392, .736] })
  const live = { ...lighter.skill, status: 'live', speaker: 'listener', duration: [2, 2.8] }
  const slower = composeDraft('再慢一点', live).skill
  assert.deepEqual(checkSkill(slower), { ...live, source: 'remembered@2', version: 3, status: 'draft', duration: [2.3, 2.8] })
  assert.equal(composeDraft('原样', live).skill.status, 'draft')
  assert.equal(composeDraft('轻一点', { ...live, strength: [.2, .2] }).kind, 'reuse')
  slower.beats[0][1].eyes = 0
  assert.equal(live.beats[0][1].eyes, .72)
  assert.equal(live.status, 'live')
  assert.throws(() => composeDraft('轻一点', { ...live, extra: 1 }), /extra/)
})

test('unavailable shapes and reserved controls cannot be smuggled into an otherwise valid cue', () => {
  for (const action of ['鼓腮', '吐舌', '流泪', '眨左眼', '张嘴']) {
    const result = composeDraft(direction + '再' + action, remembered)
    assert.equal(result.kind, 'missing')
    assert.ok(result.reason.includes(action))
    assert.ok(!result.skill)
  }
  assert.throws(() => composeDraft('先开心再做个未知动作'), /神态/)
  assert.throws(() => composeDraft('随意改一改', remembered), /微调/)
})

test('each camera shares deterministic timed samples and exact beats at the allowed strengths', () => {
  const skill = composeDraft(direction).skill
  const plan = previewPlan(skill)
  assert.deepEqual(plan, previewPlan(skill))
  assert.ok(plan.views.includes(0) && new Set(plan.views).size >= 2)
  assert.deepEqual(plan.takes.map(t => t.strength), skill.strength)
  assert.deepEqual(plan.phases.slice(plan.count), skill.beats.map(([t]) => t))
  assert.ok(plan.duration >= skill.duration[0] && plan.duration <= skill.duration[1])
  for (const { strength, samples } of plan.takes) {
    for (const [i, phase] of plan.phases.entries()) {
      if (i < plan.count) assert.equal(phase, i / (plan.fps * plan.duration))
      assert.deepEqual(samples[i], samplePerformance(skill, phase, strength))
    }
  }
  assert.deepEqual(plan.omitted, [])
  assert.deepEqual(previewPlan(remembered).omitted, ['fins', 'hair'])
  assert.throws(() => previewPlan({ ...skill, beats: [[.3, { tongue: 1 }]] }), /tongue/)
})

test('the command saves a standalone draft and decision, refuses overwrite and skips missing renders', t => {
  const root = mkdtempSync(join(tmpdir(), 'expression-'))
  t.after(() => rmSync(root, { recursive: true }))
  const library = join(root, 'fixed.json')
  writeFileSync(library, JSON.stringify(fixed))
  const run = (text, dir, ...args) => execFileSync(process.execPath, [
    '--experimental-strip-types', 'studio/quest3/deepseek/expressions/author.mjs', text, '--library', library, '--out', join(root, dir), ...args,
  ], { stdio: 'pipe' })
  const read = path => JSON.parse(readFileSync(join(root, path), 'utf8'))
  run(direction, 'one')
  const original = checkSkill(read('one/draft.json'))
  assert.equal(read('one/decision.json').kind, 'new')
  run('轻一点', 'two', '--base', join(root, 'one/draft.json'))
  assert.equal(checkSkill(read('two/draft.json')).source, original.id + '@1')
  assert.throws(() => run('remembered', 'one'), /EEXIST/)
  assert.deepEqual(read('one/draft.json'), original)
  run('鼓腮', 'missing', '--model', 'not-a-model.blend')
  assert.deepEqual(readdirSync(join(root, 'missing')), ['decision.json'])
  assert.match(read('missing/decision.json').reason, /鼓腮/)
})

test('repeated softening stops before a draft loses its strength gradient', () => {
  const edge = { ...remembered, strength:[.2,.24] }
  assert.equal(composeDraft('轻一点', edge).kind, 'reuse')
  let take = remembered
  for (let i=0; i<9; i++) {
    const result = composeDraft('轻一点', take)
    assert.ok(result.skill.strength[0] < result.skill.strength[1])
    take = result.skill
  }
  assert.equal(previewPlan(take).takes.length, 2)
})
