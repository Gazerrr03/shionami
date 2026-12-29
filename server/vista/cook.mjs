// Compile the immutable stereo geometry and material index off-headset.
import { bake } from './groves.mjs'
import { readFileSync, writeFileSync, openSync, closeSync, writeSync } from 'node:fs'
import { join } from 'node:path'
import { MeshoptSimplifier as S } from 'meshoptimizer'
import { encodeTileFrames } from './tile-frames.mjs'

export async function cook(P, town) {
  const src = x => readFileSync(join(town, x))
  const world = JSON.parse(src('world.json')),
    map = JSON.parse(src('map.json'))
  await S.ready
  const metric = new Set(world.metricTileMeshes)
  const groups = Object.create(null),
    geo = {}
  const layers = {}
  for (const [id, , , , , , , , layer] of world.instances) layers[id] = layer
  for (const [id, [pack]] of Object.entries(world.meshes)) {
    if (typeof pack !== 'string' || !/^[a-z0-9_-]+$/i.test(pack)) throw Error('地图组件名异常')
    const ids = (groups[pack] ??= [])
    ids.push(id)
  }
  const fd = openSync(join(P, 'cache.bin'), 'w')
  let off = 0,
    vertexBase = 0
  const indexBlocks = []
  const atlas = {},
    forests = bake(P, world, atlas, town)
  const signs = world.houses.filter(h => h.use !== 'home')
  const t0 = Date.now()
  function quant(v) {
    // Retain repeating UV space even for very long roads.
    const a = Math.abs(v)
    if (!a) return 0
    const e = Math.max(-14, Math.min(15, Math.floor(Math.log2(a))))
    return (v < 0 ? 32768 : 0) | Math.min(31743, ((e + 14) << 10) + Math.round((1024 * a) / 2 ** e))
  }
  function keepMajor(v, idx, area, ink) {
    // Keep the original UVs, material and all sign faces. Filter subpixel trim.
    const b = []
    for (let i = 0; i < idx.length; i += 3) {
      const a = idx[i] * 6,
        h = idx[i + 1] * 6,
        k = idx[i + 2] * 6
      const x = v[h] - v[a],
        y = v[h + 1] - v[a + 1],
        z = v[h + 2] - v[a + 2]
      const u = v[k] - v[a],
        r = v[k + 1] - v[a + 1],
        s = v[k + 2] - v[a + 2]
      const q = (y * s - z * r) ** 2 + (z * u - x * s) ** 2 + (x * r - y * u) ** 2
      if (q >= area * area * 4 || (ink && (ink[a * 4 + 23] === 16 || ink[a * 4 + 23] === 20)))
        b.push(idx[i], idx[i + 1], idx[i + 2])
    }
    return new Uint32Array(b)
  }
  function lod(id, L, v, idx, level, ink) {
    const n = idx.length / 3
    if (
      /^(person|walk)\//.test(id) ||
      n < 14 ||
      ['sign', 'far', 'doors', 'covers', 'water'].includes(L) ||
      id.endsWith('/outline')
    )
      return idx
    let area = [0, 0.018, 0.3, 2.1][level],
      ratio = [1, 0.34, 0.077, 0.021][level]
    const ground = ['terrain', 'backdrop', 'roads', 'coast'].includes(L)
    if (ground || L === 'landmark') {
      if (id.startsWith('jetty/rock')) return level ? S.simplifySloppy(idx, v, 6, null, 36, 0.8)[0] : idx
      if (L === 'terrain' && !id.includes('island'))
        return level === 0 ? idx : keepMajor(v, idx, [0, 0.15, 1.3, 3.0][level], ink)
      if (!level) return idx
      if (id.endsWith('/surf')) return keepMajor(v, idx, [0, 0.04, 0.4, 1.5][level], ink)
      if (id.startsWith('ridge/') || id.endsWith('/island') || id.startsWith('islet/')) {
        const out = S.simplify(
          idx,
          v,
          6,
          Math.max(36, Math.floor(n * ratio) * 3),
          [0, 0.002, 0.006, 0.013][level],
          ['Permissive', 'Prune'],
        )[0]
        return out.length ? out : idx
      }
      const a = L === 'landmark' ? [0, 0.032, 0.28, 1.15] : [0, 0.09, 0.68, 1.85]
      return keepMajor(v, idx, a[level], level <= 1 ? ink : null)
    }
    if (
      L === 'shell' ||
      L === 'trim' ||
      L === 'ridge' ||
      L === 'street' ||
      L === 'craft' ||
      L === 'detail' ||
      L === 'props' ||
      L === 'furniture' ||
      L === 'garden' ||
      L === 'petals' ||
      L === 'boats' ||
      L === 'tram'
    ) {
      const a =
        L === 'shell'
          ? [0, 0.032, 0.22, 0.65]
          : L === 'boats' || L === 'tram'
            ? [0, 0.013, 0.13, 0.32]
            : [0, 0.009, 0.066, 0.32]
      return !level ? idx : keepMajor(v, idx, a[level], level < 2 ? ink : null)
    }
    if (['trees', 'treeFar', 'medium', 'woods'].includes(L)) return idx
    if (!level) return idx
    const t = Math.max(18, Math.floor(n * [1, 0.3, 0.092, 0.031][level])) * 3
    if (t >= idx.length) return idx
    let out = S.simplifySloppy(idx, v, 6, null, t, 0.65)[0]
    if (out.length < 9) out = keepMajor(v, idx, area * 0.03)
    return out
  }
  // Index the final 20-byte records, preserving the exact bit pattern of
  // position, UV, tint and material. Open addressing, always verify all words.
  // No triangle or index reordering, including around decals and transparent trim.
  function weld(words, n) {
    const lookup = new Uint32Array(n),
      table = new Uint32Array(2 ** Math.ceil(Math.log2(1 + 2 * n)))
    const mask = table.length - 1
    let count = 0
    for (let i = 0; i < n; i++) {
      const a = i * 5
      let hash = 0x811c9dc5
      for (let j = a; j < a + 5; j++) hash = Math.imul(hash ^ words[j], 16777619)
      let h = (hash ^ (hash >>> 16)) & mask
      for (; ; h = (h + 1) & mask) {
        const match = table[h] - 1
        if (match === -1) {
          if (i !== count) for (let j = 0; j < 5; j++) words[count * 5 + j] = words[a + j]
          table[h] = count + 1
          lookup[i] = count++
          break
        }
        const k = match * 5
        if (
          words[k] === words[a] &&
          words[k + 1] === words[a + 1] &&
          words[k + 2] === words[a + 2] &&
          words[k + 3] === words[a + 3] &&
          words[k + 4] === words[a + 4]
        ) {
          lookup[i] = match
          break
        }
      }
    }
    return { count, lookup }
  }
  for (const [pack, ids] of Object.entries(groups)) {
    const file = src(pack + '.kz')
    for (const id of ids) {
      const [, start, n, tri, b] = world.meshes[id],
        L = layers[id]
      if (!L && !id.endsWith('/outline')) continue
      const base = file.byteOffset + start
      const v = new Float32Array(file.buffer, base, n * 6),
        ink = new Uint8Array(file.buffer, base, n * 24)
      const orig = new Uint32Array(file.buffer, base + n * 24, tri * 3)
      const part = { b, level: [] }
      geo[id] = part
      const flat =
        /^(person|walk)\//.test(id) ||
        L === 'trees' ||
        L === 'medium' ||
        L === 'woods' ||
        L === 'treeFar' ||
        id.endsWith('/outline') ||
        ['sign', 'doors', 'covers', 'far', 'water'].includes(L)
      const raw = Buffer.allocUnsafe(n * 20)
      const a = new Uint32Array(raw.buffer, raw.byteOffset, n * 5),
        fv = new Uint32Array(v.buffer, v.byteOffset, v.length)
      for (let i = 0; i < n; i++) {
        let j = i * 5,
          k = i * 6
        a[j] = fv[k]
        a[j + 1] = fv[k + 1]
        a[j + 2] = fv[k + 2]
        a[j + 3] = quant(v[k + 3]) | (quant(v[k + 4]) << 16)
        let col = fv[k + 5],
          tag = col >>> 24
        if (id.endsWith('/far') && tag === 18) col = (col & 16777215) | (27 << 24)
        if (/^house\/(shop|civic)\/\d+\/shell$/.test(id) && (tag === 18 || tag === 23) && v[k + 2] < 3.06)
          col = (col & 16777215) | (28 << 24)
        a[j + 4] = col
      }
      // Three passes, simple opaque surfaces, mixed materials and cut-out vegetation.
      let kind = 0
      for (let i = 0; i < n; i++) {
        const t = a[i * 5 + 4] >>> 24
        if (t === 18 || t === 23 || t === 28) kind = 2
        else if (t >= 16 && t !== 17 && t !== 22 && t !== 24) kind = Math.max(kind, 1)
      }
      // Only pack projection frames after material classification, before welding.
      if (metric.has(id)) encodeTileFrames(v, orig, a)
      const packed = weld(a, n)
      writeSync(fd, raw.subarray(0, packed.count * 20))
      const slot = id.startsWith('address/') ? signs.findIndex(h => id === 'address/' + h.id) : -1
      part.kind = slot < 0 ? kind : Math.max(1, kind)
      if (slot >= 0) {
        const bar = Buffer.alloc(80),
          view = new DataView(bar.buffer, bar.byteOffset, bar.byteLength)
        const uvx = (slot % 8) * 256,
          uvy = Math.floor(slot / 8) * 80
        for (let j = 0; j < 4; j++) {
          const left = j === 0 || j === 3,
            top = j >= 2
          view.setFloat32(j * 20, left ? -3.36 : 3.36, true)
          view.setFloat32(j * 20 + 4, -5.18, true)
          view.setFloat32(j * 20 + 8, top ? 4.6 : 2.52, true)
          view.setUint16(j * 20 + 12, quant((uvx + (left ? 3 : 253)) / 2048), true)
          view.setUint16(j * 20 + 14, quant(1 - (uvy + (top ? 3 : 77)) / 2048), true)
          view.setUint32(j * 20 + 16, 0x27ffffff, true)
        }
        writeSync(fd, bar)
      }
      for (let level = 0; level < (flat ? 1 : 4); level++) {
        let idx = lod(id, L, v, orig, level, ink)
        if (slot >= 0) {
          const all = new Uint32Array(idx.length + 6)
          all.set(idx)
          all.set([n, n + 1, n + 2, n, n + 2, n + 3], idx.length)
          idx = all
        }
        if (level && idx.length === part.level.at(-1)[1]) {
          part.level.push(part.level.at(-1))
          continue
        }
        const tmp = new Uint32Array(idx.length)
        for (let j = 0; j < idx.length; j++)
          tmp[j] = (idx[j] < n ? packed.lookup[idx[j]] : packed.count + idx[j] - n) + vertexBase
        part.level.push([off, tmp.length])
        indexBlocks.push(tmp)
        off += tmp.byteLength
      }
      vertexBase += packed.count + (slot >= 0 ? 4 : 0)
    }
    console.log(pack, vertexBase, Math.round(off / 1e6))
  }
  for (const part of indexBlocks) writeSync(fd, part)
  closeSync(fd)
  writeFileSync(
    join(P, 'index.json'),
    JSON.stringify({ revision: map.revision, vertices: vertexBase, indices: off, geo, forests, atlas }),
  )
  console.log('done', Date.now() - t0, 'ms', vertexBase * 20 + off)
}
