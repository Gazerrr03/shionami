import * as T from 'three'
import type { Body } from '../game/body'
import { replyBubbles } from '../ui/replyBubbles.ts'

export function thought(rig: T.Group, body: Body) {
  const { mesh: cloud, animate } = replyBubbles()
  rig.add(cloud)
  const local = new T.Vector3()
  const inverse = new T.Quaternion()
  let tucked = false
  let started: number | undefined
  function clear() {
    started = undefined
    tucked = false
    cloud.visible = false
  }
  function update(view: XRRigidTransform, seconds: number, reduced: boolean, caption: boolean) {
    if (!body.waiting || body.speaking) return clear()
    started ??= seconds
    const age = seconds - started - .18
    if (age < 0) return
    animate(age, reduced)
    const bob = reduced ? 0 : Math.sin(age * 2.6) * .009
    // Gravity sets "above". Both eyes share the tracked viewer's right axis.
    cloud.quaternion.copy(view.orientation)
    rig.worldToLocal(body.position('Head', local))
    local.y += .414 + bob
    local.sub(view.position).applyQuaternion(inverse.copy(cloud.quaternion).invert())
    local.x -= .142
    let size = T.MathUtils.clamp(-local.z * .192, .19, .32)
    // Leave a little room on re-entry so one head bob cannot repeatedly
    // swap the small lens cue and the full-size cloud.
    const depth = -local.z, margin = tucked ? .055 : 0
    tucked = depth < .56 + margin || Math.abs(local.x) > (.59 - margin) * depth ||
      Math.abs(local.y) > (.54 - margin) * depth ||
      (caption && local.x > -margin * depth && local.y > (.15 - margin) * depth)
    if (tucked) {
      local.set(.8, .23, -1.6)
      size = .203
    }
    cloud.position.copy(local).applyQuaternion(cloud.quaternion).add(view.position)
    cloud.scale.setScalar(size)
  }
  return { update, clear }
}
