import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS, EXTMeshoptCompression, KHRMeshQuantization } from '@gltf-transform/extensions'
import { joinPrimitives, dedup, prune, reorder, weld, quantize } from '@gltf-transform/functions'
import { MeshoptEncoder, MeshoptDecoder, MeshoptSimplifier } from 'meshoptimizer'
import { existsSync, readFileSync, writeFileSync, statSync, mkdirSync } from 'node:fs'
import sharp from 'sharp'
import { validateBytes } from 'gltf-validator'

await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready, MeshoptSimplifier.ready])
// Two index buffers share the same vertex data. Put the compact alternative
// in standard glTF extras, so a browser can switch detail without a reload.
function lightIndex(node, actor) {
  const primitives = node.getMesh()?.listPrimitives()
  if (primitives?.length !== 1) return
  const p = primitives[0]
  const indices = p.getIndices()
  const name = node.getName()
  // Keep thin lines and small props used for close views. The cost of these
  // meshes is local to the room, and losing the wheels or eyes is distracting.
  if (
    !indices ||
    indices.getCount() < 2700 ||
    p.listTargets().length ||
    /Collar|Reading lamp|Wires|Furin|Guitar|little blue whale|Stereo|Bicycle/.test(name)
  )
    return
  const pos = p.getAttribute('POSITION')
  const normal = p.getAttribute('NORMAL'),
    color = p.getAttribute('COLOR_0'),
    uv = p.getAttribute('TEXCOORD_0')
  const weights = [0.005, 0.005, 0.005, 0.05, 0.05, 0.05, 0.3, 0.01]
  const attrs = new Float32Array(pos.getCount() * weights.length)
  const lock = new Uint8Array(pos.getCount())
  const n = [],
    c = [],
    u = [],
    point = []
  for (let i = 0; i < lock.length; i++) {
    normal.getElement(i, n)
    color.getElement(i, c)
    uv.getElement(i, u)
    attrs.set([n[0], n[1], n[2], c[0], c[1], c[2], u[0], u[1]], i * weights.length)
    pos.getElement(i, point)
    // Protect the illustrated records and small parts around the mailbox.
    const beacon =
      name.endsWith('Headland') && Math.abs(point[0] + 18.721) < 1.8 && Math.abs(point[2] - 54.37) < 2.5
    if (beacon || u[0] > 1 || (name.endsWith('Porch') && point[2] > 6 && Math.abs(point[0]) < 4))
      lock[i] = 1
  }
  const tolerance = actor
    ? 0.0012
    : /Headland/.test(name)
      ? 0.253
      : /Leaves/.test(name)
        ? 0.078
        : /^Town/.test(name)
          ? 0.086
          : /^Bay|Ajisai|Leaves/.test(name)
            ? 0.047
            : /Porch/.test(name)
              ? 0.028
              : 0.006
  const ratio = name === 'Contour' ? 0.56 : 0.37
  const flags = ['Permissive', 'PreserveFolds', 'ErrorAbsolute']
  if (name.endsWith('Leaves')) flags.push('Prune')
  const [lite] = MeshoptSimplifier.simplifyWithAttributes(
    Uint32Array.from(indices.getArray()),
    pos.getArray(),
    3,
    attrs,
    weights.length,
    weights,
    lock,
    3 * Math.floor((indices.getCount() / 3) * ratio),
    tolerance,
    flags,
  )
  if (lite.length === 0 || lite.length > indices.getCount() * 0.89) return
  return lite
}

