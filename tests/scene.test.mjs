import test from 'node:test'
import assert from 'node:assert/strict'
import {
  Box3,
  BoxGeometry,
  BufferGeometry,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshBasicMaterial,
  Scene,
  Vector3,
} from 'three'
import { staticParts, blocks, blockDrawing, underFloor } from '../src/world/blocks.ts'
import layout from '../src/game/layout.json' with { type: 'json' }
import { surfRate, surfTrack } from '../src/game/surf.ts'
import { wav } from '../server/speech.mjs'

test('a floor hides both ways while the open stairwell remains visible', () => {
  function block(x, y, z) {
    return new Box3().setFromCenterAndSize(new Vector3(x, y, z), new Vector3(0.4, 0.4, 0.4))
  }
  for (const [eyeY, targetY] of [
    [1.5, 4.6],
    [4.6, 1.5],
  ]) {
    assert.equal(underFloor(block(-1.8, targetY, 0), new Vector3(-1.8, eyeY, 0)), true)
    assert.equal(underFloor(block(0, eyeY, 0), new Vector3(0, eyeY, 0)), false)
    assert.equal(underFloor(block(1.41, targetY, -.73), new Vector3(1.41, eyeY, -.73)), false)
    assert.equal(underFloor(block(0, targetY, 0), new Vector3(0, 2.8, 0)), false)
    assert.equal(underFloor(block(0, 2.8, 0), new Vector3(0, eyeY, 0)), false)
  }
})

test('every culled box stays behind the floor across eye movement and curtain sway', () => {
  // Compare the analytic bounds with intersections of 64 extreme rays per box.
  let seed = 33,
    hidden = 0
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
  const point = () => new Vector3(random() * 14 - 7, random() * 6, random() * 12 - 6)
  const floor = layout.storey - .082
  const supported=(x,z)=> {
    if(z>3.46) return z<5.155&&Math.abs(x)<4.84
    if(z< -3.35||x< -4.594||x>4.38)return false
    if(x< -1.36&&z< -2.06)return false
    return Math.hypot(x-1.41,z+.73)>1.035
  }
  function corner(box, i) {
    return new Vector3(
      i & 1 ? box.min.x : box.max.x,
      i & 2 ? box.min.y : box.max.y,
      i & 4 ? box.min.z : box.max.z,
    )
  }
  for (let i = 0; i < 12000; i++) {
    const eye = point()
    const box = new Box3().setFromCenterAndSize(
      point(),
      new Vector3(random() * 3, random() * 2, random() * 3),
    )
    if (!underFloor(box, eye)) continue
    hidden++
    const eyes = new Box3().setFromCenterAndSize(eye, new Vector3(0.32, 0.32, 0.32))
    box.expandByVector(new Vector3(0.19, 0.03, 0.19))
    for (let j = 0; j < 64; j++) {
      const origin = corner(eyes, j & 7)
      const dest = corner(box, j >> 3)
      const t = (floor - origin.y) / (dest.y - origin.y)
      assert.ok(t > 0 && t < 1)
      const hit = origin.lerp(dest, t)
      assert.ok(supported(hit.x,hit.z))
    }
  }
  assert.ok(hidden > 300, 'test should exercise a substantial number of hidden blocks')
})

test('group nearby triangles without cutting them or changing authored colours', () => {
  const g = new BufferGeometry()
  g.setAttribute(
    'position',
    new Float32BufferAttribute([0, 1, 0, 5, 4, 0, 1, 1, 1, -29, 0, 2, -3, 6, 4, 137, -2, 41], 3),
  )
  g.setAttribute(
    'color',
    new Float32BufferAttribute([1, 0, 0, 0, 1, 0, 1, 0, 1, 0, 1, 1, 0, 0, 1, 1, 1, 0], 3),
  )
  g.setIndex([0, 1, 2, 1, 2, 3, 4, 2, 1, 5, 0, 1])
  const groups = blocks(new Mesh(g))
  assert.equal(groups.length, 4)
  const triangles = (shape) => {
    const points = []
    for (const i of shape.index.array) {
      const p = new Vector3().fromBufferAttribute(shape.attributes.position, i)
      const c = new Vector3().fromBufferAttribute(shape.attributes.color, i)
      if (shape.boundingSphere) assert.ok(shape.boundingSphere.containsPoint(p))
      points.push([...p.toArray(), ...c.toArray()])
    }
    const all = []
    for (let i = 0; i < points.length; i += 3) all.push(JSON.stringify(points.slice(i, i + 3)))
    return all
  }
  assert.deepEqual(groups.flatMap(triangles).sort(), triangles(g).sort())
})

test('independent objects stay separate, original geometry remains available to touches', () => {
  const house = new Group(),
    scene = new Scene(),
    paint = new MeshBasicMaterial()
  const piece = (name) => {
    const m = new Mesh(new BoxGeometry(), paint)
    m.name = name
    house.add(m)
    return m
  }
  const wall = piece('Static'),
    cup = piece('BlueMug'),
    bell = piece('Furin'),
    moved = piece('Chair'),
    pivot = piece('Door')
  moved.position.x = 2
  pivot.add(new Group())
  const index = wall.geometry.index
  assert.deepEqual(staticParts(house), [wall])
  const draw = blockDrawing(house, paint, scene)
  draw.rebuild()
  const first = scene.children[0]
  draw.rebuild()
  assert.equal(scene.children.length, 1)
  assert.notEqual(first, scene.children[0])
  assert.equal(wall.visible, false)
  assert.equal(wall.geometry.index, index)
  assert.ok([cup, bell, moved, pivot].every((m) => m.visible))
})

test('both shores loop quietly, swell and recede, and mix to correctly timed stereo PCM', () => {
  const left = surfTrack(-1),
    right = surfTrack(1)
  assert.equal(left.length, Math.round(27.9 * surfRate))
  assert.equal(left.length, right.length)
  assert.notEqual(left[201], right[201])
  for (const channel of [left, right]) {
    const power = []
    for (let start = 0; start < channel.length - surfRate; start += surfRate) {
      const slice = channel.subarray(start, start + surfRate)
      assert.ok(slice.every((x) => Math.abs(x) < 0.5))
      power.push(slice.reduce((a, v) => a + v * v, 0))
    }
    assert.equal(Math.abs(channel[0]), 0)
    assert.equal(Math.abs(channel.at(-1)), 0)
    assert.ok(Math.max(...power) > 5 * Math.min(...power))
  }
  const frames = new Float32Array([0.4, -0.4, 0.35, -0.35])
  const bytes = wav({ sampleRate: surfRate, samples: frames, channels: 2 })
  assert.equal(bytes.readUInt16LE(22), 2)
  assert.equal(bytes.readUInt32LE(28), surfRate * 4)
  assert.equal(bytes.readUInt16LE(32), 4)
  assert.equal(bytes.readUInt32LE(40), 8)
  assert.equal(bytes.readInt16LE(44), -bytes.readInt16LE(46))
})
