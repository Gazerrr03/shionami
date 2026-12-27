// Offline replay in the official runtime, exercising both the upload prefix
// and deferred visibility. The 30 Hz here is a sample cadence, not performance.
import { readFileSync } from 'node:fs'
import { resolve, join } from 'node:path'
import assert from 'node:assert/strict'
import { verifySelection } from './vista-selection.mjs'
import { Vector3, Vector4, Matrix4, Euler } from 'three'
import { arrange, crowns, visibility, depthSlice, cut } from '../../src/town/vista/scene.mjs'
import { instanceStream } from '../../src/town/vista/stream.mjs'
import { clearance } from '../../src/town/vista/clearance.mjs'
import { cityMotion } from '../../studio/engine/city-motion.mjs'
import { cityWalk } from '../../studio/engine/city-walk.mjs'
import { installed } from '../../server/vista/manifest.mjs'
const root = resolve('.work/kaze/town')
const P = installed(root).dir
const read = f => JSON.parse(readFileSync(join(P, f), 'utf8'))
const world = JSON.parse(readFileSync(join(root, 'world.json'))),
  index = read('index.json')
const walk = cityWalk(world, JSON.parse(readFileSync(join(root, 'navigation.json')))),
  motion = cityMotion(world, true)
const doors = []
function route() {
  const views = Object.fromEntries(world.views.map(v => [v.id, v]))
  const point = (position, target) => ({ position, target })
  views.bay = point(walk.move(views.ridge.position, 1.837, 0.857), [-61, 9, -52])
  views.door = point([-141.3997578, 3.22, 2.4211813], [-139.81905665, 4.91, -4.398011])
  // The slide starts opening 2.37 m from the door. Aim at the actual employee.
  const clerk = [-140.0652, 4.84, -11.1664]
  views.threshold = point(walk.move(views.door.position, 0.568, -2.453), clerk)
  views.stepin = point(walk.move(views.door.position, 1.05, -4.525), clerk)
  views.inside = point(walk.move(views.door.position, 1.58070115, -6.81919232), clerk)
  views.counter = point(walk.move(views.door.position, 1.37, -10.12), clerk)
  views.tea = point([-70.57806734, 2.4, 97.30366297], [-96.03158, 5.98, -1.469404])

  const names = [
    'engawa',
    'ginza',
    'bay',
    'tea',
    'windroad',
    'door',
    'station',
    'threshold',
    'stepin',
    'inside',
    'counter',
    'matsuri',
    'koori',
    'yagura',
    'hanabi',
    'yomise',
    'fish',
  ].filter(k => views[k])
  let stage
  function frame(t) {
    const name = names[Math.floor(t / 180)]
    const step = t % 180
    if (!name) return { end: true }
    if (!step) {
      const { position, target } = views[name]
      const [x, y, z] = target.map((v, i) => v - position[i])
      stage = {
        name,
        feet: position.slice(),
        yaw: Math.atan2(-x, -z),
        pitch: Math.atan2(y - 1.61, Math.hypot(x, z)),
      }
    }
    if (name === 'door') {
      const ds = step < 90 ? 0.08 : -0.08
      stage.feet = walk.move(stage.feet, -Math.sin(stage.yaw) * ds, -Math.cos(stage.yaw) * ds)
      const inside = walk.address(stage.feet[0], stage.feet[2])?.id === '01N349-1'
      if (inside !== (doors.at(-1) ?? false)) doors.push(inside)
    }
    if (name === 'station') {
      const a = stage.yaw + 0.59
      stage.feet = walk.move(stage.feet, -Math.sin(a) * 0.044, -Math.cos(a) * 0.044)
    }
    stage.changed = step === 0
    return stage
  }
  return { frame, names }
}
const trip = route()
const quality = process.argv.includes('--pc') ? 'pc' : 'balanced'
const stress = process.argv.includes('--asymmetric')
const hz = stress ? 90 : 30
verifySelection(index,P)
crowns(index)
const db = arrange(world, index, motion, read('spans.json'), quality)
const select = visibility(world, db, walk, { hidden: () => false })
let words = 0,
  pageOffset = 0,
  localBase = -1,
  lastDraw = 0
const matrices = new Float32Array(1024 * 256 * 4),
  starts = new Int32Array(16384)
