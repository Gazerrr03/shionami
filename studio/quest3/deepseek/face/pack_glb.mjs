/**
 * Transplant Blender-authored Face V4 morph targets onto a copy of
 * public/models/quest3/deepseek.glb (both `Face` AND synchronized `Head | Line`).
 * Preserves all 111 bones, 4 animations, materials, and all 21 legacy Head V3 targets.
 */
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import { join, resolve } from 'node:path'
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'

assert(process.argv[2] && process.argv[3], 'Usage: node pack_glb.mjs <work> <original-21-key.glb>')
const outDir = resolve(process.argv[2])
const srcGlb = resolve(process.argv[3])
assert.equal(createHash('sha256').update(fs.readFileSync(srcGlb)).digest('hex'),
  'd47f4dc6598ba92395bf9f613ab37b9c48367e72b0d75bf3e4f39fabe86cd3b2', 'Expected the original Head V3 game asset')
const dstGlb = join(outDir, 'deepseek-face-v4.glb')

const manifest = JSON.parse(fs.readFileSync(join(outDir, 'manifest.json'), 'utf8'))
const readF32 = name => {
  const buf = fs.readFileSync(join(outDir, name))
  return new Float32Array(buf.buffer, buf.byteOffset, buf.byteLength / 4)
}

const headBasis = readF32('head_basis.f32')
const lineBasis = readF32('line_basis.f32')
const headNewDeltas = readF32('head_new_deltas.f32')
const lineDeltas = readF32('line_deltas.f32')

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
const doc = await io.read(srcGlb)
const root = doc.getRoot()

function getMeshInfo(nodeName) {
  const node = root.listNodes().find(n => n.getName() === nodeName && n.getMesh())
  assert(node, `Node not found: ${nodeName}`)
  const mesh = node.getMesh()
  assert.equal(mesh.listPrimitives().length, 1, `Expected 1 primitive on ${nodeName}`)
  return { node, mesh, prim: mesh.listPrimitives()[0] }
}

// 1. Verify exact 1-to-1 vertex match on Face (13,389 verts)
const face = getMeshInfo('Face')
const facePos = face.prim.getAttribute('POSITION').getArray()
assert.equal(facePos.length, headBasis.length, 'Face vertex count mismatch')

// Build position-based index map in case Blender and GLB vertex ordering differ
const posKey = (arr, i) =>
  `${Math.round(arr[3 * i] * 1e5)},${Math.round(arr[3 * i + 1] * 1e5)},${Math.round(arr[3 * i + 2] * 1e5)}`

let maxDirectErr = 0
for (let i = 0; i < facePos.length; i++) {
  const e = Math.abs(facePos[i] - headBasis[i])
  if (e > maxDirectErr) maxDirectErr = e
}
console.log(`Face direct index max error: ${(maxDirectErr * 1000).toFixed(5)} mm`)

let faceMap = null
if (maxDirectErr > 1e-4) {
  // Fallback exact position lookup
  const map = new Map()
  const n = manifest.headVertexCount
  for (let i = 0; i < n; i++) {
    const k = posKey(headBasis, i)
    if (!map.has(k)) map.set(k, [])
    map.get(k).push(i)
  }
  faceMap = new Int32Array(n)
  for (let i = 0; i < n; i++) {
    const list = map.get(posKey(facePos, i))
    assert(list && list.length > 0, `Unmatched Face vertex ${i}`)
    faceMap[i] = list[0]
  }
  console.log('Mapped Face vertices by exact position')
}

const legacyNames = face.mesh.getExtras()?.targetNames || []
assert.deepEqual(legacyNames, manifest.legacyKeys, 'Legacy targetNames mismatch')

const faceBuffer = face.prim.getAttribute('POSITION').getBuffer()
const nFace = manifest.headVertexCount
const nNew = manifest.newKeys.length
for (let t = 0; t < nNew; t++) {
  const name = manifest.newKeys[t]
  const srcOff = t * nFace * 3
  const arr = new Float32Array(nFace * 3)
  if (!faceMap) {
    arr.set(headNewDeltas.subarray(srcOff, srcOff + nFace * 3))
  } else {
    for (let i = 0; i < nFace; i++) {
      const s = srcOff + faceMap[i] * 3
      arr[3 * i] = headNewDeltas[s]
      arr[3 * i + 1] = headNewDeltas[s + 1]
      arr[3 * i + 2] = headNewDeltas[s + 2]
    }
  }
  const acc = doc.createAccessor(name).setBuffer(faceBuffer).setType('VEC3').setArray(arr).setSparse(true)
  face.prim.addTarget(doc.createPrimitiveTarget(name).setAttribute('POSITION', acc))
}

