// Local connections from the player's own feet to the pedestrian network.
// Use the player's collision capsule throughout. Searching the last metres is
// useful inside shops and courts where the closest road can be behind a wall.
import { room, arrivalView } from './city-visits.mjs'
import { entrance } from './city-walk.mjs'
import { scenePoint } from './city-routes.mjs'
import { eye } from './walk.mjs'

const gap = (a, b) => Math.hypot(a[0]-b[0], a[1]-b[1], a[2]-b[2])
const headings = [[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]]

function straight(walk, a, b) {
  const dx = b[0] - a[0], dz = b[2] - a[2]
  const n = Math.max(1, Math.ceil(Math.hypot(dx, dz) / .033))
  let y = a[1]
  for (let k = 1; k <= n; ++k) {
    y = walk.ground(a[0]+k*dx/n, a[2]+k*dz/n, y)
    if (y == null) return false
  }
  return Math.abs(y-b[1]) < .231
}

export function segment(walk, origin, target, cell, budget) {
  if (straight(walk, origin, target)) return [origin, target]
  const best = new Map(), heap = []
  function push(node) {
    let i = heap.length
    while (i) {
      const j = (i-1) >> 1
      if (heap[j].score <= node.score) break
      heap[i] = heap[j]
      i = j
    }
    heap[i] = node
  }
  function pop() {
    const node = heap[0], last = heap.pop()
    if (!heap.length) return node
    let i = 0
    while (2*i+1 < heap.length) {
      let j = 2*i+1
      if (j+1 < heap.length && heap[j+1].score < heap[j].score) j++
      if (last.score <= heap[j].score) break
      heap[i] = heap[j]
      i = j
    }
    heap[i] = last
    return node
  }
  function path(q) {
    const points = [target]
    for (; q; q = q.prev) points.push(q.p)
    points.reverse()
    const clean = [points[0]]
    // Remove lattice corners only if the whole replacement chord is walkable.
    for (let i = 0; i < points.length-1;) {
      let j = points.length-1
      while (j > i && !straight(walk, points[i], points[j])) j--
      if (j === i) return
      clean.push(points[j])
      i = j
    }
    return clean
  }
  function add(x, z, p, length, prev) {
    const key = (x*4096 + z)*2048 + Math.round(p[1]*6)
    if ((best.get(key) ?? Infinity) <= length) return
    const score = length + 1.17*gap(p, target)
    best.set(key, length)
    push({ key, x, z, p, length, prev, score })
  }
  add(0,0,origin,0)
  while (heap.length && budget-- > 0) {
    const q = pop()
    if (q.length !== best.get(q.key)) continue
    if (gap(q.p, target) < 1.8 && straight(walk, q.p, target)) return path(q)
    for (const [dx,dz] of headings) {
      const x = q.x+dx, z = q.z+dz
      const px = origin[0]+cell*x, pz = origin[2]+cell*z
      const v = walk.move(q.p, px-q.p[0], pz-q.p[2])
      if (Math.abs(v[0]-px) > .001 || Math.abs(v[2]-pz) > .001) continue
      add(x,z,v,q.length+gap(q.p,v),q)
    }
  }
}

function link(node, path) {
  let metres = 0, rise = 0
  for (let i = 1; i < path.length; i++) {
    metres += gap(path[i-1],path[i])
    rise += Math.abs(path[i][1]-path[i-1][1])
  }
  return { node, path, metres, seconds: metres/1.19 + rise*2.75 }
}

// Use the same landing positions that the full traversal audit proves in both
// directions. This also works if the user opens the guide mid-flight of stairs.
function indoors(walk, feet, house, door) {
  const [sx, sy] = house.flight ?? [1,1]
  const p = (x,y,level) => entrance(house, x*sx, y*sy, level)
  let level = Math.max(0, Math.min(house.levels-1, (feet[1]-house.origin[2]-.12)/3.04))
  const a = [feet], add = target => {
    const next = segment(walk, a.at(-1), target, .161, 3100)
    if (!next) return false
    a.push(...next.slice(1))
    return true
  }
  if (Math.abs(level-Math.round(level)) > .069) {
    level = Math.floor(level)
    if (!add(p(3.35, -3.39, level)) || !add(p(0, -3.39, level))) return
  } else level = Math.round(level)
  for (; level; level--) {
    if (!add(p(0, 3.018, level)) || !add(p(3.35, 3.018, level)) ||
        !add(p(3.35, -3.39, level-1)) || !add(p(0, -3.39, level-1))) return
  }
  if (add(door)) return a
}

