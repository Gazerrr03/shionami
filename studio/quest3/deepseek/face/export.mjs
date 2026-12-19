// Keep the shipped V2 textures, mesh, skin and all animation timings. A
// different vertex order is a hard failure, even if the counts still match.
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { expandHeadV2, headV3Targets as faceTargets } from '../../../../src/game/deepseek-face.ts'

const [work, source, destination] = process.argv.slice(2)
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
const doc = await io.read(join(source, 'DeepSeek.glb'))
const root = doc.getRoot()
const update = (await io.read(join(work, 'face.glb'))).getRoot()

function getFace(root, name) {
  const node = root.listNodes().find(n => n.getName() === name && n.getMesh())
  const mesh = node.getMesh()
  assert.equal(mesh.listPrimitives().length, 1)
  return { node, mesh, primitive: mesh.listPrimitives()[0], names: mesh.getExtras().targetNames }
}
const old = getFace(root, 'Face')
const face = getFace(update, 'Head')
assert.deepEqual(old.primitive.getIndices().getArray(), face.primitive.getIndices().getArray())
for (const attr of ['POSITION', 'NORMAL', 'COLOR_0', 'JOINTS_0', 'WEIGHTS_0']) {
  assert.deepEqual(old.primitive.getAttribute(attr).getArray(), face.primitive.getAttribute(attr).getArray())
}
const names = Object.keys(faceTargets)
assert.deepEqual(new Set(face.names), new Set(names))
assert.deepEqual(new Set(old.names), new Set(Object.values(faceTargets).map(([src]) => src)))
assert.equal(old.node.getWeights().length, 0)
const buffer = old.primitive.getAttribute('POSITION').getBuffer()
for (const target of old.primitive.listTargets()) {
  const position = target.getAttribute('POSITION')
  target.dispose()
  position.dispose()
}
for (const name of names) {
  const shape = face.primitive.listTargets()[face.names.indexOf(name)]
  const delta = doc.createAccessor(name).setBuffer(buffer).setType('VEC3')
    .setArray(shape.getAttribute('POSITION').getArray()).setSparse(true)
  // The GLB writer derives extras.targetNames from the primitive targets.
  old.primitive.addTarget(doc.createPrimitiveTarget(name).setAttribute('POSITION', delta))
}

function migrate(weights) {
  const take = Object.fromEntries(old.names.map((name, i) => [name, weights[i]]))
  const result = expandHeadV2(take)
  return names.map(name => result[name])
}
old.mesh.setExtras({ ...old.mesh.getExtras(), targetNames: names }).setWeights(migrate(old.mesh.getWeights()))
const channels = root.listAnimations().flatMap(a => a.listChannels())
  .filter(c => c.getTargetNode() === old.node && c.getTargetPath() === 'weights')
assert.equal(channels.length, 1)
const sampler = channels[0].getSampler()
assert.equal(sampler.getInterpolation(), 'LINEAR')
const count = sampler.getInput().getCount()
const data = sampler.getOutput().getArray()
assert.equal(data.length, count * old.names.length)
const values = new Float32Array(count * names.length)
for (let i = 0; i < count; i++) {
  values.set(migrate(data.subarray(i * old.names.length, (i + 1) * old.names.length)), i * names.length)
}
sampler.getOutput().setArray(values)
await io.write(join(destination, 'DeepSeek.glb'), doc)
