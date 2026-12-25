import { publicSelection } from '../server/project.mjs'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { BufferGeometry, Float32BufferAttribute, Matrix4, MeshBasicMaterial, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshBVH } from 'three-mesh-bvh'
import { Body } from '../src/game/body.ts'
import { DeepSeek } from '../src/game/deepseek.ts'
import { departure, Stroll, Trail } from '../src/game/stroll.ts'

// Sample the actual skinned triangles. A joint centre can clear the dress
// while the heel, knee or ruffle still goes through it.
function patch(mesh, match) {
  const { skinIndex, skinWeight, position } = mesh.geometry.attributes
  const index = mesh.geometry.index.array
  const bones = mesh.skeleton.bones.map(b => match.test(b.name))
  const keep = Array.from({ length: position.count }, (_, i) =>
    [0, 1, 2, 3].some(k => skinWeight.getComponent(i, k) > 0 && bones[skinIndex.getComponent(i, k)]))
  const triangles = [], vertices = new Map()
  for (let i = 0; i < index.length; i += 3) {
    if (!keep[index[i]] && !keep[index[i + 1]] && !keep[index[i + 2]]) continue
    for (const id of index.subarray(i, i + 3)) {
      if (!vertices.has(id)) vertices.set(id, vertices.size)
      triangles.push(vertices.get(id))
    }
  }
  assert.ok(triangles.length, String(match))
  const geometry = new BufferGeometry(), point = new Vector3()
  const points = new Float32BufferAttribute(new Float32Array(3 * vertices.size), 3)
  geometry.setIndex(triangles)
  geometry.setAttribute('position', points)
  for (const [id, i] of vertices) point.fromBufferAttribute(position, id).toArray(points.array, i * 3)
  geometry.boundsTree = new MeshBVH(geometry)
  return () => {
    for (const [id, i] of vertices) mesh.getVertexPosition(id, point).toArray(points.array, i * 3)
    geometry.boundsTree.refit()
    geometry.boundingBox = null
    return geometry
  }
}

test('DeepSeek clears the skirt on the live walk, including the stair turn and downhill heel lift', async () => {
  const bytes = await readFile(new URL('..' + publicSelection.avatar.url, import.meta.url))
  const loader = new GLTFLoader()
  loader.register(() => ({ name: 'no-images', loadMaterial: async () => new MeshBasicMaterial() }))
  const gltf = await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length), '')
  const actor = new DeepSeek(gltf, { value: 0 })
  const body = new Body(actor), mesh = actor.getObjectByName('Body')
  let skirtMesh = mesh, best = 0
  actor.traverse(o => {
    if (!o.isSkinnedMesh || o.parent?.name !== 'Skirt') return
    const n = o.geometry.attributes.position.count
    if (n > best) { best = n; skirtMesh = o }
  })
  const dress = patch(skirtMesh, /^(Skirt|Hem)/)
  const legs = patch(mesh, /^(Thigh|Shin|Foot|Toe)/)
  const id = new Matrix4()
  const eyes = new Vector3(...departure.feet)
  eyes.y += 1.532
  actor.position.fromArray(departure.partner)
  const route = body.gait.stroll = new Stroll()
  let wait = 0, stairs = 0, slope = 0
  for (let i = 0; i < 72 * 90 && !route.finished; i++) {
    if (route.trail) {
      eyes.fromArray(route.trail.advance(actor.position.toArray()))
      eyes.y += 1.532
    }
    body.update(1 / 72, eyes, false, undefined, eyes.y - 1.532)
    // Sample more often downhill where a heel may graze the hem for just one frame.
    const downhill = actor.position.z > 11 && actor.position.z < 15
    if (i % 12 === 0 || downhill) {
      actor.updateMatrixWorld(true)
      if (body.gait.onSteps) stairs++
      if (downhill) slope++
      assert.equal(dress().boundsTree.intersectsGeometry(legs(), id), false, 'leg through dress at frame ' + i)
    }
    if (route.waiting && ++wait > 2.19 * 72) {
      route.trail = new Trail(route.waiting, actor.position.toArray())
      eyes.fromArray(route.waiting)
      eyes.y += 1.532
      wait = 0
    }
  }
  assert.ok(route.finished && stairs > 10 && slope > 100)
})
