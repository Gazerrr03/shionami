import test from 'node:test'
import assert from 'node:assert/strict'
import { Vector3 } from 'three'
import { MeshBVH } from 'three-mesh-bvh'
import { source } from '../scripts/rex/format.mjs'
import { Body } from '../src/game/body.ts'
import { locations } from '../src/game/home.ts'
import { Guitar, instrument } from '../src/game/guitar.ts'
import { score, opening } from '../src/game/recital.ts'
import layout from '../src/game/layout.json' with { type: 'json' }

async function actor(where = 'room') {
  const model = await source('mio')
  const { feet, partner } = locations[where]
  const v = new Vector3(...feet)
  v.y += 1.54
  model.position.set(...partner)
  const yaw = Math.atan2(v.x - model.position.x, v.z - model.position.z)
  model.rotation.y = yaw
  const body = new Body(model)
  const step = (s) => {
    for (let i = 0; i < Math.round(s * 72); i++) body.update(1 / 72, v)
    model.updateMatrixWorld(true)
  }
  function weight(name, key) {
    const mesh = model.getObjectByName(name)
    return mesh.morphTargetInfluences[mesh.morphTargetDictionary[key]]
  }
  return { body, model, v, step, yaw, weight }
}

test('acknowledge a pause with a single nod, returning to the listener without talking', async () => {
  const { model, body, step, weight, v } = await actor()
  body.listening = true
  const pitch = () => model.getObjectByName('Head').rotation.x
  step(2)
  const atRest = pitch()
  body.acknowledge()
  step(0.32)
  assert.ok(pitch() > atRest + 0.071)
  assert.equal(weight('Voice', 'aa'), 0)
  step(0.63)
  body.acknowledge()
  step(0.32)
  assert.ok(Math.abs(atRest - pitch()) < 0.032)
  step(1.22)
  body.acknowledge()
  for (let i = 0; i < 28; i++) body.update(1 / 72, v, true)
  assert.ok(Math.abs(atRest - pitch()) < 0.032)
})

test('mirror at a distance, with a closed mouth and no command, only while both are free', async () => {
  const { model, body, weight, v } = await actor()
  const head = model.getObjectByName('Head')
  const simulate = (s, angle, reduced = false) => {
    for (let i = 0; i < Math.round(s * 72); i++) body.update(1 / 72, v, reduced, angle)
    return head.rotation.z
  }
  simulate(1.2, 0)
  assert.ok(Math.abs(simulate(0.19, -0.35)) < 0.04)
  assert.ok(simulate(0.67, -0.35) < -0.08)
  assert.ok(weight('Voice', 'smile') > 0.54)
  assert.equal(weight('Voice', 'aa'), 0)
  assert.ok(Math.abs(simulate(5.2, -0.35)) < 0.04)
  simulate(0.6, 0)
  assert.ok(Math.abs(simulate(1, 0.28, true)) < 0.01)
  body.listening = true
  simulate(0.45, 0)
  assert.ok(simulate(1, -0.32) > 0.01)
  body.listening = false
  v.z += 5
  simulate(0.5, 0)
  assert.ok(Math.abs(simulate(1, 0.32)) < 0.04)
})

test('hands meet the real balcony rail, and the partner turns back to listen', async () => {
  const { body, model, step, yaw } = await actor('deck')
  body.view = 'rail'
  step(4.3)
  for (let i = 0; i < 12; i++) {
    step(0.23)
    for (const name of ['HandL', 'HandR']) {
      const hand = model.getObjectByName(name)
      const p = new Vector3(),
        vertices = hand.geometry.getAttribute('position')
      let min = Infinity
      for (let j = 0; j < vertices.count; j++) {
        p.fromBufferAttribute(vertices, j).applyMatrix4(hand.matrixWorld)
        if (p.z > 5.023) min = Math.min(min, p.y)
      }
      assert.ok(Math.abs(min - 3.987) < 0.008, name + ' relative to rail ' + (min - 3.987))
    }
  }
  body.listening = true
  step(1.4)
  assert.ok(Math.abs(yaw - model.rotation.y) < 0.14)
  body.listening = false
  step(1)
  assert.ok(Math.abs(yaw - model.rotation.y) < 0.14)
  step(3.5)
  assert.ok(Math.abs(model.rotation.y) < 0.02)
})