// Batch static parts of the same room after simplification. Keep the mug,
// guitar and chime independent. Blender retains the editable sections.
function batchRooms(doc, indices) {
  const root = doc.getRoot()
  for (const zone of ['Living', 'Dining', 'Studio', 'Shio', 'KG']) {
    const nodes = root.listNodes().filter((n) => n.getName().startsWith(zone + ' | '))
    if (nodes.length < 2) continue
    const prims = nodes.map((n) => {
      if (
        n.getWorldTranslation().some((x) => x) ||
        n.getWorldRotation()[3] !== 1 ||
        n.getWorldScale().some((x) => x !== 1) ||
        n.listChildren().length
      )
        throw Error('Cannot batch pivot ' + n.getName())
      return n.getMesh().listPrimitives()[0]
    })
    const joint = joinPrimitives(prims)
    const out = joint.getIndices().getArray(),
      lite = []
    let base = 0
    for (const [i, p] of prims.entries()) {
      const src = p.getIndices().getArray()
      const map = new Uint32Array(p.getAttribute('POSITION').getCount())
      for (const j of src) map[j] = out[base++]
      for (const j of indices.get(nodes[i]) ?? src) lite.push(map[j])
    }
    const name = zone + ' | Static'
    const group = nodes[0]
    group.setExtras({ sections: nodes.map((n) => n.getName()) })
    group.setName(name).setMesh(doc.createMesh(name).addPrimitive(joint))
    for (const n of nodes.slice(1)) n.dispose()
    indices.set(group, Uint32Array.from(lite))
  }
}
function saveIndex(node, lite) {
  const bytes = MeshoptEncoder.encodeIndexBuffer(
    new Uint8Array(lite.buffer, lite.byteOffset, lite.byteLength),
    lite.length,
    4,
  )
  node.setExtras({
    ...node.getExtras(),
    lightIndex: { count: lite.length, bytes: Buffer.from(bytes).toString('base64') },
  })
}
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  'meshopt.encoder': MeshoptEncoder,
  'meshopt.decoder': MeshoptDecoder,
})
mkdirSync('public/models/quest3', { recursive: true })
mkdirSync('public/art', { recursive: true })
const targets = process.argv.slice(2)
if (targets.some((id) => !['house', 'deepseek', 'art', 'kagurazaka'].includes(id)))
  throw Error('Expected house, kagurazaka, deepseek or art')
for (const id of targets.length ? targets : ['house', 'deepseek']) {
  if (id === 'art') continue
  const src = '.work/' + id + '.glb',
    dest = 'public/models/' + (id === 'kagurazaka' ? 'quest3/' : '') + id + '.glb'
  const check = await validateBytes(new Uint8Array(readFileSync(src)), { maxIssues: 12 })
  if (check.issues.numErrors) throw Error(JSON.stringify(check.issues))
  const doc = await io.read(src)
  if (
    !doc
      .getRoot()
      .listNodes()
      .some((n) => n.getName() === (id === 'deepseek' ? 'Contour' : 'Furin'))
  )
    throw Error('Unexpected source model. Regenerate the Blender export.')

  // Keep pivots in metres. Position quantization would put compensating scale on animated nodes.
  await doc.transform(
    dedup(),
    weld(),
    reorder({ encoder: MeshoptEncoder, target: 'size', cleanup: false }),
    quantize({
      pattern: /^(NORMAL|COLOR_0)$/,
      patternTargets: /^$/,
      quantizeNormal: 12,
      quantizeColor: 12,
      cleanup: false,
    }),
    prune({ keepLeaves: true, keepAttributes: true }),
  )
  const indices = new Map(
    doc
      .getRoot()
      .listNodes()
      .map((n) => [n, lightIndex(n, id === 'deepseek')]),
  )
  if (id === 'house' || id === 'kagurazaka') {
    batchRooms(doc, indices)
    await doc.transform(prune({ keepLeaves: true, keepAttributes: true }))
  }
  for (const node of doc.getRoot().listNodes()) {
    if (indices.get(node)) saveIndex(node, indices.get(node))
  }
  const keep = doc
    .getRoot()
    .listNodes()
    .map((n) => n.getName())
  doc.createExtension(EXTMeshoptCompression).setRequired(true)
  // Room batching and pruning can discard the declaration while keeping SHORT normals.
  if (doc.getRoot().listMeshes().some(mesh => mesh.listPrimitives().some(p => p.getAttribute('NORMAL')?.getNormalized())))
    doc.createExtension(KHRMeshQuantization).setRequired(true)
  const packed = await io.writeBinary(doc)
  const { issues } = await validateBytes(packed, { maxIssues: 12 })
  if (issues.numErrors) throw Error(JSON.stringify(issues))
  const result = (await io.readBinary(packed)).getRoot()
  for (const mesh of result.listMeshes()) {
    if (!mesh.listPrimitives()[0].getAttribute('TEXCOORD_0')) throw Error('Missing surface UVs')
  }
  const missing = keep.filter((k) => !result.listNodes().some((n) => n.getName() === k))
  if (missing.length) throw Error('Missing pivots ' + missing)
  const triangles = result
    .listMeshes()
    .flatMap((m) => m.listPrimitives())
    .reduce((acc, p) => acc + p.getIndices().getCount() / 3, 0)
  writeFileSync(dest, packed)
  console.log(id, keep.length, 'nodes', triangles, 'triangles', statSync(dest).size, 'bytes')
}
for (const id of ['komorebi', 'hoshizora', 'sleeves']) {
  const src = 'studio/art/' + id + '.png',
    dest = 'public/art/' + id + '.webp'
  if (!targets.includes('art') && existsSync(dest) && statSync(dest).mtimeMs >= statSync(src).mtimeMs)
    continue
  await sharp(src).webp({ quality: 93 }).toFile(dest)
}
