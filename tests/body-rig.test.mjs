import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshBasicMaterial, Vector3, Quaternion, MathUtils } from 'three'
import { avatarPath } from '../server/avatar.mjs'
import { Body } from '../src/game/body.ts'
import { DeepSeek } from '../src/game/deepseek.ts'
import { reachWrist } from '../src/game/arms.ts'
import { BodyRig } from '../src/game/body-rig.ts'
import { emptyPose, ranges, readPose } from '../src/game/body-profile.ts'
import { surfaceMarks, contactPosition } from '../src/game/body-contacts.ts'

async function load() {
  const bytes = await readFile(avatarPath)
  const loader = new GLTFLoader()
  loader.register(() => ({ name: 'textures-off', loadMaterial: async () => new MeshBasicMaterial() }))
  return loader.parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length), '')
}
const p = (o) => o.getWorldPosition(new Vector3())
const almost = (n, t = 1e-5) => assert.ok(Math.abs(n) < t, String(n))
const rotation = (bones) => Object.fromEntries(Object.entries(bones).map(([id, b]) => [id, b.quaternion.clone()]))
const distance = (a, b) => a.clone().normalize().angleTo(b.clone().normalize())
function frame(actor, edits = {}, goals = {}) {
  actor.posture = { ...emptyPose(), values: edits, targets: goals }
  actor.animate(0, 0, 0, 0, false, 0)
  actor.updateMatrixWorld(true)
}

test('the metric helper reaches the same radii as both skinned arms at 252 targets', async () => {
  const a = new DeepSeek(await load(), { value: 0 })
  for (const s of ['L', 'R']) {
    const id = s === 'L' ? 'R' : 'L',
      get = (k) => a.controls.getObjectByName(k + id)
    const { upper, lower, thigh, shin } = a.bodyRig.lengths(s)
    almost(get('Lower').position.length() - upper)
    almost(get('Hand').position.length() - lower)
    almost(get('Calf').position.length() - thigh)
    almost(get('Shoe').position.length() - shin)
    for (const length of [0.16, 0.2, 0.24, 0.28, 0.32, 0.36, 0.4])
      for (const x of [-0.2, 0, 0.2])
        for (const y of [-0.3, 0, 0.3])
          for (const z of [0.1, 0.3]) {
            const goal = get('Upper')
              .position.clone()
              .add(new Vector3(x, y, z).setLength(length))
            reachWrist(get('Upper'), get('Lower'), get('Hand'), goal, new Vector3(0.3, -0.2, 0), new Quaternion())
            a.animate(0, Number(id === 'L'), Number(id === 'R'), 0, false, 0)
            almost(p(a.bones['UpperArm' + s]).distanceTo(p(a.bones['Hand' + s])) - length)
          }
  }
})

test('world targets preserve limb lengths, hold the elbow on pinning, and distinguish impossible goals', async () => {
  const a = new DeepSeek(await load(), { value: 0 })
  a.position.set(0.37, 0.28, -0.6)
  a.rotation.y = 0.23
  frame(a)
  const anchors = Object.fromEntries(
    ['HandL', 'HandR', 'FootL', 'FootR', 'Tail4'].map((id) => [id, p(a.bones[id]).toArray()]),
  )
  const before = rotation(a.bones)
  frame(a, {}, anchors)
  for (const [id, q] of Object.entries(before)) almost(distance(q, a.bones[id].quaternion))
  const reach = p(a.bones.UpperArmL).add(new Vector3(0.18, 0.06, 0.23))
  frame(a, {}, { HandL: reach.toArray() })
  almost(a.bodyRig.result.get('HandL').error)
  const far = [2, 2, 0.1]
  frame(a, {}, { HandL: far })
  assert.ok(a.bodyRig.result.get('HandL').error > 0.5)
  const { upper, lower } = a.bodyRig.lengths('L')
  almost(p(a.bones.UpperArmL).distanceTo(p(a.bones.HandL)) - (upper + lower))
  frame(a, {}, { HandL: p(a.bones.UpperArmL).toArray(), Tail4: [0.28, 0.6, -1] })
  assert.ok([...a.bodyRig.result.values()].every((x) => Number.isFinite(x.error)))
})

test('a knee bend supports the original feet when lowering the hips, allowing independent ankle edits', async () => {
  const a = new DeepSeek(await load(), { value: 0 })
  frame(a)
  const feet = [p(a.bones.FootL), p(a.bones.FootR)]
  frame(a, { drop: 19, 'L.toe': 15 })
  for (const [i, s] of ['L', 'R'].entries()) almost(p(a.bones['Foot' + s]).distanceTo(feet[i]))
  assert.ok(distance(a.bones.ShinL.quaternion, a.bodyRig.bind.ShinL.rotation) > 0.4)
  assert.ok(distance(a.bones.ToeL.quaternion, a.bodyRig.bind.ToeL.rotation) > 0.2)
})

test('axial rotation is distributed by bind length and palm edits do not leak to the other hand', async () => {
  const { scene } = await load()
  const bones = Object.fromEntries(scene.getObjectByName('Body').skeleton.bones.map((b) => [b.name, b]))
  const rig = new BodyRig(bones)
  const before = rotation(bones)
  rig.apply({ ...emptyPose(), values: { 'L.roll': 60, 'L.grip': 84, 'L.cup': 60, 'L.lift': 8 } })
  for (const [id, deg] of [
    ['Twist02L', 20],
    ['Twist01L', 40],
    ['HandL', 60],
  ]) {
    almost(MathUtils.radToDeg(distance(before[id], bones[id].quaternion)) - deg, 0.002)
  }
  for (const [id, q] of Object.entries(before)) if (id.endsWith('R')) almost(distance(q, bones[id].quaternion))
  for (const id of ['IndexPalmL', 'Thumb01L', 'Middle02L', 'Pinky03L', 'ShoulderL'])
    assert.ok(distance(before[id], bones[id].quaternion) > 0.01)
})

