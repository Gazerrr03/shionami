import test from 'node:test'
import assert from 'node:assert/strict'
import { ground, locate, routeTo, walk } from '../src/game/walk.ts'
import { locations } from '../src/game/home.ts'
const tooFar = [0, -20, 0]
test('all entry points face a partner standing on the same floor', () => {
  for (const [key, { feet, partner }] of Object.entries(locations)) {
    for (const p of [feet, partner]) {
      const y = ground(p[0], p[2], p[1])
      assert.notEqual(y, null, key + ': ' + p)
      assert.ok(Math.abs(y - p[1]) < 0.013, key + ': ' + p + ' should be at ' + y)
    }
    assert.equal(locate(feet), key)
  }
})
test('walk the entire house in both directions with no teleport', () => {
  for (const [a, from] of Object.entries(locations)) {
    for (const [b, to] of Object.entries(locations)) {
      const path = routeTo(from.partner, to.feet)
      const label = a + ' to ' + b
      assert.ok(path, label)
      let p = from.partner
      for (const dest of path) {
        p = walk(p, dest[0] - p[0], dest[2] - p[2], tooFar)
        assert.ok(
          Math.hypot(p[0] - dest[0], p[1] - dest[1], p[2] - dest[2]) < 0.07,
          label + ' stopped before ' + dest + ' at ' + p,
        )
      }
      assert.ok(Math.hypot(p[0] - to.feet[0], p[2] - to.feet[2]) < 1.22, label)
    }
  }
})
test('rail, tea table and waterline stop movement even with a large input', () => {
  assert.ok(walk([-2, 2.94, 4.3], 0, 10, tooFar)[2] < 4.87)
  assert.ok(walk(locations.room.feet, -5, 0, tooFar)[0] > -1.86)
  assert.ok(walk(locations.coast.feet, 0, 12, tooFar)[2] < 17.57)
  assert.ok(walk([0, 2.94, 2.08], 0, 2, tooFar)[2] < 2.7)
  assert.ok(walk([1, 0, 2.08], 0, 2, tooFar)[2] < 3.2)
})

import { destination, reachable } from '../src/game/landing.ts'
test('an aimed blink requires a traversable segment and a free landing pad', () => {
  const floor = locations.room.feet,
    back = { x: floor[0], y: floor[1] + 1.25, z: floor[2] }
  const towardHall = { x: 0, y: -0.35, z: 0.937 }
  const go = destination(floor, back, towardHall, tooFar)
  assert.ok(go.canLand)
  assert.ok(go.end[2] > 1.4 && go.end[2] < 2.8)
  assert.equal(go.end[1], floor[1])
  assert.equal(destination(floor, back, towardHall, go.end).canLand, false)
  assert.equal(destination(floor, back, { x: 0, y: 0.92, z: 0.39 }, tooFar).canLand, false)
  assert.equal(reachable(floor, [-0.6, 2.94, 4.15], tooFar), false)
  assert.equal(reachable(floor, [-0.5, 0, 1], tooFar), false)
  assert.equal(reachable(floor, [floor[0] - 0.16, 2.94, floor[2]], tooFar), false)
  assert.equal(reachable(floor, [-2.3, 2.94, 0.14], tooFar), false)
  const beach = destination([0.1, -2.044, 15], { x: 0.1, y: -0.72, z: 15 }, towardHall, tooFar)
  assert.ok(beach.canLand)
  assert.ok(beach.end[1] < -2.1)
})
