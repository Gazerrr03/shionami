// Read the packaged runtime assets through the same GLTFLoader as the app.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import sharp from 'sharp'
import validator from 'gltf-validator'
import { NodeIO } from '@gltf-transform/core'
import { AnimationMixer, LoopOnce, Vector3 } from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { bindDeepSeekFace, expandHeadV2 } from '../../../../src/game/deepseek-face.ts'

const [work, source, destination] = process.argv.slice(2)
const digest = bytes => createHash('sha256').update(bytes).digest('hex')
const reportDir = join(destination, 'review')
const baseline = JSON.parse(await readFile(join(reportDir, 'baseline.json')))
for (const [file, sha] of Object.entries(baseline.sourceSHA256)) {
  assert.equal(digest(await readFile(join(source, file))), sha)
}
globalThis.self = globalThis
globalThis.createImageBitmap = async blob => {
  const { data, info } = await sharp(Buffer.from(await blob.arrayBuffer())).ensureAlpha().raw()
    .toBuffer({ resolveWithObject: true })
  return { data, width: info.width, height: info.height }
}
async function load(folder) {
  const bytes = await readFile(join(folder, 'DeepSeek.glb'))
  const { scene, animations } = await new GLTFLoader().parseAsync(
    bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '')
  assert.equal(animations.length, 1)
  const [clip] = animations
  const mixer = new AnimationMixer(scene)
  const action = mixer.clipAction(clip)
  action.clampWhenFinished = true
  action.setLoop(LoopOnce, 1).play()
  const face = scene.getObjectByName('Face')
  assert(face?.isSkinnedMesh)
  assert.equal(face.skeleton.bones.length, 38)
  const meshData = {}
  scene.traverse(node => {
    if (!node.isMesh) return
    const g = node.geometry
    const attrs = Object.entries(g.attributes).map(([name, a]) => [name, digest(a.array)])
    meshData[node.name] = {
      ...Object.fromEntries(attrs), indices: digest(g.index.array),
      texture: node.material.map && digest(node.material.map.image.data),
    }
  })
  const track = clip.tracks.find(t => t.name === 'Face.morphTargetInfluences')
  const skeletonTracks = clip.tracks.filter(t => t !== track)
  function weights() {
    return Object.fromEntries(Object.entries(face.morphTargetDictionary).map(([k, i]) => [k, face.morphTargetInfluences[i]]))
  }
  function seek(time) {
    mixer.setTime(time)
    scene.updateMatrixWorld(true)
    face.skeleton.update()
  }
  return { bytes, meshData, track, skeletonTracks, seek, face, clip, weights }
}
const old = await load(source)
const next = await load(destination)
const { issues } = await validator.validateBytes(new Uint8Array(next.bytes), { maxIssues: 0 })
assert.equal(issues.numErrors + issues.numWarnings, 0, JSON.stringify(issues.messages.slice(0, 3)))
assert.deepEqual(old.meshData, next.meshData)
assert.equal(old.clip.name, next.clip.name)
assert.deepEqual(old.skeletonTracks, next.skeletonTracks)
assert.deepEqual(old.track.times, next.track.times)
assert.equal(next.track.times.length, 408)
assert.equal(next.face.geometry.attributes.position.count, 13389)
// Left and right can share the same animation curve. Check each morph by
// name against Blender too, so a swapped pair cannot pass on symmetry alone.
const exported = (await new NodeIO().read(join(work, 'face.glb'))).getRoot()
const shapes = exported.listMeshes()[0].listPrimitives()[0].listTargets()
assert.equal(shapes.length, next.face.morphTargetInfluences.length)
for (const target of shapes) {
  const i = next.face.morphTargetDictionary[target.getName()]
  const arr = next.face.geometry.morphAttributes.position[i].array
  const src = target.getAttribute('POSITION').getArray()
  assert.equal(arr.length, src.length)
  assert(arr.every((value, j) => value === src[j]), target.getName())
}
const frames = []
const a = new Vector3(), b = new Vector3()
const support = new Set(JSON.parse(await readFile(join(work, 'support.json'))).map(p => p.join(',')))
const corrected = new Set()
const position = next.face.geometry.attributes.position
for (let i = 0; i < position.count; i++) {
  if (support.has(a.fromBufferAttribute(position, i).toArray().join(','))) corrected.add(i)
}
assert.equal(corrected.size, baseline.cornerSupportVertices.length)
let outside = 0
for (const time of next.track.times) {
  old.seek(time)
  next.seek(time)
  assert.deepEqual(next.face.skeleton.boneMatrices, old.face.skeleton.boneMatrices)
  const expanded = expandHeadV2(old.weights())
  const actual = next.weights()
  assert.deepEqual(actual, Object.fromEntries(Object.keys(actual).map(name => [name, expanded[name]])))
  let peak = 0
  for (let i = 0; i < next.face.geometry.attributes.position.count; i++) {
    old.face.getVertexPosition(i, a)
    next.face.getVertexPosition(i, b)
    const d = a.distanceToSquared(b)
    if (!corrected.has(i)) outside = Math.max(outside, d)
    peak = Math.max(peak, d)
  }
  frames.push(1000 * Math.sqrt(peak))
}
const maxErrorMm = Math.max(...frames)
const maxOutsideSupportMm = 1000 * Math.sqrt(outside)
assert(maxErrorMm <= 1.1 && maxOutsideSupportMm <= .001, 'Skinned face mismatch, mm ' + maxErrorMm)
const binding = bindDeepSeekFace(next.face)
const samples = JSON.parse(await readFile(join(work, 'samples.json')))
for (const { pose, speech, weights } of samples) {
  binding.apply(pose, speech)
  assert.deepEqual(next.weights(), weights)
}
binding.reset()
assert(Object.values(next.weights()).every(v => v === 0))
const result = {
  frames: frames.length, duration: next.clip.duration, vertices: next.face.geometry.attributes.position.count,
  maxOutsideSupportMm, cornerSupportVertices: corrected.size,
  errors: issues.numErrors, warnings: issues.numWarnings, maxErrorMm, bindings: samples.length,
  bones: next.face.skeleton.bones.length, clip: next.clip.name, name: next.face.name, shapes: shapes.length,
  nonFaceTracks: next.skeletonTracks.length, equalBaseMeshes: Object.keys(next.meshData),
  sha256: digest(next.bytes),
}
console.log(result)
await writeFile(join(reportDir, 'runtime.json'), JSON.stringify({ ...result, frameMaxMm: frames }, null, 2) + '\n')
