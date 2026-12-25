// Offline geometry check. Evaluate the very same clip sampler and control
// combinations as the room, with materials stubbed out (no graphics context).
import { asset as data } from './model.mjs'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import * as T from 'three'
import { bindActor } from './actor.js'
const loader = new GLTFLoader()
loader.register(() => ({ name: 'textures-off', loadMaterial: async () => new T.MeshBasicMaterial() }))
const obj = await loader.parseAsync(data.buffer.slice(data.byteOffset, data.byteOffset + data.length), '')
const actor = bindActor(obj),
  body = obj.scene.getObjectByName('Body'),
  vec = (...a) => new T.Vector3(...a)
const tmp = Array.from({ length: 6 }, () => vec())
// Strict interior segment / triangle intersection in mm. This excludes
// touches and coplanar overlap. Ignore faces sharing a welded vertex.
function check(a, b, p, u, v) {
  const e = tmp[0].subVectors(u, p),
    f = tmp[1].subVectors(v, p)
  const d = tmp[2].subVectors(b, a),
    h = tmp[3].crossVectors(d, f),
    det = e.dot(h)
  if (Math.abs(det) < 1e-8) return false
  const s = tmp[4].subVectors(a, p),
    i = s.dot(h) / det
  if (i < 1e-5 || i > 1 - 1e-5) return false
  const q = tmp[5].crossVectors(s, e),
    j = d.dot(q) / det
  if (j < 1e-5 || i + j > 1 - 1e-5) return false
  const k = f.dot(q) / det
  return k > 1e-5 && k < 1 - 1e-5
}
function intersect(x, y) {
  const [p, u, v] = y
  for (let i = 0; i < 3; i++) if (check(x[i], x[(i + 1) % 3], p, u, v)) return true
  return false
}

function collisionTool(m, region) {
  const g = m.geometry,
    { position, skinIndex, skinWeight } = g.attributes,
    ix = g.index.array,
    bones = m.skeleton.bones
  const filter = [],
    db = []
  for (let k = 0; k < position.count; k++) {
    let best = 0,
      dominant
    for (let z = 0; z < 4; z++) {
      const w = skinWeight.getComponent(k, z)
      if (w > best) {
        dominant = bones[skinIndex.getComponent(k, z)].name
        best = w
      }
    }
    db.push(dominant)
    filter.push(region.test(dominant))
  }
  const tris = [],
    indices = new Set()
  for (let n = 0; n < ix.length; n += 3) {
    const tri = [ix[n], ix[n + 1], ix[n + 2]]
    if (!tri.every((x) => filter[x])) continue
    tris.push(tri)
    for (const i of tri) indices.add(i)
  }
  const rest = [],
    weld = new Map()
  for (const k of indices) {
    const v = vec().fromBufferAttribute(position, k).multiplyScalar(1000),
      tag = v
        .toArray()
        .map((x) => x.toFixed(3))
        .join('/')
    if (!weld.has(tag)) weld.set(tag, k)
    rest[k] = weld.get(tag)
  }
  const vv = []
  for (const k of indices) vv[k] = vec()
  const cells = tris.map((ijk) => ({
    ijk,
    w: ijk.map((x) => rest[x]),
    box: new T.Box3(),
    t: ijk.map((x) => vv[x]),
  }))
  return () => {
    for (const k of indices) m.getVertexPosition(k, vv[k]).applyMatrix4(m.matrixWorld).multiplyScalar(1000)

    let hits = 0,
      pairs = {}
    for (const t of cells) t.box.setFromPoints(t.t)
    cells.sort((x, y) => x.box.min.x - y.box.min.x)
    for (let a = 0; a < cells.length; a++) {
      const t = cells[a]
      for (let j = a + 1; j < cells.length; j++) {
        const r = cells[j]
        if (r.box.min.x > t.box.max.x) break
        if (!r.box.intersectsBox(t.box) || t.w.some((n) => r.w.includes(n))) continue
        if (intersect(t.t, r.t) || intersect(r.t, t.t)) {
          hits++
          const name = [db[t.ijk[0]], db[r.ijk[0]]]
            .sort()
            .map((x) => x.slice(0, -1))
            .join('-')
          pairs[name] = (pairs[name] || 0) + 1
        }
      }
    }
    return { hits, pairs }
  }
}

const checks = {
  L: collisionTool(body, /^(?:Hand|(?:Thumb|Index|Middle|Pinky|Ring)(?:Palm|0[123]))L$/),
  R: collisionTool(body, /^(?:Hand|(?:Thumb|Index|Middle|Pinky|Ring)(?:Palm|0[123]))R$/),
}
export { actor, body, checks, intersect }
