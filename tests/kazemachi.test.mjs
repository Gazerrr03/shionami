import assert from 'node:assert/strict'
import { once } from 'node:events'
import { existsSync, readFileSync } from 'node:fs'
import { connect } from 'node:net'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { workspace } from '../studio/engine/files.mjs'
import { browse } from '../studio/engine/cli.mjs'
import { Group } from 'three'
import { Gait } from '../src/game/gait.ts'
import { meetingSpot, walkingPartner } from '../studio/engine/city-trail.mjs'
import { cityWalk, entrance } from '../studio/engine/city-walk.mjs'
import { publicPaths, streetEntry, parcelView } from '../studio/engine/city-path.mjs'
import { followPath, routeIndex, scenePoint, timeLabel } from '../studio/engine/city-routes.mjs'
import { destinations, makeDay } from '../studio/engine/city-days.mjs'
import { buses } from '../studio/engine/city-bus.mjs'
import { keybed } from '../studio/engine/city-piano.mjs'
import { summerSky } from '../studio/engine/city-hanabi.mjs'
import { greeting, blink } from '../studio/engine/city-greetings.mjs'
import { seating } from '../studio/engine/city-cinema.mjs'
import { neighbours } from '../studio/engine/city-life.mjs'
import { canReadShelf } from '../studio/engine/city-keepsakes.mjs'
import { cityMotion, sample, pestle } from '../studio/engine/city-motion.mjs'
import { ferry, railway, withPlatforms } from '../studio/engine/city-ride.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const generated = new URL('../.work/kaze/engine/', import.meta.url)
const enhanced = new URL('../.work/kaze/town/', import.meta.url)

test('a clerk bows once, glances at the visitor, and leaves the driver facing the road', () => {
  const state = new Float32Array(4)
  const out = { setXYZW: (_, ...args) => state.set(args) }
  const matrix = { elements: [1,0,0,0,0,0,-1,0,0,1,0,0,0,0,0,1] }
  const target = { x:1, y:1.62, z:2 }
  function follow(key, address) {
    let peak = 0, saw = 0, visits = 0
    const motion = greeting([key,0,0,0],[1.392,0,0],4)
    for(let i=0; i<600; ++i) {
      const start=state[2]
      motion(out,0,i/60,matrix,target,address)
      assert.ok(state.every(Number.isFinite))
      if(start<.061 && state[2]>=.061)visits++
      peak=Math.max(peak,state[2])
      saw=Math.max(saw,state[0])
      assert.ok(state[3]>=0 && state[3]<=1)
    }
    return {peak,saw,visits}
  }
  const pose = follow('person/market1/standing')
  assert.ok(pose.peak>.15 && pose.saw>.41)
  assert.equal(pose.visits,1)
  assert.equal(follow('person/market1/standing',x=>x>0).peak,0)
  assert.equal(follow('person/driver0/seated').saw,0)
  assert.equal(blink(.081,0),1)
  assert.equal(blink(.24,0),0)
})

test('paired veranda leaves share their trigger even on an oblique approach from the far edge', () => {
  const leaves = [-1,1].map(sign => ['panel/veranda',sign*.377,4,3.16,0,1,1,1,'doors','shop','partition#'+sign*.79])
  const motion = cityMotion({ actors: [], routes: {}, instances: leaves })
  const panels = leaves.map(row => motion.bind(row))
  for (const side of [-1,1]) {
    for (const distance of [1.35, .93, .55, .25, -.21]) {
      const [left,right] = panels.map(panel => panel(0,[side*.58,3.16,distance*side-4],1/60)[0])
      assert.ok(left<-.377 && right>.377)
      assert.ok(Math.abs(left+right)<1e-7)
      if(Math.abs(distance)<.3) assert.ok(right-.377>=.58+.185)
    }
    for (let i=0;i<24;i++) panels.forEach(panel=>panel(0,[0,.12,-4],1/60))
    panels.forEach((panel,i)=>assert.equal(panel(0,[0,.12,-4],1/60)[0],leaves[i][1]))
  }
})

test('bookcase action requires the correct direction, floor and a clear approach', () => {
  const house = {origin:[0,0,0], shelf:{position:[0,.12,-1],target:[0,1.5,-2]}}
  const clear = {move:([x,y,z],dx,dz)=>[x+dx,y,z+dz]}, blocked = {move:p=>p}
  const read = (z,look,walk,y=.12)=>canReadShelf(house,[0,y,z],{x:0,z:look},walk,{})
  assert.equal(read(0,-1,clear),true)
  assert.equal(read(0,1,clear),false)
  assert.equal(read(0,-1,blocked),false)
  assert.equal(read(0,-1,clear,3.16),false)
  assert.equal(read(1,-1,clear),false)
})

test('care centre motions retain their pivots and follow visitors from the correct floor', () => {
  const motion = cityMotion({ actors: [], routes: {} })
  const bind = id => motion.bind(['k', 2, 3, 1.4, 0, 1, 1, 1, '', '', id])
  const head = bind('yuki#head')
  const looking = head(0,[3,0,-2],1)
  assert.deepEqual(looking.slice(0,3),[2,3,1.4])
  assert.ok(looking[5]>.42 && looking[5]<.48)
  assert.ok(Math.abs(head(0,[3,3,-2],1)[5]) < .01)
  const curl = bind('yuki#tail')
  assert.ok(Math.abs(curl(.2,[3,0,-2],1)[4]) > .2)
  const drum = bind('drum-4')
  assert.deepEqual(drum(1).slice(0,3),[2,3,1.4])
  assert.ok(Math.abs(drum(0)[4]-drum(2*Math.PI/.44)[4]) < 1e-9)
})