test('fast cuts between rooms leave greetings, held objects and contact at the old location', async () => {
  const { body, v, step } = await actor()
  for (const signal of ['wave', 'five', 'palm', 'pick']) {
    body.react(signal)
    step(0.85)
    const height = () => body.handCenter('L', new Vector3()).y - v.y
    assert.ok(height() > -0.45, signal + ' raised')
    body.relocate()
    step(0.046)
    assert.ok(height() < -0.53, signal + ' resting')
    assert.equal(body.palm.ready, false)
    assert.equal(body.showing, 0)
  }
})

test('the playing body drives real morphs, hands and eye-level high fives', async () => {
  const { body, v, step, weight } = await actor()
  body.amplitude = 0.91
  body.rounding = 0.73
  body.patted = true
  step(0.62)
  assert.ok(weight('Voice', 'oh') > 0.59 && weight('Voice', 'aa') > 0.18)
  assert.ok(weight('LidsL', 'blink') > 0.98 && weight('LidsR', 'blink') > 0.98)
  for (const part of ['Lids', 'Iris', 'Liner']) {
    for (const side of ['L', 'R']) assert.ok(weight(part + side, 'cheer') > 0.98)
  }
  body.amplitude = 0
  body.patted = false
  body.react('five')
  step(1)
  const palm = body.handCenter('L', new Vector3())
  assert.ok(palm.distanceTo(v) < 0.96)
  assert.ok(weight('Voice', 'oh') < 0.01)
  assert.ok(weight('HandL', 'cup') < 0.01)
  v.y -= 0.36
  step(0.63)
  assert.ok(palm.y - body.handCenter('L', new Vector3()).y > 0.15)
  body.react('pick')
  step(1.6)
  assert.ok(body.showing > 0.96)
  assert.ok(weight('HandL', 'cup') > 0.69)
  step(4.1)
  assert.ok(body.showing < 0.01)
})

// Measure the actual meshes after animation including the moving fingers
// and sleeve folds. The test copies the geometry so it can update its BVH.
function clearance(model, pairs) {
  const point = new Vector3()
  const parts = new Map()
  for (const name of new Set(pairs.flat())) {
    const node = model.getObjectByName(name)
    const shape = node.geometry.clone()
    shape.boundsTree = new MeshBVH(shape)
    parts.set(name, { node, shape })
  }
  return (frame) => {
    for (const { node, shape } of parts.values()) {
      if (!node.morphTargetInfluences) continue
      for (let i = 0; i < shape.attributes.position.count; i++) {
        node.getVertexPosition(i, point)
        shape.attributes.position.setXYZ(i, point.x, point.y, point.z)
      }
      shape.computeBoundingBox()
      shape.boundsTree.refit()
    }
    for (const [left, right] of pairs) {
      const a = parts.get(left),
        b = parts.get(right)
      const relative = a.node.matrixWorld.clone().invert().multiply(b.node.matrixWorld)
      assert.equal(
        a.shape.boundsTree.intersectsGeometry(b.shape, relative),
        false,
        left + ' clips ' + right + ' at ' + frame,
      )
    }
    return parts
  }
}

