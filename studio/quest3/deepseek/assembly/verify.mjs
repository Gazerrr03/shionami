// Check the written file against the approved component data. Joint indices
// on the head are allowed to change when binding 38-bone assets to 98 bones.
import { readFile, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { bindDeepSeekFace } from '../../../../src/game/deepseek-face.ts'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { AnimationMixer, LoopOnce } from 'three'
import sharp from 'sharp'

const [base, work] = process.argv.slice(2)
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
const bytes = await readFile(join(work, 'DeepSeek-Body-V5.glb'))
const model = (await io.readBinary(bytes)).getRoot()
const original = (await io.read(join(base, 'head-v3/DeepSeek.glb'))).getRoot()
const bodyHashes = JSON.parse(await readFile(join(base, 'body-v5/reference/BodyStreams.json')))
const frames = JSON.parse(await readFile(join(work, 'timing.json')))
const hash = a => createHash('sha256').update(a).digest('hex')
const part = (root, name) => root.listNodes().find(n => n.getMesh() && n.getName() === name).getMesh().listPrimitives()[0]
for (const [field, expected] of Object.entries(bodyHashes)) {
  const [name, att] = field.split('/')
  const p = part(model, name)
  const buf = att === 'texture' ? p.getMaterial().getBaseColorTexture().getImage()
    : att === 'indices' ? p.getIndices().getArray() : p.getAttribute(att).getArray()
  assert.equal(hash(buf), expected, field)
}
for (const name of ['Face', 'Head | Line']) {
  const shape = part(model, name)
  const ref = part(original, name)
  assert.equal(hash(ref.getIndices().getArray()), hash(shape.getIndices().getArray()))
  for (const key of ['POSITION', 'NORMAL', 'COLOR_0', 'WEIGHTS_0']) {
    if (ref.getAttribute(key)) assert.equal(hash(ref.getAttribute(key).getArray()), hash(shape.getAttribute(key).getArray()), name + key)
  }
  const morphs = p => Object.fromEntries(p.listTargets().map(t => [t.getName(), hash(t.getAttribute('POSITION').getArray())]))
  assert.deepEqual(morphs(shape), morphs(ref))
}
globalThis.self = globalThis
globalThis.createImageBitmap = async blob => {
  const { data, info } = await sharp(Buffer.from(await blob.arrayBuffer())).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  return { data, width: info.width, height: info.height }
}
const { scene, animations } = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length), '')
const face = scene.getObjectByName('Face')
assert.equal(animations.length, 4)
assert.equal(face.skeleton.bones.length, 98)
const mixer = new AnimationMixer(scene)
let start = 0, worst = 0
for (const [i, clip] of animations.entries()) {
  const count = [720, 112, 88, 108][i]
  const action = mixer.clipAction(clip)
  action.clampWhenFinished = true
  action.setLoop(LoopOnce, 1).play()
  const times = clip.tracks.find(t => t.name === 'Face.morphTargetInfluences').times
  assert.equal(times.length, count + 1)
  for (let j = 0; j < count; j++) {
    mixer.setTime(times[j])
    const expected = frames[start + j][0]
    for (const [name, idx] of Object.entries(face.morphTargetDictionary)) {
      worst = Math.max(worst, Math.abs(face.morphTargetInfluences[idx] - expected[name]))
    }
  }
  action.stop()
  start += count
}
assert.equal(start, 1028)
assert(worst < 1e-5, 'Face weights changed by ' + worst)
const driver = bindDeepSeekFace(face)
driver.apply({ 'Blink.L': 1, 'Lid.Wide.L': 1, LookSide: -.5 })
assert.equal(face.morphTargetInfluences[face.morphTargetDictionary['Lid.Wide.L']], 0)
assert.equal(face.morphTargetInfluences[face.morphTargetDictionary.LookSide], -.5)
driver.reset()
const report = { sha256: hash(bytes), bodyStreams: Object.keys(bodyHashes).length, matchesHeadV3: true,
  frames: start, maxWeightError: worst, clipNames: animations.map(c => c.name) }
for (const key of ['assembly', 'glb60', 'support', 'playback']) {
  const qa = JSON.parse(await readFile(join(work, 'qa/' + key + '.json')))
  if (key === 'assembly') assert.deepEqual(qa.failures, [])
  if (key === 'glb60') {
    assert.equal(qa.count, 2570)
    assert.deepEqual(qa.contacts, {})
  }
  if (key === 'support') assert.equal(qa.errors + qa.warnings, 0)
  if (key === 'playback') assert(qa.clips.every(c => c.moved === 30 && c.flukes === 2))
}
await writeFile(join(work, 'qa/identity.json'), JSON.stringify(report, null, 2) + '\n')
console.log(report)
