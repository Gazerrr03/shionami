// Run from the repository root after assemble.py.
// Verify with the actual player dimensions and engine's move, ground, locate.
import { readFileSync, writeFileSync } from 'node:fs'
import { eye } from '../engine/walk.mjs'
import { publicPaths, streetEntry, parcelView } from '../engine/city-path.mjs'
import { buses } from '../engine/city-bus.mjs'
import { neighbours } from '../engine/city-life.mjs'
import { cityMotion, sample } from '../engine/city-motion.mjs'
import { cityWalk, entrance } from '../engine/city-walk.mjs'

const root = process.argv[2] || '.work/kaze/engine'
const load = name => JSON.parse(readFileSync(root + '/' + name + '.json'))
const { withPlatforms, railway } = await import('../engine/city-ride.mjs')
const world = load('world'), streets = publicPaths(world, withPlatforms(world, load('streets')))
const walk = cityWalk(world, load('navigation'))
const issues = []
function check(group, id, from, to, aux) {
  const length = Math.hypot(to[0] - from[0], to[2] - from[2])
  const n = Math.max(1, Math.ceil(length / .016))
  let y = walk.ground(from[0], from[2], from[1])
  for (let j = 0; j <= n; j++) {
    const x = from[0] + (to[0] - from[0]) * j / n
    const z = from[2] + (to[2] - from[2]) * j / n
    const h = y != null ? walk.ground(x, z, y) : null
    if (h == null) {
      const level = y ?? from[1]
      const q = walk.obstruction(x, level, z)
      issues.push({ group, id, from, to, aux, stop: [x, level, z], j, n, obstacle: q?.id, zone: q?.zone,
        landings: walk.landings(x, z).map(l => l.feet[1]) })
      return
    }
    y = h
  }
  if (Math.abs(y - to[1]) > .275) {
    issues.push({ group, id, from, to, aux, stop: [to[0], y, to[2]], j: n, n, obstacle: 'level' })
    return
  }
  const start = [from[0], walk.ground(from[0], from[2], from[1]), from[2]]
  const p = walk.move(start, to[0] - from[0], to[2] - from[2])
  const back = walk.move(p, from[0] - p[0], from[2] - p[2])
  if (Math.hypot(p[0] - to[0], p[2] - to[2]) > .002 ||
      Math.hypot(back[0] - from[0], back[1] - start[1], back[2] - from[2]) > .004) {
    issues.push({ group, id, from, to, aux, stop: p, back, obstacle: 'movement' })
  }
}
const point = ([x, y, z]) => [x, z, -y]
for (const [a, b] of streets.links) check('road', a, point(streets.nodes[a]), point(streets.nodes[b]), b)
for (const h of world.houses) {
  const p = (x, y, level) => entrance(h, x, y, level)
  check('door', h.id, p(0, -4.68), p(0, -3.39), h.use)
  for (let level = 0; level < h.levels; level++) {
    const at = level ? p(0, 3.018, level) : p(0, -3.62)
    check('inside', h.id, at, at, level)
    if (walk.address(at[0], at[2]) !== h || !walk.locate(at).endsWith(' ' + (level + 1) + 'F'))
      issues.push({ group: 'address', id: h.id, level, found: walk.locate(at) })
  }
  for (let j = 0; j < h.levels - 1; ++j) {
    const [side,way] = h.flight ?? [1,1]
    const a = -3.39*way, b = 3.018*way, x = 3.35*side
    if (j) check('corridor', h.id, p(0, b, j), p(0, a, j), h.use)
    check('approach', h.id, p(0, a, j), p(x, a, j), h.use)
    check('stair', h.id, p(x, a, j), p(x, b, j + 1), h.use)
    check('landing', h.id, p(x, b, j + 1), p(0, b, j + 1), h.use)
  }
}
const viewIds = new Set()
for (const v of world.views) {
  if (viewIds.has(v.id)) issues.push({ group: 'duplicate-view', id: v.id })
  viewIds.add(v.id)
  check('view', v.id, v.position, v.position)
}
for (const v of world.neighbours || []) {
  const start = point(v.approach), target = point(v.point)
  const length = Math.hypot(start[0] - target[0], start[2] - target[2])
  const ratio = 1 - 1.71 / length
  const to = start.map((v, i) => i === 1 ? v : v + (target[i] - v) * ratio)
  check('neighbour', v.id, start, to, v.name)
}
// A two-berth route with both steady cruising and accelerated playback.
// Transform the final passenger point back through the real hull transform.
// Check the upper and lower decks independently, including heel on a turn.
if (world.rides?.some(r => r.id === 'okinose')) {
  const { ferry } = await import('../engine/city-ride.mjs')
  const passage = ferry(world)
  const line = passage.line
  const ship = world.actors.find(a => a.id === line.driver)
  const motion = cityMotion({ actors: [ship], routes: world.routes })
  const hull = motion.bind(world.instances.find(r => r[10] === ship.id))
  const wake = motion.bind(world.instances.find(r => r[10] === ship.id+'#wake'))
  let snapshots = 0
  for (const from of [0,1,0,1]) {
    const start = point(line.stops[from].exit)
    const end = point(line.stops[1-from].exit)
    check('pier', from, start, start)
    if (passage.near(start)!==from || passage.near(end)===from) throw Error('Wrong berth')
    passage.board(start)
    let aft = false, next = passage.time+6.14
    for (let i=0; i<20000; ++i) {
      if (passage.time >= next) { passage.changeDeck(); aft = !aft; next += 7.517 }
      const ride = passage.tick(.038, from===1)
      motion.update(i**.5,0,0,null,passage.time)
      const [x,y,z,rx,ry,angle] = hull(i**.5)
      const [a,h,b] = ride.feet
      const xx=(a-x)*Math.cos(angle)-(b+y)*Math.sin(angle)
      const yy=-(b+y)*Math.cos(angle)-(a-x)*Math.sin(angle)
      const u = xx*Math.cos(ry)-(h-z)*Math.sin(ry)
      const zz = xx*Math.sin(ry)+(h-z)*Math.cos(ry)
      const v = yy*Math.cos(rx)+zz*Math.sin(rx)
      const w = zz*Math.cos(rx)-yy*Math.sin(rx)
      const error = aft ? Math.hypot(u+11.481,v+1.52,w-5.426) : Math.hypot(u-12.564,v+1.776,w-2.463)
      const foam = wake(i**.5)
      if (!Number.isFinite(error) || error > .002 || !Number.isFinite(ride.turn) ||
          Math.abs(ride.turn) > .032 || (!ride.seconds && foam[2]>-.168)) throw Error('Ferry aboard '+i+' '+error)
      snapshots++
      if (!ride.seconds) break
    }
    const duration = line.calls[from].end
    if (Math.abs(duration-passage.time)>.0001 || passage.land().position.some((x,i)=>x!==end[i]) || passage.active) throw Error('Ferry arrival')
  }
  let prev = point(line.stops[1].exit)
  for (const leg of passage.legs) {
    if (leg.path[0].some((x,i) => x!==prev[i])) throw Error('No connection to '+leg.label)
    for (const at of leg.path.slice(1)) { check('field-trip',leg.id,prev,at); prev=at }
  }
  if (prev.some((x,i)=>x!==point(line.stops[1].exit)[i])) throw Error('Missed boat home')
  console.log('Okinoshima',snapshots,'deck positions,',passage.legs.length,'island walks')
}

