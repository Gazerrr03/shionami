import { publicSelection } from '../server/project.mjs'
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile } from 'node:fs/promises'
import { Vector3, Quaternion, MeshBasicMaterial, Group, Raycaster } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { Body } from '../src/game/body.ts'
import { Contact, PlayerFrame } from '../src/game/contact.ts'
import { DeepSeek } from '../src/game/deepseek.ts'
import { locations } from '../src/game/home.ts'
import { walk } from '../src/game/walk.ts'
import { HighFive } from '../src/world/high-five.ts'
import { readViewer } from '../src/world/tracking.ts'
import { contactLabel } from '../src/world/contact-view.ts'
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
  assert.ok(model.face('lips', point()).distanceTo(point(3.975, 1.46, 3)) < 0.0001)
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

const bytes = await readFile(new URL('..' + publicSelection.avatar.url, import.meta.url))
const loader = new GLTFLoader()
loader.register(() => ({ name: 'skip-materials', loadMaterial: async () => new MeshBasicMaterial() }))
async function scene(height = 1.55) {
  const gltf = await loader.parseAsync(
    bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length),
    '',
  )
  const actor = new DeepSeek(gltf, { value: 0 }),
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

test('the rendered lips approach the estimated face without moving the player, and a tall unreachable face never reports contact', async () => {
  for (const height of [1.35, 1.55, 1.75]) {
    const { actor, m, frame, eye, start } = await scene(height)
    const mesh = actor.getObjectByName('Face'),
      attr = mesh.geometry.morphAttributes.position[mesh.morphTargetDictionary['Lip.Open']]
    const ids = []
    for (let i = 0; i < attr.count; i++)
      if (point().fromBufferAttribute(attr, i).length() > 0.0001) ids.push(i)
    const begin = eye.clone()
    m.adult = true
    start('head', 'lips', '和我接吻吧')
    let closest = Infinity,
      met = false
    for (let i = 0; i < 700 && m.active; i++) {
      frame()
      if (m.fit.count) {
        const centre = point()
        for (const id of ids) centre.add(mesh.getVertexPosition(id, point()).applyMatrix4(mesh.matrixWorld))
        const distance = centre.divideScalar(ids.length).distanceTo(m.fit.goal[0])
        closest = Math.min(distance, closest)
        if (m.status === 'contact') {
          met = true
          assert.ok(distance < 0.059)
        }
      }
    }
    assert.deepEqual(eye, begin)
    if (height > 1.7) {
      assert.equal(met, false)
      assert.equal(m.status, 'expired')
    } else {
      assert.ok(met)
      assert.ok(closest < 0.052)
      assert.equal(m.status, 'completed')
    }
  }
})

test('a high tracked viewpoint can stay put or choose to lean down during the extra beat', async () => {
  for (const lean of [false, true]) {
    const { body, frame, m, eye, dir, start } = await scene(1.75)
    const q = new Quaternion().setFromUnitVectors(point(0, 0, -1), dir)
    const initial = eye.clone()
    const sample = () => body.senses.player.sample(eye, q, dt, true)
    sample()
    m.adult = true
    start('head', 'lips', '和我接吻吧')
    let waited = 0
    for (let i = 0; i < 800 && m.active; i++) {
      if (m.waitingForHeight) waited += dt
      if (lean && waited > 1.1) eye.y = Math.max(initial.y - 0.18, eye.y - 0.004)
      sample()
      frame()
    }
    assert.ok(waited >= 1.1 && waited < 1.53)
    assert.equal(m.fit.reached, lean)
    assert.equal(m.status, lean ? 'completed' : 'expired')
    if (!lean) assert.deepEqual(eye, initial)
  }
})

// The hands belong to the room. Computing these coordinates again after
// the first frame would hide any step or lean that slips out of a hug.
async function fixedHands(gap, height = 1.55) {
  const sceneAtRest = await scene(height)
  const { body, actor, eye, dir, frame } = sceneAtRest
  const s = body.senses
  eye.copy(actor.position).addScaledVector(dir, -gap)
  eye.y += height
  const q = new Quaternion().setFromUnitVectors(point(0, 0, -1), dir)
  s.player.sample(eye, q, dt, true)
  for (let i = 0; i < 10; i++) frame()
  const origin = s.center.clone(),
    rotation = s.rotation.clone()
  const at = (x, y = 0, z = -0.02) => point(x, y, z).applyQuaternion(rotation).add(origin)
  const left = at(-0.15),
    right = at(0.15)
  function hold(n, l = left, r = right) {
    for (let i = 0; i < n; i++) {
      s.begin()
      if (l) s.left.input(l, undefined, undefined, undefined, false)
      if (r) s.right.input(r, undefined, undefined, undefined, false)
      s.player.sample(eye, q, dt, true)
      frame()
    }
  }
  return { ...sceneAtRest, s, at, hold }
}