test('the mill turns two staggered pestles and counts an impact at the bottom of each drop', () => {
  const motion = cityMotion({ actors: [], routes: {} })
  const bind = id => motion.bind(['k', 1, 2, 3, 0, 1, 1, 1, '', '', id])
  const wheel=bind('suisha')
  assert.ok(wheel(0)[3] === 0)
  assert.ok(Math.abs(wheel(6)[3]+2*Math.PI)<1e-6)
  for(const arm of [0,1]){
    const follow=bind('usu-'+arm)
    let peak=0, hits=0
    for(let i=1;i<=360;i++){
      const t=i/60
      const {height, count}=pestle(t,arm)
      const previous=pestle((i-1)/60,arm)
      assert.ok(height>=0 && height<=.208)
      assert.ok(Math.abs(follow(t)[2]-(3+height))<1e-8)
      assert.ok(Math.abs(height-pestle(t+.75,1-arm).height)<1e-7)
      if(count!==previous.count){
        assert.equal(height,0)
        assert.ok(previous.height>0)
        ++hits
      }
      peak=Math.max(height,peak)
    }
    assert.equal(hits,4)
    assert.ok(peak>.2)
  }
})

test('the summer fireworks have stable paths at arbitrary frame rates and across the loop', () => {
  const sky=summerSky()
  assert.equal(sky.program.length,30)
  const collect=t=>{
    let points=0,segments=0,digest=0
    sky.expose(t,(x,y,z,c,v,r)=>{
      points++
      digest+=x+r*y+z+c[0]*v
      assert.ok(y>0 && v>=0 && r>0)
    },(x,y,z,a,b,c,hue,brightness)=>{
      segments++
      digest+=x+y+z+a+b+c+hue[2]*brightness
    })
    assert.ok(Number.isFinite(digest))
    assert.ok(points>0 && points<21120 && segments<22272)
    return [points,segments,digest]
  }
  const reference=collect(1.367)
  for(let t=.121;t<sky.period;t+=.781)collect(t)
  assert.deepEqual(collect(1.367),reference)
  const repeated=collect(1.367+sky.period)
  for(let i=0;i<3;i++)assert.ok(Math.abs(repeated[i]-reference[i])<.0001)
})

test('a pedestrian uses the safest quick route, respecting cost instead of Euclidean distance', () => {
  const roads = {
    nodes: [[1, 1, 2], [1, 4, 2], [4, 4, 2], [4, 1, 2], [5, 1, 3]],
    links: [[0, 3, 3, 18], [0, 1, 3, 3], [1, 2, 3, 3], [2, 3, 3, 3]],
    sites: { here: [0, 'home', '西'], tea: [3, 'tea', '東'], far: [4, 'ice', '遠'] },
  }
  const walk = routeIndex(roads)
  const west = walk('here')
  assert.deepEqual(west.route('tea').path, roads.nodes.slice(0, 4).map(scenePoint))
  assert.equal(west.route('tea').seconds, 9)
  assert.equal(west.route('tea').metres, 9)
  assert.deepEqual(walk('tea').route('here').path, west.route('tea').path.toReversed())
  assert.throws(() => west.route('far'), /断开/)
  assert.deepEqual(destinations(roads, west).map(p => p.label), ['東'])
  assert.equal(timeLabel(59.75), '1′00″')
})

test('a companion follows a player around a wall, without cutting across the corner', () => {
  const wall = [0,0, -.08,-1,3, .08,-1,3, .08,5,3, -.08,5,3]
  const floor = [1,0, -6,-6,0, 6,-6,0, 6,6,0, -6,6,0]
  const map = cityWalk({ houses: [], precincts: [], views: [],
    instances: [['room',0,0,0,0,1,1,1,'shell','test','']] }, {room: [wall, floor]})
  let viewer = [-1,0,0]
  const start = meetingSpot(map, viewer, {x:1,z:0})
  assert.ok(start && start[0] < 0)
  const actor = new Group()
  const gait = new Gait(actor)
  const trip = walkingPartner(map, actor, start, viewer, gait)
  for (const [dx,dz,frames] of [[0,.04,65],[.04,0,60],[0,-.04,125],[0,0,260]]) {
    for (let i = 0; i < frames; ++i) {
      viewer = map.move(viewer, dx, dz)
      const prev = actor.position.clone()
      trip.update(1/60,viewer)
      gait.step(1/60,viewer)
      const distance = Math.hypot(prev.x-actor.position.x, prev.z-actor.position.z)
      assert.ok(distance <= 3.65/60+.001)
      const {x,y,z} = actor.position
      assert.equal(map.ground(x,z,y), y)
      assert.ok(!(prev.x*x < 0 && z < 1))
    }
  }
  assert.ok(actor.position.x > 0)
  assert.ok(Math.abs(actor.position.distanceTo({x:viewer[0],y:viewer[1],z:viewer[2]})-1.85) < .03)
})

test('an approaching player gets room to pass without a camera overlap', () => {
  const floor = [1,0, -6,-3,0, 6,-3,0, 6,3,0, -6,3,0]
  const walk = cityWalk({houses: [], precincts: [], views: [],
    instances: [['lane',0,0,0,0,1,1,1,'roads','path','']]}, {lane:[floor]})
  const actor = new Group()
  const gait = new Gait(actor)
  const trip = walkingPartner(walk, actor, [2.5,0,0], [0,0,0], gait)
  for (let i = 0; i < 120; i++) {
    trip.update(1/60, [.04*i,0,0])
    gait.step(1/60, [.04*i,0,0])
    assert.ok(Math.hypot(actor.position.x - .04*i, actor.position.z) > .6)
  }
})

function walkingPair(x = 2.52) {
  const floor = [1,0, -20,-8,0, 20,-8,0, 20,8,0, -20,8,0]
  const map = cityWalk({houses:[],precincts:[],views:[],
    instances:[['lane',0,0,0,0,1,1,1,'roads','path','']]}, {lane:[floor]})
  const actor = new Group(), gait = new Gait(actor)
  const trip = walkingPartner(map,actor,[x,0,0],[0,0,0],gait)
  const step = (point,dt=1/60) => { trip.update(dt,point); gait.step(dt,point) }
  return {actor,gait,trip,step}
}

