import { publicSelection } from '../server/project.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import poses from '../studio/quest3/deepseek/face/v4-poses.json' with { type: 'json' }
import { comparisons, replay, draft } from './fixtures/speech-smile.mjs'
import { samplePerformance } from '../src/game/performance.mjs'
import { layerFace } from '../src/game/deepseek-performance.ts'
import { Box3, Ray, Vector3 } from 'three'
import { composeDeepSeekFace, faceTargets, headV3Targets } from '../src/game/deepseek-face.ts'

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
const root = (await io.read(publicSelection.avatar.url.slice(1))).getRoot()
const mesh = name => root.listNodes().find(n => n.getName() === name).getMesh()
const face = mesh('Face')
const names = face.getExtras().targetNames
const primitive = face.listPrimitives()[0]

test('Face V5.1 ships the paired face and outline, with the original clips padded at rest', () => {
  assert.deepEqual([...names].sort(), Object.keys(faceTargets).sort())
  assert.deepEqual(new Set(names.slice(0, 21)), new Set(Object.keys(headV3Targets)))
  assert.equal(root.listNodes().find(n => n.getName() === 'Face').getSkin().listJoints().length, 111)
  const outline = mesh('Head | Line').getExtras().targetNames
  assert.equal(new Set(outline).size, 38)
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
// Pinch brackets move through the skin by design. Check their winding separately.
const bracketStart = 13389
const detail = Array.from({ length: 36 }, () => new Vector3())
const inner = [], brackets = []
const triangles = [], oral = []
const extension = Array.from({ length: basis.length / 3 - 13425 }, () => new Vector3())
const glint = Array.from({ length: 33 }, () => new Vector3())
const indices = primitive.getIndices().getArray()
for (let i = 0; i < indices.length; i += 3) {
  const ids = Array.from(indices.subarray(i, i + 3))
  const vertices = ids.map(id => points[id - first])
  if (ids.every(id => id >= 4188 && id < end)) inner.push(vertices)
  if (ids.every(id => id >= bracketStart && id < bracketStart + detail.length)) brackets.push(ids.map(id => detail[id - bracketStart]))
  const full = ids.map(id => points[id - first] ?? extension[id - 13425] ?? glint[id - 13356])
  if (full.every(Boolean)) oral.push({ vertices: full, box: new Box3() })
  if (vertices.every(Boolean)) triangles.push({ vertices, box: new Box3() })
}
assert.equal(oral.length, 3264)
assert.equal(triangles.length, 868)
assert.equal(inner.length, 196)
assert.equal(brackets.length, 32)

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

function deform(vertices, start, pose) {
  vertices.forEach((v, i) => v.fromArray(basis, 3 * (start + i)))
  for (const [name, weight] of Object.entries(pose)) {
    if (!weight) continue
    const offset = deltas[names.indexOf(name)]
    vertices.forEach((v, i) => v.addScaledVector(delta.fromArray(offset, 3 * (start + i)), weight))
  }
}

function mouthIntersects(pose, trianglesToCheck = triangles) {
  deform(points, first, pose)
  if (trianglesToCheck === oral) {
    deform(extension, 13425, pose)
    deform(glint, 13356, pose)
  }
  return intersects(trianglesToCheck)
}

function intersects(triangles) {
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
  const failures = []
  for (let i = 0; i <= 100; i++) {
    const pose = mix(hold, slip, i / 100)
    if (mouthIntersects(pose)) failures.push(i)
    const staged = { ...pose, 'Lip.Pinch': Math.max(0, 1 - i / 50), 'Lip.Slip.L': .95 * Math.max(0, i / 50 - 1) }
    assert.ok(!mouthIntersects(staged), 'staged at ' + i + '%')
    const right = Object.fromEntries(Object.entries(pose).map(([name, value]) =>
      [name.replace(/\.[LR]$/, side => side === '.L' ? '.R' : '.L'), value]))
    for (const speech of [undefined, { open: .35, round: .2 }]) {
      assert.ok(!mouthIntersects(composeDeepSeekFace(pose, speech)), 'left slip at ' + i + '%')
      assert.ok(!mouthIntersects(composeDeepSeekFace(right, speech)), 'right slip at ' + i + '%')
      assert.ok(!mouthIntersects(composeDeepSeekFace({ ...pose, 'Lip.Slip.R': right['Lip.Slip.R'] }, speech)),
        'both corners at ' + i + '%')
    }
  }
  assert.deepEqual(failures, Array.from({ length: 32 }, (_, i) => 55 + i))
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

function forward([a, b, c]) {
  return (b.x - a.x) * (c.y - a.y) > (b.y - a.y) * (c.x - a.x)
}

function checkMouth(weights, label) {
  assert.ok(!mouthIntersects(weights), 'tissue ' + label)
  deform(detail, bracketStart, weights)
  assert.ok(brackets.every(forward), 'pinch detail fold ' + label)
  assert.ok(inner.every(forward), 'inner fold ' + label)
  // Blender's last Mouth | rim ring. Compare at every knot of both polylines,
  // including when the left corner has pulled the two rows sideways.
  const rim = points.slice(4146 - first, 4188 - first)
  const top = rim.slice(0, 22), bottom = [rim[0], ...rim.slice(21).reverse()]
  for (const line of [top, bottom]) {
    assert.ok(line.every((p, i) => !i || p.x < line[i - 1].x), 'rim order ' + label)
  }
  function height(line, x) {
    const i = line.findIndex(p => p.x <= x)
    if (!i) return line[0].y
    const a = line[i - 1], b = line[i]
    return a.y + (x - a.x) * (b.y - a.y) / (b.x - a.x)
  }
  for (const { x } of rim) assert.ok(height(top, x) + 1e-7 >= height(bottom, x), 'lip crossing ' + label)
}

test('a partially pinched rim cannot share the lift from the baseline or a pressed smile', () => {
  for (const lift of [{ 'Lip.Smile.L': .16, 'Lip.Smile.R': .16 }, { 'Lip.Tense': .2 }]) {
    const raw = { ...lift, 'Lip.Pinch': .3 }
    assert.ok(mouthIntersects(raw))
    for (let i = 0; i <= 100; i++) {
      const pose = { ...lift, 'Lip.Pinch': i / 100 }
      for (const speech of [undefined, { open: .02, round: .8 }, { open: .75, round: .1 }])
        checkMouth(composeDeepSeekFace(pose, speech), JSON.stringify({ pose, speech }))
    }
  }
})

test('Face V5.1 checks each rehearsal beat and the handoff to the current smile', () => {
  const phases = [0, ...draft.beats.map(([phase]) => phase), 1]
  for (const smile of [.22, 1]) {
    for (const [j, end] of phases.entries()) {
      if (!j) continue
      const from = phases[j - 1]
      for (let i = 0; i <= 100; i++) {
        const accent = samplePerformance(draft, from + (end - from) * i / 100, 1)
        const pose = layerFace({ 'Lip.Smile.L': smile, 'Lip.Smile.R': smile }, accent, true)
        for (const speech of [undefined, { open: .35, round: .2 }, { open: 1, round: .9 }]) {
          checkMouth(composeDeepSeekFace(pose, speech), [smile, j, i, speech?.open].join('/'))
        }
      }
    }
  }
})

test('all blind samples and interrupted frames use the shipped mouth with and without speech', () => {
  for (const voiced of [false, true]) for (const smile of [.22, 1]) {
    const cases = [...Object.values(comparisons).map(take => ({ take })),
      ...[10, 35, 97, 129, 150].map(stop => ({ stop, seriousAt: stop }))]
    for (const [j, options] of cases.entries()) {
      for (const [i, { pose, speech }] of replay({ ...options, smile, voiced }).entries()) {
        checkMouth(composeDeepSeekFace(pose, speech), [voiced, smile, j, i].join('/'))
      }
    }
  }
})

test('V5.1 teeth, tongue, lip highlights and cavity stay clear through speech and retraction', () => {
  const poses = [
    { 'Tongue.Out': 1 },
    { 'Lip.Width': 1, 'Lip.UpperUp': .34, 'Lip.LowerDown': .2, 'Teeth.Show': .56, 'Tongue.Lift': 1 },
    { 'Lip.RollUpper': .82, 'Lip.RollLower': .86 },
    { 'Lip.Open.Laugh': .28, 'Lip.Smile.L': 1, 'Lip.Smile.R': 1, 'Lip.Width': .24, 'Teeth.Show': .22 },
  ]
  for (const pose of poses) for (let i = 0; i <= 60; i++) {
    const weight = i / 60
    const speech = { weight, open: Math.sin(weight * Math.PI * 3) ** 2, round: weight }
    const weights = composeDeepSeekFace(pose, speech)
    assert.ok(!mouthIntersects(weights, oral), JSON.stringify({ pose, speech }))
  }
})
