// Convert fitting 15 to standard unlit glTF. The boot path has no dependency
// on the fitting room, the source GLB or the offline Chromium baker.
import { readFile, writeFile } from 'node:fs/promises'
import { execFileSync } from 'node:child_process'
import { resolve } from 'node:path'
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS, KHRMaterialsUnlit } from '@gltf-transform/extensions'
import { prune } from '@gltf-transform/functions'
import { Matrix4, Vector3, MathUtils } from 'three'
import sharp from 'sharp'
import { MeshoptSimplifier, MeshoptEncoder } from 'meshoptimizer'
import { createHash } from 'node:crypto'

const dir = resolve(process.argv[2] || '.work/whale-runtime-15')
const load = (file) => readFile(resolve(dir, file))
const { parts, bones, pixels } = JSON.parse(await load('parts.json'))
const bytes = await load('parts.bin')
const array = ([start, length], type = Float32Array) =>
  new type(bytes.buffer.slice(bytes.byteOffset + start, bytes.byteOffset + start + length))
const samples = array(pixels, Uint8Array)
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
// This import needs the original skeleton and clip bytes, even after a later
// release replaces the active avatar. The archived V5.1 rig lives in Git at
// sourceRevision; never pick up the current runtime GLB.
const manifest = JSON.parse(
  await readFile('studio/characters/whale-01/character.json', 'utf8'),
)
const source = process.argv[3]
  ? await readFile(process.argv[3])
  : execFileSync(
      'git',
      ['show', `${manifest.sourceRevision}:${manifest.sourceModel.repositoryPath}`],
      { maxBuffer: 64 * 1024 * 1024 },
    )
if (
  createHash('sha256').update(source).digest('hex') !==
  '9ec529f9095997744073462ad4d4fe095b2b208f9dacb69b27e730e34ee16701'
)
  throw Error('Expected the archived V5.1 rig for fitting 15')
const doc = await io.readBinary(source)
await Promise.all([MeshoptSimplifier.ready, MeshoptEncoder.ready])
const root = doc.getRoot(),
  buffer = root.listBuffers()[0],
  unlit = doc.createExtension(KHRMaterialsUnlit)
const node = (name) => root.listNodes().find((n) => n.getName() === name)
const skin = node('Face').getSkin(),
  joints = skin.listJoints()
const V = () => new Vector3(),
  M = () => new Matrix4()
const index = Object.fromEntries(bones.map((b, i) => [b.name, i]))
const skinFrames = bones.map(({ world, inverse, position, name }, i) => {
  if (joints[i].getName().replaceAll('.', '') !== name) throw Error('Wrong skin order: ' + name)
  // Keep translations from the new skeleton. Only the hips have a translation track.
  if (name !== 'Hips') joints[i].setTranslation(position)
  return M().fromArray(world).multiply(M().fromArray(inverse))
})
skin.getInverseBindMatrices().setArray(new Float32Array(bones.flatMap((b) => b.inverse)))
const attribute = (type, data, normalized = false) =>
  doc.createAccessor().setBuffer(buffer).setType(type).setNormalized(normalized).setArray(data)
const indices = (a) => attribute('SCALAR', a.some((n) => n > 65535) ? new Uint32Array(a) : new Uint16Array(a))
const texture = await load('atlas.rgba'),
  size = 2048
// Inpaint empty cutout pixels inside the Skirt atlas region (x: 0..2048, y: 0..632)
// vertically along each pleat column so the tail-opening cloth web shares the exact
// Skirt pleat texture and back-lit navy shading with zero seam or brightness jump.
for (let x = 0; x < size; x++) {
  for (let y = 0; y < 632; y++) {
    const off = (y * size + x) * 4
    if (texture[off + 3]) continue
    let yTop = -1,
      yBot = -1
    for (let u = y - 1; u >= 0; u--) {
      if (texture[(u * size + x) * 4 + 3]) { yTop = u; break }
    }
    for (let d = y + 1; d < 632; d++) {
      if (texture[(d * size + x) * 4 + 3]) { yBot = d; break }
    }
    if (yTop < 0 && yBot < 0) continue
    if (yTop >= 0 && yBot >= 0) {
      const t = (y - yTop) / (yBot - yTop)
      const a = (yTop * size + x) * 4,
        b = (yBot * size + x) * 4
      for (let c = 0; c < 3; c++) texture[off + c] = Math.round(texture[a + c] * (1 - t) + texture[b + c] * t)
      texture[off + 3] = 255
    } else {
      const src = ((yTop >= 0 ? yTop : yBot) * size + x) * 4
      texture.copy(texture, off, src, src + 4)
    }
  }
}
// Dilate the edge texels into the gutter for filtered sampling. Keep the
// panel and button vertex colours in a white patch of the same atlas.
for (let k = 0; k < 4; k++) {
  const before = Buffer.from(texture)
  for (let i = 0; i < texture.length; i += 4) {
    if (before[i + 3]) continue
    for (let delta of [-4, 4, -size * 4, size * 4]) {
      const j = i + delta
      if (before[j + 3]) {
        before.copy(texture, i, j, j + 4)
        break
      }
    }
  }
}
for (let y = 1840; y < size; y++) texture.fill(255, (y * size + 1840) * 4, (y + 1) * size * 4)
const atlas = doc
  .createTexture('Tailoring')
  .setMimeType('image/png')
  .setImage(
    await sharp(texture, { raw: { width: size, height: size, channels: 4 } })
      .png()
      .toBuffer(),
  )
