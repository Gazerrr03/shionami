// Requires the local map. Compare packed and authoring paths independently
// of WebGL, and check every polygon, not just the curated entry points.
import { readFileSync as read } from 'node:fs'
import { resolve, join } from 'node:path'
import assert from 'node:assert/strict'
import { installed } from '../../server/vista/manifest.mjs'
import { cells } from '../../src/town/vista/cells.mjs'
import { collisionBins, walkWithBins } from '../../studio/engine/city-walk.mjs'
import { cityMotion } from '../../studio/engine/city-motion.mjs'

const town = resolve('.work/kaze/town')
const ready = installed(town)
assert.ok(ready, 'Run npm run town:prepare with the full map first')
const { dir, revision } = ready
const file = f => join(dir, f),
  json = f => JSON.parse(read(file(f)))
const world = JSON.parse(read(join(town, 'world.json')))
const bins = collisionBins(world, JSON.parse(read(join(town, 'navigation.json'))))
const a = walkWithBins(world, bins)
const bytes = fileName => Uint8Array.from(read(file(fileName))).buffer
const data = cells(
  json('walk-index.json'),
  new Int32Array(bytes('walk-cells.bin')),
  new Float64Array(bytes('walk-faces.bin')),
  revision,
)
const b = walkWithBins(world, data)
let refs = 0,
  words = 0,
  steps = 0
for (const [id, bin] of bins) {
  const packed = data.get(id)
  assert.equal(bin.length, packed.length)
  for (let i = 0; i < bin.length; i++) {
    const q = bin[i],
      r = packed[i]
    for (const key of ['id', 'zone', 'floor', 'base', 'top', 'x0', 'x1', 'z0', 'z1'])
      assert.equal(q[key], r[key])
    assert.equal(q.ring.length, r.ring.length)
    for (let j = 0; j < q.ring.length; j++) assert.equal(q.ring[j], r.ring[j])
    words += q.ring.length
    refs++
  }
}
for (const v of world.views) {
  let left = v.position,
    right = v.position
  for (let i = 0; i < 160; i++) {
    const dz = 0.062 * Math.sin(i / 36),
      dx = 0.062 * Math.cos(i / 31)
    left = a.move(left, dx, dz)
    right = b.move(right, dx, dz)
    assert.deepEqual(left, right)
    assert.equal(a.locate(left), b.locate(right))
    steps++
  }
}
console.log(JSON.stringify({ revision, exact: true, refs, words, bins: bins.size, steps }))

function compareMotion() {
  const a = cityMotion(world),
    b = cityMotion(world, true)
  const parts = []
  for (const rec of world.instances) {
    const x = a.bind(rec),
      y = b.bind(rec)
    assert.equal(!!x, !!y)
    if (x) parts.push([x, y, rec])
  }
  let samples = 0
  for (const t of [0, 0.02, 0.16, 0.98, 2.1, 5.8, 12.5, 38.4, 180, 228.221, 299.867]) {
    a.update(t)
    b.update(t)
    for (const [x, y, rec] of parts) {
      const feet = t < 5 ? [rec[1], rec[3], -rec[2]] : [0, 0, 0]
      const u = x(t, feet, 0.033),
        v = y(t, feet, 0.033)
      assert.equal(u.length, 6)
      assert.equal(v.length, 6)
      for (let i = 0; i < 6; i++) assert.equal(u[i], v[i], rec[0])
      if (x.center) assert.deepEqual(x.center, y.center)
      assert.equal(x.moving, y.moving)
      samples++
    }
  }
  console.log({ parts: parts.length, samples })
}
compareMotion()