test('leaning, changing stance and tracking jitter cannot restart a settled walk', () => {
  for (const hz of [24,50,72,90]) {
    const {actor,gait,trip,step} = walkingPair()
    const before = actor.position.clone()
    for (let i=0;i<hz*3;i++) step([-.55*Math.sin(i/hz*2),0,.15*Math.sin(i/hz*3)],1/hz)
    assert.deepEqual(actor.position,before)
    for (let i=0;i<hz*4;i++) step([-i/hz*1.68,0,0],1/hz)
    for (let i=0;i<hz*3;i++) step([-6.72,0,0],1/hz)
    assert.ok(!gait.moving && !trip.walking && actor.position.x < -4)
    const stopped = actor.position.clone()
    for (let i=0;i<hz*6;i++) {
      step([-6.72+.035*Math.sin(i/4),0,.11*Math.cos(i/10)],1/hz)
      assert.deepEqual(actor.position,stopped)
      assert.equal(gait.landed,undefined)
      assert.ok(!gait.moving && !trip.walking)
    }
  }
})

test('waiting holds a world position, an invitation has a fixed goal, and resuming allows travel', () => {
  const {actor,gait,trip,step} = walkingPair()
  trip.wait([0,0,0])
  for (let i=0;i<180;i++) step([-i/40,0,0])
  assert.equal(actor.position.x,2.52)
  assert.equal(trip.waiting,true)
  assert.ok(trip.call([-4.5,0,0]))
  for (let i=0;i<400;i++) step([-4.5-Math.min(1,i/60),0,0])
  assert.ok(Math.abs(actor.position.x-(-4.5+1.16))<.001)
  assert.equal(gait.moving,false)
  trip.wait([-5.5,0,0])
  for (let i=0;i<180;i++) step([-5.5-i/40,0,0])
  assert.ok(actor.position.x < -6)
})

test('a city invitation checks the actual floor instead of a house coordinate lookup', () => {
  const {gait,actor} = walkingPair()
  assert.equal(gait.invite([0,3,0]),false)
  assert.equal(gait.moving,false)
  assert.ok(gait.invite([0,0,0]))
  for (let i=0;i<180;i++) gait.step(1/60,[0,0,0])
  assert.ok(Math.abs(actor.position.x - 1.16)<.001)
})

test('the partner can independently hold the entrance and interior doors', () => {
  const motion = cityMotion({ actors: [], routes: {} })
  for (const tag of ['slide', 'partition#1']) {
    const door = motion.bind(['door',0,0,0,0,1,1,1,'doors','lot',tag])
    const away = [0,0,6]
    assert.equal(door(0,away,.25,[0,3,0])[0], 0)
    assert.ok(Math.abs(door(0,away,.25,[0,0,0])[0]) > .9)
    assert.equal(door(0,away,1)[0], 0)
  }
})

test('the guided walk crosses low steps and cannot tunnel past a thin wall', () => {
  const rect = (kind, a, b, h) => [kind, 0, a,-1,h, b,-1,h, b,1,h, a,1,h]
  const surfaces = { floor: [rect(1, -2, 0, .1), rect(1, 0, 5, .26), rect(0, 3, 3.01, 2)] }
  const h = { yaw: 0, origin: [0,0,0], dims: [8.64,9.36], district: '浜', name: '空', levels: 2 }
  const map = cityWalk({ houses: [h], precincts: [], views: [],
    instances: [['floor', 0,0,0,0,1,1,1,'shell','house','']] }, surfaces)
  assert.equal(map.ground(-1, 0, .1), .1)
  assert.equal(map.ground(0, 0, .1), .26)
  assert.deepEqual(entrance(h, 0, -3.62, 1).map(v => Math.round(v * 100)), [0, 316, 362])
  assert.equal(map.address(.3, .7).name, '空')
  assert.ok(map.move([-1, .1, 0], 5, 0)[0] < 2.82)
  const done = followPath([[-1,.1,0], [.1,.26,0], [1.4,.26,0]], map)(4)
  assert.ok(done.stopped && done.remaining === 0)
  const blocked = followPath([[-1,.1,0],[4,.26,0]], map)(4)
  assert.ok(blocked.stopped && blocked.remaining > 1)
})

test('public clocks keep time through a light change without moving the transport clock', () => {
  const m = cityMotion({ actors: [] })
  const hand = i => m.bind(['', 2, 5, 1, 0, 1, 1, 1, '', '', 'clock-' + i])
  const hour = hand(0), minute = hand(1), second = hand(2)
  const turns = (arm, at) => arm(at)[4] / (Math.PI * 2)
  const equal = (a, b) => assert.ok(Math.abs(a-b) < 1e-8)
  equal(turns(hour, 0) * 43200, 36556)
  for (const sky of ['morning', 'azur', 'hikari', 'apricot', 'indigo', 'night']) {
    m.setTime(sky, 133)
    const now = turns(second, 133) * 60
    equal(turns(hour, 133) * 43200, now)
    equal(turns(minute, 140) * 3600, now + 7)
  }
  equal(turns(hour, 133) * 43200, 76263)
})

test('resident errands form a continuous door to door loop', () => {
  const streets = { nodes: [0,1,2,3].map(i => [i,0,0]),
    links: [[0,1,1,2], [1,2,1,2], [2,3,1,2]],
    sites: { a: [0,'home','住'], b: [1,'book','本'], c: [2,'cafe','茶'], d: [3,'park','園'] } }
  const h = { id: 'a', name: '住', activity: 'reader' }
  const day = makeDay(h, streets, routeIndex(streets))
  assert.equal(day.total, 12)
  assert.deepEqual(day.trips.map(t => t.id), ['b','c','d','a'])
  for (let i = 0; i < 4; i++) {
    assert.deepEqual(day.trips[i].path[0], day.trips.at(i-1).path.at(-1))
  }
})