test('on every note the fingertip touches exactly the scored string and the fret hand avoids the wood', async () => {
  const { body, model, v } = await actor()
  const house = await source('house'),
    stage = new Scene()
  stage.add(house, model)
  const place = instrument(house, model)
  const instrumentMesh = house.getObjectByName('Guitar')
  const initial = instrumentMesh.position.clone(),
    tilt = instrumentMesh.quaternion.clone()
  const song = (body.guitar = new Guitar())
  model.position.fromArray(sofa.partner)
  model.rotation.y = sofa.facing
  v.fromArray(sofa.feet)
  v.y += 1.532 - sofa.drop

  const clear = clearance(stage, [
    ['HandL', 'HandR'],
    ...['LowerL', 'LowerR', 'UpperL', 'UpperR', 'Knit', 'Collar', 'Skirt', 'Bag'].map((n) => [
      'Guitar',
      n,
    ]),
  ])
  assert.equal(song.follow(true, opening - 0.1), false)
  assert.equal(song.follow(false, 0), false)
  for (const [i, note] of score.entries()) {
    assert.equal(song.follow(true, note.time), i === 0)
    body.listening = i % 9 < 4
    body.update(1 / 24, v)
    place(song)
    stage.updateMatrixWorld(true)
    const parts = clear(i),
      g = parts.get('Guitar')
    for (const [hand, strings] of [
      ['HandL', [note.string]],
      ['HandR', [3, 4, 5]],
    ]) {
      const b = parts.get(hand),
        touch = new Set()
      const local = instrumentMesh.matrixWorld.clone().invert().multiply(b.node.matrixWorld)
      g.shape.boundsTree.bvhcast(b.shape.boundsTree, local, {
        intersectsTriangles(a, b) {
          if (!a.intersectsTriangle(b)) return
          // Each string is a continuous tube from the bridge to the nut.
          const ys = [a.a.y, a.b.y, a.c.y]
          assert.ok(Math.max(...ys) - Math.min(...ys) > 0.6, hand + ' touched a solid part at ' + i)
          const x = a.getMidpoint(new Vector3()).x
          touch.add(Math.round(x / (layout.guitar.gap * layout.guitar.scale) + 2.5))
        },
      })
      assert.deepEqual([...touch].sort(), strings, hand + ' at ' + i)
    }
  }
  place()
  assert.ok(instrumentMesh.position.equals(initial) && instrumentMesh.quaternion.equals(tilt))
})

test('one expressive beat fits the call framing, clears the bag and yields to a touch', async () => {
  for (const mood of ['care', 'bright'])
    for (const compact of [false, true]) {
      const { model, body, step, weight } = await actor()
      const get = (n) => model.getObjectByName(n)
      const hand = get(mood === 'care' ? 'HandR' : 'HandL'),
        point = new Vector3()
      const check = clearance(
        model,
        ['Bag', 'Knit', 'Collar'].map((n) => [n, hand.name]),
      )
      body.compact = compact
      body.speaking = true
      body.mood = mood
      body.gesture.start(mood)
      for (let i = 1; i <= 84; i++) {
        step(1 / 24)
        if (i === 26) {
          assert.ok(body.gesture.amount > 0.99)
          hand.localToWorld(point.set(0, -0.067, 0))
          get('Chest').worldToLocal(point)
          if (compact) assert.ok(Math.abs(point.x) < 0.145 && point.y > 0)
          if (mood === 'bright') assert.ok(weight('BrowR', 'lift') > 0.7)
          else assert.ok(weight('BrowR', 'concern') > 0.79)
        }
        check(i)
      }
      assert.equal(body.gesture.amount, 0)
      body.gesture.start(mood)
      step(1.1)
      body.react('palm')
      step(0.53)
      assert.equal(body.gesture.amount, 0)
      assert.equal(body.palm.ready, true)
    }
})

