// Sample at utterance time, not every frame. World records use east/north/up,
// player feet and viewpoints use Three's east/up/south.
const trees = { somei: '樱树', pine: '松树', lemon: '柠檬树', keyaki: '榉树', cypress: '柏树' }
const objects = {
  bush: '灌木', pot: '盆栽', flowers: '花丛', joinery: '门', panel: '移门', door: '门',
  walk: '路过的街坊', tram: '电车', boat: '船', bridge: '桥', elevator: '电梯',
  rail: '轨道', clock: '时钟', address: '门牌', rooms: '室内陈设', goods: '店里的商品',
}
function objectName(rec, names) {
  if (!rec) return ''
  const [family, kind] = rec[0].split('/')
  if (family === 'tree') return Object.hasOwn(trees, kind) ? trees[kind] : '树'
  if (family === 'prop' && kind?.startsWith('bike')) return '自行车'
  if (Object.hasOwn(objects, family)) return objects[family]
  if (['house', 'tenant'].includes(family) || family.startsWith('site-') || rec[8] === 'landmark')
    return names.get(rec[9]) || names.get(family) || ''
  return ''
}

function closest(items, [x, y, z], limit, position) {
  let best
  for (const item of items) {
    const [a, b, c] = item[position]
    const d = Math.hypot(x-a, z-c)
    if (Math.abs(y-b) < 1.7 && d < limit) { best = item; limit = d }
  }
  return best
}

export function cityAwareness({ world, walk }) {
  const { houses, precincts, views, playerHome } = world
  const names = new Map([...houses, ...precincts].map(h => [h.id, h.name]))
  const places = [
    ...houses.filter(h => h.use !== 'home').map(h => [h.name, h.door]),
    ...precincts.filter(p => !['estate', 'wood'].includes(p.kind)).map(p => [p.name, p.front ?? p.center]),
  ]
  function locate(feet) {
    const [x,,z] = feet
    const address = walk.address(x, z)
    if (address) {
      // address() includes the doorstep to help with opening doors.
      const dx = x-address.origin[0], dy = -z-address.origin[1]
      const c = Math.cos(address.yaw), s = Math.sin(address.yaw)
      if (Math.abs(dx*c+dy*s) < address.dims[0]/2 && Math.abs(dy*c-dx*s) < address.dims[1]/2)
        return { here: walk.locate(feet), indoors: true }
      return { here: address.district + ' · ' + address.name + '门前', indoors: false }
    }
    const room = closest(playerHome?.rooms ?? [], feet, 2.35, 'stand')
    if (room) return { here: playerHome.name + ' · ' + room.label,
      indoors: !['engawa', 'tsukidai'].includes(room.view) }
    const spot = closest(views, feet, 8, 'position')
    return { here: spot?.label.replace(/ · 出生点$/, '') || walk.locate(feet), indoors: false }
  }
  // A single ray can go through a gap in a market stall and hit a house
  // across the street. Resolve only the frontmost local surfaces, preferring
  // a close object or a facade confirmed on both sides of the centre.
  function subject(hit, sides) {
    const name = objectName(hit?.part, names)
    if (hit && (hit.distance ?? 0) <= 7) return name
    const [left, right] = sides.map(s => objectName(s?.part, names))
    if (left && left === right) return left
    if (name && hit.distance <= 16 && (left === name || right === name)) return name
    return ''
  }
  return (feet, companion, walking, sky, hit, lookingAtHer, sides = []) => {
    const current = locate(feet)
    const [x, y, z] = feet
    const nearby = []
    for (const [name, [east, north, up]] of places) {
      const d = Math.hypot(x-east, z+north, y-up)
      if (d < 46 && !current.here.includes(name)) nearby.push({ name, d })
    }
    nearby.sort((a, b) => a.d-b.d)
    return {
      ...current, walking, sky,
      facing: lookingAtHer ? '同行的你' : subject(hit, sides),
      nearby: [...new Set(nearby.map(it => it.name))].slice(0, 3),
      partner: locate(companion).here,
      waiting: Math.hypot(x-companion[0], z-companion[2]) > 4,
    }
  }
}
