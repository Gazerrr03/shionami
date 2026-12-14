import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile } from 'node:fs/promises'
import { Vector3, Quaternion, MeshBasicMaterial, Group } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { Body } from '../src/game/body.ts'
import { Contact, PlayerFrame } from '../src/game/contact.ts'
import { Mio } from '../src/game/mio.ts'
import { locations } from '../src/game/home.ts'
import { walk } from '../src/game/walk.ts'
import { readViewer } from '../src/world/tracking.ts'
import { prepareTurn } from '../server/mate-context.mjs'

const dt = 1 / 72
const point = (...xyz) => new Vector3(...xyz)
const eyes = point(0, 1.55, 0.45)

test('viewer pose, optional torso joints and a turned head share the XR rig', () => {
  const model = new PlayerFrame()
  const rig = new Group()
  rig.position.set(4, 0, 3)
  rig.rotation.y = Math.PI / 2
  rig.updateMatrixWorld()
  const joints = new Map([
    ['left-shoulder', point(-0.19, 1.35, 0)],
    ['right-shoulder', point(0.19, 1.35, 0)],
    ['chest', point(0, 1.26, 0)],
    ['hips', point(0, 1, 0)],
  ])
  const pose = { transform: { orientation: new Quaternion() } }
  const frame = {
    body: joints,
    getPose(position) {
      return { transform: { position } }
    },
  }
  const head = point(4, 1.55, 3)
  readViewer(model, head, pose, frame, {}, rig, dt)
  assert.equal(model.source, 'torso')
  assert.ok(model.chest.distanceTo(point(4, 1.26, 3)) < 0.0001)
  joints.delete('hips')
  readViewer(model, head, pose, frame, {}, rig, dt)
  assert.equal(model.source, 'head')
  readViewer(model, head, { ...pose, emulatedPosition: true }, frame, {}, rig, dt)
  assert.equal(model.source, 'lost')
})

function touchScene() {
  const c = new Contact()
  c.player.sample(eyes, new Quaternion(), dt, true)
  c.center.set(0, 1.05, 0)
  const at = (x, z = 0.12, y = 0) => point(x, y, z).applyQuaternion(c.rotation).add(c.center)
  const frames = (n, sample = () => {}) => {
    for (let i = 0; i < n; i++) {
      c.begin()
      sample(i)
      c.update(dt, true)
    }
  }
  const fingers = (w, x = 0, z = 0.12, y = 0) => c.left.input(at(x, 0.18), at(x, z, y), at(x + w, z, y))
  return { c, at, frames, fingers }
}

test('pinching needs a real open-to-closed transition at the abdomen, never an air pinch, drag-in or held pose', () => {
  const { c, frames, fingers } = touchScene()
  c.rotation.setFromAxisAngle(point(0, 1, 0), 1.28)
  frames(12, () => fingers(0.06, 0, 0.32))
  frames(15, () => fingers(0.015, 0, 0.32))
  frames(10, () => fingers(0.014))
  assert.equal(c.recent, undefined)
  frames(9, () => fingers(0.06))
  frames(8, () => fingers(0.014))
  assert.equal(c.recent, 'pinch')
  frames(80, () => fingers(0.014))
  assert.equal(c.reaction, 0)
  frames(3)
  frames(8, () => fingers(0.058))
  frames(5, () => fingers(0.018))
  assert.equal(c.recent, 'pinch')
  c.enabled = false
  frames(1)
  assert.equal(c.recent, undefined)
})

test('the same fingers can tap, stroke, or miss the contact shell', () => {
  const { c, frames, fingers } = touchScene()
  frames(15, () => fingers(0.06, 0, 0.12, 0.24))
  frames(15, () => fingers(0.06, 0, 0.01))
  assert.equal(c.recent, undefined)
  frames(9, () => fingers(0.055, -0.04))
  assert.equal(c.recent, 'touch')
  frames(16, (i) => fingers(0.055, -0.04 + i * 0.005))
  assert.equal(c.recent, 'stroke')
  frames(1100)
  assert.equal(c.recent, undefined)
})

test('a return hug needs two opposed palms, survives brief occlusion, and releases on hand loss', () => {
  const { c, frames, at } = touchScene()
  const pair = (x, z) => {
    c.left.input(at(-0.15, z))
    c.right.input(at(x, z))
  }
  frames(25, () => pair(-0.137, 0))
  frames(25, () => pair(0.15, 0.132))
  frames(20, () => c.left.input(at(-0.15, 0)))
  assert.equal(c.wrapped, false)
  frames(15, () => pair(0.15, -0.015))
  assert.ok(c.wrapped)
  frames(6)
  assert.ok(c.wrapped)
  c.reciprocated = true
  frames(16)
  assert.equal(c.wrapped, false)
  frames(15, () => pair(0.15, -0.015))
  assert.ok(c.wrapped)
  assert.equal(c.reciprocated, false)
})

