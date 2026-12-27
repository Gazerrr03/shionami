// Static cells, animated handles and conservative stereo visibility. World
// records stay owned by the game. Reuse its actors, doors and walk solver.
import { certify } from './clearance.mjs'
import { Frustum, Matrix4, Vector3, Euler } from 'three'
const v3 = () => new Vector3(),
  rot = new Euler(),
  tmp = new Matrix4()
function choice(g, l = 0) {
  let k = Math.min(l, g.lods.length - 1)
  // A sparse simplification can drop every face. Never interpret that as invisible.
  while (k > 0 && !g.lods[k].count) k--
  return g.lods[k]
}
// Fit both perspective passes into one 24-bit attachment, without moving
// the XR near or far limits. The split is only legal with app-local depth.
const cut = 8
function depthSlice(out, src, near, far) {
  const m = out.copy(src).elements,
    s = (far + near) / (far - near)
  for (let j = 2; j < 16; j += 4) m[j] = m[j + 1] * s
  m[14] -= (2 * far * near) / (far - near)
  return out
}
const ranges = {
  shell: [0, 122, 24, 60, 98],
  covers: [0, 122],
  trim: [0, 104, 19, 32, 62],
  ridge: [0, 64, 16, 29, 44],
  far: [122],
  doors: [0, 122],
  sign: [0, 205],
  furniture: [0, 29, 25, 28, 29],
  props: [0, 61, 15, 25, 39],
  trees: [0, 5.5],
  medium: [5.5, 16],
  treeFar: [16, 46],
  outline: [46, 46],
  canopy: [46],
  woods: [0, 22],
  thicket: [22, 34],
  grove: [34],
  garden: [0, 49, 6, 13, 23],
  petals: [0, 17, 5, 8, 13],
  people: [0, 92, 8, 17, 39],
  walkers: [0, 135, 9, 19, 42],
  flags: [0, 172, 15, 32, 55],
  birds: [0, 422, 22, 55, 80],
  transport: [0, 184, 18, 40, 81],
  transit: [0, 306, 16, 42, 75],
  tram: [0, 615, 25, 63, 135],
  craft: [0, 140, 10, 24, 55],
  detail: [0, 142, 12, 26, 56],
  street: [0, 226, 17, 35, 80],
  roads: [0, Infinity, 24, 53, 137],
  terrain: [0, Infinity, 27, 65, 170],
  coast: [0, Infinity, 22, 79, 156],
  backdrop: [0, Infinity, 34, 88, 290],
  landmark: [0, Infinity, 25, 83, 175],
  boats: [0, Infinity, 18, 40, 114],
}
const extended = new Set([
  'roads',
  'terrain',
  'water',
  'coast',
  'backdrop',
  'landmark',
  'detail',
  'craft',
  'street',
  'boats',
])
const noShadow = new Set([
  'groundcover',
  'water',
  'backdrop',
  'coast',
  'birds',
  'outline',
  'thicket',
  'canopy',
  'grove',
  'petals',
  'flags',
])
function transform(out, rec, pose) {
  const x = pose || rec,
    o = pose ? 0 : 1
  const e = tmp.makeRotationFromEuler(
    rot.set(pose ? x[3] : 0, pose ? x[4] : 0, pose ? x[5] : x[4], 'ZYX'),
  ).elements
  for (let j = 0; j < 3; j++) {
    out[j] = e[4 * j] * rec[5 + j]
    out[4 + j] = e[4 * j + 2] * rec[5 + j]
    out[8 + j] = -e[4 * j + 1] * rec[5 + j]
  }
  out[3] = x[o]
  out[7] = x[o + 2]
  out[11] = -x[o + 1]
}
// The far crown is an orthographic render of this same species in the asset pack.
// A single colour/coverage atlas holds both elevations and two crown variants.
function crowns(index) {
  let base = index.vertices
  const half = n => {
    if (!n) return 0
    let e = Math.floor(Math.log2(n))
    return ((e + 14) << 10) + Math.round((n * 1024) / 2 ** e)
  }
  const count = Object.keys(index.forests).length,
    quad = new Uint8Array(count * 4 * 20),
    indices = new Uint32Array(count * 6),
    view = new DataView(quad.buffer)
  let row = 0
  for (let [id, g] of Object.entries(index.forests)) {
    for (let j = 0; j < 4; j++) {
      const at = (4 * row + j) * 20
      for (let i = 0; i < 3; i++) view.setFloat32(at + i * 4, g.cen[i], true)
      view.setUint16(at + 12, half(g.slot), true)
      view.setUint16(at + 14, half(g.radius), true)
      quad[at + 19] = 40 + j
    }
    let k = base + row * 4
    indices.set([k, k + 1, k + 2, k, k + 2, k + 3], row * 6)
    index.geo[id] = { b: g.b, level: [[index.indices + row * 24, 6]], canopy: true }
    row++
  }
  return [quad, indices]
}
// Static transforms share one backing store. Never allocate a matrix view
// inside the cull, sort or upload loops. The getter is for the offline audit.
class Item {
  constructor(id, l, rec, anim, pool, at, m, geo, house, x, y, z, r, ext, min, max, a, b, c) {
    this.id = id
    this.l = l
    this.rec = rec
    this.anim = anim
    this.pool = pool
    this.at = at
    this.moving = m
    this.geo = geo
    this.house = house
    this.x = x
    this.y = y
    this.z = z
    this.r = r
    this.ext = ext
    this.min = min
    this.max = max
    this.a = a
    this.b = b
    this.c = c
    this.cast = !noShadow.has(l)
    this.dist = 0.1
    this.lod = 0
    this.span = 0
  }
  get m() {
    return this.moving || this.pool.subarray(this.at, this.at + 12)
  }
  copyTo(dst, offset) {
    const pool = this.pool,
      k = this.at
    for (let j = 0; j < 12; j++) dst[offset + j] = pool[k + j]
  }
}
// The camera can move up to 55 cm or turn 4.44 degrees before the
// visibility test is run again. Allow for both that envelope and eye
// separation. Only static, unique kits have ranges. Shadows stay intact.
function boundRanges(it, draw, data, step) {
  const a = new Float64Array(data.length),
    m = it.pool,
    k = it.at
  for (let j = 0; j < data.length; j += 6) {
    for (let i = 0; i < 3; i++) {
      const b = k + 4 * i
      a[j + i] = m[b] * data[j] + m[b + 1] * data[j + 1] + m[b + 2] * data[j + 2] + m[b + 3]
      a[j + i + 3] =
        Math.abs(m[b]) * data[j + 3] +
        Math.abs(m[b + 1]) * data[j + 4] +
        Math.abs(m[b + 2]) * data[j + 5] +
        0.09
    }
  }
  draw.tiles = a
  draw.step = step
  draw.runs = []
}
function behind(f, x, y, z, r, u, v, pad) {
  for (let i = 0; i < 6; i++) {
    const { normal: n, constant: c } = f.planes[i]
    if (n.x * x + n.y * y + n.z * z + c < -pad - Math.abs(n.x) * r - Math.abs(n.y) * u - Math.abs(n.z) * v)
      return true
  }
  return false
}
function splitRanges(active, g, it, eye, front, frusta, nearRadius) {
  const a = g.tiles,
    step = g.step,
    limit = g.offset + g.count * 4
  let last = null,
    n = 0
  for (let j = 0; j < a.length; j += 6) {
    const x = a[j],
      y = a[j + 1],
      z = a[j + 2],
      r = a[j + 3],
      u = a[j + 4],
      v = a[j + 5]
    const dx = x - eye.x,
      dy = y - eye.y,
      dz = z - eye.z
    const pad =
      1.2 + 0.105 * Math.sqrt((Math.abs(dx) + r) ** 2 + (Math.abs(dy) + u) ** 2 + (Math.abs(dz) + v) ** 2)
    if (behind(frusta[0], x, y, z, r, u, v, pad) && behind(frusta[1], x, y, z, r, u, v, pad)) {
      last = null
      continue
    }
    const distance = dx * front.x + dy * front.y + dz * front.z
    const guard = pad + Math.abs(front.x) * r + Math.abs(front.y) * u + Math.abs(front.z) * v
    // Even a wide box with a large projected Z span may be kilometres
    // away laterally. Test its nearest point against the circumsphere
    // of BOTH near frusta including refresh travel, IPD and jitter.
    const qx = Math.max(0, Math.abs(dx) - r),
      qy = Math.max(0, Math.abs(dy) - u),
      qz = Math.max(0, Math.abs(dz) - v)
    const far = qx * qx + qy * qy + qz * qz > nearRadius * nearRadius
    const span = far || distance - guard > cut ? 2 : distance + guard < cut ? 1 : 3
    const offset = g.offset + (j / 6) * step * 4,
      count = Math.min(step, (limit - offset) / 4)
    if (last && span === last.span) {
      last.count += count
      continue
    }
    last = g.runs[n++] ??= { kind: g.kind, offset: 0, count: 0, items: [it], active: 0, span: 0 }
    last.items[0] = it
    last.span = span
    last.count = count
    last.offset = offset
    last.active = 1
    active.push(last)
  }
}
// These effects have no path centre and are sampled only while on the
// selected list. Delay their closure and matrix view until first use.
// Each leaf keeps its own state even after the handle pool has moved on.
const delayed = Symbol('local motion')
function arrange(world, index, motion, tiles = null) {
  if (tiles && (tiles.revision !== index.revision || tiles.vertices !== index.vertices))
    throw Error('Stale kit ranges')

  const lots = new Map(),
    ids = new Map(),
    layers = new Map()
  function label(map, id) {
    const found = map.get(id)
    if (found !== undefined) return found
    map.set(id, id)
    return id
  }
  let capacity = world.instances.length
  for (const r of world.instances) {
    if (index.forests[r[0] + '/outline-lite']?.low) capacity++
    if (r[8] === 'woods' || r[8] === 'treeFar') capacity += 2
  }
  const records = [],
    pool = new Float32Array(capacity * 12),
    scratch = new Float32Array(12)
  // Compact all static cell members into numeric columns. Only objects
  // referenced by an active colour or shadow list need a JS wrapper.
  const bounds = new Float64Array(4 * capacity),
    models = new Uint32Array(capacity),
    lotAt = new Uint32Array(capacity)
  const kits = [],
    kitIds = new Map(),
    sites = [],
    handles = []
  function store(item) {
    if (item.anim && item.anim !== delayed) return item
    const i = item.at / 12,
      k = i * 4,
      lot = item.rec
    if (item.anim === delayed) {
      lotAt[i] = sites.length
      sites.push({ rec: lot, house: item.house, anim: delayed, view: null })
    } else {
      if (lot.slot === undefined) {
        lot.slot = sites.length
        sites.push({ rec: lot, house: item.house, anim: null, view: null })
      }
      lotAt[i] = lot.slot
    }
    const key = item.id + '|' + item.l + '|' + item.max
    if (!kitIds.has(key)) {
      kitIds.set(key, kits.length)
      kits.push(item)
    }
    models[i] = kitIds.get(key)
    bounds[k] = item.x
    bounds[k + 1] = item.y
    bounds[k + 2] = item.z
    bounds[k + 3] = item.r
    return i
  }
  function unpack(i, j) {
    const g = kits[models[i]],
      site = sites[lotAt[i]],
      k = i * 4
    let it = handles[j]
    if (!it)
      it = handles[j] = new Item(
        g.id,
        g.l,
        site.rec,
        null,
        pool,
        i * 12,
        null,
        g.geo,
        site.house,
        bounds[k],
        bounds[k + 1],
        bounds[k + 2],
        bounds[k + 3],
        g.ext,
        g.min,
        g.max,
        g.a,
        g.b,
        g.c,
      )
    else {
      it.id = g.id
      it.l = g.l
      it.rec = site.rec
      it.house = site.house
      it.at = i * 12
      it.geo = g.geo
      it.x = bounds[k]
      it.y = bounds[k + 1]
      it.z = bounds[k + 2]
      it.r = bounds[k + 3]
      it.ext = g.ext
      it.min = g.min
      it.max = g.max
      it.a = g.a
      it.b = g.b
      it.c = g.c
      it.cast = g.cast
    }
    it.anim = site.anim
    it.moving = site.view
    return it
  }
  function activate(it) {
    const site = sites[lotAt[it.at / 12]]
    if (site.anim === delayed) {
      site.anim = motion.bind(site.rec)
      if (!site.anim || site.anim.center) throw Error('Incorrect local animation ' + site.rec[0])
      site.view = pool.subarray(it.at, it.at + 12)
    }
    it.anim = site.anim
    it.moving = site.view
  }
  let cursor = 0
  const homes = new Map(world.houses.map(h => [h.id, h])),
    draws = [],
    cells = new Map(),
    dynamic = []
  for (const g of Object.values(index.geo)) {
    g.lods = g.level.map(([offset, count]) => {
      let draw = { kind: g.canopy ? 3 : (g.kind ?? 2), offset, count, items: [], active: 0, start: 0 }
      draws.push(draw)
      return draw
    })
  }
  const add = (rec, id, l, anim) => {
    const geo = index.geo[id],
      b = geo.b
    const local = [(b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2]
    const r = 0.5 * Math.hypot((b[3] - b[0]) * rec[5], (b[4] - b[1]) * rec[6], (b[5] - b[2]) * rec[7])
    const at = cursor
    records[at / 12] = rec
    cursor += 12
    const m = anim && anim !== delayed ? pool.subarray(at, at + 12) : scratch
    transform(m, rec)
    if (m === scratch) pool.set(m, at)
    const center = i => local[0] * m[i] + local[1] * m[i + 1] + local[2] * m[i + 2] + m[i + 3]
    const house = homes.get(rec[9]),
      x = center(0),
      y = center(4),
      z = center(8),
      ext = extended.has(l)
    let [min, max = Infinity, a = Infinity, b1 = Infinity, c = Infinity] = ranges[l] || [0]
    if (l === 'sign' && house?.use === 'home') max = 73
    if (id.startsWith('roji/')) max = 80
    // Keep facial features, hair, hands and joints together at the authored resolution.
    if (l === 'people' || l === 'walkers' || id.startsWith('person/')) a = b1 = c = Infinity
    if (id.startsWith('person/') && ['transit', 'tram'].includes(l)) max = 69
    if (l === 'groundcover' || index.forests[id + '/outline-lite']?.low) {
      const pot = id.startsWith('pot/'),
        edge = pot ? 9 : 10.5
      if (l === 'groundcover') {
        min = rec[0].startsWith('pot/') ? 9 : 10.5
        max = rec[0].startsWith('pot/') ? 53 : 116
      } else {
        max = edge
        a = b1 = c = Infinity
      }
    }
    if (id.startsWith('prop/bike') || id.startsWith('goods/catch')) a = b1 = c = Infinity
    if (!lots.has(rec[9])) lots.set(rec[9], { 9: rec[9] })
    const item = new Item(
      label(ids, id),
      label(layers, l),
      anim ? rec : lots.get(rec[9]),
      anim,
      pool,
      at,
      m === scratch ? null : m,
      geo,
      house,
      x,
      y,
      z,
      r,
      ext,
      min,
      max,
      a,
      b1,
      c,
    )
    if (tiles && !anim)
      for (const g of geo.lods) {
        const data = tiles.spans[g.offset]
        if (data && g.count) boundRanges(item, g, data, tiles.size)
        const cards = tiles.screens?.[g.offset]
        if (cards && g.count) certify(item, g, cards)
      }
    if (anim?.center || (anim && ['walkers', 'birds', 'transport', 'transit', 'boats', 'tram'].includes(l))) {
      dynamic.push(item)
      return
    }
    const cx = Math.floor(x / 24),
      cz = Math.floor(z / 24),
      key = cx * 10000 + cz + (max === Infinity ? 1e9 : 0)
    let cell = cells.get(key)
    if (!cell) {
      cell = { x: cx * 24 + 12, z: cz * 24 + 12, limit: 0, near: 1e6, items: [] }
      cells.set(key, cell)
    }
    cell.limit = Math.max(cell.limit, max + r + 20)
    cell.near = Math.min(cell.near, min)
    cell.items.push(store(item))
  }
  for (const r of world.instances) {
    let [id, , , , , , , , l] = r
    const tag = r[10]
    const lazy = tag && (tag.startsWith('sakura-') || tag.startsWith('partition#') || tag.startsWith('slide#'))
    if (r[10] === 'liner#wake' && motion.hasWake) continue
    const anim = lazy ? delayed : motion.bind(r)
    add(r, id, l, anim)
    if (index.forests[id + '/outline-lite']?.low) add(r, id + '/outline-lite', 'groundcover')
    if (l === 'woods' || l === 'treeFar') {
      const outline = id.startsWith('copse/') ? id + '/outline' : id.slice(0, id.lastIndexOf('/')) + '/outline'
      add(r, outline, l === 'woods' ? 'thicket' : 'outline')
      add(r, outline + '-lite', l === 'woods' ? 'grove' : 'canopy')
    }
  }
  return { records, draws, cells: [...cells.values()], dynamic, unpack, activate }
}
// Build a conservative angular depth bound from the interior of the opaque houses.
// We reject only objects whose whole sphere lies within a blocked angular interval.
function streetMask(world) {
  const cols = 384,
    tops = new Float32Array(cols),
    feet = new Float32Array(cols),
    back = new Float32Array(cols)
  const tau = 2 * Math.PI,
    rate = cols / tau
  const walls = world.houses.map(h => [
    h.origin[0],
    h.origin[2],
    -h.origin[1],
    h.levels * 3.04,
    Math.min(...h.dims) * 0.39,
  ])
  function build(x, y, z) {
    tops.fill(-Infinity)
    feet.fill(Infinity)
    back.fill(9999)
    for (let j = 0; j < walls.length; j++) {
      const row = walls[j],
        X = row[0],
        Y = row[1],
        Z = row[2],
        h = row[3],
        r = row[4]
      const dx = X - x,
        dz = Z - z,
        d = Math.hypot(dx, dz)
      if (d > 80 || d < r + 3 || y > Y + h - 1.1 || y < Y - 0.5) continue
      const angle = rate * (Math.atan2(dz, dx) + Math.PI),
        da = rate * Math.asin(r / d) - 1
      const up = (Y + h - 0.96 - y) / (d + r),
        dn = (Y + 0.37 - y) / (d + r)
      for (let k = Math.ceil(angle - da); k <= Math.floor(angle + da); k++) {
        const i = (k + cols) % cols
        if (d < back[i]) {
          back[i] = d
          tops[i] = up
          feet[i] = dn
        }
      }
    }
  }
  function blocked(x, y, z, d, r) {
    if (d < 13 || d < r * 2 + 4) return false
    const a = rate * (Math.atan2(z, x) + Math.PI),
      b = rate * Math.asin(r / d)
    const h = (y + r) / (d - r),
      l = (y - r) / (d - r)
    for (let k = Math.floor(a - b); k <= Math.ceil(a + b); k++) {
      const i = (k + cols) % cols
      if (back[i] + 6 >= d - r || tops[i] < h || feet[i] > l) return false
    }
    return true
  }
  return { build, blocked }
}
function visibility(world, db, walk, game) {
  const active = [],
    moving = [],
    panels = [],
    mask = streetMask(world)
  const last = v3().set(1e6, 0, 0),
    dir = v3(),
    compass = v3()
  let next = -Infinity,
    lastShadow = v3().set(1e6, 0, 0),
    touched = [],
    blocked = 0,
    room = '',
    signs = 0,
    tree = 0,
    houseCount = 0,
    edge = 0
  const frusta = [new Frustum(), new Frustum()]
  const reset = () => {
    for (let i = 0; i < active.length; i++) active[i].active = 0
    active.length = 0
  }
  const pick = (it, kind) => {
    let g = choice(it.geo, kind)
    if (!g?.count) return
    // Only submit instances overlapping the respective depth interval.
    // One span per batch, including when many houses share the same kit.
    if (it.span === 1 || it.span === 2) {
      const slot = it.span === 1 ? 'nearGroup' : 'farGroup'
      g = g[slot] ??= { kind: g.kind, offset: g.offset, count: g.count, items: [], active: 0 }
    }
    if (!g.active) {
      active.push(g)
      g.span = 0
    }
    g.span |= it.span
    g.items[g.active++] = it
  }
  // Keep a static visibility set while the head stays within a 4 cm,
  // 0.3 degree envelope of the last complete query. The moving set is
  // still tested on every scheduled refresh. Never move the anchor when
  // reusing it, or slow motion would accumulate into a stale result.
  // Fixed and mobile each sort only their live entries. Reuse the merged
  // output by count. It owns no actors that the handle pool does not own.
  const list = [],
    fixed = [],
    mobile = []
  let size = 0,
    stableStats = null
  const anchor = v3(),
    facing = v3(),
    eye = v3()
  let nearRadius = Infinity
  const byDistance = (a, b) => (a.dist < b.dist ? -1 : a.dist > b.dist ? 1 : 0),
    spanOrder = [0, 0, 2, 1]
  const byPass = (a, b) => a.kind - b.kind || spanOrder[a.span] - spanOrder[b.span]
  const planes = [frusta[0].planes, frusta[1].planes]
  function outside(ps, cx, cy, cz, r) {
    for (let k = 0; k < 6; k++) {
      const p = ps[k],
        n = p.normal
      if (cx * n.x + cy * n.y + cz * n.z + p.constant < -r) return true
    }
    return false
  }
  function test(it, output, sun, h, interior, faceX, faceZ) {
    const x = eye.x,
      y = eye.y,
      z = eye.z
    let { pool: m, at, l, x: cx, y: cy, z: cz, r, anim } = it
    if (anim?.center) {
      const p = anim.center
      cx = p[0]
      cy = p[2]
      cz = -p[1]
      r += 2.4
    }
    const ex = cx - x,
      ey = cy - y,
      ez = cz - z,
      dd = ex * ex + ey * ey + ez * ez
    const d = it.ext
      ? Math.max(0, Math.sqrt(dd) - r)
      : anim?.center
        ? Math.sqrt(dd)
        : Math.sqrt((m[at + 3] - x) ** 2 + (m[at + 7] - y) ** 2 + (m[at + 11] - z) ** 2)
    if (d < it.min || d >= it.max || game.hidden(it.rec)) return
    let k = (d >= it.a) + (d >= it.b) + (d >= it.c)
    if (l === 'people' || l === 'walkers' || it.id.startsWith('person/')) k = 0
    const shadow = sun && d < 34 && it.cast && r < 140 && !(l === 'furniture' && !room)
    if (shadow) touched.push(it)
    const pad = r + 1.05 + 0.094 * Math.sqrt(dd)
    if (outside(planes[0], cx, cy, cz, pad) && outside(planes[1], cx, cy, cz, pad)) return
    if (l === 'furniture' && it.house && it.house.id !== room && d > 25) return
    if ((l === 'people' || l === 'furniture') && it.house?.id === room) k = 0
    if (interior && d > 15 && it.house !== h && r < 48 && y < h.origin[2] + 2.98) {
      const dot = ex * faceX + ez * faceZ
      if (dot < -r - 2.5 && Math.abs(ey) < d * 0.67) {
        blocked++
        return
      }
    }
    if (r < 42 && mask.blocked(ex, ey, ez, Math.sqrt(ex * ex + ez * ez), r + 0.55)) {
      blocked++
      return
    }
    if (l === 'sign' && it.house?.use !== 'home') signs++
    if (l === 'far' || l === 'shell') houseCount++
    if (l === 'wood' || l === 'thicket' || l === 'grove') tree++
    if (l === 'far' || l === 'landmark' || l === 'backdrop') edge = Math.max(edge, d)
    // Strictly outside a band for BOTH eyes or draw the group in both.
    // Pad for IPD, view motion between visibility refreshes and animation.
    const dist = ex * compass.x + ey * compass.y + ez * compass.z
    const margin = pad + (anim ? (l === 'walkers' ? 3 : 16) : 0) + (it.geo.canopy ? r + 0.25 : 0)
    const outsideNear = !anim && !it.geo.canopy && dd > (nearRadius + r) ** 2
    it.span = outsideNear || dist - margin > cut ? 2 : dist + margin < cut ? 1 : 3
    it.dist = d
    it.lod = k
    output.push(it)
  }
  function update(now, time, dt, eyes, feet, force, prepare = false) {
    eye.copy(eyes[0].position).lerp(eyes[1].position, 0.5)
    const { x, y, z } = eye
    compass.set(0, 0, -1).transformDirection(eyes[0].cam)
    const sun = lastShadow.distanceToSquared(eye) > 42 || force
    if (prepare && sun) return null
    let refresh =
      prepare || force || sun || now >= next || last.distanceToSquared(eye) > 0.3 || compass.dot(dir) < 0.997
    if (refresh) {
      next = now + 245
      last.copy(eye)
      dir.copy(compass)
      for (let i = 0; i < 2; i++) frusta[i].setFromProjectionMatrix(eyes[i].vpMat)
      nearRadius = 0
      for (let i = 0; i < 2; i++) {
        const p = (eyes[i].proj || eyes[i].projection)?.elements
        if (!p || p[11] !== -1 || p[1] || p[4]) {
          nearRadius = Infinity
          break
        }
        nearRadius = Math.max(
          nearRadius,
          1.25 + cut * Math.hypot(1, (1.01 + Math.abs(p[8])) / p[0], (1.01 + Math.abs(p[9])) / p[5]),
        )
      }
      const h = walk.address(x, z)
      const interior = h && y > h.origin[2] && y < h.origin[2] + h.levels * 3.04
      room = interior ? h.id : ''
      const faceX = h ? Math.sin(h.yaw) : 0,
        faceZ = h ? Math.cos(h.yaw) : 0
      blocked = 0
      edge = 0
      tree = 0
      signs = 0
      houseCount = 0
      size = 0
      touched.length = 0
      const reuse =
        stableStats &&
        !sun &&
        !force &&
        room === stableStats.room &&
        anchor.distanceToSquared(eye) < 0.0016 &&
        facing.dot(compass) > 0.999986
      let output = fixed
      if (reuse) {
        // The sorted static list is still valid.
        blocked = stableStats.blocked
        edge = stableStats.edge
        tree = stableStats.tree
        houseCount = stableStats.houseCount
        signs = stableStats.signs
      } else {
        fixed.length = 0
        mask.build(x, y, z)
      }
      if (!reuse) {
        let slot = 0
        for (let ci = 0; ci < db.cells.length; ci++) {
          const cell = db.cells[ci]
          if ((x - cell.x) ** 2 + (z - cell.z) ** 2 > cell.limit ** 2) continue
          for (let ii = 0; ii < cell.items.length; ii++) {
            const item = cell.items[ii]
            if (typeof item !== 'number') {
              test(item, output, sun, h, interior, faceX, faceZ)
              continue
            }
            const n = fixed.length,
              k = touched.length
            test(db.unpack(item, slot), output, sun, h, interior, faceX, faceZ)
            if (n !== fixed.length || k !== touched.length) slot++
          }
        }
        anchor.copy(eye)
        facing.copy(compass)
        stableStats = { room, blocked, edge, tree, signs, houseCount }
        fixed.sort(byDistance)
      }
      mobile.length = 0
      output = mobile
      for (let j = 0; j < db.dynamic.length; j++) test(db.dynamic[j], output, sun, h, interior, faceX, faceZ)
      if (sun) lastShadow.copy(eye)
      {
        mobile.sort(byDistance)
        let k = 0
        for (let j = 0; j < fixed.length; j++) {
          const it = fixed[j]
          while (k < mobile.length && mobile[k].dist < it.dist) list[size++] = mobile[k++]
          list[size++] = it
        }
        while (k < mobile.length) list[size++] = mobile[k++]
      }
      moving.length = 0
      for (let j = 0; j < size; j++) {
        const it = list[j]
        if (!it.anim) continue
        if (it.anim === delayed) db.activate(it)
        moving.push(it)
      }
    }
    if (!prepare)
      for (let j = 0; j < moving.length; j++) {
        const it = moving[j]
        transform(it.moving, it.rec, it.anim(time, feet, dt, game.companion))
      }
    if (sun) {
      reset()
      for (let j = 0; j < touched.length; j++) pick(touched[j], touched[j].dist < 10 ? 0 : 1)
    }
    function visible() {
      if (refresh) {
        reset()
        panels.length = 0
        for (let i = 0; i < size; i++) {
          const it = list[i]
          const g = choice(it.geo, it.lod)
          if (g?.cards && it.dist < 56) panels.push(g.cards)
          if (g?.tiles) splitRanges(active, g, it, eye, compass, frusta, nearRadius)
          else pick(it, it.lod)
        }
        active.sort(byPass)
      }
      return active
    }
    return { list, size, sun, visible, refresh, active, panels, room, blocked, edge, signs, houseCount, next }
  }
  return update
}

export { arrange, crowns, visibility, depthSlice, cut }
