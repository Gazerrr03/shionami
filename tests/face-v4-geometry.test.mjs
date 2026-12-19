import test from 'node:test'
import assert from 'node:assert/strict'
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import poses from '../studio/quest3/deepseek/face/v4-poses.json' with { type: 'json' }
import { Box3, Ray, Vector3 } from 'three'
import { composeDeepSeekFace, faceTargets, headV3Targets } from '../src/game/deepseek-face.ts'

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
const root = (await io.read('public/models/quest3/deepseek.glb')).getRoot()
const mesh = name => root.listNodes().find(n => n.getName() === name).getMesh()
const face = mesh('Face')
const names = face.getExtras().targetNames
const primitive = face.listPrimitives()[0]

test('Face V4+ ships the paired face and outline, with the original clips padded at rest', () => {
  assert.deepEqual([...names].sort(), Object.keys(faceTargets).sort())
  assert.deepEqual(new Set(names.slice(0, 21)), new Set(Object.keys(headV3Targets)))
  assert.equal(root.listNodes().find(n => n.getName() === 'Face').getSkin().listJoints().length, 111)
  const outline = mesh('Head | Line').getExtras().targetNames
  assert.equal(new Set(outline).size, 32)
  assert.ok(outline.every(name => names.includes(name)))
  assert.equal(root.listAnimations().length, 4)
  for (const clip of root.listAnimations()) {
    const track = clip.listChannels().find(c => c.getTargetNode().getMesh() === face && c.getTargetPath() === 'weights')
    const sampler = track.getSampler()
    const weights = sampler.getOutput().getArray()
    assert.equal(weights.length, sampler.getInput().getCount() * names.length)
    assert.ok(weights.every((value, i) => (i % names.length) < 21 || value === 0))
  }
})

// Same Mouth | rim and Mouth | inside vertex groups as the Blender check.
// Evaluate the shipped triangles, including the GLB's actual triangulation.
const first = 3810, end = 4308
const basis = primitive.getAttribute('POSITION').getArray()
const deltas = primitive.listTargets().map(t => t.getAttribute('POSITION').getArray())
const points = Array.from({ length: end - first }, () => new Vector3())
const triangles = []
const indices = primitive.getIndices().getArray()
for (let i = 0; i < indices.length; i += 3) {
  const vertices = Array.from(indices.subarray(i, i + 3), id => points[id - first])
  if (vertices.every(Boolean)) triangles.push({ vertices, box: new Box3() })
}
assert.equal(triangles.length, 952)

const ray = new Ray(), hit = new Vector3(), delta = new Vector3()
function pierces(edges, [a, b, c]) {
  for (let i = 0; i < 3; i++) {
    ray.origin.copy(edges[i])
    ray.direction.subVectors(edges[(i + 1) % 3], ray.origin)
    const length = ray.direction.lengthSq()
    ray.direction.normalize()
    if (ray.intersectTriangle(a, b, c, false, hit) && hit.distanceToSquared(ray.origin) <= length) return true
  }
  return false
}

function mouthIntersects(pose) {
  points.forEach((v, i) => v.fromArray(basis, 3 * (first + i)))
  for (const [name, weight] of Object.entries(pose)) {
    if (!weight) continue
    const offset = deltas[names.indexOf(name)]
    points.forEach((v, i) => v.addScaledVector(delta.fromArray(offset, 3 * (first + i)), weight))
  }
  for (const t of triangles) t.box.setFromPoints(t.vertices)
  triangles.sort((a, b) => a.box.min.x - b.box.min.x)
  for (let i = 0; i < triangles.length; i++) {
    const { box, vertices: a } = triangles[i]
    for (let j = i + 1; j < triangles.length && triangles[j].box.min.x <= box.max.x; j++) {
      const { box: other, vertices: b } = triangles[j]
      if (!box.intersectsBox(other) || a.some(v => b.includes(v))) continue
      if (pierces(a, b) || pierces(b, a)) return true
    }
  }
  return false
}

function mix(a, b, t) {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)])
  return Object.fromEntries([...keys].map(k => [k, (a[k] ?? 0) * (1 - t) + (b[k] ?? 0) * t]))
}

test('a raw pinch to slip reproduces the known overlap, the mixer clears it on either side', () => {
  const hold = poses.B2_hold_laugh, slip = poses.B3_sweet_slip
  assert.ok(mouthIntersects(mix(hold, slip, .75)), 'the raw overlap should exercise the collision detector')
  for (let i = 0; i <= 100; i++) {
    const pose = mix(hold, slip, i / 100)
    const right = Object.fromEntries(Object.entries(pose).map(([name, value]) =>
      [name.replace(/\.[LR]$/, side => side === '.L' ? '.R' : '.L'), value]))
    for (const speech of [undefined, { open: .35, round: .2 }]) {
      assert.ok(!mouthIntersects(composeDeepSeekFace(right, speech)), 'right slip at ' + i + '%')
      assert.ok(!mouthIntersects(composeDeepSeekFace({ ...pose, 'Lip.Slip.R': right['Lip.Slip.R'] }, speech)),
        'both corners at ' + i + '%')
    }
  }
})

test('the eight reference expressions can crossfade in silence and with fixed or moving vowels', () => {
  const labels = Object.keys(poses)
  for (const [i, from] of labels.entries()) for (const to of labels.slice(i + 1)) {
    for (let frame = 0; frame <= 100; frame++) {
      const t = frame / 100
      const pose = mix(poses[from], poses[to], t)
      const moving = { open: Math.sin(t * Math.PI * 5) ** 2, round: t }
      for (const speech of [undefined, { open: .35, round: .2 }, moving]) {
        assert.ok(!mouthIntersects(composeDeepSeekFace(pose, speech)),
          from + ' → ' + to + ' at ' + frame + '% speech=' + JSON.stringify(speech))
      }
    }
  }
})
