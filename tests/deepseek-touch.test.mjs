import { publicSelection } from '../server/project.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { MeshBasicMaterial, Raycaster, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { Body } from '../src/game/body.ts'
import { DeepSeek } from '../src/game/deepseek.ts'
import { padOffset } from '../src/game/deepseek-surface.ts'

const file = await readFile(new URL('..' + publicSelection.avatar.url, import.meta.url))
const loader = new GLTFLoader()
loader.register(() => ({ name: 'skipImages', loadMaterial: async () => new MeshBasicMaterial() }))
const ray = (x, y) => new Raycaster(new Vector3(x, y, 1), new Vector3(0, 0, -1))

async function scene(hz = 60) {
  const data = await loader.parseAsync(
    file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength),
    '',
  )
  const actor = new DeepSeek(data, { value: 0 }),
    body = new Body(actor),
    s = body.senses,
    t = body.touches
  const eyes = new Vector3(0, 1.54, 1.26)
  const tick = (frames, input = () => {}, reduced = false) => {
    for (let i = 0; i < frames; i++) {
      s.begin()
      input(i)
      body.update(1 / hz, eyes, reduced)
      actor.updateMatrixWorld(true)
    }
  }
  tick(Math.round(hz * 0.75))
  const face = actor.getObjectByName('Face')
  const key = (n) => face.morphTargetInfluences[face.morphTargetDictionary[n]]
  const hit = (x, y) => t.surface.pick(ray(x, y), Infinity)
  return { actor, body, s, t, tick, eyes, key, hit }
}

test('actual rendered surfaces distinguish hair, cheek, fin, shoulder, sleeve, apron, dress and exposed shin', async () => {
  const { t, hit } = await scene()
  // After lifting the V6 shoulder back toward natural height (+2.5cm), back locks remain visible right above it.
  for (const [x, y, zone] of [
    [0.066, 1.44, 'cheek'],
    [0.19, 1.47, 'fin'],
    [0.019, 1.596, 'crown'],
    [0.14, 1.31, 'crown'],
    [0.16, 1.254, 'shoulder'],
    [0.25, 0.87, 'sleeve'],
    [0.045, 1.03, 'apron'],
    [0.08, 0.7, 'skirt'],
    [0.095, 0.2, 'leg'],
    [0.061, 1.177, 'chest'],
  ]) {
    const h = hit(x, y)
    assert.equal(h?.zone, zone)
    assert.equal(t.surface.near(h.point)?.zone, zone)
    assert.equal(t.surface.pick(ray(x, y), 0.2), undefined)
    const correction = padOffset(h, h.point, 0.009, new Vector3())
    assert(Math.abs(correction.length() - 0.009) < 0.00001)
  }
  assert.equal(t.surface.near(new Vector3(0, 1.04, 0)), undefined)
})

test('brushing the upper torso or back keeps contact without a recoil or a grip, then the apron responds', async () => {
  const { t, tick, hit, s } = await scene()
  const back = new Raycaster(new Vector3(0.065, 1.03, -1), new Vector3(0, 0, 1))
  for (const [zone, pointer] of [['chest', ray(0.061, 1.177)], ['hip', back]]) {
    const h = t.surface.pick(pointer, Infinity)
    assert.equal(h?.zone, zone)
    t.press(h, pointer.ray)
    for (const action of ['touch', 'stroke', 'pinch']) t.trigger(h, action)
    tick(24, () => s.right.input(h.point, h.point))
    assert.equal(s.right.hit?.zone, zone)
    assert.equal(s.right.age, 0)
    assert(!t.held && !t.active && !t.fold.offset)
    assert.equal(t.label, '')
  }
  assert.equal(s.recent, undefined)
  assert.equal(t.takeLine(), undefined)
  const apron = hit(0.045, 1.03).point
  tick(8, () => s.right.input(apron, apron))
  assert.match(t.label, /腰腹围裙 · 轻触/)
})

test('a shoulder tap acknowledges an existing gaze but waits for the head before turning from behind', async () => {
  for (const sign of [1, -1]) {
    const { eyes, t, hit, tick, actor, key } = await scene()
    const shoulder = hit(0.16, 1.254)
    eyes.set(0, 1.54, sign * 1.26)
    tick(58)
    assert(Math.abs(actor.rotation.y) < 0.01)
    t.trigger(shoulder, 'touch')
    tick(12)
    assert(Math.abs(actor.rotation.y) < 0.01)
    assert(key('LookSide') > 0.44)
    tick(80)
    if (sign < 0) assert(Math.abs(actor.rotation.y) > 1.8)
    else assert(Math.abs(actor.rotation.y) < 0.01)
  }
})