import { Tea, sofa } from '../src/game/tea.ts'
import { followHands } from '../src/world/mug.ts'
import { steam } from '../src/world/steam.ts'
test('sleeves fold under the collar, the bag stays on the sofa, and wrist rolls remain smooth', async () => {
  const { model, body, step, v } = await actor()
  model.position.fromArray(sofa.partner)
  model.rotation.y = sofa.facing
  v.fromArray(sofa.feet)
  v.y += 1.532 - sofa.drop
  body.tea = new Tea()
  const pairs = [
    ['LowerR', 'LowerL'],
    ['HandR', 'HandL'],
    ['Bag', 'Skirt'],
    ['Bag', 'ThighR'],
  ]
  for (const s of ['L', 'R']) {
    for (const part of ['Upper', 'Lower', 'Hand']) {
      pairs.push([part + s, 'Bag'], [part + s, 'Collar'])
    }
    pairs.push(['Lower' + s, 'Knit'])
    for (const part of ['Contour', 'Crown', 'Fringe', 'Tress' + s, 'Voice'])
      pairs.push(['Hand' + s, part])
  }
  const clear = clearance(model, pairs)
  step(1 / 36)
  const bag = model.getObjectByName('Bag')
  const start = bag.getWorldPosition(new Vector3())
  const parts = ['LowerL', 'LowerR', 'HandL', 'HandR'].map((n) => model.getObjectByName(n))
  const rotations = parts.map((p) => p.quaternion.clone())
  for (let i = 1; i <= 360; i++) {
    step(1 / 36)
    clear(i)
    assert.ok(bag.getWorldPosition(new Vector3()).distanceTo(start) < 0.0001)
    parts.forEach((p, j) => {
      assert.ok(p.quaternion.angleTo(rotations[j]) < 0.07, p.name + ' turns too fast at ' + i)
      rotations[j].copy(p.quaternion)
    })
  }
})
test('a single cup rests between both hands, meets the mouth and returns to its coaster', async () => {
  const { model, body, step, v, weight } = await actor()
  const house = await source('house')
  const move = followHands(house, model),
    cup = house.getObjectByName('BlueMug')
  const initial = cup.position.clone()
  model.position.fromArray(sofa.partner)
  model.rotation.y = sofa.facing
  v.fromArray(sofa.feet)
  v.y += 1.532 - sofa.drop
  body.tea = new Tea()
  step(3.5)
  move(body)
  assert.equal(weight('Skirt', 'sit'), 1)
  assert.ok(cup.position.distanceTo(initial) > 0.53)
  const center = new Vector3(),
    wisps = steam()
  const check = () => {
    cup.updateWorldMatrix(true, false)
    for (const name of ['HandL', 'HandR']) {
      const hand = model.getObjectByName(name),
        inverse = cup.matrixWorld.clone().invert()
      let near = 1,
        touch = 0
      for (let i = 0; i < hand.geometry.attributes.position.count; i++) {
        hand.getVertexPosition(i, center).applyMatrix4(hand.matrixWorld).applyMatrix4(inverse)
        if (center.y > 0.025 && center.y < 0.109) {
          // Radius of the unadorned tapered wall in studio/props.py.
          const gap = Math.hypot(center.x, center.z) - (0.048 + (center.y - 0.025) / 21)
          near = Math.min(near, gap)
          if (Math.abs(gap) < 0.001) touch++
        }
      }
      assert.ok(near > -0.001 && touch >= 30, name + ' clearance ' + near + ', touching ' + touch)
      assert.equal(weight(name, 'tea'), 1)
    }
    wisps.update(cup, 1, body.tea.sip)
    if (body.tea.sip < 0.1) {
      assert.ok(wisps.mesh.visible)
      assert.ok(cup.localToWorld(center.set(0, 0.111, 0)).distanceTo(wisps.mesh.position) < 0.0001)
      assert.ok(wisps.mesh.geometry.attributes.position.array.every(Number.isFinite))
    } else assert.equal(wisps.mesh.visible, false)
  }
  check()
  step(3.58)
  move(body)
  assert.ok(body.tea.sip > 0.99)
  const mouth = model.getObjectByName('Voice')
  mouth.getVertexPosition(0, center).applyMatrix4(mouth.matrixWorld)
  cup.worldToLocal(center)
  assert.ok(
    Math.abs(center.y - 0.114) < 0.024 && Math.abs(Math.hypot(center.x, center.z) - 0.051) < 0.027,
  )
  check()
  body.listening = true
  step(0.74)
  move(body)
  assert.ok(body.tea.sip < 0.01)
  body.tea = undefined
  step(0.1)
  move(body)
  assert.equal(weight('HandL', 'tea'), 0)
  wisps.update(cup, 9, 0, false)
  assert.equal(wisps.mesh.visible, false)
  assert.equal(weight('Skirt', 'sit'), 0)
  assert.ok(cup.position.equals(initial))
})