const gl = {
  UNIFORM_BUFFER: 8,
  TEXTURE3: 3,
  createBuffer() {
    return {}
  },
  bindBuffer() {},
  bufferData(b, n) {
    assert.equal(n, starts.byteLength)
  },
  bindBufferRange(t, i, b, offset, len) {
    assert.equal(len, 16384)
    assert.equal(offset % 16384, 0)
    pageOffset = offset / 4
  },
  bufferSubData(b, k, values, offset, n) {
    assert.equal(b, 8)
    starts.set(values.subarray(offset, offset + n), k / 4)
    words += n
  },
  activeTexture(unit) {
    assert.equal(unit, 3)
  },
  texSubImage2D(t, d, x, y, w, h, e, f, values) {
    matrices.set(values.subarray(0, w * h * 4))
    words += w * h * 4
  },
  uniform1i(u, n) {
    localBase = n
  },
}
const multi = {
  multiDrawElementsInstancedWEBGL(mode, counts, start, type, offset, a, instances, b, n) {
    assert.equal(a, start)
    assert.equal(b, start)
    assert.equal(localBase + pageOffset, start)
    assert.ok(localBase >= 0 && localBase + n <= 4096)
    assert.equal(lastDraw, start)
    lastDraw = start + n
  },
}
const stream = instanceStream(gl, multi, () => ({})),
  checks = {}
const fine = clearance()
const extra = Array.from({ length: 12311 }, (_, i) => ({
  kind: 0,
  count: 3,
  active: 1,
  span: 2,
  offset: i * 12,
  items: [{ copyTo() {} }],
}))
const test = stream.upload(extra)
lastDraw = 4015
stream.issue(test, {}, 4015, 12311)
assert.equal(lastDraw, 12311)
lastDraw = 0
stream.issue(test, {}, 0, 5)
assert.equal(lastDraw, 5)
const eyes = [-0.032, 0.032].map(x => ({
  position: new Vector3(),
  cam: new Matrix4(),
  vpMat: new Matrix4(),
  local: new Matrix4().makeTranslation(x, 0, 0),
  projection: new Matrix4().makePerspective(
    -0.128 + (stress ? x*.32 : 0),
    0.128 + (stress ? x*.32 : 0),
    (0.128 * 1760) / 1680,
    (-0.128 * 1760) / 1680,
    0.128,
    6000,
  ),
}))
// Each depth slice has exactly the same screen projection as its source.
for (const e of eyes)
  for (const [near, far] of [
    [0.128, cut],
    [cut - 0.001, 6000],
  ]) {
    const slice = depthSlice(new Matrix4(), e.projection, near, far)
    for (const z of [near, far, (near + far) / 2]) {
      const origin = new Vector3(0.06, 0.05, -z),
        a = origin.clone().applyMatrix4(e.projection),
        b = origin.clone().applyMatrix4(slice)
      assert.equal(a.x, b.x)
      assert.equal(a.y, b.y)
      if (z === near || z === far) assert.ok(Math.abs(b.z - (z === near ? -1 : 1)) < 1e-6)
    }
  }
const head = new Matrix4(),
  yaw = new Euler(),
  tmp = new Matrix4()
let end = false,
  prepared = false,
  staged = 0
