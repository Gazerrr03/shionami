// The two cars share one clock. Only this line advances during a fast
// ride. Buses, walkers and the tide continue on their usual timetables.
import { eye } from './walk.mjs'
import { sample, swell } from './city-motion.mjs'
import { scenePoint } from './city-routes.mjs'

export function ropeway(world) {
  const line = world.rides?.find(r => r.id === 'kumoji')
  if (!line) return
  const { cars, stops, duration, dwell } = line
  const half = duration + dwell
  const path = world.routes[cars[0].id]
  let t = 0, target, flight, station

  function near(point) {
    const distance = p => (p[0] - point[0]) ** 2 + (p[1] + point[2]) ** 2
    return distance(stops[0].exit) > distance(stops[1].exit) ? 1 : 0
  }

  function cabin() {
    const [x, y, z, a] = sample(flight, t)
    // Near the large side pane, westward over the terracotta rooftops.
    const c = Math.cos(a), s = Math.sin(a)
    const feet = [x - .46 * c - 1.49 * s, z + .071, -y + .46 * s - 1.49 * c]
    return { feet, cabin: true, height: z, seconds: Math.max(0, target - t), stop: stops[station] }
  }

  function board(point) {
    const from = near(point)
    station = 1 - from
    const second = t % (2 * half) >= half
    // Place both cars in their correct bays and retain a short departure pause.
    const car = cars.find(car => car.fromIndex === (second ? 1 - from : from))
    flight = world.routes[car.id]
    t = (second ? half : 0) + dwell - 1.41
    target = (second ? 2 : 1) * half
    const angle = sample(flight, t)[3]
    return { position: cabin().feet, yaw: angle + Math.PI + .128, pitch: -.207 }
  }

  function land() {
    if (!flight) return
    t = target
    flight = null
    const stop = stops[station]
    return { position: scenePoint(stop.exit), target: scenePoint(stop.look) }
  }

  function tick(dt, fast) {
    if (!flight) {
      t = (t + dt) % path.at(-1)[0]
      return
    }
    t = Math.min(target, t + dt * (fast ? 6 : 1))
    return cabin()
  }
  return { board, land, tick, near, line,
    get active() { return !!flight },
    get time() { return t },
  }
}


// Shiosai is a single reversible car. Derive station calls from the actual
// dwell keys used by the movement player. Short reversals occur beyond the
// four platforms and are not boarding stops.
export function railway(world) {
  const driver = world.actors.find(a => a.kind === 'rail' && a.id === 'shiosai-106')
  if (!driver) return
  const path = world.routes[driver.path]
  const period = path.at(-1)[0], calls = []
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], b = path[i]
    if (b[0] - a[0] > 7 && Math.abs(b[5] - a[5]) < .001) {
      calls.push({ arrive: a[0], leave: b[0], point: a.slice(1, 4), angle: a[4] })
    }
  }
  const names = ['朝市前', '風待町', '東浜', '白砂']
  if (calls.length !== 2 * names.length) return
  const stops = names.map((name, i) => {
    const a = calls[i], b = calls.at(-1 - i)
    if (Math.hypot(...a.point.map((v, j) => v - b.point[j])) > .05) throw Error('电车站位不一致')
    const [x, y, z] = a.point
    const c = Math.cos(a.angle), s = Math.sin(a.angle)
    // Stand behind the tactile strip, facing the two-sided station board.
    const point = (u, v, h) => [x + u*c - v*s, z + h, -y - u*s - v*c]
    const exit = point(2.58, -2.37, .078), look = point(0, -4.034, 1.924)
    // From the seat to the head of the platform then over the striped crossing.
    const way = [exit, point(7.5, -2.37, .078), point(12.18, -2.833, -.081), point(12.18, 3.97, -.081)]
    return { name, id: 'shiosai-platform-' + (i + 1), exit, look, way, east: a, west: b }
  })
  let t = driver.offset, goal = null, end = 0, before = 0, side = 1

  function near(point) {
    const d = p => (p.exit[0] - point[0]) ** 2 + (p.exit[2] - point[2]) ** 2
    return stops.reduce((best, stop, i) => d(stop) < d(stops[best]) ? i : best, 0)
  }
  function cabin() {
    const [x, y, z, a, , bend] = sample(path, t)
    // Keep a seated eye just above the sill, opposite a clear window. Match
    // the carriage's chord correction so the seat stays put through curves.
    const c = Math.cos(a), s = Math.sin(a)
    const u = side * .053, v = .611 + .5 * bend * 4.125 ** 2
    const feet = [x + u*c - v*s, z + .674, -y - u*s - v*c]
    const turn = Math.atan2(Math.sin(a - before), Math.cos(a - before))
    before = a
    return { feet, turn, cabin: true, stop: goal, seconds: Math.max(0, end - t) }
  }
  function board(from, to) {
    if (from === to || !stops[from] || !stops[to]) throw Error('请选择两个不同的车站')
    const direction = from < to ? 'east' : 'west'
    side = from < to ? 1 : -1
    goal = stops[to]
    t = stops[from][direction].leave - 1.26
    end = goal[direction].arrive
    const seat = cabin()
    return { position: seat.feet, yaw: before - Math.PI / 2 + side * .172, pitch: -.065 }
  }
  function tick(dt, fast = false) {
    if (!goal) { t = (t + dt) % period; return }
    t = Math.min(end, t + dt * (fast ? 4 : 1))
    return cabin()
  }
  function land() {
    if (!goal) return
    t = end
    const { exit, look } = goal
    goal = null
    return { position: exit, target: look }
  }
  return { stops, board, land, near, tick,
    get active() { return !!goal },
    get time() { return t - driver.offset },
  }
}