for (const line of world.rides || []) {
  if (line.id !== 'kumoji') continue
  for (const stop of line.stops) check('platform', stop.name, point(stop.exit), point(stop.yard))
  const { ropeway } = await import('../engine/city-ride.mjs')
  const lift = ropeway(world)
  const motion = cityMotion(world)
  let samples = 0
  for (const from of [0, 1, 1, 0]) {
    lift.board(point(line.stops[from].exit))
    const car = line.cars.find(car => car.fromIndex === (lift.time < line.duration + line.dwell ? from : 1 - from))
    let pose
    do {
      pose = lift.tick(.115, from === 1)
      motion.update(0, lift.time)
      const [x,y,z] = motion.actors.get(car.id).pose
      const gap = Math.hypot(pose.feet[0] - x, pose.feet[2] + y)
      if (Math.abs(gap - Math.hypot(.46, 1.49)) > .001 || Math.abs(pose.feet[1] - z - .071) > .001)
        throw new Error('Camera left the cable car at ' + lift.time)
      samples++
    } while (pose.seconds > 0)
    const target = point(line.stops[1 - from].exit)
    const landing = lift.land()
    if (Math.hypot(...landing.position.map((k,i) => k - target[i])) > .012) throw new Error('Wrong station')
  }
  console.log('Ropeway', samples, 'ride samples')
}
// Ride both directions through all intermediate stations. The same clock
// drives the shell, wheelsets, and camera even while the rider holds Shift.
{
  const train = railway(world), motion = cityMotion(world)
  const record = world.instances.find(r => r[10] === 'shiosai-106')
  const body = motion.bind(record)
  let journeys = 0, sampleCount = 0
  for (const [i, source] of train.stops.entries()) {
    const node = streets.sites[source.id][0]
    check('shiosai', source.name, source.exit, point(streets.nodes[node]), i)
    for (const [j, goal] of train.stops.entries()) {
      if (i === j) continue
      const { yaw } = train.board(i, j)
      let look = yaw, pose
      do {
        pose = train.tick(.047, sampleCount % 123 < 23)
        motion.update(31., 17., train.time)
        const [x,y,z,,,angle] = body(0)
        const gap = Math.hypot(pose.feet[0] - x, pose.feet[2] + y)
        look += pose.turn
        const expected = angle - Math.PI/2 + (i < j ? 1 : -1)*.172
        if (Math.abs(gap - Math.hypot(.053, .611)) > .001 || Math.abs(pose.feet[1] - z - .674) > .001 ||
            Math.abs(Math.sin(.5*(look - expected))) > .001) throw Error('Carriage drift at ' + train.time)
        sampleCount++
      } while (pose.seconds > 0 && sampleCount < 80000)
      const to = train.land()
      if (to.position !== goal.exit || pose.seconds > 0 || train.active) throw Error('Wrong railway platform')
      journeys++
    }
  }
  console.log('Shiosai', journeys, 'trips and', sampleCount, 'ride samples')
}