export function streetEntry(walk, streets, feet) {
  if (!feet) return
  const floor = walk.ground(feet[0], feet[2], feet[1])
  if (floor == null) return
  const pos = [feet[0], floor, feet[2]]
  const house = walk.address(pos[0],pos[2])
  if (house && streets.sites[house.id]) {
    const node = streets.sites[house.id][0]
    const path = indoors(walk, pos, house, scenePoint(streets.nodes[node]))
    if (path) return link(node, path)
  }
  const nearby = []
  for (const [node, [x,y,z]] of streets.nodes.entries()) {
    const d = (pos[0]-x)**2 + (pos[2]+y)**2 + 7*(pos[1]-z)**2
    if (d <= 55**2) nearby.push({ node, p: [x,z,-y], d })
  }
  nearby.sort((a,b) => a.d-b.d)
  for (const { node,p } of nearby.slice(0,22)) {
    if (straight(walk,pos,p)) return link(node,[pos,p])
  }
  // Keep the search bounded on large public parcels. A failed connection
  // leaves the visitor in place and the address-based route still available.
  const tried = []
  for (const { node,p } of nearby) {
    if (tried.some(q => gap(p,q) < 4)) continue
    const path = segment(walk,pos,p,.337,5100)
    if (path) return link(node,path)
    tried.push(p)
    if (tried.length === 2) break
  }
}

// These cul-de-sacs let a visitor start or finish indoors without creating
// shortcuts between streets or changing the catchment area of a service.
export function publicPaths(world, streets) {
  const nodes = streets.nodes.slice(), links = streets.links.slice()
  const halls = new Map(), visits = new Map(), sites = { ...streets.sites }
  function append(last, p) {
    const metres = gap(p,nodes[last])
    const seconds = metres/1.19 + Math.abs(p[2]-nodes[last][2])*2.75
    links.push([last, nodes.length, metres, seconds])
    return nodes.push(p)-1
  }
  for (const site of world.precincts) {
    const visit = room(site, world.meshes)
    if (!visit) continue
    const [action, title, path] = visit
    const label = site.name + ' · ' + title
    // Keep the undeveloped north edge out of the original service allocator.
    // Each woodland gate and allotment has one approach on its own contour.
    if (!sites[site.id] && (site.kind === 'wood' || site.kind === 'farm')) {
      let start, distance = 12
      for (const [i,p] of streets.nodes.entries()) {
        if (Math.abs(p[2] - site.front[2]) > .15) continue
        const d = gap(site.front,p)
        if (d < distance) { start = i; distance = d }
      }
      if (start != null) sites[site.id] = [append(start, site.front), site.kind, site.kind === 'wood' ? label : site.name]
    }
    if (!sites[site.id]) continue
    visits.set(site.id, { action, title, label, look: arrivalView(site) })
    let last = sites[site.id][0]
    const [x,y,z] = site.center, c = Math.cos(site.yaw), s = Math.sin(site.yaw)
    const steps = [scenePoint(nodes[last])]
    for (const [u,v,h=.12] of path) {
      const p = [x+c*u-s*v, y+s*u+c*v, z+h]
      last = append(last, p)
      steps.push(scenePoint(p))
    }
    halls.set(site.id, steps)
  }
  // Stairways already connect the contours. The view of a shop, a cat
  // or a chime belongs to the optional landing walk, never a shortcut.
  for (const { id, action, title, path, target } of [...world.stairs ?? [], ...world.serviceRooms ?? []]) {
    const label = sites[id][2] + ' · ' + title
    const [x,y,z] = path.at(-1)
    const dx = target[0]-x, dy = target[1]-y, dh = target[2]-z-eye
    const look = { yaw: Math.atan2(dy,dx), pitch: Math.atan2(dh,Math.hypot(dx,dy)), grade: true }
    visits.set(id, { action, title, label, look })
    halls.set(id, path.map(scenePoint))
  }
  return { ...streets, nodes, links, sites, halls, visits }
}

// A component in the local Blender field guide carries the same source ID.
// Choose a real, reachable stretch of pavement facing the original shopfront.
export function parcelView(world, streets, walk, id) {
  if (!id) return
  if (streets.sites[id]?.[1] === 'stair') {
    const stair = world.stairs.find(q => q.id === id)
    const position = scenePoint(stair.path[0])
    const target = scenePoint(stair.path[1])
    target[1] += 1.42
    return { position, target }
  }
  const home = world.houses.find(p => p.id === id)
  const site = home ?? world.precincts.find(p => p.id === id)
  if (!site) return
  const start = scenePoint(home ? home.door : site.front)
  const aim = scenePoint(home ? home.origin : site.center)
  aim[1] = start[1] + (home ? Math.min(3.91, 1.061 + 1.08*home.levels) : 2.88)
  if (site.kind === 'cable') {
    const dock = world.rides[0].stops.find(v => v.name === site.name)
    if (dock) return { position: scenePoint(dock.yard), target: scenePoint(dock.look) }
  }
  if (home) {
    const c = Math.cos(home.yaw), s = Math.sin(home.yaw)
    const options = []
    for (const [x,y,z] of streets.nodes) {
      const u = x-start[0], v = y+start[2]
      const away = u*s-v*c, across = u*c+v*s
      if (away < .7 || away > 11 || Math.abs(across) > 4 || Math.abs(z-start[1]) > 1) continue
      options.push({ p:[x,z,-y], score: Math.abs(away-7.3) + Math.abs(across-1.48)*.83 })
    }
    for (const { p } of options.sort((a,b) => a.score-b.score)) {
      if (straight(walk,start,p)) return { position:p, target:aim }
    }
    aim[1] = start[1] + 1.346
  }
  return { position:start, target:aim }
}
