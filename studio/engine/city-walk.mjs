// Collision and address queries for generated, metre-scale cities. The same
// module runs in the studio, the viewpoint CLI and the offline traversal audit.
// Source rings are Z-up in kit space. The player is Y-up, facing -Z for north.
const step = .231, drop = .39, height = 1.74, playerRadius = .185
const bucket = v => Math.floor(v / 4)
const key = (u, v) => u * 65536 + v
const EPS = .00001
// A deck and its risers can meet at a narrow expansion joint. Use a fixed
// distance in metres, independent of the size of the underlying triangles.
const seam = .005

function bin(map, value, x0, x1, z0, z1) {
  for (let u = bucket(x0); u <= bucket(x1); ++u) {
    for (let v = bucket(z0); v <= bucket(z1); ++v) {
      const id = key(u, v)
      if (!map.has(id)) map.set(id, [])
      map.get(id).push(value)
    }
  }
}

// A quad is split along the same diagonal as the renderer. This matters on
// the doubly curved parts of the cape road and at the ramp-to-stair joins.
function sample(q, x, z) {
  if (x < q.x0 || x > q.x1 || z < q.z0 || z > q.z1) return null
  const v = q.ring
  const dx = x - v[0], dz = z - v[1]
  for (let i = 3; i + 5 < v.length; i += 3) {
    const ax = v[i] - v[0], az = v[i + 1] - v[1]
    const bx = v[i + 3] - v[0], bz = v[i + 4] - v[1]
    const det = ax * bz - az * bx
    if (Math.abs(det) < 1e-9) continue
    const a = (dx * bz - dz * bx) / det, b = (ax * dz - az * dx) / det
    if (a >= -EPS && b >= -EPS && a + b <= 1 + EPS) {
      return v[2] + a * (v[i + 2] - v[2]) + b * (v[i + 5] - v[2])
    }
  }
  return null
}

function edgeSupport(q, x, z) {
  if (x < q.x0 || x > q.x1 || z < q.z0 || z > q.z1) return null
  const v = q.ring
  for (let i = 0, j = v.length - 3; i < v.length; j = i, i += 3) {
    const dx = v[i] - v[j], dz = v[i+1] - v[j+1], u = x - v[j], w = z - v[j+1]
    const t = Math.min(1, Math.max(0, (u*dx + w*dz) / (dx*dx + dz*dz || 1)))
    if ((u-t*dx)**2 + (w-t*dz)**2 <= seam**2) return v[j+2] + t*(v[i+2] - v[j+2])
  }
  return null
}

function meets(q, x, z, radius) {
  if (x < q.x0 || x > q.x1 || z < q.z0 || z > q.z1) return false
  const v = q.ring
  let side = 0
  for (let i = 0, j = v.length - 3; i < v.length; j = i, i += 3) {
    const ax = v[j], az = v[j + 1], dx = v[i] - ax, dz = v[i + 1] - az
    const u = x - ax, w = z - az
    const t = Math.min(1, Math.max(0, (u * dx + w * dz) / (dx * dx + dz * dz || 1)))
    if ((u - t * dx) ** 2 + (w - t * dz) ** 2 < radius ** 2) return true
    const cross = dx * w - dz * u
    side |= cross < 0 ? 1 : cross > 0 ? 2 : 0
  }
  return side !== 3
}

export function entrance(house, x, y, level = 0) {
  const [ox, oy, oz] = house.origin
  const c = Math.cos(house.yaw), s = Math.sin(house.yaw)
  const dx = x * house.dims[0] / 8.64, dy = y * house.dims[1] / 9.36
  return [ox + dx * c - dy * s, oz + .12 + 3.04 * level, -oy - dx * s - dy * c]
}

// Build once on the host for VR, or directly in the studio. Keep polygon
// insertion order, double precision and the shared walker's clearance.
export function collisionBins(world, navigation, radius = playerRadius) {
  if (!Number.isFinite(radius) || radius < playerRadius) throw Error('Invalid clearance radius')
  const bins = new Map()
  for (const [id, tx, ty, tz, a, sx, sy, sz, layer, zone] of world.instances) {
    const shapes = navigation[id]
    if (!shapes || layer === 'medium' || layer === 'treeFar') continue
    const c = Math.cos(a), s = Math.sin(a)
    for (const shape of shapes) {
      const floor = !!shape[0]
      const ring = []
      let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity, top = -Infinity
      for (let j = 2; j < shape.length; j += 3) {
        const u = shape[j] * sx, v = shape[j + 1] * sy
        const x = tx + u * c - v * s, z = -ty - u * s - v * c, y = tz + shape[j + 2] * sz
        ring.push(x, z, y)
        x0 = Math.min(x, x0)
        z0 = Math.min(z, z0)
        x1 = Math.max(x, x1)
        z1 = Math.max(z, z1)
        top = Math.max(top, y)
      }
      const r = floor ? seam : radius
      const q = { id, zone, floor, ring, base: tz + shape[1] * sz, top,
        x0: x0 - r, x1: x1 + r, z0: z0 - r, z1: z1 + r }
      bin(bins, q, q.x0, q.x1, q.z0, q.z1)
    }
  }
  return bins
}

export function cityWalk(world, navigation, radius = playerRadius) {
  // The optional clearance envelope is only for wider loads and audit walks.
  return walkWithBins(world, collisionBins(world, navigation, radius), radius)
}