test('opposite flanks have priority over both garment hits, even during confirmation', async () => {
  const { s, body, at, hold, m } = await fixedHands(0.53)
  const a = at(-0.12, -0.06, 0.035),
    b = at(0.12, -0.06, 0.035)
  hold(10, a, b)
  assert.match(contactLabel(body), /环抱确认中/)
  assert.equal(s.recent, undefined)
  assert.ok(!s.left.action && !s.right.action && !body.touches.active && !m.active)
  hold(2, a, b)
  assert.equal(s.recent, 'wrap')
  assert.equal(m.status, 'running')
  assert.match(contactLabel(body), /环抱/)
  hold(80, a, b)
  assert.match(contactLabel(body), /回抱/)
})

test('a front touch remains independent and its label clears when the hand moves to the chest', async () => {
  const { s, body, at, hold, m } = await fixedHands(0.53)
  hold(15, at(-0.07, -0.04, 0.1), at(0.07, -0.04, 0.1))
  assert.equal(s.atWaist, true)
  assert.match(contactLabel(body), /轻触/)
  assert.ok(!s.embracing && !m.active)
  hold(1, null, at(0.05, 0.08, 0.11))
  assert.equal(s.right.hit?.zone, 'chest')
  assert.equal(s.atWaist, false)
  assert.doesNotMatch(contactLabel(body), /轻触|避让|抱/)
})

test('both local and invited hugs reach the visitor without drawing fixed hands after a moving waist', async () => {
  for (const gap of [0.39, 0.45, 0.5, 0.53, 0.58, 0.62]) {
    for (const spoken of [false, true]) {
      const { actor, m, start, eye, hold, s, body } = await fixedHands(gap)
      const initial = actor.position.clone()
      if (spoken) start('both', 'shoulder', '抱抱我吧')
      hold(72)
      for (let i = 0; i < 216; i++) {
        hold(1)
        assert.ok(s.wrapped && m.fit.touching && m.mutual, 'lost contact at ' + gap + ' m')
        assert.ok(actor.position.distanceTo(initial) < 0.001)
        for (const [j, side] of ['R', 'L'].entries())
          assert.ok(body.handCenter(side, point()).distanceTo(m.fit.goal[j]) < 0.061)
      }
      assert.equal(m.snapshot(eye).mutual, true)
      assert.equal(m.snapshot(eye).touch, 'wrap')
    }
  }
})

test('a brief tracking dropout and jitter survive, an open pair releases, stop stays stopped', async () => {
  const { m, hold, s, body, at } = await fixedHands(0.58)
  hold(80)
  hold(12, null)
  hold(3, at(-0.15, 0, 0.15))
  hold(20)
  assert.match(contactLabel(body), /回抱/)
  hold(10, at(-0.38), at(0.38))
  assert.equal(s.wrapped, false)
  assert.doesNotMatch(contactLabel(body), /回抱|贴合/)
  hold(42, null, null)
  assert.equal(m.active, false)
  assert.equal(m.status, 'released')
  hold(75)
  assert.match(contactLabel(body), /回抱/)
  m.stop()
  hold(80)
  assert.equal(m.status, 'cancelled')
  assert.ok(!m.active && !m.fit.touching)
  hold(22, null, null)
  hold(75)
  assert.match(contactLabel(body), /回抱/)
  s.enabled = false
  hold(1)
  assert.ok(!m.active && !s.wrapped && !s.reciprocated)
})

test('a taller visitor can move into reach after a wrap, but a retreat ends it without pursuit', async () => {
  const { m, hold, eye, dir, actor, body } = await fixedHands(0.69, 1.8)
  const position = actor.position.clone()
  hold(32)
  assert.ok(!m.active && !m.mutual)
  eye.addScaledVector(dir, 0.07)
  hold(90)
  assert.match(contactLabel(body), /回抱/)
  eye.addScaledVector(dir, -0.18)
  hold(1)
  assert.equal(m.status, 'cancelled')
  assert.equal(actor.position.distanceTo(position), 0)
  assert.equal(m.fit.touching, false)
})

