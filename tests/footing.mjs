// Verify Blender geometry in the same positions used by Body and Player.
// No renderer, inferred performance figures or private journal here.
import assert from 'node:assert/strict'
import { writeFileSync, mkdirSync } from 'node:fs'
import { Box3, DoubleSide, Matrix4, Raycaster, Vector3 } from 'three'
import { MeshBVH, acceleratedRaycast } from 'three-mesh-bvh'
import { source } from '../scripts/rex/format.mjs'
import { Body } from '../src/game/body.ts'
import { departure, Stroll, Trail } from '../src/game/stroll.ts'
import { surfaceAt } from '../src/game/steps.ts'

const house = await source('house'),
  model = await source('deepseek')
house.updateMatrixWorld(true)
const solids = [],
  parts = [],
  soles = []
house.traverse((m) => {
  if (!m.isMesh) return
  m.geometry.boundsTree = new MeshBVH(m.geometry)
  m.material.side = DoubleSide
  m.raycast = acceleratedRaycast
  solids.push({ mesh: m, inverse: m.matrixWorld.clone().invert(), bounds: new Box3().setFromObject(m) })
})
model.traverse((m) => {
  if (!m.isMesh) return
  if (m.name.startsWith('Shoe')) {
    const positions = m.geometry.attributes.position,
      outline = new Map()
    for (let i = 0; i < positions.count; i++) {
      const p = new Vector3().fromBufferAttribute(positions, i)
      if (p.y < -0.079) outline.set(p.toArray().join(','), p)
    }
    assert.ok(outline.size > 15)
    soles.push({ mesh: m, points: [...outline.values()] })
  } else {
    m.geometry.boundsTree = new MeshBVH(m.geometry)
    m.geometry.computeBoundingBox()
    parts.push(m)
  }
})
assert.equal(soles.length, 2)
const rooms = solids.map((s) => s.mesh)
const floors = rooms.filter((o) => /Shio_|Studio_|Garden_.*Path|Bay_/.test(o.name))
const box = new Box3(),
  M = new Matrix4(),
  ray = new Raycaster(),
  point = new Vector3(),
  head = new Vector3()
ray.firstHitOnly = true

function inspect(body, eyes, result) {
  const { position } = model
  for (const part of parts) {
    box.copy(part.geometry.boundingBox).applyMatrix4(part.matrixWorld)
    for (const { mesh, bounds, inverse } of solids) {
      if (!box.intersectsBox(bounds)) continue
      M.copy(inverse).multiply(part.matrixWorld)
      result.checks++
      if (mesh.geometry.boundsTree.intersectsGeometry(part.geometry, M)) {
        const name = part.name + ' / ' + mesh.name
        result.clips[name] = (result.clips[name] || 0) + 1
      }
    }
  }
  let low = 1
  ray.ray.direction.set(0, -1, 0)
  ray.far = 0.93
  for (const { mesh, points } of soles) {
    let shoe = 1
    for (const p of points) {
      point.copy(p).applyMatrix4(mesh.matrixWorld)
      ray.ray.origin.set(point.x, position.y + 0.435, point.z)
      const hit = ray.intersectObjects(floors, false)[0]
      if (hit) shoe = Math.min(shoe, point.y - hit.point.y)
    }
    low = Math.min(low, shoe)
    if (result.planted) result.worstRest = Math.max(result.worstRest, Math.round(Math.abs(shoe) * 1000))
  }
  if (body.gait.stroll.trail) {
    body.position('Head', head).y += 0.065
    ray.ray.origin.copy(eyes)
    ray.far = head.distanceTo(eyes) - 0.088
    ray.ray.direction.copy(head).sub(eyes).normalize()
    const occluder = ray.intersectObjects(rooms, false)[0]?.object.name
    result.views++
    if (occluder) result.obstructed[occluder] = (result.obstructed[occluder] || 0) + 1
  }
  return Math.round(low * 1000)
}

function run(auto, pauses = []) {
  model.position.fromArray(departure.partner)
  model.rotation.set(0, 0, 0)
  const eyes = new Vector3(...departure.feet)
  eyes.y += 1.532
  const body = new Body(model),
    route = (body.gait.stroll = new Stroll())
  const result = {
    checks: 0,
    clips: {},
    views: 0,
    obstructed: {},
    steps: { timber: 0, paving: 0, sand: 0 },
    cuts: 0,
    pauses: 0,
    worstRest: 0,
  }
  const gaps = []
  let rest = 0,
    hold = 0
  for (let i = 0; i < 72 * 112 && !route.finished; i++) {
    if (!hold && pauses[0]?.(model.position)) {
      pauses.shift()
      result.pauses++
      hold = 231
    }
    route.paused = hold > 0
    // Rotation is a step too. Judge both planted soles after she has
    // finished facing her partner. Penetration is checked on every frame.
    result.planted = route.paused && hold < 37
    if (hold) hold--
    if (route.trail) {
      eyes.fromArray(route.trail.advance(model.position.toArray()))
      eyes.y += 1.532
    }
    body.update(1 / 72, eyes, false, undefined, eyes.y - 1.532)
    model.updateMatrixWorld(true)
    if (body.gait.landed) result.steps[surfaceAt(model.position.z)]++
    gaps.push(inspect(body, eyes, result))
    if (route.waiting && ++rest > 158) {
      if (auto) route.trail = new Trail(route.waiting, model.position.toArray())
      eyes.fromArray(route.waiting)
      eyes.y += 1.532
      rest = 0
      result.cuts++
    }
  }
  assert.ok(route.finished)
  assert.equal(pauses.length, 0)
  delete result.planted
  const abs = gaps.map(Math.abs).sort((a, b) => a - b)
  return {
    ...result,
    frames: gaps.length,
    min: Math.min(...gaps),
    max: Math.max(...gaps),
    p95: abs[Math.floor(abs.length * 0.95)],
  }
}
const report = {
  unit: 'Simulated 72 Hz. Millimetres between the lower sole and the top surface under its rim. Positive means above the floor. No GPU timing.',
  outline: soles[0].points.length,
  guided: run(true),
  waiting: run(false),
  interrupted: run(true, [
    ...[-0.45, -0.8, -1.235, -1.574, -2.335, -2.609, -3.217].map((x) => (p) => p.x < x),
    ...[-1.194, 1.536, 2.94, 4.685, 4.984, 5.335, 8.294, 11.991, 14.423].map((z) => (p) => p.z > z),
  ]),
}
console.log(report)
for (const r of [report.guided, report.waiting, report.interrupted]) {
  assert.deepEqual(r.clips, {})
  assert.ok(r.min >= -10 && r.p95 <= 10)
  assert.ok(Object.values(r.steps).every((n) => n >= 6))
}
assert.equal(report.guided.cuts, 1)
assert.deepEqual(report.guided.obstructed, {})
assert.deepEqual(report.interrupted.obstructed, {})
assert.ok(report.interrupted.worstRest <= 15)
mkdirSync('output/qa', { recursive: true })
writeFileSync('output/qa/footing.json', JSON.stringify(report, null, 2) + '\n')
