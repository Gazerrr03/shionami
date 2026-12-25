// Offline only. Compute on the posed Body mesh, before drawing the ink shell.
// Freeze the raw gaps alongside the baked frames. No collision solver in the viewer.
import { strict as assert } from 'node:assert'
import { BufferGeometry, BufferAttribute, Vector3, Matrix4 } from 'three'
import { MeshBVH } from 'three-mesh-bvh'
import { actor as a, body, checks } from './verify-geometry.mjs'
import { takeStand } from './standing.js'

const { position, skinIndex, skinWeight } = body.geometry.attributes,
  indices = body.geometry.index.array
const point = new Vector3(),
  identity = new Matrix4()
const ids = Array.from({ length: position.count }, (_, i) => i)
function find(i) {
  return ids[i] === i ? i : (ids[i] = find(ids[i]))
}
const names = ids.map((i) => {
  let j = 0
  for (let k = 1; k < 4; k++) if (skinWeight.getComponent(i, k) > skinWeight.getComponent(i, j)) j = k
  return body.skeleton.bones[skinIndex.getComponent(i, j)].name
})
// Treat duplicated UV seams as one physical part. Separate the ruffled lip
// from the sleeve that continues up the arm, even where weights are shared.
const weld = new Map()
for (let i = 0; i < position.count; i++) {
  const key = point
    .fromBufferAttribute(position, i)
    .toArray()
    .map((x) => x.toFixed(5))
    .join()
  if (!weld.has(key)) weld.set(key, i)
  ids[i] = weld.get(key)
}
for (let i = 0; i < indices.length; i += 3) {
  const root = find(indices[i])
  ids[find(indices[i + 1])] = root
  ids[find(indices[i + 2])] = root
}

function surface(test, mesh = body) {
  const indices = mesh.geometry.index.array
  const map = new Map(),
    faces = []
  function vertex(k) {
    if (!map.has(k)) map.set(k, map.size)
    return map.get(k)
  }
  for (let i = 0; i < indices.length; i += 3) {
    const f = [indices[i], indices[i + 1], indices[i + 2]]
    if (f.every(test)) faces.push(...f.map(vertex))
  }
  const g = new BufferGeometry(),
    p = new BufferAttribute(new Float32Array(map.size * 3), 3)
  g.setAttribute('position', p)
  g.setIndex(faces)
  return {
    g,
    map,
    refresh() {
      for (const [src, i] of map) {
        mesh.getVertexPosition(src, point).applyMatrix4(mesh.matrixWorld)
        p.setXYZ(i, point.x, point.y, point.z)
      }
      g.computeBoundingBox()
      if (!g.boundsTree) g.boundsTree = new MeshBVH(g)
      else g.boundsTree.refit()
    },
  }
}
// The V6.1 hand is continuous with the forearm. Use the dominant
// finger/hand weights for its boundary, and the separate cuff islands.
const torso = find(names.indexOf('Chest'))
const sides = ['L', 'R']
const byBone = (pattern) => surface((i) => pattern.test(names[i]))
const hands = sides.map(s => byBone(new RegExp('^(Hand|Thumb.*|Index.*|Pinky.*|Ring.*|Middle.*)' + s + '$')))
const cuffs = sides.map(s => {
  const seed = names.findIndex((n, i) => n === 'Twist01' + s && find(i) !== torso)
  const cuff = surface(i => find(i) === find(seed))
  assert.equal(cuff.map.size, 210)
  return cuff
})
const dress = surface(i => /^(Hem|Skirt)/.test(names[i]) ||
  (names[i] === 'Hips' && find(i) !== torso))
const arms = sides.map((s) => byBone(new RegExp('^(Forearm|Twist0[12]|UpperArm)' + s + '$')))
const trunk = byBone(/^(Hips|Skirt|Spine|Chest|Hem)/)
const legs = byBone(/^(Thigh|Shin)/),
  shoes = sides.map((s) => byBone(new RegExp('^(Foot|Toe)' + s + '$')))
