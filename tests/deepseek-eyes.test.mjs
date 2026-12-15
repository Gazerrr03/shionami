import assert from 'node:assert/strict'
import test from 'node:test'
import { mixEyes } from '../src/game/deepseek-eyes.ts'

test('each eye closes independently without changing gaze or brows', () => {
  for (const side of ['L', 'R']) for (const mood of ['neutral', 'Soft', 'Wide']) {
    const blink = 'Blink.' + side
    const pose = { LookSide: -.77, LookDown: .7, 'Brow.Inner.L': .4, 'Brow.Lift.R': .7 }
    if (mood !== 'neutral') for (const s of ['L', 'R']) pose['Lid.' + mood + '.' + s] = 1
    const open = mixEyes(pose)
    for (let step = 0; step <= 100; step++) {
      const t = step / 100
      const next = mixEyes({ ...pose, [blink]: t })
      for (const [k, value] of Object.entries(open)) {
        const ownLid = k.startsWith('Lid.') && k.endsWith('.' + side)
        assert.equal(next[k], k === blink ? t : ownLid ? value * (1 - t) : value, k)
      }
    }
    assert.deepEqual(mixEyes(pose), open)
  }
})

test('two eyelid shapes share only the room left by that blink', () => {
  const w = mixEyes({ 'Lid.Wide.R': 1, 'Lid.Soft.R': 1, 'Blink.R': .5, LookSide: -9, LookDown: 3 })
  assert.equal(w['Lid.Soft.R'], .25)
  assert.equal(w['Lid.Wide.R'], .25)
  assert.equal(w.LookSide, -1)
  assert.equal(w.LookDown, 1)
})