test('live grip cues move real digits, reset on the next sample and do not corrupt the base animation', async () => {
  const a = new DeepSeek(await load(), { value: 0 }),
    guide = a.controls.getObjectByName('HandR')
  const read = () => {
    a.animate(0, 0, 1, 0, false, 0)
    return rotation(a.bones)
  }
  const initial = read()
  guide.morphTargetInfluences[0] = 1
  const close = read()
  const next = read()
  for (const [id, q] of Object.entries(next)) almost(distance(close[id], q))
  assert.ok(distance(close.Index01L, initial.Index01L) > 0.1)
  guide.morphTargetInfluences[0] = 0
  const released = read()
  for (const [id, q] of Object.entries(released)) almost(distance(initial[id], q))
})

test('surface samples use posed mesh vertices and remain distinct from joint centres', async () => {
  const { scene } = await load(),
    mesh = scene.getObjectByName('Body')
  const rig = new BodyRig(Object.fromEntries(mesh.skeleton.bones.map((b) => [b.name, b])))
  const marks = surfaceMarks(rig, mesh, scene.getObjectByName('Tail'))
  assert.equal(new Set(marks.map((m) => m.id)).size, 43)
  scene.updateMatrixWorld(true)
  const mark = (k) => contactPosition(marks.find((x) => x.id === k))
  const left = mark('IndexTipL'),
    right = mark('IndexTipR')
  assert.ok(left.distanceTo(p(rig.bones.Index03L)) > 0.015)
  for (const side of ['L', 'R']) for (const id of ['Heel', 'BallOut', 'BallIn']) almost(mark(id + side).y, 0.003)
  rig.apply({ ...emptyPose(), values: { 'L.IndexCurl': 77 } })
  scene.updateMatrixWorld(true)
  assert.ok(mark('IndexTipL').distanceTo(left) > 0.038)
  almost(mark('IndexTipR').distanceTo(right))
})

test('every independent channel stays finite, clamps outliers and can return to the same frame', async () => {
  const a = new DeepSeek(await load(), { value: 0 })
  frame(a)
  const base = rotation(a.bones)
  const start = Object.fromEntries(Object.entries(a.bones).map(([k, o]) => [k, p(o)]))
  for (const [key, range] of ranges) {
    const n = range.max
    frame(a, { [key]: n })
    assert.ok(
      Object.values(a.bones).every((b) => Number.isFinite(b.quaternion.length())),
      key,
    )
    assert.ok(
      Object.entries(a.bones).some(
        ([name, b]) => distance(b.quaternion, base[name]) > 1e-4 || p(b).distanceTo(start[name]) > 1e-5,
      ),
      key,
    )
    frame(a, { [key]: n + 500 })
    assert.ok(a.bodyRig.limited.has(key), key)
  }
  frame(a)
  for (const [id, q] of Object.entries(base)) almost(distance(q, a.bones[id].quaternion))
  assert.throws(() => readPose({ values: { 'L.grip': 101 }, targets: {} }))
  assert.throws(() => readPose({ values: {}, targets: { FootL: [1, 2, NaN] } }))
  assert.throws(() => readPose({ values: {}, targets: { bad: [0, 0, 0] } }))
})

test('leg and dress movement respects pinned wrists, releasing the pose clears reach reports', async () => {
  const a = new DeepSeek(await load(), { value: 0 })
  frame(a)
  const targets = Object.fromEntries(
    ['HandL', 'HandR', 'FootL', 'FootR'].map((id) => [id, p(a.bones[id]).toArray()]),
  )
  a.posture = { ...emptyPose(), values: { drop: 6 }, targets }
  a.animate(0, 0, 0, 0.16, false, 0)
  a.updateMatrixWorld(true)
  for (const [id, reached] of a.bodyRig.result) almost(p(a.bones[id]).distanceTo(reached.actual))
  assert.equal(a.bodyRig.result.size, 4)
  a.posture = undefined
  a.animate(0, 0, 0, 0, false, 0)
  assert.equal(a.bodyRig.result.size, 0)
})

test('V6.1 tail controls move the visible lobe independently, including after an avatar reload', async () => {
  const a = new DeepSeek(await load(), { value: 0 })
  const player = new Body(a)
  const gait = player.gait
  const controls = a.controls
  const first = a.bodyRig
  const measure = () => {
    const marks = surfaceMarks(a.bodyRig, a.getObjectByName('Body'), a.getObjectByName('Tail'))
    const tip = (s) => contactPosition(marks.find(m => m.id === 'Tip' + s))
    frame(a)
    const left = tip('L'), right = tip('R')
    frame(a, { 'L.fluke': 18, 'L.fan': 12 })
    assert.ok(tip('L').distanceTo(left) > 0.02)
    almost(tip('R').distanceTo(right))
    const posed = tip('L')
    a.animate(0, 0, 0, 0, false, 0)
    a.updateMatrixWorld(true)
    almost(tip('L').distanceTo(posed))
  }
  measure()
  const replacement = await load()
  const shin = replacement.scene.getObjectByName('FootL')
  shin.position.multiplyScalar(1.03)
  a.replaceAvatar(replacement)
  player.bindAvatar()
  assert.equal(player.gait, gait)
  assert.equal(a.controls, controls)
  assert.notEqual(a.bodyRig, first)
  assert.equal(a.posture.values['L.fluke'], 18)
  almost(a.bodyRig.lengths('L').shin - first.lengths('L').shin * 1.03)
  almost(controls.getObjectByName('ShoeR').position.length() - a.bodyRig.lengths('L').shin)
  measure()
})
