import * as T from 'three'
import type { Player } from './player'
import type { Stage } from './stage'
import type { Spot } from '../game/home'
import { destination } from '../game/landing'

// Push the right stick forward, point and release. A sideways push, lost pose,
// crossed wall, or a target too near the partner all cancel without a jump.
export function teleport(world: Stage, player: Player, blink: (fn: () => void) => void) {
  const material = new T.MeshBasicMaterial({
    color: 0x9ff6dc,
    transparent: true,
    opacity: 0.93,
    depthWrite: false,
    side: T.DoubleSide,
  })
  const dots = new T.InstancedMesh(new T.SphereGeometry(0.012, 6, 4), material, 24)
  dots.frustumCulled = false
  const ring = new T.Mesh(new T.RingGeometry(0.197, 0.23, 48), material)
  ring.rotation.x = -Math.PI / 2
  const group = new T.Group()
  group.add(dots, ring)
  world.scene.add(group)
  group.visible = false
  const origin = new T.Vector3(),
    direction = new T.Vector3(),
    orientation = new T.Quaternion(),
    pose = new T.Matrix4()
  let latched = false,
    since = 0
  let point: Spot | null = null
  function cancel() {
    group.visible = false
    point = null
    latched = false
  }
  function aim(x: number, y: number, ray: XRPose | null, now: number) {
    if (latched) {
      if (Math.hypot(x, y) < 0.27) latched = false
      return true
    }
    if (!group.visible) {
      if (y > -0.69 || Math.abs(x) > 0.45 || !ray) return false
      since = now
      group.visible = true
    }
    if (!ray || Math.abs(x) > 0.66 || y > 0.36) {
      cancel()
      latched = true
      return true
    }
    if (y > -0.23) {
      const target = point
      if (target && now - since > 145) blink(() => player.land(target))
      cancel()
      return true
    }
    const p = ray.transform.position,
      q = ray.transform.orientation
    origin.set(p.x, p.y, p.z).applyMatrix4(world.rig.matrixWorld)
    direction
      .set(0, 0, -1)
      .applyQuaternion(orientation.set(q.x, q.y, q.z, q.w))
      .transformDirection(world.rig.matrixWorld)
    const pos = player.body.root.position
    const path = destination(player.feet(), origin, direction, [pos.x, pos.y, pos.z])
    const { end } = path
    point = path.canLand ? end : null
    ring.visible = !!point
    ring.position.fromArray(end)
    ring.position.y += 0.033
    material.color.set(point ? 0x90ffdb : 0xff997a)
    for (let i = 0; i < dots.count; i++) {
      const u = (i + 1) / dots.count
      const y = origin.y + (end[1] - origin.y) * u + 4.905 * path.duration ** 2 * u * (1 - u)
      dots.setMatrixAt(
        i,
        pose.makeTranslation(origin.x + (end[0] - origin.x) * u, y, origin.z + (end[2] - origin.z) * u),
      )
    }
    dots.instanceMatrix.needsUpdate = true
    return true
  }
  return {
    aim,
    cancel,
    get visible() {
      return group.visible
    },
  }
}
