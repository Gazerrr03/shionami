import assert from 'node:assert/strict'
import test from 'node:test'
import { mixLips, lipTargets } from '../src/game/deepseek-mouth.ts'

test('a vowel can replace the opening, leaving the corners and rest pose intact', () => {
  for (const pose of [{ 'Lip.Smile.L': 1 }, { 'Lip.Tense': 1 }, { 'Lip.Round': 1 }]) {
    const rest = mixLips(pose)
    for (let t = 0; t <= 100; t++) {
      const weight = Math.sin(Math.PI * t / 100)
      const next = mixLips(pose, { open: 1.2, round: t / 100, weight })
      assert.deepEqual(Object.keys(next), Object.keys(lipTargets))
      assert.ok(next['Lip.Round'] + next['Lip.Open'] <= 1 + 1e-12)
      assert.ok(next['Lip.Tense'] + Math.max(next['Lip.Smile.L'], next['Lip.Smile.R']) <= 1 + 1e-12)
    }
    assert.deepEqual(mixLips(pose, { open: 1, round: 1, weight: 0 }), rest)
    assert.deepEqual(mixLips(pose, { open: NaN, round: 1 }), rest)
  }
})