import { Raycaster, Scene, Object3D } from 'three'
import { attention } from '../src/world/attention.ts'
test('pointing uses actual props, follows the moving mug and forgets an old target', async () => {
  const { body, model, v, step, yaw } = await actor()
  const house = await source('house')
  const gem = new Object3D()
  gem.position.set(1.298, -2.192, 17.19)
  const look = attention(
    { house, scene: new Scene(), actor: model, glass: { gem, available: true } },
    body,
  )
  const aim = (end, from = v) => look.focus(new Raycaster(from, end.clone().sub(from).normalize()))
  step(0.28)
  const pin = model.getObjectByName('Tidepin').localToWorld(new Vector3(0.084, 0.101, 0.092))
  assert.equal(aim(pin), 'pin')
  const bag = model.getObjectByName('Bag').localToWorld(new Vector3(0.003, -0.121, 0.068))
  assert.equal(aim(bag), 'bag')
  step(0.63)
  assert.equal(look.current, 'bag')
  assert.ok(model.getObjectByName('Head').rotation.x > 0.34)
  assert.ok(Math.abs(model.rotation.y - yaw) < 0.05)
  step(2.77)
  assert.ok(model.getObjectByName('Head').rotation.x < 0.13)
  body.speaking = true
  look.glance('music')
  step(0.78)
  const head = model.getObjectByName('Head')
  assert.ok(Math.abs(head.rotation.y) > 0.34)
  assert.ok(Math.abs(model.rotation.y - yaw) < 0.3)
  assert.equal(look.current, 'bag')
  step(1.19)
  assert.ok(Math.abs(head.rotation.y) < 0.16)
  assert.ok(Math.abs(model.rotation.y - yaw) < 0.14)
  body.speaking = false
  const move = followHands(house, model),
    cup = house.getObjectByName('BlueMug')
  model.position.fromArray(sofa.partner)
  model.rotation.y = sofa.facing
  v.fromArray(sofa.feet)
  v.y += 1.532 - sofa.drop
  body.tea = new Tea()
  step(3.1)
  move(body)
  house.updateMatrixWorld(true)
  assert.equal(aim(cup.position.clone().add(new Vector3(0, 0.057, 0))), 'mug')
  assert.equal(aim(pin, new Vector3(-6.1, 4.3, 1.02)), undefined)
  assert.equal(look.current, undefined)
  assert.equal(aim(new Vector3(3.367, 0.559, 6.595), new Vector3(0.37, 1.05, 10.53)), 'mail')
  assert.equal(aim(gem.position, new Vector3(2.83, -0.519, 15.08)), 'glass')
  look.clear()
  assert.equal(look.current, undefined)
})

test('the offered hand waits for contact and never latches onto the player', async () => {
  const { body, v, step, weight } = await actor()
  const palm = body.palm
  const point = () => body.handCenter('L', new Vector3())
  assert.equal(palm.touch(v, point()), false)
  body.react('palm')
  step(0.84)
  assert.ok(palm.ready)
  const home = point(),
    tip = home.clone().add(new Vector3(0, 0.047, 0))
  assert.ok(home.distanceTo(v) < 0.849 && home.y < v.y - 0.077)
  assert.ok(weight('HandL', 'cup') < 0.15 && !palm.connected)
  let met = 0
  for (let i = 0; i < 180; i++) {
    assert.ok(palm.touch(tip, point()))
    step(1 / 72)
    met += Number(palm.met)
    if (i < 46) tip.x += 0.001
  }
  assert.equal(met, 1)
  assert.ok(point().x > home.x + 0.014)
  assert.ok(weight('HandL', 'cup') > 0.74)
  assert.equal(palm.touch(v, point()), false)
  step(0.087)
  assert.ok(palm.connected)
  step(0.154)
  assert.ok(!palm.connected && !palm.offered)
  step(0.6)
  assert.ok(!palm.reach && weight('HandL', 'cup') < 0.51)
  body.compact = true
  body.react('palm')
  step(0.8)
  assert.ok(palm.press())
  step(13)
  assert.ok(palm.connected)
  palm.release()
  step(0.61)
  assert.ok(!palm.connected && !palm.offered)
  body.react('palm')
  step(12.7)
  assert.ok(!palm.offered && !palm.ready)
})

test('a performance cannot take the gaze from an object or a hand', async () => {
  for (const signal of ['pick', 'hand', 'palm']) {
    const a = await actor(), b = await actor()
    for (const { body } of [a, b]) {
      body.react(signal)
      body.nextLook = 99
    }
    a.body.performance.step = () => ({ avert: 1, down: .7, eyes: .8 })
    // Compare identical rig states after the interaction has taken focus.
    a.step(.35)
    b.step(.35)
    a.body.bones.IrisR.position.copy(b.body.bones.IrisR.position)
    a.step(.2)
    b.step(.2)
    assert.ok(a.body.bones.IrisR.position.distanceTo(b.body.bones.IrisR.position) < 1e-7, signal)
    assert.equal(a.weight('BrowR', 'lift'), b.weight('BrowR', 'lift'))
  }
})
