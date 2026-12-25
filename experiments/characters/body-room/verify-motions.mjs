// Whole-clip checks for the room. No browser or textures required.
import assert from 'node:assert/strict'
import { asset as bytes } from './model.mjs'
import { MeshBasicMaterial, Quaternion, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { bindActor } from './actor.js'
import { departments } from './motions.js'
import { emptyPose } from '../../../src/game/body-profile.ts'
const loader = new GLTFLoader()
loader.register(() => ({ name: 'textures-off', loadMaterial: async () => new MeshBasicMaterial() }))
const asset = await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length), '')
const actor = bindActor(asset)
const { clips, bones, marks } = actor,
  body = asset.scene.getObjectByName('Body')
const sample = (clip, time, tailMotion = 1, pose = emptyPose()) => actor.sample({ clip, time, tailMotion, pose })
const point = (id) => marks.find((m) => m.id === id).current
const angle = (a, b) => a.clone().normalize().angleTo(b.clone().normalize())
const tip = () =>
  actor
    .position('Tail4')
    .sub(actor.position('Hips'))
    .applyQuaternion(bones.Hips.getWorldQuaternion(new Quaternion()).invert())
const pos = body.geometry.attributes.position
const sole = []
for (let i = 0; i < pos.count; i++) if (pos.getY(i) < 0.035) sole.push(i)
function floor() {
  let height = Infinity
  const v = new Vector3()
  for (const id of sole) height = Math.min(height, body.getVertexPosition(id, v).y)
  return height
}
assert.equal(clips.length, 42)
assert.equal(new Set(clips.map((c) => c.label)).size, clips.length)
assert.equal(new Set(clips.map((c) => c.key)).size, clips.length)
for (const g of departments.keys()) assert.equal(clips.filter((c) => c.group === g).length, 6)
const poses = new Set()
let frames = 0,
  floorFrames = 0,
  largestStep = 0,
  stepId = '',
  groundError = 0
for (const c of clips) {
  const frameCount = Math.ceil(36 * c.duration)
  let prev,
    start,
    peak = 0,
    highest = -1,
    lowTail = 1,
    highTail = -1
  const result = []
  for (let i = 0; i <= frameCount; i++) {
    const t = i / frameCount
    sample(c.id, t * c.duration)
    frames++
    const snapshot = actor.capture()
    if (i === 0) start = snapshot
    for (const [k, q] of snapshot.rotation.entries()) {
      assert.ok(Math.abs(q.length() - 1) < 0.0001, c.label + ' invalid ' + actor.names[k])
      if (prev) {
        const step = angle(q, prev.rotation[k])
        if (step > largestStep) {
          largestStep = step
          stepId = c.key + '/' + actor.names[k]
        }
        assert.ok(step < 0.66, c.label + ' frame discontinuity ' + actor.names[k] + ' ' + t + ' ' + step)
      }
      peak = Math.max(peak, angle(q, start.rotation[k]))
      if (i === frameCount && c.id >= 4)
        assert.ok(angle(q, start.rotation[k]) < 0.0001, c.label + ' seam ' + actor.names[k])
    }
    assert.ok(snapshot.weights.every((w) => Number.isFinite(w)))
    assert.ok(marks.every((m) => Number.isFinite(m.current.lengthSq())))
    if (c.id >= 4 && i % 3 === 0) {
      const height = floor()
      highest = Math.max(highest, height)
      floorFrames++
      assert.ok(height > -0.002, c.label + ' buried ' + height)
      if (c.key !== 'jump') {
        groundError = Math.max(groundError, Math.abs(height))
        assert.ok(height < 0.002, c.label + ' floating ' + height)
      }
    }
    if (i % 9 === 0) {
      for (const k of ['Head', 'HandL', 'HandR', 'FootL', 'FootR', 'Tail4'])
        result.push(
          actor
            .position(k)
            .toArray()
            .map((x) => Math.round(x * 1000)),
        )
    }
    const lateral = tip().x
    lowTail = Math.min(lowTail, lateral)
    highTail = Math.max(highTail, lateral)
    if (c.key === 'flourish') {
      for (const k of ['PalmL', 'ThumbTipL', 'MiddleTipL', 'PinkyTipL']) {
        for (const j of ['Tail2', 'Tail3', 'Tail4']) {
          assert.ok(point(k).distanceTo(actor.position(j)) > 0.105, 'tail too close to hand')
        }
      }
    }
    prev = snapshot
  }
  if (c.key === 'jump') assert.ok(highest > 0.19 && highest < 0.3)
  assert.ok(peak > 0.08, c.label + ' no change')
  poses.add(JSON.stringify(result))
  // Different seek histories, including viewing a different motion, must not
  // affect the same playhead position. Tail comparison must isolate the tail.
  const t = c.duration * c.poster
  sample(c.id, t)
  const original = actor.capture()
  sample((c.id + 2) % clips.length, 0.18)
  sample(c.id, t)
  const repeat = actor.capture()
  sample(c.id, t, 0)
  const muted = actor.capture()
  for (const [i, q] of original.rotation.entries()) {
    assert.ok(angle(q, repeat.rotation[i]) < 1e-6, c.label + ' scrub drift')
    if (!/^(Tail|Fluke)/.test(actor.names[i]))
      assert.ok(angle(q, muted.rotation[i]) < 1e-6, c.label + ' tail leakage')
  }
  if (c.key === 'flourish' || c.key === 'rest' || c.key === 'listen') {
    console.log(c.label, 'lateral range in cm', Math.round(100 * lowTail), Math.round(100 * highTail))
    assert.ok(highTail - lowTail > 0.32)
  }
}
assert.equal(poses.size, clips.length)
sample(-1, 0)
const bind = actor.capture()
sample(-1, 0, 1.4)
assert.deepEqual(actor.capture(), bind)
const clip = clips.find((c) => c.key === 'flourish')
for (const intensity of [0, 1, 1.4]) {
  for (let i = 0; i <= 100; i++) {
    const t = (clip.duration * i) / 100
    sample(clip.id, t, intensity)
    const point = actor.position('Tail4'),
      hand = actor.position('HandL')
    assert.ok(hand.distanceTo(actor.position('Tail3')) > 0.1)
    const pose = emptyPose()
    pose.targets.Tail4 = point.toArray()
    sample(clip.id, t, intensity, pose)
    assert.ok(point.distanceTo(actor.position('Tail4')) < 0.0001)
  }
}
console.log({
  clips: clips.length,
  frames,
  floorFrames,
  groundErrorMm: (groundError * 1000).toFixed(4),
  maxStepDegrees: ((largestStep * 180) / Math.PI).toFixed(2),
  stepId,
})