const bytes = await readFile(new URL('../public/models/quest3/mio.glb', import.meta.url))
const loader = new GLTFLoader()
loader.register(() => ({ name: 'skip-materials', loadMaterial: async () => new MeshBasicMaterial() }))
async function scene(height = 1.55) {
  const gltf = await loader.parseAsync(
    bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length),
    '',
  )
  const actor = new Mio(gltf, { value: 0 }),
    body = new Body(actor),
    m = body.motion
  const { partner, feet } = locations.room
  actor.position.fromArray(partner)
  const eye = point(...feet)
  eye.y += height
  const dir = actor.position.clone().sub(eye).setY(0).normalize()
  actor.rotation.y = Math.atan2(-dir.x, -dir.z)
  const frame = () => {
    body.update(dt, eye, false, undefined, feet[1])
    actor.updateMatrixWorld(true)
  }
  for (let i = 0; i < 36; i++) frame()
  const start = (part, to, text) => assert.ok(m.start([{ part, to }], text, eye, feet[1], dir))
  return { body, m, actor, frame, eye, dir, start }
}

test('on the clothed character, a pinch needs two fingertips together on the moving apron', async () => {
  const { body, frame, m, eye } = await scene()
  const s = body.senses
  const at = (x, z) => point(x, -0.049, z).applyQuaternion(s.rotation).add(s.center)
  function hold(n, width, z = 0.12) {
    for (let i = 0; i < n; i++) {
      s.begin()
      s.right.input(at(0, 0.17), at(-0.024, z), width == null ? undefined : at(width - 0.024, z))
      frame()
    }
  }
  hold(9, 0.054, 0.29)
  hold(8, 0.015, 0.29)
  hold(9, 0.015)
  assert.equal(s.recent, undefined)
  hold(8, 0.055)
  hold(4, null)
  hold(9, 0.015)
  assert.notEqual(s.recent, 'pinch')
  hold(8, 0.055)
  hold(6, 0.018)
  assert.equal(s.right.hit?.zone, 'apron')
  assert.match(body.touches.label, /腰腹围裙 · 捏合/)
  assert.equal(m.snapshot(eye).touch, 'pinch')
  s.enabled = false
  hold(1, 0.018)
  assert.equal(body.touches.active, false)
  assert.equal(s.recent, undefined)
})

test('losing head tracking cancels the approach and discards hand contact', async () => {
  const { body, frame, m, eye, dir, start } = await scene()
  const s = body.senses
  const q = new Quaternion().setFromUnitVectors(point(0, 0, -1), dir)
  s.player.sample(eye, q, dt, true)
  start('both', 'shoulder', '抱抱我吧')
  frame()
  assert.ok(m.active)
  s.player.sample(eye, q, dt, false)
  frame()
  assert.equal(m.status, 'cancelled')
  assert.equal(s.active, false)
})

test('the player can accept a hug and then hug back, measured separately from Mate palms reaching behind the torso', async () => {
  const { m, body, frame, eye, dir, start } = await scene()
  start('both', 'shoulder', '抱抱我吧')
  let met = false,
    returned = false
  const s = body.senses
  for (let i = 0; i < 700 && m.active; i++) {
    s.begin()
    if (m.status === 'waiting') eye.addScaledVector(dir, 0.008)
    if (met)
      for (const side of ['left', 'right']) {
        const p = point(side === 'left' ? -0.15 : 0.15, 0, -0.02)
          .applyQuaternion(s.rotation)
          .add(s.center)
        s[side].input(p)
      }
    frame()
    if (m.status === 'contact') {
      if (!met) assert.equal(m.mutual, false)
      met = true
      for (const [n, side] of ['R', 'L'].entries()) {
        const p = body.handCenter(side, point())
        assert.ok(p.distanceTo(m.fit.goal[n]) < 0.062)
        assert.ok(p.sub(s.player.chest).dot(dir) < -0.035)
      }
    }
    if (m.mutual) {
      returned = true
      break
    }
  }
  assert.ok(met && returned)
  const snapshot = m.snapshot(eye)
  assert.equal(snapshot.mutual, true)
  assert.equal(snapshot.touch, 'wrap')
  assert.ok(!JSON.stringify(snapshot).includes('position'))
  const prompt = prepareTurn(
    { place: 'room', text: '你感觉到了吗', body: snapshot },
    { recent: [], saved: [], story: 'beach', mate: { name: 'Mate' } },
  ).prompt
  assert.match(prompt[0].content, /回抱/)
  eye.addScaledVector(dir, -0.21)
  s.begin()
  frame()
  assert.equal(m.status, 'cancelled')
  for (let i = 0; i < 72; i++) frame()
  assert.equal(s.wrapped, false)
  assert.equal(m.snapshot(eye).mutual, true)
  s.reset()
  assert.equal(m.snapshot(eye).mutual, false)
})

