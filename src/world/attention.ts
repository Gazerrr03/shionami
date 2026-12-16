import { scene as homeScene } from '../game/scene.mjs'
import { DoubleSide, Mesh, MeshBasicMaterial, Raycaster, RingGeometry, Vector3 } from 'three'
import { props, type Spot } from '../game/home.ts'
import type { Body } from '../game/body'
import type { Stage } from './stage'
import type items from '../game/curios.json'

export type Item = keyof typeof items
const here: [Item, Spot, number][] = [
  ['plush', [3.702, 5.735, -2.002], 0.245],
  ['keys', [-3.955, 0.814, 0.522], 0.224],
  ['bike', [0.36, 0.23, 5.456], 0.67],
  ['mail', [3.367, 0.559, 6.595], 0.336],
]

// Intersect on an explicit point or a question, never every frame. Remember
// only the object for one short exchange. The ray never leaves this device.
export function attention(world: Stage, body: Body) {
  const { house, actor, scene, glass } = world
  const marker = new Mesh(
    new RingGeometry(0.936, 1, 48),
    new MeshBasicMaterial({
      color: 0xffe9ac,
      depthWrite: false,
      side: DoubleSide,
      transparent: true,
    }),
  )
  marker.visible = false
  scene.add(marker)
  const mug = house.getObjectByName(homeScene.nodes.cup)!
  const pin = actor.getObjectByName('Tidepin')!
  const bag = actor.getObjectByName('Bag')!
  const target = new Vector3(),
    spot = new Vector3()
  let selected: Item | undefined,
    start = 0,
    radius = 0
  function clear() {
    selected = undefined
    marker.visible = false
  }
  function focus(pointer: Raycaster, limit = Infinity) {
    const { ray } = pointer
    const wall = pointer.intersectObject(house, true)[0]?.distance ?? Infinity
    const person = pointer.intersectObject(actor, true)[0]?.distance ?? Infinity
    let best = Infinity,
      id: Item | undefined
    function check(key: Item, p: Vector3, r: number, wear = false) {
      const distance = ray.origin.distanceTo(p)
      if (
        distance > 5.4 ||
        distance - r > limit ||
        distance - r > wall + 0.045 ||
        (!wear && distance - r > person + 0.073)
      )
        return
      const error = ray.distanceSqToPoint(p) / (r * r)
      const rank = distance + 0.168 * error
      if (error >= 1 || rank >= best) return
      best = rank
      id = key
      target.copy(p)
      radius = Math.min(r * 0.69, 0.091, distance * 0.071)
    }
    if (!body.costume) {
      check('pin', pin.localToWorld(spot.set(0.084, 0.101, 0.092)), 0.069, true)
      check('bag', bag.localToWorld(spot.set(0.003, -0.121, 0.068)), 0.144, true)
    }
    check('glass', glass.gem.getWorldPosition(spot), glass.available ? 0.138 : 0.047, !glass.available)
    check('mug', mug.getWorldPosition(spot).setY(spot.y + 0.062), 0.103, !!body.tea)
    for (const p of props) {
      if (p.name === 'music' && body.guitar) {
        check('music', world.guitar.localToWorld(spot.set(0, 0.21, 0.046)), 0.185, true)
        check('music', world.guitar.localToWorld(spot.set(0, 0.57, 0.046)), 0.174, true)
      } else check(p.name as Item, spot.fromArray(p.pos), p.radius)
    }
    for (const [key, pos, r] of here) check(key, spot.fromArray(pos), r)
    if (!id) {
      clear()
      return
    }
    selected = id
    start = performance.now()
    marker.position.copy(target).lerp(ray.origin, Math.min(0.23, (1.57 * radius) / best))
    marker.lookAt(ray.origin)
    marker.visible = true
    if (id !== 'pin')
      body.notice(
        target,
        id === 'bag' || (id === 'mug' && !!body.tea) || (id === 'music' && !!body.guitar)
          ? 'carried'
          : 'pointed',
      )
    return id
  }
  function update() {
    if (!marker.visible) return
    const t = Math.min(1, (performance.now() - start) / 820)
    marker.scale.setScalar(radius * (0.8 + 0.74 * t))
    marker.material.opacity = 0.9 * (1 - t * t)
    if (t >= 1) marker.visible = false
  }
  return {
    focus,
    clear,
    update,
    select(item: Item) {
      selected = item
      start = performance.now()
      marker.visible = false
    },
    // A glance during a story never changes what the player pointed to.
    glance(item: Item) {
      const pos = props.find((p) => p.name === item)?.pos ?? here.find((p) => p[0] === item)?.[1]
      if (item === 'music' && body.guitar) world.guitar.localToWorld(spot.set(0, 0.51, 0.046))
      else if (pos) spot.fromArray(pos)
      else if (item === 'mug') mug.getWorldPosition(spot)
      else return
      if (spot.distanceTo(actor.position) < 5)
        body.notice(
          spot,
          (item === 'mug' && !!body.tea) || (item === 'music' && !!body.guitar) ? 'carried' : 'mentioned',
        )
    },
    get current() {
      return performance.now() - start < 24000 ? selected : undefined
    },
  }
}
