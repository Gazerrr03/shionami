// Read boarding calls off the paths animated in Blender. A timetable and
// the vehicles following that same path stay on one clock through fast rides.
import { sample } from './city-motion.mjs'
import { scenePoint } from './city-routes.mjs'
import { eye } from './walk.mjs'

const service = [
  ['windbus-0', '岬　風鈴坂', '西岬沿岸，盘山弯道和风铃店'],
  ['service-0', '海 01　白砂', '沿海滨走，可换乘电车', '岬ボート 鮨小春 風待町駅 浜辺旅館 青い鳥 白砂'],
  ['service-3', '丘 03　本町', '穿过商店街，经过电影院和町役场', '自動車前 保育園 星の座 役場前 あじさい 椿通り 消防署'],
  ['service-5', '坂 05　花見', '小型接驳车，通往学校和运动场', '青果前 波音 風鈴工房 月見台 高校前 運動場 郵便局'],
  ['service-7', '山 07　風守', '从果园上行，沿山脊眺望海湾', '西みかん 夕月 風守神社 山手 古書そら 天文台下 花見台東'],
  ['service-9', '空 09　空見丘', '小型接驳车，途经茶房、果摊和儿童公园', '朝霧茶房 丘の喫茶 みかん前 児童遊園'],
]

export function buses(world, streets) {
  const poles = Object.entries(streets.sites).filter(([, v]) => v[1] === 'bus')
    .map(([id, [node, , text]]) => ({ id, exit: scenePoint(streets.nodes[node]), name: text.replace(/バス停$/, '') }))
  const lines = [], clocks = new Map()
  for (const [id, name, description, list] of service) {
    const actor = world.actors.find(a => a.id === id)
    if (!actor) continue
    const path = world.routes[actor.path], calls = []
    const labels = list?.split(' ')
    for (let n = 1; n < path.length; n++) {
      const a = path[n-1], b = path[n]
      if (b[0] - a[0] < 2 || Math.hypot(a[1]-b[1], a[2]-b[2], a[3]-b[3]) > .05) continue
      const p = scenePoint(a.slice(1, 4))
      const dist = q => Math.hypot(...p.map((v,j) => v-q.exit[j]))
      const pole = poles.reduce((best, q) => !best || dist(q) < dist(best) ? q : best, null)
      if (!pole || dist(pole) > 7.5) throw Error('请检查站牌位置 ' + id)
      calls.push({ pole, arrive: a[0], leave: b[0], point: p })
    }
    if (!calls.length || calls.length % 2) throw Error('请检查往返班次 ' + id)
    const stops = calls.slice(0, calls.length / 2).map((forward, i) => {
      const reverse = calls.at(-1-i)
      if (forward.pole.id !== reverse.pole.id) throw Error('回程站序不同 ' + name)
      return { ...forward.pole, name: labels?.[i] ?? forward.pole.name, forward, reverse }
    })
    clocks.set(actor.path, 0)
    lines.push({ id, name, description, path, actor, period: path.at(-1)[0], stops,
      slope: actor.kind === 'incline', van: id === 'service-5' || id === 'service-9' })
  }
  if (!lines.length) return
  let trip, last, t
  function near(p) {
    let score = Infinity, result
    for (const line of lines) for (const [from, stop] of line.stops.entries()) {
      const d = Math.hypot(p[0]-stop.exit[0], (p[1]-stop.exit[1])*1.7, p[2]-stop.exit[2])
      if (d < score) { score = d; result = { line, from, distance: d } }
    }
    return result
  }
  function schedule(line, from, to) {
    if (from === to || !line.stops[from] || !line.stops[to]) throw Error('请选择不同的巴士站')
    const side = from < to ? 'forward' : 'reverse'
    const start = line.stops[from][side].leave - 1.67
    const stop = line.stops[to]
    const end = stop[side].arrive
    return { line, from, to, side, start, end, stop, seconds: end - start }
  }
  function pose() {
    const { line, from, to, side, stop, end } = trip
    const [x, y, z, a, , slope] = sample(line.path, t)
    const c = Math.cos(a), s = Math.sin(a)
    // Choose a sea-side window away from the driver, bell and door frame.
    // On the cape road use the pitch of the body to follow the fitted seat.
    const direction = (to > from ? -1 : 1) * (line.slope ? -1 : 1)
    const u = line.van ? .83 : 1.454
    const v = direction * (line.van ? .368 : .653)
    const h = line.van ? 1.406 : 1.873
    const slopeAngle = line.slope ? slope : 0
    const dx = u*Math.cos(slopeAngle) - h*Math.sin(slopeAngle)
    const dz = u*Math.sin(slopeAngle) + h*Math.cos(slopeAngle)
    const feet = [x + c*dx - s*v, z + dz - eye, -y - s*dx - c*v]
    const turn = Math.atan2(Math.sin(a-last), Math.cos(a-last))
    last = a
    const delta = from < to ? 1 : -1
    let next = from + delta
    while (next !== to && t > line.stops[next][side].leave) next += delta
    const call = line.stops[next]
    const message = call[side].arrive > t ? '下一站 ' : '停靠 '
    return { feet, turn, yaw: a + direction * (line.van ? .28 : 1.255),
      cabin: true, seconds: Math.max(0, end-t), stop, next: call,
      label: message + call.name + (next === to ? '' : '　·　往 ' + stop.name) }
  }
  function sync() { clocks.set(trip.line.actor.path, t - trip.line.actor.offset) }
  function board(line, from, to) {
    trip = schedule(line, from, to)
    t = trip.start
    sync()
    last = sample(line.path, t)[3]
    const seat = pose()
    return { position: seat.feet, yaw: seat.yaw, pitch: -.081 }
  }
  function land() {
    if (!trip) return
    t = trip.end
    sync()
    const { exit, forward } = trip.stop
    const [x, y, z] = forward.point
    trip = null
    return { position: exit, target: [x, y+1.42, z] }
  }
  function tick(dt, fast) {
    for (const line of lines) {
      if (trip?.line === line) continue
      const id = line.actor.path
      clocks.set(id, (clocks.get(id) + dt) % line.period)
    }
    if (!trip) return
    t = Math.min(trip.end, t + dt*(fast ? 5 : 1))
    sync()
    return pose()
  }
  return { lines, clocks, near, board, tick, land, schedule,
    get active() { return !!trip },
    get name() { return trip?.line.name },
  }
}