export function walkWithBins(world, bins, radius = playerRadius) {
  if (!Number.isFinite(radius) || radius < playerRadius) throw Error('Invalid clearance radius')
  const addresses = new Map()
  const empty = []
  const around = (map, x, z) => map.get(key(bucket(x), bucket(z))) ?? empty
  for (const h of world.houses) {
    const r = Math.hypot(...h.dims) * .5 + .7
    const [x, y] = h.origin
    bin(addresses, h, x - r, x + r, -y - r, -y + r)
  }

  function obstruction(x, y, z) {
    for (const q of around(bins, x, z)) {
      if (q.base >= y + height || q.top <= y + .023) continue
      if (!q.floor) {
        if (meets(q, x, z, radius)) return q
      } else if (q.top > y + step && (sample(q, x, z) ?? -Infinity) > y + step) return q
    }
    return null
  }

  function ground(x, z, hint) {
    let y = -Infinity
    for (const q of around(bins, x, z)) {
      if (!q.floor || q.top <= y || q.top < hint - drop || q.base > hint + step) continue
      const h = sample(q, x, z)
      if (h != null && h <= hint + step && h > y) y = h
    }
    if (y < hint - drop) {
      for (const q of around(bins, x, z)) {
        if (!q.floor || q.top < hint - drop || q.base > hint + step) continue
        const h = edgeSupport(q, x, z)
        if (h != null && h <= hint + step && h > y) y = h
      }
    }
    if (y < hint - drop || !isFinite(y) || obstruction(x, y, z)) return null
    return y
  }

  function move(feet, dx, dz) {
    // Substep even when the browser drops a frame or a CLI test walks a metre.
    const count = Math.max(1, Math.ceil(Math.hypot(dx, dz) / .078))
    dx /= count
    dz /= count
    let [x, y, z] = feet
    for (let i = 0; i < count; ++i) {
      let h = ground(x + dx, z + dz, y)
      if (h != null) { x += dx; z += dz; y = h; continue }
      if (dx && (h = ground(x + dx, z, y)) != null) { x += dx; y = h; continue }
      if (dz && (h = ground(x, z + dz, y)) != null) { z += dz; y = h; continue }
      break
    }
    return [x, y, z]
  }

  function address(x, z) {
    for (const h of around(addresses, x, z)) {
      const dx = x - h.origin[0], dy = -z - h.origin[1]
      const c = Math.cos(h.yaw), s = Math.sin(h.yaw)
      if (Math.abs(dx * c + dy * s) <= h.dims[0] / 2 + .12 &&
          Math.abs(dy * c - dx * s) <= h.dims[1] / 2 + .62) return h
    }
  }

  function locate([x, y, z]) {
    const h = address(x, z)
    if (h) {
      const floor = Math.max(1, Math.min(h.levels, 1 + Math.floor((y - h.origin[2] + .06) / 3.04)))
      return h.district + ' · ' + h.name + ' ' + floor + 'F'
    }
    let d = 25 ** 2, name = ''
    for (const p of world.precincts) {
      const v = (x - p.center[0]) ** 2 + (z + p.center[1]) ** 2
      if (v < d && (!p.radius || v < p.radius**2)) { name = p.name; d = v }
    }
    if (name) return name
    if (world.seseragi) {
      const [east,north,level] = world.seseragi.reach
      if (Math.abs(x-east)<10.7 && Math.abs(z+north)<4.92 && y>level && y<level+1.56)
        return '蛍の河原 · 飛び石'
    }
    if (world.rides?.some(r => r.id === 'okinose')) {
      if (z > 510) {
        if (x > 60 && x < 112 && z < 569) return z < 539 ? '沖の島 · 連絡船' : '沖の島 · 海の分校'
        if (Math.hypot(x-33,z-596) < 13.81) return y > 32.4 ? '沖の島灯台 · 展望回廊' : '沖の島灯台'
        if (Math.hypot(x+34,z-548) < 9.3) return '沖の島 · 帰りの鐘'
        if (z > 622) return '沖の島 · 花見台'
        return x > 82 ? '沖の島 · 東浜' : '沖の島 · 松林遊歩道'
      }
      if (z > 118) return '沖の島航路'
      if (x > -36 && x < 27 && z > 40) return '風待港 · 連絡船'
    }
    if (x < -438) return '西岬 · 風鈴坂'
    if (z > 38) return '汐浜 · 海岸通り'
    if (z < -404) return '風守山'
    let nearest
    for (const h of world.houses) {
      const v = (x - h.door[0]) ** 2 + (z + h.door[1]) ** 2
      if (v < d) { nearest = h; d = v }
    }
    return nearest ? nearest.district + ' · ' + nearest.name + '前' : '風待町'
  }

  function landings(x, z, maxY = Infinity, describe = true) {
    const choices = []
    for (const q of around(bins, x, z)) {
      if (!q.floor) continue
      const h = sample(q, x, z)
      if (h == null || h > maxY || obstruction(x, h, z)) continue
      const feet = [x, h, z]
      choices.push({ feet, label: describe ? locate(feet) : undefined })
    }
    choices.sort((a, b) => b.feet[1] - a.feet[1])
    return choices.filter((c, i) => i === 0 || choices[i - 1].feet[1] - c.feet[1] > .229)
  }

  return { views: world.views, ground, move, locate, landings, address, obstruction }
}