test('ambulatory controls can retreat from a close interaction without crossing through Mate', () => {
  const [x, y, z] = locations.room.feet
  const avoid = [x + 0.29, y, z]
  assert.ok(walk([x, y, z], -0.05, 0, avoid)[0] < x)
  assert.equal(walk([x, y, z], 0.05, 0, avoid)[0], x)
})

for (const height of [1.14, 1.45, 1.72, 2.05]) {
  test('hug uses measured contact without moving the viewpoint at eye height ' + height, async () => {
    const { body, eye, frame, dir, m, start } = await scene(height)
    const origin = eye.clone()
    const q = new Quaternion().setFromUnitVectors(point(0, 0, -1), dir)
    start('both', 'shoulder', '抱抱我吧')
    let invited = false, contact = false
    for (let i = 0; i < 750 && m.active; i++) {
      if (m.status === 'waiting') {
        invited = true
        eye.addScaledVector(dir, 0.008)
      }
      const expected = eye.clone()
      body.senses.player.sample(eye, q, dt, true)
      frame()
      assert.ok(eye.equals(expected))
      assert.equal(eye.y, origin.y)
      assert.ok(!m.mutual)
      if (m.status === 'contact') {
        assert.ok(invited)
        assert.ok(m.fit.touching && m.fit.count === 2 && m.fit.distance < 0.061)
        contact = true
      }
    }
    assert.ok(invited)
    assert.ok(Number.isFinite(m.fit.smallest))
    assert.equal(m.status, contact ? 'completed' : 'expired')
    if (height === 2.05) assert.equal(contact, false)
    if (height === 1.45) assert.equal(contact, true)
  })
}

test('disabling touch clears the current offer and rejects stale plans, but still allows a wave', async () => {
  const { body, m, start, eye, dir } = await scene()
  start('both', 'shoulder', '抱抱我吧')
  body.setTouchEnabled(false)
  assert.equal(m.status, 'cancelled')
  for (const [part, to, text] of [
    ['both', 'shoulder', '抱抱我吧'],
    ['left', 'palm', '牵手'],
    ['right', 'high', '击掌吧'],
  ]) {
    assert.equal(m.start([{ part, to }], text, eye, 0, dir), false)
    const turn = prepareTurn({ place: 'room', text, body: m.snapshot(eye) },
      { recent: [], saved: [], story: 'beach', mate: { name: 'Mate' } })
    assert.ok(!turn.tools.some((tool) => tool.name === 'compose_motion'))
  }
  start('left', 'high', '挥挥手')
  assert.ok(m.active)
})

test('stepping back from open arms cancels the offer before any contact', async () => {
  const { m, start, eye, dir, frame } = await scene()
  start('both', 'shoulder', '抱抱我吧')
  for (let i = 0; i < 400 && m.status !== 'waiting'; i++) frame()
  assert.equal(m.status, 'waiting')
  eye.addScaledVector(dir, -0.2)
  frame()
  assert.equal(m.status, 'cancelled')
  assert.equal(m.fit.reached, false)
})

test('a mutual hug survives brief occlusion but releases on sustained hand loss', async () => {
  const { m, body, start, eye, dir, frame } = await scene()
  const s = body.senses
  start('both', 'shoulder', '抱抱我吧')
  for (let i = 0; i < 700 && !m.mutual; i++) {
    s.begin()
    if (m.status === 'waiting') eye.addScaledVector(dir, 0.008)
    if (m.status === 'contact') {
      s.left.input(point(-0.15, 0, -0.02).applyQuaternion(s.rotation).add(s.center))
      s.right.input(point(0.15, 0, -0.02).applyQuaternion(s.rotation).add(s.center))
    }
    frame()
  }
  assert.ok(m.mutual)
  s.begin()
  for (let i = 0; i < 6; i++) frame()
  assert.ok(s.wrapped && m.active)
  for (let i = 0; i < 18; i++) frame()
  assert.equal(s.wrapped, false)
  assert.equal(m.status, 'released')
  assert.equal(m.fit.touching, false)
})
