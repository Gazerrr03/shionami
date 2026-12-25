// Y up, local metres. Supports BOTH built architectural solids (stairs, floors, stacked bridges)
// AND continuous natural heightfield terrain (compiled via terrain.mjs).
import { compileTerrain } from './terrain.mjs'

export const eye = 1.61
const radius = 0.21, height = 1.77, rise = 0.205
const maxWalkableSlopePct = 88
const distance = (x, a, b) => Math.max(0, a - x, x - b)

// Two doors can face each other across a narrow street. Resolve the nearest
// threshold in the direction the visitor is actually looking.
export function doorInView(homes, [x, y, z], yaw) {
  const east = Math.cos(yaw), south = -Math.sin(yaw)
  let best, score = Infinity
  for (const home of homes ?? []) for (const [a, h, b] of home.doors ?? []) {
    if (Math.abs(h - y) > .4) continue
    const dx = a - x, dz = b - z, ahead = dx * east + dz * south
    if (ahead < 0 || Math.hypot(dx, dz) > 2.8) continue
    const off = Math.abs(dx * south - dz * east)
    const rank = ahead + 2 * off
    if (off < 1.35 && rank < score) { best = home; score = rank }
  }
  return best
}

// Use the same polygon for curved floors, seats and tables as in the renderer.
function polygonDistance(ring, x, z) {
  let inside = false, nearest = Infinity
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [a, , b] = ring[i], [c, , d] = ring[j]
    if ((b > z) !== (d > z) && x < (c - a) * (z - b) / (d - b) + a) inside = !inside
    const denom = (c - a) ** 2 + (d - b) ** 2
    const t = denom > 0 ? Math.max(0, Math.min(1, ((x - a) * (c - a) + (z - b) * (d - b)) / denom)) : 0
    nearest = Math.min(nearest, Math.hypot(x - a - t * (c - a), z - b - t * (d - b)))
  }
  return inside ? 0 : nearest
}

export function lane(data, { closed = false } = {}) {
  const hasHeightfield = Array.isArray(data.landforms) || Array.isArray(data.sizeM)
  const terrain = hasHeightfield ? compileTerrain(data) : null
  const surfaceMap = data.surfaces ?? {}
  const parts = (data.solids ?? []).map(({ name, points, floor, polygon }) => {
    const [x, y, z] = [0, 1, 2].map(i => points.map(v => v[i]))
    return {
      name,
      floor: floor ?? surfaceMap[name],
      ring: polygon ? points.slice(0, points.length / 2) : null,
      x0: Math.min(...x), x1: Math.max(...x), z0: Math.min(...z), z1: Math.max(...z),
      bottom: Math.min(...y), top: Math.max(...y),
    }
  })
  const privateRooms = new Set((data.homes ?? []).map(b => b.label))
  const cells = new Map(), cell = n => Math.floor(n / 2.5)
  for (const p of parts.sort((a, b) => b.top - a.top)) {
    for (let x = cell(p.x0 - radius); x <= cell(p.x1 + radius); x++) {
      for (let z = cell(p.z0 - radius); z <= cell(p.z1 + radius); z++) {
        const key = x * 10000 + z
        if (!cells.has(key)) cells.set(key, [])
        cells.get(key).push(p)
      }
    }
  }
  const near = (x, z) => cells.get(cell(x) * 10000 + cell(z)) ?? []
  const on = (p, x, z) => x >= p.x0 && x <= p.x1 && z >= p.z0 && z <= p.z1 && (!p.ring || polygonDistance(p.ring, x, z) < .00001)
  const supports = (p, x, z, y) => p.floor && Math.abs(p.top - y) <= rise && on(p, x, z) && !(closed && privateRooms.has(p.floor))

  function clearOverhead(items, x, z, floorTop) {
    for (const p of items) {
      if (p.bottom >= floorTop + height || p.top <= floorTop + (p.floor ? rise : .001)) continue
      if (distance(x, p.x0, p.x1) ** 2 + distance(z, p.z0, p.z1) ** 2 < radius ** 2 &&
          (!p.ring || polygonDistance(p.ring, x, z) < radius)) return false
    }
    return true
  }

  function terrainSupport(x, z, y) {
    if (!terrain || !terrain.inBounds(x, z)) return null
    const h = terrain.heightAt(x, z)
    if (h == null || h < terrain.seaLevel - 0.05) return null
    if (terrain.slopePctAt(x, z) > maxWalkableSlopePct) return null
    // Allow smoothly walking up/down continuous terrain slopes (~0.45m vertical delta per step check).
    if (y != null && Math.abs(h - y) > 0.55) return null
    return h
  }

  function ground(x, z, y) {
    const items = near(x, z)
    const floor = items.find(p => supports(p, x, z, y))
    if (floor) {
      let edgeOk = true
      for (const [u, v] of [[x - radius, z], [x + radius, z], [x, z - radius], [x, z + radius]]) {
        if (!supports(floor, u, v, floor.top) && !items.some(p => supports(p, u, v, floor.top)) && terrainSupport(u, v, floor.top) === null) {
          edgeOk = false
          break
        }
      }
      if (edgeOk && clearOverhead(items, x, z, floor.top)) return floor.top
    }
    const th = terrainSupport(x, z, y)
    if (th !== null && clearOverhead(items, x, z, th)) return th
    return null
  }

  function move([x, y, z], dx, dz) {
    const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.045))
    const step = (a, b) => {
      const level = ground(a, b, y)
      if (level === null) return false
      x = a; z = b; y = level
      return true
    }
    for (let i = 0; i < steps; i++) {
      if (!step(x + dx / steps, z + dz / steps)) {
        step(x + dx / steps, z)
        step(x, z + dz / steps)
      }
    }
    return [x, y, z]
  }

  function locate([x, y, z]) {
    const solidFloor = near(x, z).find(p => p.floor && Math.abs(p.top - y) < .01 && on(p, x, z))?.floor
    if (solidFloor) return solidFloor
    if (terrain) return terrain.zoneName(x, z)
    return '室外'
  }

  function landings(x, z, ceiling = Infinity) {
    const options = []
    for (const p of near(x, z)) {
      if (!p.floor || p.top > ceiling || !on(p, x, z) || ground(x, z, p.top) !== p.top) continue
      if (options.some(o => Math.abs(o.feet[1] - p.top) < 0.02)) continue
      const feet = [x, p.top, z]
      options.push({ feet, label: locate(feet) })
    }
    if (terrain) {
      const th = terrainSupport(x, z, null)
      if (th !== null && th <= ceiling && clearOverhead(near(x, z), x, z, th) &&
          !options.some(o => Math.abs(o.feet[1] - th) < 0.15)) {
        const feet = [x, th, z]
        options.push({ feet, label: terrain.zoneName(x, z), slopePct: terrain.slopePctAt(x, z) })
      }
    }
    return options.sort((a, b) => b.feet[1] - a.feet[1])
  }

  return { ground, move, locate, landings, terrain }
}