// Verify both directions of every stop pair using the actual vehicle matrix,
// including the tilt of the cape bus. A skipped stop may be a time issue,
// a missing walkable kerb or an ambiguity in the boarding data.
{
  const fleet = buses(world, streets)
  let trips = 0, observations = 0
  const served = new Set()
  for (const line of fleet.lines) {
    const motion = cityMotion({ actors: [line.actor], routes: world.routes })
    const car = world.instances.find(v => v[10] === line.id)
    const bind = motion.bind(car)
    for (const [i, origin] of line.stops.entries()) {
      served.add(origin.id)
      check('bus', origin.id, origin.exit, origin.exit)
      if (fleet.near(origin.exit).line !== line || fleet.near(origin.exit).from !== i)
        throw Error('Ambiguous bus stop ' + origin.name)
      for (const [j, goal] of line.stops.entries()) {
        if (i === j) continue
        trips++
        const seat = fleet.board(line, i, j)
        let yaw = seat.yaw, elapsed = 0, t, calls = new Set()
        const booked = fleet.schedule(line, i, j).seconds
        if (!(booked > 0 && booked < line.period / 2)) throw Error('Invalid timetable ' + line.id)
        do {
          const fast = observations % 97 < 29
          t = fleet.tick(.056, fast)
          elapsed += .056 * (fast ? 5 : 1)
          motion.update(71.3, 32, 0, fleet.clocks)
          const [x,y,z, , pitch, turn] = bind(0)
          yaw += t.turn
          const dx = t.feet[0]-x, dy = -t.feet[2]-y, dz = t.feet[1]+eye-z
          const u = Math.cos(turn)*dx + Math.sin(turn)*dy
          const v = Math.cos(turn)*dy - Math.sin(turn)*dx
          const along = Math.cos(pitch)*u - Math.sin(pitch)*dz
          const above = Math.sin(pitch)*u + Math.cos(pitch)*dz
          const sign = (j > i ? -1 : 1) * (line.slope ? -1 : 1)
          if (Math.abs(above-(line.van ? 1.406 : 1.873)) > .002 ||
              Math.abs(along-(line.van ? .83 : 1.454)) > .002 ||
              Math.abs(v-sign*(line.van ? .368 : .653)) > .002 ||
              Math.abs(Math.sin(.5*(yaw - turn - sign*(line.van ? .28 : 1.255)))) > .002 ||
              Math.abs(Math.max(0, booked-elapsed)-t.seconds) > .003)
            throw Error('Passenger drift ' + line.id + ' ' + elapsed)
          calls.add(t.next.id)
          observations++
        } while (t.seconds > 0 && elapsed < line.period)
        if (fleet.land().position !== goal.exit || fleet.active || calls.size !== Math.abs(j-i))
          throw Error('Bus calls ' + line.name + ' ' + origin.name + ' ' + goal.name)
      }
    }
  }
  const expected = Object.values(streets.sites).filter(v => v[1] === 'bus').length
  if (served.size !== expected) throw Error('Unserved bus stops')
  console.log(fleet.lines.length, 'bus routes,', served.size, 'stops,', trips, 'trips and', observations, 'passenger positions')
}
// Sweep the full animation periods. Testing just the positions in an
// establishing shot misses encounters with trees on the return walk.
const paths = new Set(world.actors.filter(a => a.kind === 'walk').map(a => a.path))
let samples = 0, posts = 0
function testSupport(group, id, x, y, z, tolerance) {
  const h = walk.ground(x, -y, z)
  if (h == null || Math.abs(h - z) > tolerance) {
    const q = walk.obstruction(x, z, -y)
    issues.push({ group, id, x, y, z, height: h, obstacle: q?.id, zone: q?.zone })
  }
}
for (const key of paths) {
  const path = world.routes[key], period = path.at(-1)[0]
  const count = Math.ceil(period * 24)
  for (let i = 0; i < count; i++) {
    const [x, y, z] = sample(path, period * i / count)
    testSupport('walk', key, x, y, z, .081)
  }
  samples += count
}
for (const [id, x, y, z, , , , , layer, address] of world.instances) {
  if (layer !== 'people' || id.endsWith('/seated')) continue
  posts++
  testSupport('standing', address, x, y, z, .166)
}
console.log(paths.size, 'pedestrian loops,', samples, 'samples,', posts, 'standing positions')
// Check the same bindings used by N, including non-walking passengers.
// Advance independent cable and tram clocks to catch accidental time mixing.
{
  const motion = cityMotion(world)
  const residents = neighbours(world, streets, motion)
  const used = new Set(), heads = new Set()
  const times = [0, .0167, .1, 1.4, 5.79, 21, 76, 139.01, 302.4, 713, 776]
  const watchers = residents.people.map(person => {
    if (!person.home || used.has(person.home.id) || residents.address.get(person.home.id) !== person) {
      issues.push({ group: 'assignment', id: person.record[0], tag: person.record[10] })
    }
    used.add(person.home?.id)
    return { person, pose: motion.bind(person.record) }
  })
  for (const record of world.instances) {
    if (record[8] !== 'walkers' && !record[0].startsWith('person/')) continue
    const person = residents.owners.get(record)
    if (!person) issues.push({ group: 'unbound', id: record[0], tag: record[10] })
    else if (record[8] !== 'walkers' || record[10].endsWith('#head')) heads.add(person)
  }
  for (const { person, pose } of watchers) {
    const record = person.record
    if (!heads.has(person)) issues.push({ group: 'head', id: record[0], tag: record[10] })
    const origin = world.views[0]
    motion.update(0)
    const seat = residents.watch(person, origin, 0)
    let turn = seat.yaw
    for (const t of times) {
      motion.update(t, t * .43, t * 1.69)
      const v = residents.follow(t)
      turn += v.turn
      const [x,y,z,,,a] = pose ? pose(t) : [record[1], record[2], record[3], 0, 0, record[4]]
      const distance = Math.hypot(v.feet[0] - x, v.feet[2] + y) / record[7]
      const level = (v.feet[1] + eye - z) / record[7]
      if (![...v.feet,turn].every(Number.isFinite) || Math.abs(Math.sin((turn - a + Math.PI / 2) / 2)) > .001 ||
          Math.abs(distance - .105) > .002 || Math.abs(level - (person.seated ? .738 : 1.516)) > .002 ||
          (!t && v.feet.some((k,i) => Math.abs(k - seat.position[i]) > .001)))
        issues.push({ group: 'eyes', id: record[0], tag: record[10], t, distance, level })
    }
    if (residents.leave() !== origin || residents.follow(0)) throw Error('Failed to restore visitor camera')
  }
  if (world.expressionRigs) {
    const features = new Set()
    for (const record of world.instances) {
      const key = record[0], rig = world.expressionRigs[key]
      if (!rig) continue
      const owner = residents.owners.get(record)
      if (!owner || features.has(owner)) issues.push({group:'unbound-face', key})
      features.add(owner)
      const [lo,hi]=rig.neck
      const n=world.meshes[key][2]
      if (!(0<=lo && lo<hi && hi<=n) || !rig.rest.every(Number.isFinite) ||
          (rig.pin && !(rig.pin[0]>=hi && rig.pin[0]<rig.pin[1] && rig.pin[1]<=n)) ||
          ![0,2].includes(rig.lids.length) ||
          rig.lids.some(([a,b,c])=>!(lo<=a && a<b && b<c && c<=hi)))
        issues.push({group:'eyelid-range',key})
    }
    if (features.size!==heads.size) issues.push({group:'faces',count:features.size,heads:heads.size})
    console.log(features.size, 'gazes,', Object.keys(world.expressionRigs).length, 'expressions')
  }
  console.log(used.size, 'distinct resident addresses,', heads.size, 'models,', times.length * watchers.length, 'eye positions')
}
// Audit the last metres that are not part of the street graph: rooms, stairs,
// balconies and the promenade. Two step cadences exercise the corner cuts.
{
  const { followPath } = await import('../engine/city-routes.mjs')
  const { seating } = await import('../engine/city-cinema.mjs')
  let passages = 0
  function traverse(id, path) {
    for (const [dt, speed] of [[.054,5.31],[.073,2.36]]) {
      const walkStep = followPath(path, walk)
      let pose, n = 0
      do { pose = walkStep(dt,speed) } while (!pose.stopped && n++ < 12000)
      if (!pose.stopped || pose.remaining > .015 ||
          Math.abs(pose.feet[1] - path.at(-1)[1]) > .235) {
        issues.push({ group: 'passage', id, stop: pose.feet, left: pose.remaining })
        return
      }
      passages++
    }
  }
  function reach(id, feet) {
    const entry = streetEntry(walk, streets, feet)
    if (!entry) { issues.push({ group: 'origin', id }); return }
    traverse(id, entry.path)
  }
  for (const h of world.houses) for (let i = 0; i < h.levels; i++)
    reach(h.id + '/' + i, i ? entrance(h, 0, 3.018, i) : entrance(h, 0, -3.62))
  // The summit and field school each have their own arrival network.
  const oki = world.rides?.find(r => r.id==='okinose')
  const excursion = oki && [...oki.excursion,...(oki.hike ?? [])]
  for (const legs of [oki?.excursion, oki?.hike]) if (legs) {
    const origin = point(oki.stops[1].exit)
    let prev = origin, distance = 0
    for (const leg of legs) {
      const route = leg.path.map(point)
      if (prev.some((v,k) => route[0][k]!==v)) throw Error('Disconnected trail at '+leg.name)
      prev = route.at(-1)
      for (let j=1; j<route.length; ++j) {
        const a=route[j-1], b=route[j]
        distance += Math.hypot(...a.map((v,k)=>v-b[k]))
        check('island',leg.name,a,b)
        check('island',leg.name,b,a)
      }
      traverse(leg.name,route)
      traverse(leg.name,route.reverse())
    }
    if (prev.some((v,k)=>origin[k]!==v)) throw Error('Missing path back to ferry')
    console.log(legs.length, 'legs,', distance.toFixed(2), 'metres from berth to berth')
  }
  for (const view of walk.views) {
    if (excursion && view.position[2] > 500) {
      const trail = excursion.flatMap(e => e.path.map(point))
      const d = q => Math.hypot(...q.map((x,k) => x-view.position[k]))
      traverse(view.id,[view.position,trail.sort((a,b)=>d(a)-d(b))[0]])
    } else if (view.position[1] < 90) reach(view.id, view.position)
  }
  for (const [id,path] of streets.halls) {
    traverse(id, path)
    traverse(id, path.slice().reverse())
  }
  for (const {id,level} of world.serviceRooms ?? []) {
    const path = streets.halls.get(id)
    const feet = path.at(-1)
    const h = walk.address(feet[0],feet[2])
    const node = streets.sites[id][0]
    if (h?.id !== id || Math.abs(h?.origin[2]+.12+level*3.04-feet[1]) > .02 ||
        path[0].some((v,j)=>Math.abs(point(streets.nodes[node])[j]-v)>.012))
      issues.push({group:'service-portal', id, ended:h?.id, level, feet})
    const entry = streetEntry(walk,streets,feet)
    if (!entry || entry.node !== node) issues.push({group:'service-return',id,level})
    else traverse(id,entry.path)
  }
  for (const q of [...world.houses, ...world.precincts, ...world.stairs ?? []]) {
    const { position, target } = parcelView(world,streets,walk,q.id)
    check('original',q.id,position,position)
    if (!target.every(Number.isFinite)) throw Error('Invalid parcel target ' + q.id)
  }
  if (world.keepsakes) {
    const { routeIndex } = await import('../engine/city-routes.mjs')
    const { shelfTrip, shelfView } = await import('../engine/city-keepsakes.mjs')
    const from = routeIndex(streets)
    const designs = new Set()
    let kilometres = 0, homes = 0
    for (const h of world.houses) {
      if (h.use !== 'home') continue
      homes++
      const item = world.keepsakes[h.id]
      const view = shelfView(h)
      const trip = item && shelfTrip(h,item,streets,walk,from)
      if (!trip || trip.id !== item.destination || !Number.isFinite(trip.seconds)) {
        issues.push({ group: 'shelf', id: h.id })
        continue
      }
      if (walk.address(view.position[0],view.position[2]) !== h) issues.push({ group: 'wrong-room', id: h.id })
      traverse(h.id + '/memory', trip.path)
      designs.add(item.kind)
      kilometres += trip.metres*.001
    }
    console.log(designs.size, 'keepsakes in', homes, 'homes,', kilometres.toFixed(2), 'km from shelves to memories')
  }
  const chairs = seating(world)
  const hall = chairs.house
  for (const chair of chairs.seats) {
    const visit = chairs.take(chair, world.views[0], 16/9)
    if (!visit.position.every(Number.isFinite) || (chair.cinema && visit.target !== hall.center))
      issues.push({ group: 'seat', id: chair.record[0] })
    if (chairs.leave() !== world.views[0]) throw Error('Missing return for bench')
  }
  if (!chairs.premiere) throw Error('Missing central cinema seat')
  console.log(passages, 'first and last mile traversals,', chairs.seats.length, 'seats')
}
const summary = {}
for (const q of issues) {
  const tag = q.group + ' ' + (q.obstacle?.split('/')[0] ?? 'no floor')
  summary[tag] = (summary[tag] ?? 0) + 1
}
console.log(streets.links.length, 'links,', world.houses.length, 'doors,',
  world.houses.reduce((sum, h) => sum + h.levels - 1, 0), 'flights,', world.views.length, 'views')
