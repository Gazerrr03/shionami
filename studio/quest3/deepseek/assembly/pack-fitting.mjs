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
const id = (name, value = 1) => [index[name], value]
function influences(o, i, p) {
  if (o.name === 'Whale · continuous flukes') {
    const s = Math.min(1, Math.floor(i / 96) / 100)
    const u = Math.max(0, Math.min(4, (s - 0.08) * 5))
    const lo = Math.floor(u),
      w = smooth(u - lo, 0, 1)
    return [id(lo ? 'Tail' + lo : 'Hips', 1 - w), id('Tail' + Math.min(4, lo + 1), w)]
  }
  if (o.name.includes('Shoe') && !o.skin) return [id('Foot' + o.name.at(-1))]
  if (o.name === 'Tail · sewn facing') return [id('Hips')]
  if (!o.joints || o.name.startsWith('Skirt')) return skirtWeights(p)
  const result = []
  for (let j = i * 4; j < i * 4 + 4; j++) if (o.weights[j] > 0) result.push([o.joints[j], o.weights[j]])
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
  if (o.transparent) return o.section ? 'Shoulder lace' : 'Apron lace'
  if (o.name.endsWith('Ink')) return 'Body | Line'
  if (o.section) {
    if (['top', 'bow', 'straps', 'frill'].includes(o.section)) return 'Bodice'
    if (o.section === 'cap') return 'Headband'
    return 'Dress'
  }
  return 'Body'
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
for (const [name, objects] of groups) {
  const count = objects.reduce((t, o) => t + o.n, 0),
    isInk = name.endsWith('| Line')
  const alpha = objects[0].transparent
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
  for (const o of objects) {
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
      const load = name === 'Body' || (isInk && !o.part) ? o.body : o.cloth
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
    .createMaterial(name)
    .setDoubleSided(!isInk)
    .setBaseColorTexture(atlas)
    .setMetallicFactor(0)
    .setRoughnessFactor(1)
    .setExtension('KHR_materials_unlit', unlit.createUnlit())
  if (alpha) mat.setAlphaMode('BLEND')
  const prim = doc.createPrimitive().setMaterial(mat).setIndices(indices(triangles))
  const mesh = doc.createMesh(name).addPrimitive(prim)
  for (const [key, type, a, n] of [
    ['POSITION', 'VEC3', position],
    ['NORMAL', 'VEC3', normals],
    ['JOINTS_0', 'VEC4', joint],
    ['WEIGHTS_0', 'VEC4', weights, true],
    ['COLOR_0', 'VEC4', paint, true],
    ['TEXCOORD_0', 'VEC2', uv, true],
  ])
    prim.setAttribute(key, attribute(type, a, n))
  if (amount) {
    const key = name === 'Body' || name === 'Body | Line' ? 'SupportBody' : 'SupportCloth'
    const change = attribute('VEC3', target)
    if (amount < count * 0.6) change.setSparse(true)
    prim.addTarget(doc.createPrimitiveTarget(key).setAttribute('POSITION', change))
    mesh.setWeights([0])
  }
  const part = doc.createNode(name).setMesh(mesh).setSkin(skin)
  root.listScenes()[0].addChild(part)
  // The room already switches topology on Quest. Keep the full vertices,
  // skin and morph order for both modes. Protect UV seams and shaded trims.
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
}
await doc.transform(prune({ keepAttributes: true, keepLeaves: true, keepSolidTextures: true }))
await writeFile(resolve(dir, 'avatar.glb'), await io.writeBinary(doc))
