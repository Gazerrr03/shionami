// Bound contiguous ranges of the *existing* index stream. Never re-order
// faces, split individual triangles, decimate or change the source geometry.
import { join } from 'node:path'
import { readFileSync as read, writeFileSync as write } from 'node:fs'
import assert from 'node:assert/strict'

export function spans(P, town) {
  const path = f => join(P, f)
  const world = JSON.parse(read(join(town, 'world.json'))),
    index = JSON.parse(read(path('index.json')))
  const freq = new Map()
  for (const r of world.instances) freq.set(r[0], 1 + (freq.get(r[0]) || 0))
  const bytes = read(path('cache.bin'))
  const positions = new Float32Array(bytes.buffer, bytes.byteOffset, index.vertices * 5)
  const ids = new Uint32Array(bytes.buffer, bytes.byteOffset + index.vertices * 20, index.indices / 4)
  const size = 256 * 3
  let total = 0,
    meshes = 0
  const spans = {}
  for (const [id, , , , , , , , layer, , animation] of world.instances) {
    if (
      freq.get(id) !== 1 ||
      animation ||
      ![
        'detail',
        'roads',
        'backdrop',
        'terrain',
        'covers',
        'craft',
        'street',
        'landmark',
        'coast',
        'water',
        'trim',
      ].includes(layer)
    )
      continue
    const g = index.geo[id]
    for (const [offset, count] of g.level) {
      if (count < 2400 * 3 || spans[offset]) continue
      const list = []
      for (let j = 0; j < count; j += size) {
        let a = Infinity,
          b = a,
          c = a,
          x = -a,
          y = x,
          z = x
        const end = Math.min(count, j + size)
        for (let k = j; k < end; k++) {
          const i = ids[offset / 4 + k] * 5,
            r = positions[i],
            s = positions[i + 1],
            t = positions[i + 2]
          a = Math.min(a, r)
          b = Math.min(b, s)
          c = Math.min(c, t)
          x = Math.max(x, r)
          y = Math.max(y, s)
          z = Math.max(z, t)
        }
        assert.ok(Number.isFinite(a + b + c + x + y + z))
        list.push((x + a) * 0.5, (y + b) * 0.5, (z + c) * 0.5, (x - a) * 0.5, (y - b) * 0.5, (z - c) * 0.5)
      }
      total += list.length / 6
      meshes++
      spans[offset] = list
    }
  }
  write(path('spans.json'), JSON.stringify({ revision: index.revision, vertices: index.vertices, size, spans }))
  console.log({ total, meshes })
}
