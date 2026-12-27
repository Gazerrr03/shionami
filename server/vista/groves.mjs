// Offline orthographic rasterisation of the original kit meshes. The two elevations
// share their tile bounds, so a hillside can feather between the same silhouette.
import fs from 'node:fs'
import path from 'node:path'
export function bake(P, world, atlas, town) {
  // A tree kit can have one or several subfamilies. Use the exact family
  // referenced by the two far vegetation groups instead of a species alias.
  const required = new Set()
  for (const [key, , , , , , , , layer] of world.instances) {
    if (layer !== 'woods' && layer !== 'treeFar') continue
    const family = key.startsWith('copse/') ? key : key.slice(0, key.lastIndexOf('/'))
    if (!world.meshes[family] || !world.meshes[family + '/outline']) throw Error('Missing crown ' + family)
    required.add(family)
  }
  const shrub = id => /^(bush|pot|tide\/(dune|hamayu)|flowers)\/[^/]+$/.test(id)
  const shrubs = Object.keys(world.meshes).filter(shrub).length
  const dim = required.size > 24 || shrubs > 64 ? 4096 : 2048,
    scale = 2
  const split = Math.max(1, Math.ceil((4 * required.size) / (dim / 256))) * 256
  const height = split + Math.max(1, Math.ceil((4 * shrubs) / (dim / 128))) * 128
  const threshold = (split * dim) / (256 * 256)
  if (height > 8192 || threshold + 4 * shrubs > 2048) throw Error('Forest requires another sheet')
  Object.assign(atlas, { dim, split, height, threshold, tall: required.size, small: shrubs })
  const tiles = new Uint8Array(dim * height * 4)
  let tall = 0,
    small = 0
  const depth = new Float32Array(512 * 512),
    color = new Float32Array(512 * 512 * 3)
  const src = new Map(),
    species = {}
  for (let [id, [pack, start, n, tri, b]] of Object.entries(world.meshes)) {
    const low = shrub(id)
    if (!low && !required.has(id)) continue
    const side = low ? 128 : 256,
      wide = side * scale,
      grid = dim / side
    const tile = 4 * (low ? small++ : tall++),
      slot = tile + (low ? threshold : 0)
    if (tile + 3 >= (low ? ((height - split) * grid) / 128 : threshold)) throw Error('Atlas overflow')
    if (!src.has(pack)) src.set(pack, fs.readFileSync(path.join(town, pack + '.kz')))
    const data = src.get(pack)
    const v = new Float32Array(data.buffer, data.byteOffset + start, n * 6),
      rgb = new Uint8Array(v.buffer, v.byteOffset, n * 24)
    const t = new Uint32Array(v.buffer, v.byteOffset + n * 24, tri * 3)
    const cen = [0, 1, 2].map(i => (b[i] + b[i + 3]) * 0.5)
    let radius = 0
    for (let i = 0; i < v.length; i += 6)
      radius = Math.max(
        radius,
        Math.sqrt((v[i] - cen[0]) ** 2 + (v[i + 1] - cen[1]) ** 2 + (v[i + 2] - cen[2]) ** 2),
      )
    radius *= 1.065
    species[id + '/outline-lite'] = { slot, cen, radius, b, low }
    for (let orientation = 0; orientation < 4; orientation++) {
      const angle = (orientation % 2) * 1.570796 + 0.13,
        tilt = orientation > 1 ? 0.48 : 0
      const c = Math.cos(angle),
        s = Math.sin(angle),
        p = Math.cos(tilt),
        q = Math.sin(tilt)
      const coords = new Float32Array(n * 3)
      for (let i = 0; i < n; i++) {
        const x = v[i * 6] - cen[0],
          y = v[i * 6 + 1] - cen[1],
          z = v[i * 6 + 2] - cen[2],
          f = -s * x + c * y
        coords[i * 3] = wide * 0.5 * (1 + (c * x + s * y) / radius)
        coords[i * 3 + 1] = wide * 0.5 * (1 + (p * z + q * f) / radius)
        coords[i * 3 + 2] = q * z - p * f
      }
      color.fill(0)
      depth.fill(-Infinity)
      for (let i = 0; i < t.length; i += 3) {
        const a = t[i] * 3,
          b = t[i + 1] * 3,
          d = t[i + 2] * 3
        const x = coords[a],
          y = coords[a + 1],
          z = coords[a + 2]
        const ux = coords[b] - x,
          uy = coords[b + 1] - y,
          uz = coords[b + 2] - z
        const vx = coords[d] - x,
          vy = coords[d + 1] - y,
          vz = coords[d + 2] - z,
          det = ux * vy - uy * vx
        if (Math.abs(det) < 0.00001) continue
        const left = Math.ceil(x + Math.min(0, ux, vx)),
          right = Math.floor(x + Math.max(0, ux, vx))
        const bottom = Math.ceil(y + Math.min(0, uy, vy)),
          top = Math.floor(y + Math.max(0, uy, vy))
        if (left > right || bottom > top) continue
        const nx = ((uy * vz - vy * uz) * wide) / (2 * radius),
          ny = ((vx * uz - ux * vz) * wide) / (2 * radius)
        const sun = Math.max(
          0,
          ((0.48 * nx + 0.78 * ny + 0.32 * det) * Math.sign(det)) /
            (Math.sqrt(nx * nx + ny * ny + det * det) || 1),
        )
        const k = 24 * t[i] + 20
        for (let py = bottom; py <= top; py++)
          for (let px = left; px <= right; px++) {
            const j = ((px - x) * vy - (py - y) * vx) / det,
              l = ((py - y) * ux - (px - x) * uy) / det
            if (j < 0 || l < 0 || j + l > 1) continue
            const at = py * wide + px,
              h = z + j * uz + l * vz
            if (depth[at] > h) continue
            depth[at] = h
            const ao = 0.77 + 0.27 * (py / wide) + (0.08 * h) / radius
            for (let u = 0; u < 3; u++)
              color[at * 3 + u] = Math.min(255, rgb[k + u] * ao * (0.71 + 0.056 * u + sun * (0.53 - 0.07 * u)))
          }
      }
      const x0 = ((tile + orientation) % grid) * side,
        y0 = Math.floor((tile + orientation) / grid) * side + (low ? split : 0)
      for (let y = 0; y < side; y++)
        for (let x = 0; x < side; x++) {
          let k = ((y0 + y) * dim + x + x0) * 4,
            sum = 0,
            aa = 0,
            bb = 0,
            cc = 0
          for (let j = 0; j < scale; j++)
            for (let i = 0; i < scale; i++) {
              let at = (y * scale + j) * wide + x * scale + i
              if (depth[at] === -Infinity) continue
              sum++
              aa += color[at * 3]
              bb += color[at * 3 + 1]
              cc += color[at * 3 + 2]
            }
          // Premultiplied RGB keeps distant mip colour stable around transparent borders.
          tiles[k] = Math.round(aa / 4)
          tiles[k + 1] = Math.round(bb / 4)
          tiles[k + 2] = Math.round(cc / 4)
          tiles[k + 3] = Math.round((255 * sum) / 4)
        }
    }
  }
  fs.writeFileSync(path.join(P, 'groves.bin'), tiles)
  return species
}
