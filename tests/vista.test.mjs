import test from 'node:test'
import assert from 'node:assert/strict'
import { Matrix4, Vector3 } from 'three'
import { clearance, certify } from '../src/town/vista/clearance.mjs'
import { cut, depthSlice } from '../src/town/vista/scene.mjs'
import { cells } from '../src/town/vista/cells.mjs'
import { walkWithBins } from '../studio/engine/city-walk.mjs'

test('both eyes must be occluded, with the correct side of each window', () => {
  const eyes = [-0.033, 0.033].map(x => ({
    position: new Vector3(x, 0, 0),
    vpMat: new Matrix4()
      .makePerspective(-0.12, 0.12, 0.12, -0.12, 0.12, 6000)
      .multiply(new Matrix4().makeTranslation(-x, 0, 0)),
  }))
  const query = clearance()
  const marker = { geo: { b: [0, 0, 0, 0, 0, 0] }, pool: new Float32Array(12), at: 0, r: 0.1 }
  function at(x, y, z, r) {
    marker.pool[3] = x
    marker.pool[7] = y
    marker.pool[11] = z
    marker.r = r
    return query.hidden(marker)
  }
  function panel(angle = 0, tag = 1, wind = -1, d = 8) {
    const c = Math.cos(angle),
      s = Math.sin(angle),
      draw = {}
    certify({ pool: [c, -s, 0, 0, 0, 0, 1, 0, -s, -c, 0, 0], at: 0 }, draw, [1, d, 0, 0, 2, 1.8, wind, tag])
    return draw.cards
  }
  query.begin(eyes, [panel()])
  assert.ok(at(0, 0, -20, 0.3))
  assert.equal(at(0, 0, -7, 0.1), false)
  assert.equal(at(0, 0, -8.1, 0.3), false)
  assert.equal(at(4.99, 0, -20, 0.02), false)
  assert.equal(at(0, 4.55, -20, 0.2), false)
  assert.equal(at(20.01, 0, -20, 0.001), false) // visible in the right eye
  assert.ok(at(22, 0, -20, 0.05))
  for (const tag of [18, 23]) {
    query.begin(eyes, [panel(0, tag, 1)])
    assert.equal(at(0, 0, -25, 0.3), false)
    query.begin(eyes, [panel(0, tag, -1)])
    assert.ok(at(0, 0, -25, 0.3))
  }
  query.begin(eyes, [panel(0, 28)])
  assert.equal(at(0, 0, -25, 0.3), false)
  query.begin(eyes, [panel(0, 28, 1, 18)])
  assert.ok(at(0, 0, -25, 0.3))
  let seed = 7479
  const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  let screened = 0,
    tests = 0
  for (const angle of [-0.48, -0.12, 0, 0.27, 0.51]) {
    const c = Math.cos(angle),
      s = Math.sin(angle)
    query.begin(eyes, [panel(angle)])
    for (let j = 0; j < 1500; j++) {
      const p = 9 + rand() * 60,
        u = (rand() - 0.5) * p * 0.84,
        y = (rand() - 0.5) * p * 0.68,
        r = 0.04 + rand() * 1.24
      const x = c * u - s * p,
        z = -s * u - c * p,
        prior = query.screened
      if (!at(x, y, z, r) || prior === query.screened) continue
      screened++
      for (const e of eyes)
        for (const side of [-1, 1])
          for (const high of [-1, 1])
            for (const near of [-1, 1]) {
              // Corners of the target's conservative box in card-local coordinates.
              const ox = c * e.position.x,
                op = -s * e.position.x,
                t = (8 - op) / (p + near * r - op)
              assert.ok(t > 0 && t < 1)
              assert.ok(Math.abs(ox + (u + r * side - ox) * t) < 2)
              assert.ok(Math.abs((y + r * high) * t) < 1.8)
              tests++
            }
    }
  }
  assert.ok(screened > 1000)
  assert.equal(tests, 34784)
})

test('split depth preserves screen projection and reconstructs game depth', () => {
  const eyes = [-0.032, 0.032].map(x => ({
    position: new Vector3(),
    cam: new Matrix4(),
    vpMat: new Matrix4(),
    local: new Matrix4().makeTranslation(x, 0, 0),
    projection: new Matrix4().makePerspective(
      -0.05,
      0.05,
      (0.05 * 1760) / 1680,
      (-0.05 * 1760) / 1680,
      0.05,
      6000,
    ),
  }))
  // Each depth slice has exactly the same screen projection as its source.
  for (const e of eyes)
    for (const [near, far] of [
      [0.05, cut],
      [cut - 0.001, 6000],
    ]) {
      const slice = depthSlice(new Matrix4(), e.projection, near, far)
      for (const z of [near, far, (near + far) / 2]) {
        const origin = new Vector3(0.06, 0.05, -z),
          a = origin.clone().applyMatrix4(e.projection),
          b = origin.clone().applyMatrix4(slice)
        assert.equal(a.x, b.x)
        assert.equal(a.y, b.y)
        if (z === near || z === far) assert.ok(Math.abs(b.z - (z === near ? -1 : 1)) < 1e-6)
      }
    }
  for (const d of [0.05, 0.06, 1.61, 7.999, 8, 9, 18, 100, 301, 5850, 6000]) {
    const p = eyes[0].projection,
      a = d < 8 ? 0.05 : 7.999,
      b = d < 8 ? 8 : 6000
    const slice = depthSlice(new Matrix4(), p, a, b)
    const point = new Vector3(0.032, 0.14, -d)
    const z = point.clone().applyMatrix4(slice).z * 0.5 + 0.5
    const inverse = (1 - z) / a + z / b
    const depth = 0.5 - 0.5 * p.elements[10] + 0.5 * p.elements[14] * inverse
    assert.ok(Math.abs(depth - (point.applyMatrix4(p).z * 0.5 + 0.5)) < 1e-7)
  }
})

test('reject mismatched cell files and preserve original avatar clearance', () => {
  const meta = { revision: 'current', count: 0, words: 0, refs: 0 }
  assert.throws(() => cells(meta, [], [], 'old'), /mismatch/)
  assert.throws(() => cells(meta, [1], [], 'current'), /mismatch/)
  assert.throws(() => walkWithBins({}, new Map(), 0.18), /radius/)
})