test('a cloth pinch is bounded, reversible and separate from the next protest, even while speaking', async () => {
  const { actor, body, s, t, tick, hit, key } = await scene()
  const h = hit(0.049, 1.008),
    pointer = ray(0.049, 1.008)
  const pos = () => h.mesh.geometry.attributes.position
  const rest = new Vector3().fromBufferAttribute(pos(), h.index)
  const ink = actor.getObjectByName('Skirt_|_Line') ?? actor.getObjectByName('Body_|_Line')
  const copy = (mesh, key = 'position') => {
    const p = mesh.geometry.attributes[key],
      a = new Float32Array(p.count * 3),
      v = new Vector3()
    for (let i = 0; i < p.count; i++) v.fromBufferAttribute(p, i).toArray(a, i * 3)
    return a
  }
  const before = copy(ink),
    paint = copy(h.mesh, 'color')
  t.press(h, pointer.ray)
  tick(19)
  assert.match(t.label, /害羞/)
  assert.equal(s.recent, 'pinch')
  pointer.ray.origin.y += 0.07
  t.drag(pointer.ray)
  tick(19)
  const shift = new Vector3().fromBufferAttribute(pos(), h.index).sub(rest)
  assert(shift.z > 0.006 && shift.length() < 0.037 && shift.y > 0.008)
  assert.notDeepEqual(copy(ink), before)
  assert.notDeepEqual(copy(h.mesh, 'color'), paint)
  t.release(false)
  body.amplitude = 0.75
  tick(24)
  assert(key('Blush') > 0.62 && Math.abs(key('LookSide')) > 0.48)
  assert(t.hair({}).fins < -0.5)
  assert(key('Lip.Open') + key('Lip.Round') > 0.68)
  assert.match(t.takeLine(), /围裙/)
  assert(!t.takeLine())
  assert.equal(t.fold.offset, 0)
  assert.deepEqual(copy(ink), before)
  assert.deepEqual(copy(h.mesh, 'color'), paint)
  assert.deepEqual(new Vector3().fromBufferAttribute(pos(), h.index), rest)
  tick(112)
  t.press(hit(-0.044, 1.01), ray(-0.044, 1.01).ray)
  tick(50)
  assert.match(t.label, /抗议/)
  assert(t.hair({}).fins > 0.5)
  // A spontaneous blink can cover the first frame of the protest. Check
  // the gaze throughout and require the eyes to open within the next beat.
  let wide = 0
  for (let i = 0; i < 18; i++) {
    assert(Math.abs(key('LookSide')) < 0.22)
    assert(key('Lid.Wide.L') + key('Blink.L') <= 1.00001)
    wide = Math.max(wide, key('Lid.Wide.L'))
    tick(1)
  }
  assert(wide > 0.4)
  assert.match(t.takeLine(), /不许/)
  body.relocate()
  assert.equal(t.active || t.held, false)
  assert.equal(s.recent, undefined)
  assert.equal(t.fold.offset, 0)
})

test('live fingers and side grips require fresh closure, release on loss, and never turn a hem into abdominal context', async () => {
  for (const pad of [false, true]) {
    const { s, t, tick, hit } = await scene(72)
    const p = hit(0.049, 0.718)
      .point.clone()
      .add(new Vector3(0, 0, 0.006))
    const h = s.left
    const input = (closed) => () =>
      pad
        ? h.input(p, undefined, undefined, undefined, closed)
        : h.input(p, p, p.clone().add(new Vector3(closed ? -0.018 : -0.057, 0, 0)))
    tick(12, input(true))
    assert(!h.grabbing && !t.active)
    tick(8, input(false))
    tick(8, input(true))
    assert(h.grabbing && t.fold.offset > 0)
    assert.match(t.label, /裙摆.*捏合/)
    assert.equal(s.recent, undefined)
    tick(40)
    assert.equal(h.grabbing, false)
    assert.equal(t.fold.offset, 0)
    s.enabled = false
    tick(7, input(false))
    tick(10, input(true))
    assert.equal(t.active, false)
  }
})

test('offering a palm and switching rooms cancel an existing pull, quiet mode avoids cloth simulation', async () => {
  const { body, t, tick, hit } = await scene()
  t.press(hit(0.037, 1), ray(0.037, 1).ray)
  tick(28)
  assert(t.fold.offset > 0)
  body.palm.invite()
  tick(1)
  assert(!t.held && !t.active && body.palm.offered)
  body.relocate()
  tick(2)
  t.press(hit(0.037, 1), ray(0.037, 1).ray)
  tick(38, undefined, true)
  assert.equal(t.fold.offset, 0)
})