const allFaceNames = [...legacyNames, ...manifest.newKeys]
const oldWeights = face.mesh.getWeights()
face.mesh
  .setExtras({ ...face.mesh.getExtras(), targetNames: allFaceNames })
  .setWeights([...oldWeights, ...new Array(nNew).fill(0)])

// Pad existing Face morph animation channels with 0 for the 25 new targets so legacy clips play identically!
const faceChannels = root
  .listAnimations()
  .flatMap(a => a.listChannels())
  .filter(c => c.getTargetNode() === face.node && c.getTargetPath() === 'weights')

for (const ch of faceChannels) {
  const sampler = ch.getSampler()
  const oldCount = legacyNames.length
  const newCount = allFaceNames.length
  const oldData = sampler.getOutput().getArray()
  const frames = oldData.length / oldCount
  assert(Number.isInteger(frames), 'Expected integer morph keyframes')
  const newData = new Float32Array(frames * newCount)
  for (let f = 0; f < frames; f++) {
    newData.set(oldData.subarray(f * oldCount, (f + 1) * oldCount), f * newCount)
  }
  sampler.getOutput().setArray(newData)
}
console.log(`Updated Face with ${allFaceNames.length} morph targets (${faceChannels.length} animation channels padded)`)

// 2. Synchronize Head | Line (17,888 split-normal verts -> 4,514 unique positions!)
const line = getMeshInfo('Head | Line')
const linePos = line.prim.getAttribute('POSITION').getArray()
const nLineGlb = linePos.length / 3
const nLineBlend = manifest.lineVertexCount

// Build exact lookup from rounded glTF position -> Blender Head|Line vertex index
const lineLookup = new Map()
for (let i = 0; i < nLineBlend; i++) {
  lineLookup.set(posKey(lineBasis, i), i)
}

const lineMap = new Int32Array(nLineGlb)
let exactHits = 0
for (let i = 0; i < nLineGlb; i++) {
  const k = posKey(linePos, i)
  let hit = lineLookup.get(k)
  if (hit !== undefined) {
    exactHits++
    lineMap[i] = hit
  } else {
    // Nearest neighbor fallback within 0.1mm
    const x = linePos[3 * i], y = linePos[3 * i + 1], z = linePos[3 * i + 2]
    let best = -1, bestD = 1e9
    for (let j = 0; j < nLineBlend; j++) {
      const dx = lineBasis[3 * j] - x, dy = lineBasis[3 * j + 1] - y, dz = lineBasis[3 * j + 2] - z
      const d = dx * dx + dy * dy + dz * dz
      if (d < bestD) { bestD = d; best = j }
    }
    assert(bestD < 1e-8, `Head|Line vertex ${i} failed to match (dist=${Math.sqrt(bestD) * 1000}mm)`)
    lineMap[i] = best
  }
}
console.log(`Head|Line mapped ${nLineGlb} GLB verts -> ${nLineBlend} Blender verts (exact hits: ${exactHits}/${nLineGlb})`)

const lineBuffer = line.prim.getAttribute('POSITION').getBuffer()
const nLineKeys = manifest.lineKeys.length
for (let t = 0; t < nLineKeys; t++) {
  const name = manifest.lineKeys[t]
  const srcOff = t * nLineBlend * 3
  const arr = new Float32Array(nLineGlb * 3)
  for (let i = 0; i < nLineGlb; i++) {
    const s = srcOff + lineMap[i] * 3
    arr[3 * i] = lineDeltas[s]
    arr[3 * i + 1] = lineDeltas[s + 1]
    arr[3 * i + 2] = lineDeltas[s + 2]
  }
  const acc = doc.createAccessor(`Line.${name}`).setBuffer(lineBuffer).setType('VEC3').setArray(arr).setSparse(true)
  line.prim.addTarget(doc.createPrimitiveTarget(name).setAttribute('POSITION', acc))
}
line.mesh
  .setExtras({ ...line.mesh.getExtras(), targetNames: manifest.lineKeys })
  .setWeights(new Array(nLineKeys).fill(0))

await io.write(dstGlb, doc)
const origSize = fs.statSync(srcGlb).size
const newSize = fs.statSync(dstGlb).size
console.log(`Wrote ${dstGlb} (${(newSize / 1024 / 1024).toFixed(2)} MB, delta +${((newSize - origSize) / 1024).toFixed(1)} KB)`)