console.log(issues.length, 'issues', summary)
if (process.argv[3] && !process.argv[3].startsWith('--')) writeFileSync(process.argv[3], JSON.stringify(issues))
if (issues.length) process.exitCode = 1

if (process.argv.includes('--services')) {
  const { routeIndex, followPath } = await import('../engine/city-routes.mjs')
  const from = routeIndex(streets)
  let trials = 0, arrivals = 0, metres = 0, worst = 0
  const errors = []
  for (const home of streets.homes) {
    const index = from(home.id)
    for (const [service, { limit }] of Object.entries(streets.coverage)) {
      const [to, seconds, distance] = home[service]
      const trip = index.route(to)
      trials++
      metres += trip.metres
      worst = Math.max(worst, trip.seconds / limit)
      if (Math.abs(seconds - trip.seconds) > .051 || Math.abs(distance - trip.metres) > .15 || trip.seconds > limit) {
        errors.push({ home: home.id, to, seconds, distance, t: trip.seconds, d: trip.metres })
        continue
      }
      const step = followPath(trip.path, walk)
      let pose
      do { pose = step(.071) } while (!pose.stopped)
      if (pose.remaining > .02) errors.push({ home: home.id, to, ...pose })
      else arrivals++
    }
  }
  console.log({ trials, arrivals, distanceKm: +(metres / 1000).toFixed(3), worstFractionOfBudget: +worst.toFixed(4) })
  if (errors.length) {
    console.log('Service issues', errors.length, errors.slice(0, 3))
    process.exitCode = 1
  }
}