test('railway keeps window seats aligned with the real rail clock in both directions', () => {
  const points = []
  let t = 0
  for (const x of [0, 30, 60, 90, 90, 60, 30, 0]) {
    points.push([t,x,0,.081,0,x,0], [t+10,x,0,.081,0,x,0])
    t += 14
  }
  assert.equal(sample(points, -1)[0], 0)
  const world = { routes: { line: points },
    actors: [{ id: 'shiosai-106', path: 'line', base: [0,0,0,0], offset: 16., kind: 'rail', score: 1 }] }
  const track = railway(world)
  const motion = cityMotion(world)
  assert.throws(() => track.board(1,1), /车站/)
  for (const [a,b] of [[0,3], [3,0]]) {
    track.board(a,b)
    let pose
    do {
      pose = track.tick(.43, true)
      motion.update(0, 0, track.time)
      assert.ok(Math.abs(pose.feet[0] - motion.actors.get('shiosai-106').pose[0]) < .06)
    } while (pose.seconds > 0)
    assert.equal(track.land().position, track.stops[b].exit)
    assert.equal(track.active, false)
  }
  const roads = { links: [], sites: {}, nodes: [0,30,60,90].map(x => [x+12,4,0]) }
  const copy = withPlatforms(world, roads)
  assert.equal(copy.links.length, 16)
  assert.equal(roads.links.length, 0)
  assert.equal(withPlatforms(world, copy), copy)
})

test('a second request arriving before a streamed asset finishes can still resolve its host', async t => {
  const server = browse(workspace(root))
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const { address, port } = server.address()
  const client = connect(port, address)
  t.after(() => { client.destroy(); server.close() })
  client.setTimeout(9000, () => client.destroy(Error('timeout')))
  await once(client, 'connect')
  const request = path => 'GET /kazemachi/' + path + ' HTTP/1.1\r\nHost: ' + address + ':' + port + '\r\n'
  const chunks = []
  client.on('data', chunk => chunks.push(chunk))
  client.write(request('umioto.wav') + '\r\n' + request('umioto.json') + 'Connection: close\r\n\r\n')
  await once(client, 'end')
  const responses = Buffer.concat(chunks).toString('latin1')
  assert.equal(responses.match(/HTTP\/1\.1 200 OK/g)?.length, 2)
})

test('a moving body and its parts carry one permanent address, with priority over nearby seats', () => {
  const body = ['walker/reader0/body', 1, 0, 0, 0, 1, 1, 1, 'walkers', '', 'walk#body']
  const head = ['walker/reader0/head', 1, 0, 1.4, 0, 1, 1, 1, 'walkers', '', 'walk#head']
  const rider = ['person/traveller1/seated', 0, 1, 0, .1, 1, 1, 1, 'tram', '', 'tram']
  const world = { houses: [], instances: [rider, body, head] }
  const streets = { homes: [{ id: 'near', front: [1, 0] }, { id: 'far', front: [49, 12] }] }
  const motion = { actors: new Map([['walk', { home: 'near' }]]),
    bind: rec => time => [time + rec[1], rec[2], rec[3], 0, 0, 3 + .6*time] }
  const town = neighbours(world, streets, motion)
  assert.equal(town.people.length, 2)
  assert.equal(town.owners.get(head), town.address.get('near'))
  assert.equal(town.owners.get(body), town.owners.get(head))
  assert.equal(town.owners.get(rider), town.address.get('far'))
  const before = { position: [3, 9, -1] }
  const start = town.watch(town.owners.get(rider), before, 0)
  const next = town.follow(.5)
  assert.ok(Math.abs(next.turn - .3) < 1e-6)
  assert.ok(next.feet[0] - start.position[0] > .4)
  assert.equal(town.leave(), before)
  assert.equal(town.follow(.7), undefined)
})

test('only curated game media are served, even if other local production files exist', async t => {
  const work = workspace(root)
  const host = browse(work)
  host.listen(0, '127.0.0.1')
  await once(host, 'listening')
  t.after(() => host.close())
  const url = 'http://127.0.0.1:' + host.address().port + '/kazemachi/'
  for (const path of ['sound.dat', 'letters.wav', 'master.wav', 'map.json', 'movie.blend', 'art%2Fumioto.wav']) {
    assert.equal((await fetch(url + path)).status, 404)
  }
  const a = await fetch(url + 'umioto.json')
  assert.equal(a.status, 200)
  const clips = Object.values(await a.json())
  const file = work.cityFile('umioto.wav')
  assert.equal(file.type, 'audio/wav')
  let prev = 0
  for (const [start, end] of clips) {
    assert.equal(start, prev)
    assert.ok(end > start)
    prev = end
  }
  assert.equal(Math.round(prev * 24000) * 4 + 44, file.size)
})