for (const o of parts) {
  for (const k of ['normal', 'body', 'cloth', 'weights', 'pos', 'uv']) if (o[k]) o[k] = array(o[k])
  if (o.joints) o.joints = array(o.joints, Uint8Array)
  o.index = array(o.index, Uint32Array)
}
// The inherited face retains vertex order, all morph deltas, its outline,
// material, eyes and the four animation channels of the original character.
for (const o of parts.filter((m) => m.feature)) {
  const n = node(o.name.replaceAll('_', ' '))
  const prim = n.getMesh().listPrimitives()[0]
  if (prim.getAttribute('POSITION').getCount() !== o.n) throw Error(o.name)
  prim.setIndices(indices(o.index))
  prim.setAttribute('POSITION', attribute('VEC3', o.pos))
  prim.setAttribute('NORMAL', attribute('VEC3', o.normal))
  n.setExtras({})
}
for (const name of ['Body', 'Body | Line', 'Tail', 'Tail | Line']) node(name).dispose()
const smooth = MathUtils.smoothstep
// The study simulates its panels in JS. Transfer all visible layers to the
// eight paired dress/hem joints used by the walking and seated controllers.
const panels = ['Front', 'FrontL', 'L', 'BackL', 'Back', 'BackR', 'R', 'FrontR']
function skirtWeights({ x, y, z }) {
  // Let diagonal panels cover the outside of each knee. Only the side
  // seam is anchored to the hip, even on a high step.
  const raw = ((Math.atan2(x, z) * 4) / Math.PI + 8) % 8
  const seam = raw < 4 ? 2 : 6
  const dist = raw - seam
  const angle = Math.abs(dist) < 1 ? seam + Math.sign(dist) * smooth(Math.abs(dist), 0, 0.55) : raw
  const j = Math.floor(angle),
    t = angle - j
  const low = smooth(0.75 - y, 0, 0.155)
  const top = smooth(y, 0.93, 1.03)
  if (top === 1) return [id('Hips')]
  const mix = []
  for (const [part, w] of [
    [panels[j], 1 - t],
    [panels[(j + 1) % 8], t],
  ]) {
    mix.push(id('Skirt' + part, w * (1 - low) * (1 - top)))
    if (low > 0) mix.push(id('Hem' + part, w * low))
  }
  if (top > 0) mix.push(id('Hips', top))
  return mix
}
// Give the closing edge of a wrapped panel its own UV. Sharing a vertex
// across the two sides would paint the entire panel onto one thin stripe.
for (const o of parts.filter((o) => o.tile)) {
  const stride = o.tile[0],
    copies = new Map()
  for (let k = 0; k < o.index.length; k += 3) {
    const columns = [o.index[k] % stride, o.index[k + 1] % stride, o.index[k + 2] % stride]
    if (!columns.includes(0) || !columns.includes(stride - 1)) continue
    for (let i = k; i < k + 3; i++) {
      const v = o.index[i]
      if (v % stride !== 0) continue
      if (!copies.has(v)) copies.set(v, o.n + copies.size)
      o.index[i] = copies.get(v)
    }
  }
  if (!copies.size) continue
  for (const key of ['normal', 'pos', 'joints', 'weights', 'uv', 'body', 'cloth']) {
    if (!o[key]) continue
    const a = o[key],
      n = a.length / o.n
    const next = new a.constructor(a.length + copies.size * n)
    next.set(a)
    for (const [v, dup] of copies) {
      next.set(a.subarray(v * n, v * n + n), dup * n)
      if (key === 'uv') next[dup * 2] = a[Math.min(o.n - 1, v + stride - 1) * 2]
    }
    o[key] = next
  }
  o.n += copies.size
}
// Split `Tail · sewn facing` into its gold-piped tail collar and its outer skirt cloth web.
// The cloth web (triangles connecting outer ring 17 to the 106 Skirt cutout rim vertices)
// samples the exact Skirt atlas UVs so pleats and back-lit navy shading match Skirt seamlessly;
// the collar's outermost cloth rings also match the Skirt atlas color at their mapped UVs.
const facingIdx = parts.findIndex((o) => o.name === 'Tail · sewn facing')
const skirtPart = parts.find((o) => o.name === 'Skirt')
if (facingIdx >= 0 && skirtPart?.uv) {
  const facing = parts[facingIdx]
  const sPos = skirtPart.pos,
    sUv = skirtPart.uv,
    sN = skirtPart.n
  const projectSkirtUv = (fx, fy, fz) => {
    const best = []
    for (let j = 0; j < sN; j++) {
      const dx = fx - sPos[j * 3],
        dy = fy - sPos[j * 3 + 1],
        dz = fz - sPos[j * 3 + 2]
      const d2 = dx * dx + dy * dy + dz * dz
      if (d2 < 1e-7) return [sUv[j * 2], sUv[j * 2 + 1]]
      if (best.length < 4 || d2 < best[best.length - 1][0]) {
        best.push([d2, j])
        best.sort((a, b) => a[0] - b[0])
        if (best.length > 4) best.pop()
      }
    }
    let u = 0,
      v = 0,
      wSum = 0
    for (const [d2, j] of best) {
      const w = 1 / Math.max(1e-8, d2)
      u += sUv[j * 2] * w
      v += sUv[j * 2 + 1] * w
      wSum += w
    }
    return [u / wSum, v / wSum]
  }
  const sampleAtlasRgb = (u, v) => {
    const px = Math.min(size - 1, Math.max(0, Math.round(u * size)))
    const py = Math.min(size - 1, Math.max(0, Math.round(v * size)))
    const off = (py * size + px) * 4
    return [texture[off], texture[off + 1], texture[off + 2]]
  }
  const ringCount = 1728 // 18 rings * 96 segments
  const pipingTris = [],
    webTris = []
  for (let k = 0; k < facing.index.length; k += 3) {
    const a = facing.index[k],
      b = facing.index[k + 1],
      c = facing.index[k + 2]
    if (Math.max(a, b, c) < ringCount) pipingTris.push(a, b, c)
    else webTris.push(a, b, c)
  }
  if (webTris.length && pipingTris.length) {
    // Recolor outer collar rings (16 & 17: indices 1536..1727) from the Skirt atlas so the
    // transition right outside the gold piping matches the back-lit navy skirt tone.
    for (let i = 1536; i < ringCount; i++) {
      const [u, v] = projectSkirtUv(facing.pos[i * 3], facing.pos[i * 3 + 1], facing.pos[i * 3 + 2])
      const [r, g, b] = sampleAtlasRgb(u, v)
      const aOff = (facing.pixel + i) * 4
      const blend = i >= 1632 ? 1 : 0.72
      samples[aOff] = Math.round(samples[aOff] * (1 - blend) + r * blend)
      samples[aOff + 1] = Math.round(samples[aOff + 1] * (1 - blend) + g * blend)
      samples[aOff + 2] = Math.round(samples[aOff + 2] * (1 - blend) + b * blend)
    }
    // Build dedicated Skirt-textured cloth web part from webTris
    const used = [...new Set(webTris)].sort((a, b) => a - b)
    const remap = new Map(used.map((oldI, newI) => [oldI, newI]))
    const wn = used.length
    const wPos = new Float32Array(wn * 3),
      wNorm = new Float32Array(wn * 3),
      wUv = new Float32Array(wn * 2)
    for (let i = 0; i < wn; i++) {
      const oldI = used[i]
      const x = facing.pos[oldI * 3],
        y = facing.pos[oldI * 3 + 1],
        z = facing.pos[oldI * 3 + 2]
      wPos.set([x, y, z], i * 3)
      wNorm.set([facing.normal[oldI * 3], facing.normal[oldI * 3 + 1], facing.normal[oldI * 3 + 2]], i * 3)
      const [u, v] = projectSkirtUv(x, y, z)
      wUv.set([u, v], i * 2)
    }
    facing.index = new Uint32Array(pipingTris)
    parts.push({
      ...facing,
      name: 'Tail · skirt web',
      n: wn,
      pos: wPos,
      normal: wNorm,
      uv: wUv,
      tile: skirtPart.tile,
      index: new Uint32Array(webTris.map((v) => remap.get(v))),
    })
  }
}
const id = (name, value = 1) => [index[name], value]
const boneWorldPos = Object.fromEntries(
  bones.map((b) => [b.name, new Vector3(b.world[12], b.world[13], b.world[14])]),
)
function forearmTwistSplit(side, p, weight) {
  const f = boneWorldPos['Forearm' + side],
    h = boneWorldPos['Hand' + side]
  if (!f || !h) return [id('Forearm' + side, weight)]
  const axis = h.clone().sub(f)
  const len = axis.length()
  if (len < 1e-4) return [id('Forearm' + side, weight)]
  const u = MathUtils.clamp(p.clone().sub(f).dot(axis) / (len * len), 0, 1)
  if (u <= 0.12) return [id('Forearm' + side, weight)]
  if (u < 0.36) {
    const t = smooth(u, 0.12, 0.36)
    return [id('Forearm' + side, weight * (1 - t)), id('Twist02' + side, weight * t)]
  }
  if (u < 0.68) {
    const t = smooth(u, 0.36, 0.68)
    return [id('Twist02' + side, weight * (1 - t)), id('Twist01' + side, weight * t)]
  }
  const cuff = smooth(u, 0.84, 1) * 0.15
  return cuff > 0.005
    ? [id('Twist01' + side, weight * (1 - cuff)), id('Hand' + side, weight * cuff)]
    : [id('Twist01' + side, weight)]
}
function influences(o, i, p) {
  if (o.name === 'Whale · continuous flukes') {
    const s = Math.min(1, Math.floor(i / 96) / 100)
    const u = Math.max(0, Math.min(4, (s - 0.08) * 5))
    const lo = Math.floor(u),
      w = smooth(u - lo, 0, 1)
    return [id(lo ? 'Tail' + lo : 'Hips', 1 - w), id('Tail' + Math.min(4, lo + 1), w)]
  }
  if (o.name.includes('Shoe') && !o.skin) return [id('Foot' + o.name.at(-1))]
  // Tail · sewn facing sits inside the Skirt slot and must share skirtWeights(p)
  // so the lower border deforms seamlessly with SkirtBack* during Run instead of tearing.
  if (!o.joints || o.name.startsWith('Skirt')) return skirtWeights(p)
  const result = []
  for (let j = i * 4; j < i * 4 + 4; j++) {
    if (o.weights[j] <= 0) continue
    const jIdx = o.joints[j],
      w = o.weights[j]
    if (o.section === 'long' && (jIdx === index.ForearmL || jIdx === index.ForearmR)) {
      result.push(...forearmTwistSplit(jIdx === index.ForearmL ? 'L' : 'R', p, w))
    } else {
      result.push([jIdx, w])
    }
  }
  if (o.part === 'back') {
    const v = 0.78 * smooth(-p.z, 0.115, 0.23) * (1 - smooth(p.y, 1.08, 1.37))
    for (const item of result) item[1] *= 1 - v
    const seg = MathUtils.clamp(3 + p.x / 0.078, 1, 4.9999),
      n = Math.floor(seg)
    result.push(id('Wake' + n, v * (1 + n - seg)), id('Wake' + (n + 1), v * (seg - n)))
  }
  return result
}
function category(o) {
  if (o.name === 'Whale · continuous flukes') return 'Tail'
  if (o.part) return o.ink ? 'Locks | Line' : 'Locks'
  if (o.section === 'cap') return 'Headband'
  if (o.section === 'frill') return 'Shoulder lace'
  if (['top', 'bow', 'straps', 'collar', 'belt', 'sash'].includes(o.section)) return 'Bodice'
  if (o.section === 'sleeve' || o.section === 'long' || /^Cuff[LR](Ink)?$/.test(o.name)) {
    return o.name.endsWith('Ink') ? 'Sleeves | Line' : 'Sleeves'
  }
  if (/^Hose[LR](Ink)?$/.test(o.name)) {
    return o.name.endsWith('Ink') ? 'Hosiery | Line' : 'Hosiery'
  }
  if (/(Shoe[LR]|Buckle[LR])(Ink)?$/.test(o.name)) {
    return o.name.endsWith('Ink') ? 'Shoes | Line' : 'Shoes'
  }
  if (/^(V6Base)(Ink)?$/.test(o.name)) {
    return o.name.endsWith('Ink') ? 'Body | Line' : 'Body'
  }
  return o.name.endsWith('Ink') ? 'Skirt | Line' : 'Skirt'
}
const groups = Map.groupBy(
  parts.filter((p) => !p.feature),
  category,
)
const lut = Array.from({ length: 256 }, (_, i) =>
  Math.round(65535 * (i <= 10 ? i / 3294.6 : ((i / 255 + 0.055) / 1.055) ** 2.4)),
)
const p = V(),
  q = V(),
  normal = V(),
  inverse = M()
