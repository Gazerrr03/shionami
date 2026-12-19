import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { tmpdir } from 'node:os'
import { active, loadProject, publicSelection, residentPaths } from '../server/project.mjs'
import { applyPolicy, defaultMateConfig } from '../server/mate-config.mjs'
import { createJournal } from '../server/agent.mjs'
import { prepareTurn } from '../server/mate-context.mjs'
import { referenceId, voiceFiles } from '../server/voices.mjs'
import { scene, validateScene } from '../src/game/scene.mjs'

function temp(t) {
  const root = mkdtempSync(join(tmpdir(), 'shionami-content-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  return root
}

function put(path, value) {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, typeof value === 'string' ? value : JSON.stringify(value))
}
const json = path => JSON.parse(readFileSync(path, 'utf8'))
const original = { residentId: 'resident-01', mateId: 'whale-01' }
const second = { residentId: 'guest', mateId: 'moon' }

test('the author can select a new resident through data, without changing the existing house', t => {
  const root = temp(t)
  const settings = { version: 1, scene: scene.id, activeResident: 'guest', residents: { guest: { mate: 'moon' } } }
  const mate = { ...active.mate, id: 'moon', voices: { zh: { id: 'moon-zh', engine: 'qwen3-tts' } } }
  const save = () => {
    put(join(root, 'project.json'), settings)
    put(join(root, 'assets/mates/moon/mate.json'), mate)
    put(join(root, 'assets/mates/moon/persona/default.md'), '你是{{mate.name}}，喜欢月亮。')
    put(join(root, 'config/agent-runtime/companion.json'), active.policy)
  }
  save()
  const { active: guest, projectFiles } = loadProject(root)
  assert.equal(guest.mateId, 'moon')
  assert.equal(guest.residentId, 'guest')
  assert.match(guest.persona, /月亮/)
  assert.ok(projectFiles.includes('assets/mates/moon/persona/default.md'))
  assert.ok(projectFiles.includes(guest.mate.avatar.url.slice(1)))
  assert.deepEqual(Object.keys(publicSelection).sort(), ['avatar', 'mateId', 'residentId', 'sceneId'])
  assert.equal(defaultMateConfig.systemPrompt, active.persona)
  assert.notEqual(guest.persona, active.persona)
  assert.notEqual(residentPaths(guest).config, residentPaths(original).config)
  settings.activeResident = 'unknown'
  save()
  assert.throws(() => loadProject(root), /active resident/)
  settings.activeResident = 'guest'
  settings.residents.guest.mate = '../whale-01'
  save()
  assert.throws(() => loadProject(root), /binding/)
  settings.residents.guest.mate = 'moon'
  mate.avatar = { adapter: 'deepseek', url: '/../.local/model.glb' }
  save()
  assert.throws(() => loadProject(root), /avatar/)
  mate.avatar = active.mate.avatar
  mate.persona = '../../.local/private'
  save()
  assert.throws(() => loadProject(root), /avatar/)
})

test('runtime policy bounds old local profiles and disables the tool in the actual context', () => {
  const personal = structuredClone(defaultMateConfig)
  personal.skills.read_clock.enabled = false
  const applied = applyPolicy(personal, { allowedTools: ['read_clock'], memory: { recentTurns: 1, savedLimit: 0 } })
  assert.equal(applied.memory.recentTurns, 1)
  assert.equal(applied.memory.savedLimit, 0)
  assert.equal(applied.skills.read_clock.enabled, false)
  assert.equal(applied.skills.ring_chime.enabled, false)
  const input = { text: '帮我摇一下风铃', place: 'deck' }
  const state = { mate: { name: '小海' }, saved: [], recent: [], story: 'beach' }
  assert.ok(prepareTurn(input, state, personal).tools.some(t => t.name === 'ring_chime'))
  assert.equal(prepareTurn(input, state, applied).tools.length, 0)
  assert.equal(personal.skills.ring_chime.enabled, true)
})

test('scene coordinates, model URL and required interactive objects are checked before entering', () => {
  for (const damage of [
    map => delete map.locations.room,
    map => { map.locations.deck.feet = [0, 1] },
    map => { map.nodes.cup = '' },
    map => { map.model = 'https://elsewhere.invalid/file.glb' },
  ]) {
    const candidate = structuredClone(scene)
    damage(candidate)
    assert.throws(() => validateScene(candidate))
  }
})

test('legacy array, name-only and story saves upgrade on first write, never on read', t => {
  const root = temp(t)
  const note = { id: 'old', user: '私人的称呼', text: '我记得。' }
  for (const [i, data] of [[note], { mate: { name: '晴子' } }, { saved: [note], story: 'bag' }].entries()) {
    const path = join(root, i + '.json')
    const backup = path + '.before-residents'
    put(path, data)
    const book = createJournal(path, original)
    assert.equal(existsSync(backup), false)
    assert.deepEqual(json(path), data)
    if (i === 1) assert.equal(book.snapshot().mate.name, '晴子')
    assert.throws(() => createJournal(path, second), /原住户/)
    book.rename('小海')
    assert.deepEqual(json(backup), data)
    assert.equal(json(path).residentId, original.residentId)
    assert.equal(json(path).mateId, original.mateId)
    assert.equal(json(path).sceneId, scene.id)
    assert.throws(() => createJournal(path, second), /不匹配/)
    const again = createJournal(path, original)
    again.rename('小鲸')
    assert.deepEqual(json(backup), data)
    assert.deepEqual(again.snapshot().saved, i === 1 ? [] : [note])
    if (i === 2) assert.equal(again.snapshot().story, 'bag')
    again.forget()
    assert.equal(existsSync(backup), false)
  }
})

test('A → B → A keeps names and personal memories independent across restarts', t => {
  const root = temp(t)
  const open = slot => createJournal(join(root, residentPaths(slot).journal), slot)
  const a = open(original)
  a.rename('小鲸')
  const first = a.add({ text: '只有我俩知道' }, '记下啦。', 'soft')
  a.star(first.id, true)
  const b = open(second)
  assert.deepEqual(b.snapshot().saved, [])
  b.rename('小月')
  assert.equal(open(second).snapshot().mate.name, '小月')
  assert.equal(open(original).snapshot().mate.name, '小鲸')
  assert.deepEqual(open(original).snapshot().saved, [first])
})

test('voice resolution never borrows the original character for a different character or version', t => {
  const root = temp(t)
  const team = join(root, 'team')
  const zh = (mate = active.mate) => voiceFiles(mate, 'zh', root, team)
  const other = { ...active.mate, id: 'moon' }
  put(join(root, '.local/speech/voice-ref.wav'), 'private fixture')
  put(join(root, '.local/speech/voice-ref.json'), { ref_text: '合成样本' })
  put(join(root, 'server/voice-D.wav'), 'legacy fixture')
  assert.equal(zh().source, 'legacy')
  assert.equal(voiceFiles(active.mate, 'ja', root, team).source, 'legacy')
  assert.equal(voiceFiles(other, 'ja', root, team).source, 'missing')
  assert.equal(zh(other).source, 'missing')
  const updated = structuredClone(active.mate)
  updated.voices.zh.id = 'whale-zh-v2'
  assert.equal(zh(updated).source, 'missing')
  const directory = join(team, other.id, other.voices.zh.id)
  put(join(directory, 'voice-ref.wav'), 'team fixture')
  put(join(directory, 'voice-ref.json'), { ref_text: '第二位伙伴' })
  assert.equal(zh(other).source, 'team')
  assert.ok(referenceId(zh(other).audio, zh(other).meta))
  put(join(root, '.local/voices', other.id, other.voices.zh.id, 'voice-ref.wav'), 'partial')
  assert.equal(zh(other).source, 'local')
  assert.equal(referenceId(zh(other).audio, zh(other).meta), undefined)
})

test('the motion library and game point to the same packaged avatar', () => {
  const { url } = publicSelection.avatar
  assert.equal(json('public/motions.json').model, url)
  assert.ok(loadProject().projectFiles.includes(url.slice(1)))
})
