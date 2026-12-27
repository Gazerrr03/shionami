import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { collisionBins } from '../../studio/engine/city-walk.mjs'

export function packWalk(dir, town, revision) {
  const json = f => JSON.parse(readFileSync(join(town, f + '.json')))
  const bins = collisionBins(json('world'), json('navigation'))
  const ids = new Map(),
    strings = [],
    intern = s => {
      if (!ids.has(s)) {
        ids.set(s, strings.length)
        strings.push(s)
      }
      return ids.get(s)
    }
  const records = new Map()
  let words = 0,
    refs = 0
  for (const bin of bins.values()) {
    refs += bin.length
    for (const q of bin)
      if (!records.has(q)) {
        records.set(q, words)
        words += 10 + q.ring.length
      }
  }
  const backing = new Float64Array(words)
  for (const [q, i] of records) {
    backing.set(
      [intern(q.id), intern(q.zone), +q.floor, q.base, q.top, q.x0, q.x1, q.z0, q.z1, q.ring.length],
      i,
    )
    backing.set(q.ring, i + 10)
  }
  // 4 m cell keys are signed. Preserve insertion and polygon order.
  const keys = new Int32Array(bins.size * 3 + refs)
  let j = 0,
    at = bins.size * 3
  for (const [id, b] of bins) {
    keys[j++] = id
    keys[j++] = at
    keys[j++] = b.length
    for (const q of b) keys[at++] = records.get(q)
  }
  assert.ok(at === keys.length && words < 2 ** 31)
  writeFileSync(join(dir, 'walk-cells.bin'), keys)
  writeFileSync(join(dir, 'walk-faces.bin'), backing)
  writeFileSync(
    join(dir, 'walk-index.json'),
    JSON.stringify({ revision, strings, count: bins.size, words, refs, undefinedId: ids.get(undefined) }),
  )
}