test('the cinema can seek inside one print without exposing other production media', async t => {
  const work = workspace(root)
  // Stand in for the optional print with harmless repository test bytes.
  const asset = work.cityFile, cue = asset('umioto.json')
  const source = readFileSync(cue.path)
  work.cityFile = name => name === 'Kazemachi.mp4' ? { ...cue, type: 'video/mp4' } : asset(name)
  const server = browse(work)
  server.listen(0, '127.0.0.1')
  t.after(() => server.close())
  await once(server, 'listening')
  const url = 'http://127.0.0.1:' + server.address().port + '/kazemachi/'
  const info = await (await fetch(url + 'now.json')).json()
  assert.equal(info.showing, true)
  if (info.atlas) {
    const res = await fetch(url + 'atlas.json')
    assert.equal(res.status, 200)
    assert.match(res.headers.get('content-type'), /^application\/json/)
    await res.body.cancel()
  }
  const book = await fetch(url + 'atlas.html')
  assert.equal(book.status, 200)
  assert.match(await book.text(), /atlas-view\.mjs/)
  assert.doesNotMatch(book.headers.get('content-security-policy'), /script-src [^;]*unsafe-inline/)
  for (const [range, start, end] of [['0-1', 0, 2], ['4-19', 4, 20], ['-11', source.length-11, source.length],
    ['3-', 3, source.length], ['5-9000', 5, source.length]]) {
    const r = await fetch(url + 'Kazemachi.mp4', { headers: { Range: 'bytes=' + range } })
    assert.equal(r.status, 206)
    assert.equal(r.headers.get('content-range'), 'bytes ' + start + '-' + (end-1) + '/' + source.length)
    assert.equal(r.headers.get('content-type'), 'video/mp4')
    assert.deepEqual(Buffer.from(await r.arrayBuffer()), source.subarray(start, end))
  }
  for (const range of ['12-2', '-0', '0-5,7-10', '-', '99000-'])
    assert.equal((await fetch(url + 'Kazemachi.mp4', { headers: { Range: 'bytes=' + range } })).status, 416)
  for (const name of ['Kazemachi.mov', 'output%2Fshowcase%2FKazemachi.mp4', 'harbour.mp4', 'master.wav'])
    assert.equal((await fetch(url + name)).status, 404)
})