if (process.argv.includes('--days')) {
  const { routeIndex, followPath } = await import('../engine/city-routes.mjs')
  const { makeDay, destinations } = await import('../engine/city-days.mjs')
  const around = routeIndex(streets)
  const count = Object.values(streets.sites).filter(s => s[1] !== 'home').length
  const roles = new Set()
  let landed = 0, pairs = 0, metres = 0, longest = 0
  const errors = []
  for (const h of streets.homes) {
    const index = around(h.id)
    const choices = destinations(streets, index)
    if (choices.length !== count || choices.some(v => v.section === '其他')) {
      errors.push({ id: h.id, count, found: choices.length, unclassified: choices.find(v => v.section === '其他')?.kind })
    }
    pairs += choices.length
    const d = makeDay(h, streets, around, index)
    roles.add(d.role)
    if (new Set(d.trips.map(t => t.id)).size !== 4 || d.trips.at(-1).id !== h.id) {
      errors.push({ id: h.id, stages: d.trips.map(t => t.id) })
    }
    longest = Math.max(longest, d.total)
    let at = d.trips.at(-1).path.at(-1)
    for (const leg of d.trips) {
      const departure = leg.path[0]
      if (at.some((p, i) => Math.abs(p - departure[i]) > .001)) errors.push({ id: h.id, at, departure })
      metres += leg.metres
      const step = followPath(leg.path, walk)
      let pose, ticks = 0
      do { pose = step(.058, 5.31) } while (++ticks < 20000 && !pose.stopped)
      if (pose.remaining > .02 || !pose.stopped) errors.push({ id: h.id, to: leg.id, pose })
      else landed++
      at = leg.path.at(-1)
    }
  }
  console.log({ households: streets.homes.length, roles: roles.size, places: count, pairs, legsCompleted: landed,
    distanceKm: +(metres / 1000).toFixed(3), longestDailyWalkMinutes: +(longest / 60).toFixed(2) })
  if (errors.length) {
    console.log('Errands with issues', errors.length, errors.slice(0, 3))
    process.exitCode = 1
  }
}
