import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { compareMotions, craftMotion, deleteDraftMotion, listDraftMotions, recallMotion } from '../studio/engine/motion-loop.mjs'

const repoRoot = fileURLToPath(new URL('../', import.meta.url))

test('motion-recall hits stage 1 deterministically for direct requests', () => {
  const res = recallMotion(repoRoot, '抱抱我吧')
  assert.equal(res.stage, 1)
  assert.equal(res.selected.upper, 'hug')
  assert.equal(res.escalate.length, 0)
})

test('motion-recall splits hybrid dance + beat tail across fast slot and slow craft', () => {
  const res = recallMotion(repoRoot, '一边跳查尔斯顿一边用尾巴打节拍')
  assert.equal(res.mode, 'hybrid')
  assert.equal(res.selected.base, 'dance')
  assert.equal(res.escalate.length, 1)
  assert.equal(res.escalate[0].group, 'tail')
  assert.ok(res.escalate[0].schema.primary.channels.tailYaw)
  assert.ok(res.escalate[0].schema.secondary.groups.torso)
  assert.deepEqual(res.escalate[0].schema.locked, ['leg'])
  assert.ok(res.escalate[0].fewShots.length > 0)
})

test('motion-craft soft-repairs limits, caps secondary follow-through, drops uncoupled leg, and persists draft', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'shionami-motion-loop-'))
  try {
    mkdirSync(join(tmp, 'public'), { recursive: true })
    writeFileSync(join(tmp, 'public/motions.json'), readFileSync(join(repoRoot, 'public/motions.json')))

    const res = craftMotion(tmp, {
      id: 'tail_beat_test',
      name: '打节拍甩尾',
      primary: 'tail',
      seconds: 2.4,
      expression: 'happy',
      tracks: [
        { group: 'tail', role: 'primary', channel: 'tailLift', value: 88, envelope: [0, 0.2, 0.8, 1] },
        { group: 'tail', role: 'primary', channel: 'tailYaw', value: 0, wave: { amp: 90, cycles: 3 }, envelope: [0, 0.1, 0.9, 1] },
        { group: 'torso', role: 'secondary', channel: 'sway', value: 25, envelope: [0, 0.2, 0.8, 1] },
        { group: 'leg', role: 'secondary', channel: 'stride', value: 40, envelope: [0, 0.2, 0.8, 1] },
      ],
    })

    assert.equal(res.status, 'soft-repaired')
    assert.equal(res.issues.length, 0)
    const lift = res.motion.tracks.find(t => t.channel === 'tailLift')
    const yaw = res.motion.tracks.find(t => t.channel === 'tailYaw')
    const sway = res.motion.tracks.find(t => t.channel === 'sway')
    assert.equal(lift.value, 55)
    assert.equal(yaw.wave.amp, 55)
    assert.equal(sway.value, 9) // 30% of 30 deg max span
    assert.equal(sway.delayMs, 90)
    assert.equal(res.motion.tracks.some(t => t.group === 'leg'), false)
    assert.ok(res.savedPath?.endsWith('tail_beat_test.json'))
    const persisted = JSON.parse(readFileSync(join(tmp, res.savedPath), 'utf8'))
    assert.equal(persisted.id, 'tail_beat_test')
  } finally {
    rmSync(tmp, { recursive: true, force: true })
  }
})

test('motion-craft asks for retry on duplicate channel conflict and falls back on second attempt', () => {
  const draft = {
    id: 'dup_tail',
    primary: 'tail',
    seconds: 1.5,
    tracks: [
      { group: 'tail', role: 'primary', channel: 'tailYaw', value: 20, envelope: [0, 0.2, 0.8, 1] },
      { group: 'tail', role: 'primary', channel: 'tailYaw', value: -20, envelope: [0, 0.2, 0.8, 1] },
    ],
  }
  assert.equal(craftMotion(repoRoot, draft, { save: false, retryCount: 0 }).status, 'retry')
  assert.equal(craftMotion(repoRoot, draft, { save: false, retryCount: 1 }).status, 'fallback')
})

test('playground draft pool lists, deletes safely and compares A/B model outputs', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'shionami-pg-drafts-'))
  try {
    mkdirSync(join(tmp, 'public'), { recursive: true })
    writeFileSync(join(tmp, 'public/motions.json'), readFileSync(join(repoRoot, 'public/motions.json')))

    const saved = craftMotion(tmp, {
      id: 'tail_compare_a',
      name: '甩尾 A',
      primary: 'tail',
      seconds: 2.0,
      tracks: [
        { group: 'tail', role: 'primary', channel: 'tailYaw', value: 25, envelope: [0, 0.2, 0.8, 1] },
        { group: 'torso', role: 'secondary', channel: 'sway', value: 5, delayMs: 80, envelope: [0, 0.2, 0.8, 1] },
      ],
    })
    assert.equal(saved.status, 'pass')
    assert.equal(listDraftMotions(tmp).length, 1)
    assert.equal(listDraftMotions(tmp)[0].id, 'tail_compare_a')

    const cmp = compareMotions(tmp, saved.motion, {
      id: 'tail_compare_b',
      name: '甩尾 B',
      primary: 'tail',
      seconds: 2.0,
      tracks: [
        { group: 'tail', role: 'primary', channel: 'tailYaw', value: 90, envelope: [0, 0.2, 0.8, 1] },
        { group: 'fin', role: 'secondary', channel: 'fin', value: 6, delayMs: 100, envelope: [0, 0.2, 0.8, 1] },
      ],
    })
    assert.equal(cmp.a.status, 'pass')
    assert.equal(cmp.b.status, 'soft-repaired')
    assert.equal(cmp.diff.statusChanged, true)
    assert.deepEqual(cmp.diff.onlyA, ['torso.sway'])
    assert.deepEqual(cmp.diff.onlyB, ['fin.fin'])
    assert.equal(cmp.diff.valueDiffs.length, 1)

    assert.throws(() => deleteDraftMotion(tmp, '../evil'), /无效的草稿 id/)
    const del = deleteDraftMotion(tmp, 'tail_compare_a')
    assert.equal(del.deleted, 'tail_compare_a')
    assert.equal(listDraftMotions(tmp).length, 0)
  } finally {
    rmSync(tmp, { recursive: true, force: true })
  }
})