test('Sapling trees stay out of the storehouse and keep matching trunks at every distance',
  { skip: !existsSync(new URL('map.json', enhanced)) }, t => {
    const work = workspace(root), world = work.cityData('world')
    const native = Boolean(world.meshes['tree/sakura/lane'])
    if (!native && !world.meshes['tree/sakura/trained']) return t.skip('earlier town edition')
    if (native) {
      assert.ok(!Object.keys(world.meshes).some(k => k.includes('/trained')))
      const varieties = new Set()
      for (const r of world.instances) {
        if (!r[0].startsWith('tree/')) continue
        assert.deepEqual(r.slice(5, 8), [1, 1, 1], r[0] + ' at ' + r.slice(1, 4))
        if (r[8] === 'trees' && r[0].startsWith('tree/sakura')) varieties.add(r[0])
      }
      assert.ok(varieties.size >= 3)
    }
    const nav = work.cityData('navigation'), levels = new Map(), packs = new Map()
    const estate = world.precincts.find(r => r.kind === 'estate')
    assert.ok(estate)
    const [ox, oy, oz] = estate.center, c = Math.cos(estate.yaw), s = Math.sin(estate.yaw)
    let close = 0, wallCherry = 0
    const flowering = Boolean(world.meshes['tree/sakura/tsubo2'])
    const cherries = []
    const beds = new Set(world.precincts.filter(p => ['estate','garden','tea','shrine'].includes(p.kind)).map(p => p.id))
    for (const r of world.instances) {
      if (!['trees', 'medium', 'treeFar'].includes(r[8])) continue
      const group = r.slice(1, 5).join(',')
      if (!levels.has(group)) levels.set(group, {})
      levels.get(group)[r[8]] = r
    }
    assert.equal(levels.size, world.instances.filter(r => r[8] === 'trees').length)
    for (const {trees, medium, treeFar} of levels.values()) {
      const [id, x, y, z, yaw, sx, sy, sz] = trees
      assert.equal(medium[0], id + '/mid')
      assert.equal(treeFar[0], id + '/far')
      assert.deepEqual(medium.slice(1, 8), trees.slice(1, 8))
      assert.deepEqual(treeFar.slice(1, 8), trees.slice(1, 8))
      assert.ok(nav[id]?.length && world.meshes[id + '/outline'], id)
      const [l, b, , u, v, h] = world.meshes[id][4]
      const width = Math.max(sx * (u-l), sy * (v-b))
      const ratio = h * sz / width
      assert.ok(ratio > .52 && ratio < 2.85, [id, x, y, ratio].join(' '))
      const garden = /\/(niwa|tsubo)\d*$/.test(id)
      if (flowering && garden && /^tree\/(somei|sakura)\//.test(id)) cherries.push(trees)
      if (garden) {
        assert.ok(beds.has(trees[9]), 'low fork on street ' + trees[9])
        assert.ok(nav[id].length > 1 && nav[id].every(q => !q[0] && q.length >= 11))
      } else if (h * sz > 1.74) {
        assert.ok(nav[id][0][4] * sz > 2, [id, x, y].join(' '))
      }
      const dx = (x-ox)*c + (y-oy)*s, dy = (y-oy)*c - (x-ox)*s
      if (world.meshes['tree/sakura/tsubo'] && trees[9] === estate.id && Math.hypot(dx+25.9, dy-6.2)<.75) {
        assert.equal(id, 'tree/sakura/tsubo')
        assert.ok(width > 3.5 && width > h)
        const [pack, offset, count] = world.meshes[id]
        if (!packs.has(pack)) packs.set(pack, readFileSync(work.cityFile(pack + '.kz').path))
        const buffer = packs.get(pack)
        let left = Infinity, right = -Infinity, bloom = Infinity
        let low = 0, drift = 0
        for (let i=offset; i<offset+count*24; i+=24) {
          const height = buffer.readFloatLE(i+8)
          if (buffer[i+23] === 21) {
            bloom = Math.min(bloom, height)
          } else if (height > .69 && height < 1.10) {
            drift += buffer.readFloatLE(i+4)
            low++
          } else if (height > 1.22 && height < 1.56) {
            const y = buffer.readFloatLE(i+4)
            left = Math.min(left, y)
            right = Math.max(right, y)
          }
        }
        if (flowering) {
          assert.ok(low && Math.abs(drift/low) > .08, 'curved leader below the first lateral')
          assert.ok(bloom < 1.5 && right-left > .55, 'low scaffold limbs and trailing sprays')
        } else assert.ok(right-left > .55 && bloom > 1.25 && bloom < 2, 'low leaders and sprays')
        wallCherry++
      }
      if (Math.hypot(dx+20.82, dy-10.57) > width+5) continue
      const cos = Math.cos(yaw-estate.yaw), sin = Math.sin(yaw-estate.yaw)
      for (const key of [id, medium[0], treeFar[0], id + '/outline']) {
        const [pack, offset, count] = world.meshes[key]
        if (!packs.has(pack)) packs.set(pack, readFileSync(work.cityFile(pack + '.kz').path))
        const buffer = packs.get(pack)
        for (let j=offset; j<offset+24*count; j+=24) {
          const high = z-oz+sz*buffer.readFloatLE(j+8)
          if (high < .475 || high > 4.014) continue
          const a = sx*buffer.readFloatLE(j), b = sy*buffer.readFloatLE(j+4)
          const X = dx+cos*a-sin*b, Y = dy+sin*a+cos*b
          assert.ok(X <= -24 || X >= -17.64 || Y <= 8.17 || Y >= 12.97, [key, X, Y, high].join(' '))
        }
        close++
      }
    }
    assert.ok(close >= 4)
    if (flowering) {
      const stock = new Set(cherries.map(r => r[0]))
      assert.ok(cherries.length >= 19 && stock.size >= 10)
      const footprints = new Set()
      for (const id of stock) {
        const [pack, offset, n, , box] = world.meshes[id]
        // Each close-range blossom has one coral centre. More triangles
        // per petal must not be mistaken for a denser crown.
        if (!packs.has(pack)) packs.set(pack, readFileSync(work.cityFile(pack + '.kz').path))
        const buffer = packs.get(pack)
        let flowers = 0
        for (let i = offset + 20; i < offset + 24*n; i += 24) {
          if (buffer[i] === 238 && buffer[i+1] === 138 && buffer[i+2] === 125 && buffer[i+3] === 21) flowers++
        }
        assert.ok(flowers >= 8000 && flowers <= 12500, id + ' blossoms ' + flowers)
        footprints.add(box.map(x => Math.round(x*100)).join(','))
      }
      assert.equal(footprints.size, stock.size, 'garden cherry silhouettes must vary')
      for (const [i,tree] of cherries.entries()) {
        for (const other of cherries.slice(i+1)) {
          if (tree[9] === estate.id && other[9] === estate.id ||
              Math.hypot(tree[1]-other[1], tree[2]-other[2]) < 14) {
            assert.notEqual(tree[0],other[0], 'repeated cherry in the same garden view')
          }
        }
      }
    }
    if (world.meshes['tree/sakura/tsubo']) {
      assert.equal(wallCherry, 1)
      // Through the west side garden between the two wings and the tiled wall.
      const walk = cityWalk(world, nav)
      for (const x of [-25.1, -24.9, -24.7]) {
        const point = y => [ox + c*x - s*y, oz-.012, -oy - s*x - c*y]
        let pos = point(-8)
        assert.ok(walk.ground(pos[0],pos[2],pos[1]) !== null)
        for (const [start, end] of [[-8,13], [13,-8]]) {
          for (let i=1; i<=420; i++) {
            const goal = point(start+(end-start)*i/420)
            pos = walk.move(pos, goal[0]-pos[0], goal[2]-pos[2])
            assert.ok(Math.hypot(pos[0]-goal[0], pos[2]-goal[2]) < .003)
          }
        }
      }
    }
  })

test('optional local revision is playable and independent of the blank sandbox',
  { skip: ![generated, enhanced].some(folder => existsSync(new URL('map.json', folder))) }, () => {
    const work = workspace(root), id = 'worlds/kazemachi.json'
    const entry = work.assets().find(v => v.id === id)
    assert.equal(entry.writable, false)
    assert.equal(entry.city, 'kazemachi')
    const load = name => work.cityData(name)
    const world = load('world'), streets = withPlatforms(world, load('streets'))
    for (const pack of new Set(Object.values(world.meshes).map(v => v[0]))) {
      assert.ok(work.cityFile(pack + '.kz').size > 0)
    }
    const covers = new Set(streets.homes.map(h => h.id))
    assert.deepEqual(covers, new Set(world.houses.filter(h => h.use === 'home').map(h => h.id)))
    const walk = cityWalk(world, load('navigation'))
    if (world.meshes['joinery/panel0']) {
      const seen = new Set(), detail = new Map(Array.from(covers, id => [id, []]))
      for (const r of world.instances) if (detail.has(r[9])) detail.get(r[9]).push(r)
      for (const [id, hardware] of detail) {
        const letters = hardware.filter(r => r[0].startsWith('joinery/no-'))
        assert.equal(letters.map(r => r[0].slice('joinery/no-'.length)).join(''),id)
        const doors = hardware.filter(r => r[8] === 'doors')
        assert.equal(doors.length,1)
        const door = doors[0]
        assert.equal(door[10],'slide')
        seen.add(door[0])
        const animate = cityMotion({actors:[]}).bind(door)
        const [x,y,z] = animate(0,[door[1],door[3],-door[2]],.35)
        assert.ok(Math.abs(Math.hypot(x-door[1],y-door[2])-door[5]*1.54) < .0001)
        assert.equal(z,door[3])
      }
      assert.equal(seen.size,12)
    }
    if (world.keepsakes) {
      assert.deepEqual(new Set(Object.keys(world.keepsakes)), covers)
      const designs = new Set(), rooms = new Set()
      const furniture = new Map(Array.from(covers, id => [id, []]))
      for (const [name,,,,,,,,,id] of world.instances) {
        if (name.startsWith('life/')) furniture.get(id).push(name)
      }
      for (const [id, item] of Object.entries(world.keepsakes)) {
        const set = furniture.get(id)
        assert.ok(set.includes('life/object/' + item.kind))
        assert.ok(set.some(name => name.startsWith('life/memory/')))
        assert.ok(streets.sites[item.destination])
        designs.add(item.kind)
        rooms.add(set.join(' '))
      }
      assert.equal(designs.size, 12)
      assert.equal(rooms.size, covers.size)
    }
    const boat = ferry(world)
    if (boat) {
      const [port, island] = boat.line.stops.map(b => scenePoint(b.exit))
      assert.equal(boat.near(port), 0)
      assert.equal(boat.near(island), 1)
      for (const [start, end] of [[port, island], [island, port]]) {
        const view = boat.board(start)
        assert.equal(boat.deck, '船头')
        assert.ok(boat.active)
        const stern = boat.changeDeck()
        assert.equal(boat.deck, '后甲板')
        assert.ok(stern.position[1] > view.position[1]+2)
        let q, last = Infinity
        do {
          q = boat.tick(.154, true)
          assert.ok(q.seconds < last && q.feet.every(Number.isFinite))
          last = q.seconds
        } while (q.seconds)
        assert.deepEqual(boat.land().position, end)
        assert.equal(boat.active,false)
      }
      for (const route of [boat.legs,boat.hike]) {
        let at = island
        for (const leg of route) {
          assert.deepEqual(leg.path[0], at)
          const step = followPath(leg.path, walk, leg.look)
          let q
          for (let i=0;i<2222 && !q?.stopped;i++) {
            q=step(.048,3.07)
            if (leg.hike) assert.ok(Number.isFinite(q.pitch))
          }
          assert.ok(q.stopped && q.remaining < .02, leg.label)
          assert.ok(Math.abs(q.feet[1]-leg.path.at(-1)[1]) < .19)
          at = leg.path.at(-1)
        }
        assert.deepEqual(at,island)
      }
      if (boat.hike.length) {
        const post = world.views.find(v=>v.id==='lens')
        assert.ok(boat.resume(post.position) > 0)
        assert.equal(boat.resume([post.position[0],20.4,post.position[2]]),0)
        const turn = cityMotion(world).bind(world.instances.find(r=>r[10]==='fresnel'))
        assert.ok(Math.abs(turn(6)[5]-turn(0)[5]-Math.PI/2)<1e-6)
      }
    }
    const extended = publicPaths(world, streets)
    if (world.stairs) {
      assert.equal(world.stairs.length, 14)
      const entrances = new Set()
      for (const { id, path } of world.stairs) {
        const title = extended.visits.get(id)
        assert.ok(Number.isFinite(title.look.yaw + title.look.pitch))
        const { position } = parcelView(world, extended, walk, id)
        assert.deepEqual(position, extended.halls.get(id)[0])
        assert.deepEqual(path[0], streets.nodes[streets.sites[id][0]])
        entrances.add(streets.sites[id][0])
      }
      assert.equal(entrances.size, 14)
    }
    if (world.shiomi) {
      const { loop, lower, springs, resonator } = world.shiomi
      assert.equal(springs.length, 2)
      assert.equal(resonator.length, 3)
      assert.equal(world.precincts.filter(p => p.id.startsWith('site-shiomi-') && p.walkIn).length, 3)
      assert.equal(world.instances.filter(r=>r[0]==='shiomi/seat').length,5)
      for (const id of ['ashiyu','kobo','suikin']) {
        const key = 'site-shiomi-'+id
        assert.ok(extended.visits.get(key)?.look)
        assert.deepEqual(extended.halls.get(key)[0], parcelView(world,extended,walk,key).position)
      }
      for (const route of [loop, lower]) {
        const points = route.map(index => {
          const [x,y,z] = streets.nodes[index]
          return [x,z,-y]
        })
        for (const course of [points,points.toReversed()]) {
          const f = followPath(course,walk)
          let q, n = 0
          do { q = f(.041,4.9) } while (!q.stopped && n++ < 1750)
          assert.ok(q.stopped && q.remaining < .015)
        }
      }
    }
    if (world.seseragi) {
      const { crossing, reach } = world.seseragi
      const points = crossing.map(i => scenePoint(streets.nodes[i]))
      assert.ok(points.length >= 38)
      assert.equal(world.instances.filter(r=>r[10].startsWith('usu-')).length,2)
      assert.ok(Math.abs(Math.min(...points.map(p=>p[1]))-reach[2]-.29)<.04)
      for (const course of [points,points.toReversed()]) {
        const f = followPath(course,walk)
        let q,n=0
        do { q=f(.042,4.5) } while (!q.stopped && n++<710)
        assert.ok(q.stopped && q.remaining<.015)
      }
      for (const key of ['site-brook-ford','site-brook-usugoya']) {
        assert.ok(extended.visits.get(key)?.look)
        assert.deepEqual(extended.halls.get(key)[0], parcelView(world,extended,walk,key).position)
      }
    }
    if (world.meshes['matsuri/boardwalk']) {
      const beach = world.precincts.filter(p => p.id.startsWith('site-hama-'))
      assert.equal(beach.length,3)
      for (const {id} of beach) {
        assert.ok(extended.visits.get(id)?.look)
        assert.deepEqual(extended.halls.get(id)[0],parcelView(world,extended,walk,id).position)
      }
      const shades=world.instances.filter(r => r[0].startsWith('parasol/'))
      const beds=world.instances.filter(r => r[0].startsWith('shirasuna/daybed'))
      assert.equal(shades.length,beds.length)
      for (const a of shades) {
        assert.ok(beds.some(b => Math.hypot(a[1]-b[1],a[2]-b[2])<.01))
        for (const b of shades) if(a!==b) {
          assert.ok(Math.hypot(a[1]-b[1],a[2]-b[2])>1.482*(a[5]+b[5]))
        }
      }
      assert.equal(world.instances.filter(r => r[0]==='yatai/trestle').length,6)
      const look=extended.halls.get('site-hama-yagura')
      assert.ok(Math.abs(look.at(-1)[1]-look[0][1]-1.76)<.01)
    }
    assert.equal(extended.visits.size, 30 + world.precincts.filter(p=>p.walkIn).length + (world.stairs?.length ?? 0)
      + (world.serviceRooms?.length ?? 0))
    for (const [id, path] of extended.halls) {
      assert.ok(extended.visits.get(id).label.includes(extended.sites[id][2]))
      const start = streetEntry(walk, extended, path.at(-1))
      assert.ok(start, id + ' needs a way out')
      for (const course of [path, path.toReversed()]) {
        const follow = followPath(course, walk)
        let q, n = 0
        do { q = follow(.033, 2.36) } while (!q.stopped && n++ < 3000)
        assert.ok(q.stopped && q.remaining < .008, 'public aisle ' + id)
        assert.ok(Math.abs(q.feet[1] - course.at(-1)[1]) < .19)
      }
    }
    const hi = world.views.find(v => v.id === 'moon')
    const begin = streetEntry(walk,extended,hi.position)
    const cinema = Array.from(extended.halls.keys()).find(id => id.includes('cinema'))
    const trip = routeIndex(extended)(begin).route(cinema)
    assert.ok(trip.metres > 100)
    const f = followPath(trip.path,walk)
    let count = 0, step
    do { step = f(.043,5.31) } while (!step.stopped && count++ < 10000)
    assert.ok(step.stopped && step.remaining < .05)
    const place = parcelView(world,streets,walk,'west-316')
    assert.ok(place.position[0] < -440)
    assert.equal(parcelView(world,streets,walk,'nonexistent'), undefined)
    const town = seating(world)
    assert.ok(town.seats.length > 400)
    if (world.sento) {
      const visits = world.serviceRooms
      assert.equal(new Set(visits.map(e=>e.id)).size,30)
      const lodgings = world.houses.filter(h=>h.use==='hotel')
      assert.equal(lodgings.length,3)
      const tea = town.seats.filter(q=>q.tea)
      assert.equal(tea.length,6)
      for (const service of visits) {
        const h = world.houses.find(v=>v.id===service.id)
        assert.equal(h.kit.startsWith('house/civic/'),true)
        const destination = extended.halls.get(h.id).at(-1)
        assert.equal(walk.address(destination[0],destination[2])?.id,h.id)
        assert.ok(Math.abs(destination[1]-h.origin[2]-.12-3.04*service.level)<.02)
        assert.ok(service.action && service.title)
        if(h.use!=='hotel')continue
        const chair = town.near(destination)
        assert.equal(chair.tea,h.name)
        assert.equal(service.level,2)
        const seated = town.take(chair,destination,16/9)
        assert.ok(seated.pitch<-.3)
        assert.ok(seated.position[1]<destination[1])
        assert.equal(town.leave(),destination)
      }
      assert.equal(world.sento.length,1)
      assert.ok(world.sento[0].every(Number.isFinite))
      const motion = cityMotion(world)
      for (const r of world.instances) {
        if (!r[10].startsWith('drum-') && !r[10].startsWith('yuki#')) continue
        const a = motion.bind(r)
        assert.deepEqual(a(.2,[0,0,0],.01).slice(0,3),r.slice(1,4))
      }
    }
    const piano = world.views.find(v => v.id === 'pianola')
    if (piano) {
      const stool = town.near(piano.position)
      assert.ok(stool.piano)
      const pose = town.take(stool, piano, 16/9)
      assert.ok(pose.pitch < -.42)
      const hit = keybed(world), motion = cityMotion(world)
      const keys = world.instances.filter(r => r[10].startsWith('piano-'))
      assert.equal(keys.filter(r=>r[0]==='shioji/black').length,36)
      assert.deepEqual(keys.map(r=>Number(r[10].slice(6))),Array.from({length:88},(_,i)=>i+21))
      for (const key of keys) {
        const [id,x,y,z,a] = key, note = Number(key[10].slice(6))
        const d = id === 'shioji/black' ? .051 : .138
        const origin = { x:x+d*Math.sin(a), z:-y+d*Math.cos(a), y:z+.71 }
        assert.equal(hit({ origin, direction: {x:0,y:-1,z:0} }), note)
        const lever = motion.bind(key)
        assert.equal(lever()[3],0)
        motion.keys[note] = 1
        assert.ok(lever()[3] > .06)
        motion.keys[note] = 0
      }
      assert.strictEqual(town.leave(), piano)
    }
    const chair = town.take(town.premiere, world.views[0], 16/9)
    assert.ok(chair.fov > 40 && chair.fov < 60)
    assert.deepEqual(chair.target, town.house.center)
    assert.equal(town.leave(), world.views[0])
    const bus = buses(world, streets)
    const poles = new Set(Object.keys(streets.sites).filter(id => streets.sites[id][1] === 'bus'))
    assert.deepEqual(new Set(bus.lines.flatMap(line => line.stops.map(stop => stop.id))), poles)
    const cape = bus.lines.find(q => q.id === 'windbus-0')
    const journey = bus.board(cape, 3, 1)
    const riding = bus.tick(.04, false)
    assert.equal(riding.next, cape.stops[2])
    assert.ok(Math.abs(riding.feet[1] - journey.position[1]) < .001)
    assert.equal(bus.land().position, cape.stops[1].exit)
    const people = neighbours(world, streets, cityMotion(world))
    assert.equal(people.people.length, people.address.size)
    assert.ok(people.address.size > 500)
    for (const p of people.people) assert.ok(covers.has(p.home?.id))
    const index = routeIndex(streets)(streets.homes[0].id)
    assert.equal(destinations(streets, index).length + covers.size, Object.keys(streets.sites).length)
  })