test('hands alone cannot interrupt another track or keep starting new hugs after the hold cap', async () => {
  const { m, start, hold, s, body } = await fixedHands(0.45)
  start('both', 'high', '举起双手')
  hold(240)
  assert.ok(s.wrapped && !m.active && !m.mutual)
  hold(24, null, null)
  hold(80)
  assert.match(contactLabel(body), /回抱/)
  hold(72 * 19)
  assert.ok(s.wrapped && !m.active && !m.fit.touching)
  assert.equal(m.status, 'completed')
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

test('the actual rig only accepts the offered palm, after it rises and once per invitation', async () => {
  const {body,actor,frame} = await scene()
  const advance = frames => { for (let i=0;i<frames;i++) frame() }
  for (const signal of [undefined,'wave','palm','pat']) {
    if (signal) body.react(signal)
    advance(42)
    assert.equal(body.react('hand'),false)
  }
  body.react('five')
  advance(9)
  assert.equal(body.react('hand'),false)
  advance(36)
  assert.ok(body.acceptsHighFive('L'))
  assert.ok(!body.acceptsHighFive('R'))
  const offered = body.handCenter('L',point()).y-actor.position.y
  assert.ok(offered>1.1, 'palm height '+offered)
  assert.ok(body.react('hand'))
  assert.equal(body.react('hand'),false)
  body.react('five')
  advance(350)
  assert.equal(body.react('hand'),false)
  body.react('five')
  advance(40)
  body.setTouchEnabled(false)
  body.setTouchEnabled(true)
  assert.equal(body.react('hand'),false)
})

test('VR needs a fresh approach, not tracking recovery, the other palm, or the actor moving into a still grip', async () => {
  const {body,frame,eye} = await scene()
  const rig = new Group()
  rig.position.set(2.3,1.5,-.91)
  rig.rotation.y=.84
  rig.updateMatrixWorld()
  const tap = new HighFive()
  const input = {handedness:'left',gripSpace:{}}
  let tip
  const xr = {session:{inputSources:[input]},predictedDisplayTime:0,
    getPose:()=>tip && {transform:{position:rig.worldToLocal(tip.clone())}}}
  const sample = p => {
    tip=p
    xr.predictedDisplayTime+=16
    return tap.update(body,xr,{},rig,eye)
  }
  body.react('five')
  for (let i=0;i<52;i++) frame()
  const goal=body.handCenter('L',point()), far=goal.clone().add(point(.18,0,0))
  assert.equal(sample(goal),undefined)
  assert.equal(sample(far),undefined)
  assert.equal(sample(body.handCenter('R',point())),undefined)
  sample(far)
  sample(null)
  assert.equal(sample(goal),undefined)
  sample(far)
  body.root.position.x+=.18
  body.root.updateMatrixWorld(true)
  assert.equal(sample(far),undefined)
  body.root.position.x-=.18
  body.root.updateMatrixWorld(true)
  sample(far)
  assert.equal(sample(goal),input)
  assert.equal(sample(goal),undefined)
  input.hand=new Map([['middle-finger-phalanx-proximal',{}]])
  xr.getJointPose=xr.getPose
  sample(far)
  assert.equal(sample(goal),undefined)
  input.hand.set('wrist',{})
  sample(far)
  assert.equal(sample(goal),input)
  assert.ok(body.react('hand'))
  sample(far)
  assert.equal(sample(goal),undefined)
})

test('a raised hand is pickable after an idle pick and still respects the nearest wall', async () => {
  const {body,frame,m,eye,dir}=await scene()
  const surface=body.touches.surface
  const ray=new Raycaster()
  const palmRay=()=>{
    const palm=body.handCenter('L',point())
    ray.set(eye,palm.clone().sub(eye).normalize())
    return palm.distanceTo(eye)
  }
  palmRay()
  surface.pick(ray,Infinity)
  assert.ok(m.start([{part:'right',to:'high',seconds:4.8}],'来击个掌',eye,locations.room.feet[1],dir))
  for (let i=0;i<420 && !body.acceptsHighFive('L');i++) frame()
  const distance=palmRay()
  assert.ok(body.acceptsHighFive('L'))
  const hit=surface.pick(ray,Infinity)
  assert.equal(hit?.zone,'hand')
  assert.equal(hit.side,-1)
  assert.equal(surface.pick(ray,distance-.15),undefined)
})

test('a planned wave is silent, a requested right high five waits for the right bone and expires on contact', async () => {
  const {body,frame,m,eye,dir}=await scene()
  const floor=locations.room.feet[1]
  assert.ok(m.start([{part:'right',to:'high',path:'across'}],'请挥挥手',eye,floor,dir))
  for (let i=0;i<60;i++) frame()
  assert.equal(body.react('hand'),false)
  m.stop(true)
  assert.ok(m.start([{part:'right',to:'high',seconds:4.8}],'来击个掌',eye,floor,dir))
  assert.equal(body.react('hand'),false)
  for (let i=0;i<420 && !body.acceptsHighFive('L');i++) frame()
  assert.equal(m.status,'waiting')
  assert.equal(body.acceptsHighFive('R'),false)
  assert.equal(body.acceptsHighFive('L'),true)
  assert.equal(body.react('hand'),true)
  assert.equal(m.status,'contact')
  assert.equal(body.react('hand'),false)
})
