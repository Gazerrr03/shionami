// Offline regression checks for the A/B room. Surface distances and angles
// catch geometry changes. They cannot grade the performance.
import assert from 'node:assert/strict'
import * as T from 'three'
import { actor as a, body, checks, intersect } from './verify-geometry.mjs'
import { emptyPose } from '../../../src/game/body-profile.ts'
const pose = emptyPose()
const { position, skinIndex } = body.geometry.attributes,
  ix = body.geometry.index.array
const types = Array.from({ length: position.count }, (_, i) => a.names[skinIndex.getX(i)])
// Isolate the skinned hand and sleeve from the skirt and bodice.
function region(r) {
  const ids = new Set(),
    cells = [],
    vs = []
  for (let i = 0; i < ix.length; i += 3) {
    const tri = [ix[i], ix[i + 1], ix[i + 2]]
    if (!tri.every((id) => r.test(types[id]))) continue
    for (const k of tri) {
      ids.add(k)
      vs[k] ??= new T.Vector3()
    }
    cells.push({ t: tri.map((k) => vs[k]), box: new T.Box3(), name: types[tri[0]] })
  }
  const box = new T.Box3()
  return () => {
    box.makeEmpty()
    for (const k of ids) {
      body.getVertexPosition(k, vs[k]).applyMatrix4(body.matrixWorld).multiplyScalar(1000)
      box.expandByPoint(vs[k])
    }
    for (const c of cells) c.box.setFromPoints(c.t)
    return { cells, box }
  }
}
const fabric = region(/^(Skirt|Hem|Hips|Spine|Chest)/)
const arms = region(/^(Hand|Twist|Forearm|Thumb|Index|Middle|Pinky|Ring)/)
function hits() {
  const x = fabric(),
    y = arms(),
    q = {}
  const byX = (p, q) => p.box.min.x - q.box.min.x
  const span = x.cells.filter((c) => c.box.intersectsBox(y.box)).sort(byX)
  y.cells.sort(byX)
  let start = 0
  for (const l of y.cells)
    if (l.box.intersectsBox(x.box)) {
      while (span[start] && span[start].box.max.x < l.box.min.x) start++
      for (let a = start; a < span.length && span[a].box.min.x <= l.box.max.x; a++) {
        const r = span[a]
        if (!l.box.intersectsBox(r.box)) continue
        if (intersect(l.t, r.t) || intersect(r.t, l.t)) q[l.name + '-' + r.name] = 1
      }
    }
  return Object.keys(q)
}

// Minimum sampled distances from distal phalanges to palm, thumb to folded fingers.
const pts = new Map()
function pt(i) {
  if (!pts.has(i)) pts.set(i, new T.Vector3())
  return pts.get(i)
}
function tris(regex) {
  const r = []
  for (let i = 0; i < ix.length; i += 3) {
    const ids = [ix[i], ix[i + 1], ix[i + 2]]
    if (ids.every((j) => regex.test(types[j]))) r.push(new T.Triangle(...ids.map(pt)))
  }
  return r
}
const v = new T.Vector3()
function gap(x, y) {
  let min = 1e8
  for (const a of x)
    for (const b of y) {
      for (const p of [a.a, a.b, a.c]) {
        const q = p.distanceToSquared(b.closestPointToPoint(p, v))
        if (q < min) min = q
      }
    }
  return Math.sqrt(min)
}
const pairs = []
for (const s of ['L', 'R']) {
  const palm = tris(new RegExp('^(Hand|.*Palm)' + s + '$'))
  const digits = tris(new RegExp('^(Index|Middle|Ring)0[23]' + s + '$'))
  const tips = ['Index', 'Middle', 'Ring', 'Pinky', 'Thumb'].map((f) => tris(new RegExp('^' + f + '03' + s + '$')))
  pairs.push(...tips.map((tip, i) => [tip, i === 4 ? digits : palm]))
}

function handCheck(label) {
  for (const s of ['L', 'R']) assert.equal(checks[s]().hits, 0, label + s)
}
function gaps() {
  for (const [i, v] of pts) body.getVertexPosition(i, v).applyMatrix4(body.matrixWorld).multiplyScalar(1000)
  return pairs.map(([p, q]) => Math.min(gap(p, q), gap(q, p)))
}
for (const key of ['rest', 'scan', 'doze']) {
  const c = a.clips.find((c) => c.key === key)
  const n = Math.ceil(48 * c.duration)
  const changes = {}
  let start
  for (let i = 0; i <= n; i++) {
    const time = (c.duration * i) / n
    a.sample({ clip: c.id, time, pose })
    if (!i) start = a.capture()
    const label = key + ' ' + time
    handCheck(label)
    assert.deepEqual(hits(), [], label)
    for (const s of ['L', 'R']) {
      const u = a.position('UpperArm' + s),
        e = a.position('Forearm' + s),
        h = a.position('Hand' + s),
        m = a.position('Middle01' + s)
      const fore = h.clone().sub(e)
      assert.ok(fore.angleTo(e.clone().sub(u)) < T.MathUtils.degToRad(126), label + ' elbow')
      assert.ok(fore.angleTo(m.sub(h)) < T.MathUtils.degToRad(34), label + ' wrist')
      for (const part of ['Forearm', 'Hand', 'Middle02', 'Thumb01']) {
        const id = part + s
        const q = a.bones[id].quaternion
        const angle = q.clone().normalize().angleTo(start.rotation[a.names.indexOf(id)].clone().normalize())
        changes[id] = Math.max(changes[id] || 0, angle)
      }
    }
  }
  for (const [id, angle] of Object.entries(changes))
    assert.ok(angle > T.MathUtils.degToRad(1), key + ' frozen ' + id)
  console.log(key, n + 1, 'frames')
}
for (let g = 86; g <= 100; g += 0.125) {
  a.sample({ clip: -1, time: 0, pose: { ...pose, values: { 'L.grip': g, 'R.grip': g } } })
  handCheck('grip ' + g)
}
const cheer = a.clips.find((c) => c.key === 'cheer')
const sample = (legacy) => a.sample({ clip: cheer.id, time: 1.16, pose, legacy })
sample(false)
const fist = a.capture()
const closed = gaps()
console.log('mm', closed.map((x) => x.toFixed(2)).join(' '))
assert.ok(closed.every((x) => x > 0.04 && x < 1))
sample(true)
assert.ok(gaps().every((x, i) => i % 5 === 4 || x > 18))
const old = a.capture()
assert.deepEqual(old.pads, [0, 0, 0])
a.mix(old, fist, 1)
assert.deepEqual(a.capture().pads, [0, 1, 1])
assert.ok(gaps().every((x) => x > 0.04 && x < 1))
assert.deepEqual(a.root.getObjectByName('Body_|_Line').morphTargetInfluences, [0, 1, 1])
for (let i = 0; i <= 204; i++) {
  a.sample({ clip: cheer.id, time: i / 60, pose })
  handCheck('cheer ' + i)
}
console.log('Fist and daily samples OK')
