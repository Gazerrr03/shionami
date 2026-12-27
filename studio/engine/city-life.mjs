// One actor, one resident address. Existing explicit household bindings take
// precedence. Other people (for example, a seated tram passenger) get a
// stable home assignment using only the bind pose, never the current clock.
import { eye } from './walk.mjs'

const preferences = {
  artist: ['artist'], musician: ['musician'], care: ['nurse'], teacher: ['teacher'],
  fish: ['angler', 'cook'], reader: ['reader', 'student'], bibliophile: ['reader'],
  craft: ['carver','tailor'], market: ['tea','baker','florist','cook','gardener'],
  sports: ['cyclist','student'], traveller: ['camera','journalist'],
}

export function neighbours(world, streets, motion) {
  const people = [], owners = new Map(), address = new Map()
  const homes = new Map(streets.homes.map(v => [v.id, v]))
  const actors = new Map()
  const waiting = []
  const activity = new Map(world.houses.map(h => [h.id, h.use]))
  for (const record of world.instances) {
    const [mesh, x, y, z, a, , , scale, layer, lot, tag] = record
    const walker = layer === 'walkers'
    const key = tag.split('#')[0]
    if (walker && !tag.endsWith('#body')) continue
    if (!walker && (!mesh.startsWith('person/') || tag === 'bibliophile')) continue
    const seated = mesh.endsWith('/seated')
    const style = mesh.split('/')[1].replace(/[0-9]+$/, '')
    const place = activity.get(lot)
    const prefer = ['clinic','dental','care'].includes(place) ? ['nurse']
      : ['tea','bakery','book','florist','tailor','camera','bike','music'].includes(place)
        ? [{ tea: 'tea', bakery: 'baker', book: 'reader', florist: 'florist', tailor: 'tailor',
          camera: 'camera', bike: 'cyclist', music: 'musician' }[place]]
        : preferences[style] ?? []
    const actor = motion.actors.get(key)
    const pose = motion.bind(record)
    const person = {
      record, role: style, prefer, actor, seated, walker,
      location(t) {
        const [u, v, h, , , yaw] = pose ? pose(t) : [x, y, z, 0, 0, a]
        // The eye lies on the front of a 22 cm head. Seated rigs use the
        // cushion as their origin. A little offset clears the passenger's hat.
        const depth = .105 * scale, level = (seated ? .738 : 1.516) * scale
        return { point: [u + depth*Math.sin(yaw), h + level, -v + depth*Math.cos(yaw)],
          yaw: yaw - Math.PI / 2 }
      },
    }
    const home = homes.get(actor?.home ?? lot)
    people.push(person)
    owners.set(record, person)
    if (home && !address.has(home.id)) {
      person.home = home
      address.set(home.id, person)
    } else waiting.push(person)
    if (walker || style === 'bibliophile') actors.set(walker ? key : 'bibliophile', person)
  }
  for (const item of world.instances) {
    if (item[8] !== 'walkers' && item[10] !== 'bibliophile') continue
    const id = item[10].split('#')[0]
    if (actors.has(id)) owners.set(item, actors.get(id))
  }
  const free = streets.homes.filter(h => !address.has(h.id))
  waiting.sort((a, b) => Number(!a.prefer.length) - Number(!b.prefer.length))
  for (const person of waiting) {
    const [, x, y] = person.record
    let best = Infinity, chosen
    for (const place of free) {
      if (address.has(place.id)) continue
      const score = Math.hypot(x - place.front[0], y - place.front[1]) +
        (person.prefer.length && !person.prefer.includes(place.activity) ? 354 : 0)
      if (score < best) { best = score; chosen = place }
    }
    if (chosen) {
      person.home = chosen
      address.set(chosen.id, person)
    }
  }
  let current, returnView, lastYaw
  function watch(person, from, t) {
    current = person
    returnView = from
    const { point, yaw } = person.location(t)
    lastYaw = yaw
    return { position: [point[0], point[1]-eye, point[2]], yaw, pitch: person.role === 'reader' && person.seated ? -.29 : -.084 }
  }
  function follow(t) {
    if (!current) return
    const { point, yaw } = current.location(t)
    const angle = yaw - lastYaw
    lastYaw = yaw
    return { feet: [point[0], point[1]-eye, point[2]], cabin: true,
      turn: Math.atan2(Math.sin(angle), Math.cos(angle)) }
  }
  function leave() {
    if (!current) return
    current = null
    return returnView
  }
  return { people, owners, address, watch, leave, follow, get current() { return current } }
}