// Independent homogeneous clip-space test. An entire box must lie beyond
// a common plane in EACH eye. Opposite eyes may reject on different planes.
function clippedBox(it,eye) {
  const b=it.geo.b, m=it.m
  let shared=63
  const v=new Vector4()
  for(let j=0;j<8;j++) {
    const x=j&1?b[3]+.05:b[0]-.05
    const y=j&2?b[4]+.001:b[1]-.001
    const z=j&4?b[5]+.001:b[2]-.001
    v.set(m[0]*x+m[1]*y+m[2]*z+m[3],m[4]*x+m[5]*y+m[6]*z+m[7],
      m[8]*x+m[9]*y+m[10]*z+m[11],1).applyMatrix4(eye.vpMat)
    shared &= (v.x < -v.w ? 1 : v.x > v.w ? 2 : 0) |
      (v.y < -v.w ? 4 : v.y > v.w ? 8 : 0) | (v.z < -v.w ? 16 : v.z > v.w ? 32 : 0)
  }
  return !!shared
}
const color=[], before=[]
let plants=0
const maxFrames = 1 + 180 * trip.names.length
for (let t = 0; t < maxFrames; t++) {
  const now = t * (1000 / hz),
    state = trip.frame(t)
  if (state.end) {
    end = true
    break
  }
  const rec = (checks[state.name] ??= {
    frames: 0,
    full: 0,
    prefix: 0,
    matrices: 0,
    clerkFrames: 0,
    maxReach: 0,
  })
  head
    .makeRotationFromEuler(yaw.set(state.pitch, state.yaw + (stress && ['engawa','ginza','windroad'].includes(state.name) ?
      .42*Math.sin(.05*t) : .025*Math.sin(.03*t)), 0, 'YXZ'))
    .setPosition(state.feet[0], state.feet[1] + 1.61, state.feet[2])
  for (const e of eyes) {
    e.cam.multiplyMatrices(head, e.local)
    e.position.setFromMatrixPosition(e.cam)
    e.vpMat.multiplyMatrices(e.projection, tmp.copy(e.cam).invert())
  }
  motion.update(now * 0.001)
  const info = select(now, now * 0.001, 1 / hz, eyes, state.feet, state.changed)
  if (prepared) {
    info.refresh = true
    prepared = false
  }
  if (info.sun) stream.upload(info.active)
  const groups = info.visible()
  words = 0
  fine.begin(eyes, info.panels)
  const meta = stream.upload(groups, !info.refresh, fine)
  assert.equal(words * 4, meta.bytes)
  lastDraw = 0
  stream.issue(meta, {})
  assert.equal(lastDraw, meta.draws)
  let triangles=0, saved=0
  let draw = 0,
    n = 0
  for (const g of groups) {
    if (!g.active) continue
    assert.ok(g.count > 0)
    assert.ok(meta.boundary[g.kind] <= draw && draw < meta.boundary[g.kind + 1])
    assert.equal(draw < meta.nearEnd[g.kind], Boolean(g.span & 1))
    assert.equal(draw >= meta.farStart[g.kind], Boolean(g.span & 2))
    let drawn = 0
    for (let i = 0; i < g.active; i++) {
      const it = g.items[i]
      const cost = g.count/3 * (g.span===3 ? 2 : 1)
      if (g.foliage && fine.hidden(it,true)) {
        assert.ok(eyes.every(e=>clippedBox(it,e)),it.id)
        plants++
        saved+=cost
        continue
      }
      if (g.testBounds && it.dist >= 15 && fine.hidden(it)) continue
      triangles+=cost
      const base = (starts[draw] + drawn++) * 12
      assert.ok(base >= 0 && base + 11 < meta.n * 12)
      const matrix = it.m
      for (let k = 0; k < 12; k++)
        if (matrix[k] !== matrices[base + k]) throw Error('Stale transform in ' + state.name + ' for ' + it.id)
      if (it.rec[9] === '01N349-1' && it.l === 'people') {
        assert.equal(g.count / 3, 6879)
        rec.clerkFrames++
      }
      n++
    }
    assert.equal(drawn, meta.instances[draw])
    draw++
  }
  color.push(triangles)
  before.push(triangles+saved)
  assert.equal(draw, meta.draws)
  assert.equal(n + meta.hidden, meta.n)
  rec.maxReach = Math.max(info.edge, rec.maxReach)
  rec.frames++
  rec.matrices += n
  rec.full += meta.fullBytes
  rec.prefix += meta.bytes
  if (t & 128 && !info.refresh && now + 34 >= info.next) {
    const future = select(now, now * 0.001, 0, eyes, state.feet, false, true)
    if (future) {
      future.visible()
      prepared = true
      staged++
    }
  }
}
assert.ok(end)
assert.deepEqual(doors, [true, false])
for (const key of ['threshold', 'stepin', 'inside', 'counter', 'door'])
  assert.equal(checks[key].clerkFrames, checks[key].frames, key)
assert.ok(checks.bay.maxReach > 1000)
let total = 0,
  sent = 0,
  count = 0,
  frames = 0
for (const [key, g] of Object.entries(checks)) {
  total += g.full
  sent += g.prefix
  count += g.matrices
  frames += g.frames
  console.log(key, g.frames, g.clerkFrames, Math.round((1 - g.prefix / g.full) * 100) + '%')
}
assert.ok(sent < total)
assert.ok(staged > 10)
const p95 = values=>values.sort((a,b)=>a-b)[Math.ceil(values.length*.95)-1]
assert.ok(plants>0)
console.log({quality,hz,frames,total,sent,count,staged,plants,previousP95:p95(before),p95:p95(color)})