const bodyLoadSlots = new Set(['Body', 'Body | Line', 'Hosiery', 'Hosiery | Line', 'Shoes', 'Shoes | Line'])
for (const [name, objects] of groups) {
  const isInk = name.endsWith('| Line')
  // Keep each garment slot as one glTF node. When a slot mixes opaque trims
  // with translucent gauze/lace (e.g. Shoulder lace, Skirt), emit one primitive
  // per alpha mode so logical wardrobe slots stay intact without sorting bugs.
  const subGroups = [
    [false, objects.filter((o) => !o.transparent)],
    [true, objects.filter((o) => o.transparent)],
  ].filter(([, list]) => list.length > 0)
  const useBodyLoad = bodyLoadSlots.has(name)
  const targetKey = useBodyLoad ? 'SupportBody' : 'SupportCloth'
  const mesh = doc.createMesh(name)
  let meshHasMorph = false
  let singleStats = null

  for (const [alpha, list] of subGroups) {
    const count = list.reduce((t, o) => t + o.n, 0)
    const position = new Float32Array(count * 3),
      normals = new Float32Array(count * 3),
      uv = new Uint16Array(count * 2)
    const joint = new Uint8Array(count * 4),
      weights = new Uint8Array(count * 4),
      paint = new Uint16Array(count * 4)
    const target = new Float32Array(count * 3)
    const triangles = []
    let offset = 0,
      amount = 0
    for (const o of list) {
      for (let i = 0; i < o.n; i++) {
        const k = i + offset
        p.fromArray(o.pos, i * 3)
        normal.fromArray(o.normal, i * 3)
        const mix = influences(o, i, p).filter((x) => x[1] > 0)
        const sum = mix.reduce((s, pair) => s + pair[1], 0)
        if (!sum || mix.length > 4) throw Error(o.name + ' bad influences')
        inverse.elements.fill(0)
        let accum = 0,
          previous = 0
        for (let [b, w] of mix) {
          if (b === undefined) throw Error('joint ' + o.name)
          accum += w / sum
          const part = Math.round(accum * 255) - previous
          if (part === 0) continue
          const ix = k * 4 + weights.subarray(k * 4, k * 4 + 4).findIndex((w) => w === 0)
          joint[ix] = b
          weights[ix] = part
          previous += part
          for (let j = 0; j < 16; j++) inverse.elements[j] += skinFrames[b].elements[j] * (part / 255)
        }
        inverse.invert()
        if (o.ink) p.addScaledVector(normal, 0.00056)
        const load = useBodyLoad ? o.body : o.cloth
        if (load) {
          q.fromArray(load, i * 3).sub(V().fromArray(o.pos, i * 3))
          if (q.lengthSq() > 1e-12) {
            q.add(p).applyMatrix4(inverse)
            q.sub(V().copy(p).applyMatrix4(inverse)).toArray(target, k * 3)
            amount++
          }
        }
        p.applyMatrix4(inverse).toArray(position, k * 3)
        if (!o.skin) normal.transformDirection(inverse)
        if (normal.lengthSq() < 0.01) normal.set(0, 1, 0)
        normal.normalize().toArray(normals, k * 3)
        const a = (o.pixel + i) * 4
        const rgba = o.ink ? [40, 52, 90, 255] : o.tile ? [255, 255, 255, 255] : samples.subarray(a, a + 4)
        paint.set([lut[rgba[0]], lut[rgba[1]], lut[rgba[2]], alpha ? rgba[3] * 257 : 65535], 4 * k)
        for (let j = 0; j < 2; j++) uv[2 * k + j] = Math.round((o.uv ? o.uv[2 * i + j] : 0.95) * 65535)
      }
      for (let i = 0; i < o.index.length; i += 3) {
        const a = o.index[i] + offset,
          b = o.index[i + 1] + offset,
          c = o.index[i + 2] + offset
        if (o.ink) triangles.push(a, c, b)
        else triangles.push(a, b, c)
      }
      offset += o.n
    }
    const mat = doc
      .createMaterial(alpha && subGroups.length > 1 ? `${name} · Lace` : name)
      .setDoubleSided(!isInk)
      .setBaseColorTexture(atlas)
      .setMetallicFactor(0)
      .setRoughnessFactor(1)
      .setExtension('KHR_materials_unlit', unlit.createUnlit())
    if (alpha) mat.setAlphaMode('BLEND')
    const prim = doc.createPrimitive().setMaterial(mat).setIndices(indices(triangles))
    for (const [key, type, a, n] of [
      ['POSITION', 'VEC3', position],
      ['NORMAL', 'VEC3', normals],
      ['JOINTS_0', 'VEC4', joint],
      ['WEIGHTS_0', 'VEC4', weights, true],
      ['COLOR_0', 'VEC4', paint, true],
      ['TEXCOORD_0', 'VEC2', uv, true],
    ])
      prim.setAttribute(key, attribute(type, a, n))
    if (amount) meshHasMorph = true
    prim.setExtras({ __hasMorph: amount > 0 })
    if (meshHasMorph || amount) {
      const change = attribute('VEC3', target)
      if (amount < count * 0.6) change.setSparse(true)
      prim.addTarget(doc.createPrimitiveTarget(targetKey).setAttribute('POSITION', change))
    }
    mesh.addPrimitive(prim)
    if (subGroups.length === 1) singleStats = { count, triangles, position, paint, uv, amount }
  }
  // glTF requires identical morph target counts on every primitive of one mesh.
  if (meshHasMorph) {
    for (const prim of mesh.listPrimitives()) {
      if (!prim.listTargets().length) {
        const count = prim.getAttribute('POSITION').getCount()
        const zero = attribute('VEC3', new Float32Array(count * 3)).setSparse(true)
        prim.addTarget(doc.createPrimitiveTarget(targetKey).setAttribute('POSITION', zero))
      }
      prim.setExtras({})
    }
    mesh.setWeights([0])
  } else {
    for (const prim of mesh.listPrimitives()) prim.setExtras({})
  }
  const part = doc.createNode(name).setMesh(mesh).setSkin(skin)
  root.listScenes()[0].addChild(part)
  // Keep meshopt lightIndex only on single-primitive meshes (multi-primitive
  // nodes expand into a THREE.Group in GLTFLoader, where extras stay on Group).
  if (singleStats) {
    const { count, triangles, position, paint, uv, amount } = singleStats
    const attrs = new Float32Array(count * 5)
    for (let i = 0; i < count; i++) {
      for (let k = 0; k < 3; k++) attrs[i * 5 + k] = paint[i * 4 + k] / 65535
      attrs[i * 5 + 3] = uv[i * 2] / 65535
      attrs[i * 5 + 4] = uv[i * 2 + 1] / 65535
    }
    const [lite] = MeshoptSimplifier.simplifyWithAttributes(
      Uint32Array.from(triangles),
      position,
      3,
      attrs,
      5,
      [0.003, 0.003, 0.003, 0.05, 0.05],
      null,
      3 * Math.floor((triangles.length / 3) * 0.25),
      0.0014,
      ['PreserveFolds', 'ErrorAbsolute'],
    )
    if (lite.length && lite.length < triangles.length * 0.9) {
      const encoded = MeshoptEncoder.encodeIndexBuffer(
        new Uint8Array(lite.buffer, lite.byteOffset, lite.byteLength),
        lite.length,
        4,
      )
      part.setExtras({ lightIndex: { count: lite.length, bytes: Buffer.from(encoded).toString('base64') } })
    }
    console.log(name, count, triangles.length / 3, amount, lite.length / 3)
  } else {
    console.log(name, '(multi-prim:', subGroups.map(([a, l]) => `${a ? 'BLEND' : 'OPAQUE'}:${l.length}`).join(', '), ')')
  }
}
await doc.transform(prune({ keepAttributes: true, keepLeaves: true, keepSolidTextures: true }))
await writeFile(resolve(dir, 'avatar.glb'), await io.writeBinary(doc))