const coords = at => at.map(n => +n.toFixed(3)).join(', ')

export function checkRoute(data, { closed = false, reverse = false } = {}) {
  const { ground, move, locate } = lane(data, { closed })
  for (const { label, position: [x, y, z] } of data.views ?? []) {
    if (ground(x, z, y) === null) throw Error('起点不可用 · ' + label)
  }
  let at = data.views[0].position, length = 0, ascent = 0, descent = 0
  const visits = [], entered = new Set(), thresholds = new Set()
  const route = closed ? data.publicRoute : data.route
  for (const [index, [x, z]] of (reverse ? [...route].reverse().concat([[at[0], at[2]]]) : route).entries()) {
    const next = move(at, x - at[0], z - at[2])
    if (Math.hypot(next[0] - x, next[2] - z) > .001) {
      throw Error('第 ' + (index + 1) + ' 段从 ' + coords(at) + ' 去 ' + coords([x, z]) + ' 时路线被挡在 ' + coords(next))
    }
    length += Math.hypot(x - at[0], z - at[2])
    ascent += Math.max(0, next[1] - at[1])
    descent += Math.max(0, at[1] - next[1])
    const name = locate(next)
    for (const b of data.homes ?? []) {
      if (Math.hypot(x - b.approach[0], z - b.approach[1]) < .001 && Math.abs(next[1] - b.y) < .01) thresholds.add(b.id)
      if (name === b.label && Math.hypot(x - b.stop[0], z - b.stop[1]) < .001) entered.add(b.id)
    }
    if (name !== visits.at(-1)?.name) visits.push({ name, level: next[1] })
    at = next
  }
  const missed = (data.homes ?? []).filter(b => !thresholds.has(b.id) || (!closed && !entered.has(b.id)))
  if (missed.length) throw Error('漏访 · ' + missed.map(b => b.label).join('、'))
  const start = data.views[0].position
  if (Math.hypot(...start.map((n, i) => n - at[i])) > .05) throw Error('未回到起点')
  return {
    metres: +length.toFixed(2), climb: +ascent.toFixed(2), descent: +descent.toFixed(2),
    thresholds: thresholds.size, entered: entered.size, visits,
  }
}

export function audit(data) {
  const result = {}
  for (const closed of [false, true]) {
    const f = checkRoute(data, { closed }), r = checkRoute(data, { closed, reverse: true })
    if (f.metres !== r.metres || f.entered !== r.entered) throw Error('往返校核不一致')
    result[closed ? 'public' : 'tour'] = { metres: f.metres, approaches: f.thresholds, entered: f.entered, climb: f.climb }
  }
  return result
}
