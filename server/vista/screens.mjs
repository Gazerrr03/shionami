// Certify opaque rectangles from pairs of actual triangles, at every active LOD.
// No hulls, filled holes or merged gaps. Keep the signed winding of window panes.
import { openSync, readSync, readFileSync, writeFileSync, closeSync } from 'node:fs'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { surfaceTag } from './tile-frames.mjs'

export function screens(P, town) {
  const file = k => join(P, k)
  const get = k => JSON.parse(readFileSync(file(k)))
  const world = JSON.parse(readFileSync(join(town, 'world.json'))),
    ranges = get('spans.json'),
    index = get('index.json')
  assert.equal(index.revision, ranges.revision)
  const counts = new Map()
  for (const r of world.instances) counts.set(r[0], (counts.get(r[0]) || 0) + 1)
  const fd = openSync(file('cache.bin'), 'r')
  const screens = {}
  let faces = 0
  for (const r of world.instances) {
    const id = r[0],
      g = index.geo[id]
    if (
      r[10] ||
      r[5] <= 0 ||
      r[6] <= 0 ||
      r[7] <= 0 ||
      counts.get(id) !== 1 ||
      !g ||
      !['landmark', 'craft', 'street', 'detail'].includes(r[8])
    )
      continue
    for (const [start, count] of g.level) {
      if (count < 12 || count > 1200000 || screens[start]) continue
      const ix = new Uint32Array(count)
      assert.equal(readSync(fd, ix, 0, ix.byteLength, index.vertices * 20 + start), ix.byteLength)
      let lo = Infinity,
        hi = -1
      for (let n of ix) {
        lo = Math.min(lo, n)
        hi = Math.max(hi, n)
      }
      if (hi - lo > 400000) continue
      const buf = Buffer.allocUnsafe((hi - lo + 1) * 20)
      assert.equal(readSync(fd, buf, 0, buf.length, lo * 20), buf.length)
      const xyz = new Float32Array(buf.buffer, buf.byteOffset, (hi - lo + 1) * 5)
      const list = []
      for (let i = 0; i < count - 5; i += 3) {
        const a = 5 * (ix[i] - lo),
          b = 5 * (ix[i + 1] - lo),
          c = 5 * (ix[i + 2] - lo)
        const axis =
          xyz[a] === xyz[b] && xyz[a] === xyz[c]
            ? 0
            : xyz[a + 1] === xyz[b + 1] && xyz[a + 1] === xyz[c + 1]
              ? 1
              : -1
        if (axis < 0) continue
        const u = 1 - axis,
          L = Math.min(xyz[a + u], xyz[b + u], xyz[c + u]),
          H = Math.max(xyz[a + u], xyz[b + u], xyz[c + u])
        const bot = Math.min(xyz[a + 2], xyz[b + 2], xyz[c + 2]),
          top = Math.max(xyz[a + 2], xyz[b + 2], xyz[c + 2])
        if (H - L < 1.05 || top - bot < 1.15 || (H - L) * (top - bot) < 2.4) continue
        const type = surfaceTag(buf[a * 4 + 19])
        if (type === 21 || type === 39 || type >= 40) continue
        let wind = 0,
          ok = true,
          first = 0,
          second = 0
        for (let j = 0; j < 6; j++) {
          const v = 5 * (ix[i + j] - lo),
            x = xyz[v + u],
            h = xyz[v + 2]
          if (
            xyz[v + axis] !== xyz[a + axis] ||
            (x !== L && x !== H) ||
            (h !== bot && h !== top) ||
            surfaceTag(buf[v * 4 + 19]) !== type
          ) {
            ok = false
            break
          }
          const bit = 1 << (+!!(x === H) + 2 * (h === top))
          if (j < 3) first |= bit
          else second |= bit
          if (j === 0 || j === 3) {
            const m = 5 * (ix[i + j + 1] - lo),
              n = 5 * (ix[i + j + 2] - lo)
            const sign =
              (axis ? -1 : 1) *
              Math.sign((xyz[m + u] - x) * (xyz[n + 2] - h) - (xyz[n + u] - x) * (xyz[m + 2] - h))
            if (!sign || (wind && sign !== wind)) {
              ok = false
              break
            }
            wind = sign
          }
        }
        if (!ok || (first | second) !== 15 || ![6, 9].includes(first & second)) continue
        list.push(axis, xyz[a + axis], (L + H) / 2, (bot + top) / 2, (H - L) / 2, (top - bot) / 2, wind, type)
        faces++
        i += 3
      }
      if (list.length) screens[start] = list
    }
  }
  closeSync(fd)
  ranges.screens = screens
  writeFileSync(file('spans.json'), JSON.stringify(ranges))
  console.log('certified', faces, 'across', Object.keys(screens).length, 'levels')
}