// The four platform landings are also available as walking destinations.
// Add leaves to the survey graph so a newly reachable platform never creates
// an artificial through street. Leave the saved network unchanged.
export function withPlatforms(world, streets) {
  const train = railway(world)
  if (!train || train.stops.every(p => streets.sites[p.id])) return streets
  const nodes = streets.nodes.slice(), sites = { ...streets.sites }, links = streets.links.slice()
  for (const stop of train.stops) {
    if (sites[stop.id]) continue
    const way = stop.way.map(([x, y, z]) => [x, -z, y])
    const foot = way.at(-1)
    let near, d = Infinity
    for (let i = 0; i < streets.nodes.length; i++) {
      const p = streets.nodes[i]
      const score = (p[0] - foot[0]) ** 2 + (p[1] - foot[1]) ** 2 + 16 * (p[2] - foot[2]) ** 2
      if (score < d) { d = score; near = i }
    }
    if (d > 100) throw Error('站台离街道太远 ' + stop.name)
    sites[stop.id] = [nodes.length, 'platform', stop.name + ' · 电车站台']
    for (const [i, p] of way.entries()) {
      const q = way[i + 1] ?? nodes[near]
      const metres = Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2])
      const t = metres / 1.19 + (i === 2 ? 5.5 : 0)
      links.push([nodes.length, i + 1 < way.length ? nodes.length + 1 : near, metres, t])
      nodes.push(p)
    }
  }
  return { ...streets, nodes, sites, links }
}


// At the breakwater the visitor can look back over the wake without losing
// the sailing. Deck points are rig coordinates, including the actual heave,
// roll and pitch of the ferry. No camera bob is added by the walk controller.
export function ferry(world) {
  const line = world.rides?.find(r => r.id === 'okinose')
  if (!line) return
  const path = world.routes[world.actors.find(a => a.id === line.driver).path]
  const { stops, calls } = line
  const period = path.at(-1)[0]
  let t = 0, trip = null, aft, turn
  const deck = [[12.564, -1.776, 2.463], [-11.481, -1.52, 5.426]]
  const route = (sequence, hike = false) => sequence.map((e, i) => {
    const path = e.path.map(scenePoint)
    const [x,y,z] = path.at(-1)
    const [a,b,c] = scenePoint(e.look)
    return { id: (hike ? 'bluff-' : 'oki-') + i, kind: 'island', stage: i, path, label: e.name, action: e.action, hike,
      look: { yaw: Math.atan2(z-c,a-x), pitch: Math.atan2(b-y-eye,Math.hypot(a-x,c-z)), grade: hike } }
  })
  const legs = route(line.excursion), hike = route(line.hike ?? [], true)
  // A player who picked a viewpoint or stepped off the guide can continue
  // at a nearby stop. Being directly below the balcony is not close enough.
  function resume(point) {
    const distance = p => Math.hypot(...p.map((v,i) => v-point[i]))
    let best = 2.3, stage = 0
    for (const leg of hike) {
      const d = distance(leg.path[0])
      if (d < best) { best = d; stage = leg.stage }
    }
    return stage
  }

  function near(point) {
    const d = p => (p[0] - point[0]) ** 2 + (p[1] + point[2]) ** 2
    return +(d(stops[1].exit) < d(stops[0].exit))
  }
  function cabin() {
    const [x, y, z, a, , speed] = sample(path, t)
    const [h, rx, ry] = swell(t,speed)
    const [u, v, w] = deck[+aft]
    const up = v*Math.sin(rx) + w*Math.cos(rx)
    const dx = u*Math.cos(ry) + up*Math.sin(ry)
    const dy = v*Math.cos(rx) - w*Math.sin(rx)
    const dz = up*Math.cos(ry) - u*Math.sin(ry)
    const c = Math.cos(a), s = Math.sin(a)
    const feet = [x+dx*c-dy*s, z+h+dz, -y-dx*s-dy*c]
    const change = Math.atan2(Math.sin(a-turn),Math.cos(a-turn))
    turn = a
    return { feet, cabin: true, stop: stops[1-trip], seconds: Math.max(0,calls[trip].end-t), turn: change }
  }
  function changeDeck() {
    if (trip == null) return
    aft = !aft
    const { feet } = cabin()
    return { position: feet, yaw: turn + (aft ? Math.PI-.176 : .163), pitch: aft ? -.194 : -.104 }
  }
  function board(point) {
    trip = near(point)
    t = calls[trip].leave - 1.61
    turn = sample(path,t)[3]
    aft = true
    return changeDeck()
  }
  function tick(dt, fast = false) {
    if (trip == null) { t = (t+dt)%period; return }
    t = Math.min(calls[trip].end,t+dt*(fast ? 8 : 1))
    return cabin()
  }
  function land() {
    if (trip == null) return
    t = calls[trip].end
    const { exit, look } = stops[1-trip]
    trip = null
    return { position: scenePoint(exit), target: scenePoint(look) }
  }
  return { line, legs, hike, resume, near, tick, board, land, changeDeck,
    get active() { return trip != null },
    get time() { return t },
    get deck() { return aft ? '后甲板' : '船头' },
  }
}