const lace = surface(() => true, a.root.getObjectByName('Apron_lace'))
const regions = [lace, dress, ...hands, ...cuffs, ...arms, trunk, legs, ...shoes]
const frames = {}
for (const key of 'ABCD') frames[key] = takeStand(a, key)
const results = {}
for (const [key, frame] of Object.entries(frames)) {
  a.mix(frame, frame, 0)
  for (const region of regions) region.refresh()
  const previous = key === 'D'
  const details = {}
  function measure(label, first, second, rests = false) {
    const here = {},
      there = {}
    first.g.boundsTree.closestPointToGeometry(second.g, identity, here, there)
    const gap = here.distance * 1000
    details[label] = { gap: +gap.toFixed(3), from: here.point.toArray(), to: there.point.toArray() }
    if (!previous) {
      assert(gap > 0.25, key + ' ' + label + ' intersects or too close, mm ' + gap)
      if (rests) assert(gap < 1.1, key + ' ' + label + ' too far, mm ' + gap)
    }
  }
  measure('overlap', hands[0], hands[1], key === 'C')
  measure('sleeves', cuffs[0], cuffs[1])
  for (const [i, s] of sides.entries()) {
    // At the edge of the apron, lace can be closer than the opaque skirt.
    measure('skirt' + s, hands[i], dress)
    measure('lace' + s, hands[i], lace)
    if (details['lace' + s].gap < details['skirt' + s].gap) details['skirt' + s] = details['lace' + s]
    if (!previous && (key !== 'C' || s === 'R')) assert(details['skirt' + s].gap < 1.1, key + s + ' too far')
    measure('wrist' + s, hands[i], cuffs[i])
    measure('frill' + s, cuffs[i], dress)
    measure('opposite' + s, hands[i], arms[1 - i])
    if (!previous) {
      assert.equal(checks[s]().hits, 0, key + s + ' finger overlap')
      assert(!arms[i].g.boundsTree.intersectsGeometry(trunk.g, identity), key + s + ' sleeve and torso')
      assert(!hands[i].g.boundsTree.intersectsGeometry(trunk.g, identity), key + s + ' hand and torso')
      assert(Math.abs(shoes[i].g.boundingBox.min.y) < 0.0002, key + s + ' sole')
    }
  }
  if (!previous) assert(!dress.g.boundsTree.intersectsGeometry(legs.g, identity), key + ' skirt and legs')
  // Soft local occlusion, stored separately from the original vertex colours.
  // Only a receiving surface close to real geometry darkens. Toggleable in the room.
  const light = new Map()
  function shade(target, occluder, radius, strength) {
    const tree = occluder.g.boundsTree,
      box = occluder.g.boundingBox.clone().expandByScalar(radius)
    for (const [index, j] of target.map) {
      point.fromBufferAttribute(target.g.attributes.position, j)
      if (!box.containsPoint(point)) continue
      const hit = tree.closestPointToPoint(point, {}, 0, radius)
      if (!hit || hit.distance >= radius) continue
      const amount = Math.round(strength * (1 - hit.distance / radius) ** 1.5 * 255)
      if (amount > (light.get(index) || 0)) light.set(index, amount)
    }
  }
  for (const i of [0, 1]) {
    shade(dress, hands[i], 0.052, 0.39)
    shade(dress, cuffs[i], 0.047, 0.28)
    shade(hands[i], cuffs[i], 0.019, 0.24)
  }
  shade(hands[1], hands[0], 0.024, 0.36)
  results[key] = { details, shade: [...light].flat() }
  console.log(key, ...Object.entries(details).map(([k, v]) => k + '=' + v.gap))
}
// Changing poses and coming back must not accumulate deformations.
for (const k of 'BACAD') assert.deepEqual(takeStand(a, k), frames[k], k + ' replay')
export default results
