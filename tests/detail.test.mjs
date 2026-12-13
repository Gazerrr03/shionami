import test from 'node:test'
import assert from 'node:assert/strict'
import { source } from '../scripts/rex/format.mjs'
import { levels } from '../src/world/display.ts'

test('switching quality reuses vertices, respects the shader and keeps all facial expressions', async () => {
  const house = await source('house'),
    actor = await source('mio')
  const change = levels(house, actor),
    original = new Map()
  let high = 0,
    low = 0
  for (const group of [house, actor])
    group.traverse((n) => {
      if (n.isMesh) {
        original.set(n.geometry, n.geometry.index)
        high += n.geometry.index.count
      }
    })
  change(true)
  for (const [g, full] of original) {
    const index = g.index.array
    low += index.length
    assert.ok(index.length % 3 === 0 && index.length > 0)
    if (g.morphAttributes.position?.length) assert.equal(full, g.index)
    if (full === g.index) continue
    let mismatches = 0
    const uv = g.attributes.uv
    for (let j = 0; j < index.length; j += 3) {
      const surface = (i) => (uv.getX(i) > 1 ? 'print' : Math.round(uv.getX(i) * 32))
      if (Math.max(index[j], index[j + 1], index[j + 2]) >= uv.count) throw Error('Index out of bounds')
      if (surface(index[j]) !== surface(index[j + 1]) || surface(index[j + 1]) !== surface(index[j + 2]))
        mismatches++
    }
    assert.equal(mismatches, 0, 'Mixed surface codes in a triangle')
  }
  assert.ok(low < high * 0.66, 'Need at least 34% fewer triangles')
  change(false)
  for (const [g, full] of original) assert.equal(g.index, full)
})
