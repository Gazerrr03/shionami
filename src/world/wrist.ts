import { MathUtils, Matrix4, Quaternion, Vector3 } from 'three'
import type { WatchMenu } from './panel'

const yUp = new Vector3(0, 1, 0)
type Side = 'left' | 'right'

function jointPose(hand: XRHand, key: XRHandJoint, f: XRFrame, ref: XRReferenceSpace) {
  const joint = hand.get(key)
  return joint && f.getJointPose?.(joint, ref)?.transform.position
}

// All positions here are in XR local-floor space. Both eyes see the same
// object. Even the seated fallback stays where the user put it in the room.
export function wear(menu: WatchMenu) {
  const { dial, panel } = menu
  const eye = new Vector3(),
    wrist = new Vector3(),
    tip = new Vector3(),
    dorsal = new Vector3(),
    axis = new Vector3()
  const horizontal = new Vector3(),
    target = new Vector3(),
    forward = new Vector3(),
    anchor = new Vector3(),
    direction = new Vector3(),
    corner = new Vector3()
  const q = new Quaternion(),
    matrix = new Matrix4(),
    local = new Vector3()
  let source: XRInputSource | undefined
  let other: XRInputSource | undefined
  let raised = false,
    following = false,
    ready = 0,
    away = 0,
    armed = false,
    down = false,
    nearDial = false
  let tap = '',
    direct = '',
    pinching = false
  function clear() {
    menu.close()
    ready = away = 0
    down = raised = following = armed = nearDial = pinching = false
    tap = direct = ''
    dial.visible = false
    source = other = undefined
  }
  function sample(input: XRInputSource, frame: XRFrame, ref: XRReferenceSpace, side: Side) {
    if (input.hand) {
      const h = input.hand,
        w = jointPose(h, 'wrist', frame, ref)
      const a = jointPose(h, 'index-finger-phalanx-proximal', frame, ref)
      const b = jointPose(h, 'pinky-finger-phalanx-proximal', frame, ref)
      if (!w || !a || !b) return false
      wrist.copy(w)
      axis.lerpVectors(a, b, 0.5).sub(wrist).normalize()
      dorsal
        .subVectors(a, b)
        .cross(axis)
        .multiplyScalar(side === 'left' ? 1 : -1)
        .normalize()
      if (dorsal.lengthSq() < 0.8) return false
      dial.position.copy(wrist).addScaledVector(axis, -0.023).addScaledVector(dorsal, 0.033)
    } else {
      const p = input.gripSpace && frame.getPose(input.gripSpace, ref)
      if (!p) return false
      wrist.copy(p.transform.position)
      q.copy(p.transform.orientation)
      axis.set(0, 0.49, -0.872).applyQuaternion(q)
      dorsal.set(0, 0.872, 0.49).applyQuaternion(q)
      dial.position.copy(wrist).addScaledVector(axis, -0.068).addScaledVector(dorsal, 0.025)
    }
    horizontal.crossVectors(axis, dorsal).normalize()
    dial.quaternion.setFromRotationMatrix(matrix.makeBasis(horizontal, axis, dorsal))
    return true
  }
  function place(initial: boolean, dt: number) {
    const sign = menu.side === 'left' ? -1 : 1
    if (!following && !initial) return
    // Keep the upper edge below her eyes. Limit physical range so the near
    // plane, small hand tremors and very high wrists cannot fill the view.
    if (initial) {
      anchor.copy(eye)
      direction.copy(forward)
    }
    horizontal.crossVectors(direction, yUp)
    const delta = corner.subVectors(dial.position, anchor)
    const dist = following ? MathUtils.clamp(delta.dot(direction) + 0.13, 0.54, 0.66) : 0.64
    // Pull the large console inwards so its outer column clears the dial in both eyes.
    const wide = panel.scale.y > .19
    const side = wide ? .079 : following ? MathUtils.clamp(sign * delta.dot(horizontal), 0.108, 0.19) : 0.155
    const below = following ? MathUtils.clamp(-delta.y - 0.095, 0.17, 0.315) : 0.212
    target
      .copy(anchor)
      .addScaledVector(direction, dist)
      .addScaledVector(horizontal, sign * side)
    target.y -= Math.max(below, panel.scale.y / 2 + 0.097)
    const mix = initial ? 1 : 1 - Math.exp(-dt * 12)
    if (initial || panel.position.distanceToSquared(target) > 0.003 ** 2) panel.position.lerp(target, mix)
    q.setFromRotationMatrix(matrix.lookAt(anchor, panel.position, yUp))
    panel.quaternion.slerp(q, mix)
  }
  function update(dt: number, frame: XRFrame, ref: XRReferenceSpace, view: XRRigidTransform, x: boolean) {
    direct = ''
    let next: XRInputSource | undefined, opposite: XRInputSource | undefined
    for (const input of frame.session.inputSources) {
      if (input.handedness === menu.side) next = input
      else if (input.handedness !== 'none') opposite = input
    }
    if (!next || !sample(next, frame, ref, menu.side)) {
      clear()
      return
    }
    if (source !== next || other !== opposite) {
      clear()
      source = next
      other = opposite
    }
    eye.copy(view.position)
    forward.set(0, 0, -1).applyQuaternion(q.copy(view.orientation)).setY(0).normalize()
    if (!forward.lengthSq()) forward.set(0, 0, -1)
    corner.subVectors(dial.position, eye)
    const inFront = corner.dot(forward) > 0.118
    const facing = -corner.normalize().dot(dorsal)
    const was = raised
    raised = inFront && dial.position.y > eye.y - (was ? 0.54 : 0.41) && facing > (was ? 0.08 : 0.36)
    ready = raised ? ready + dt : 0
    const finger = other?.hand && jointPose(other.hand, 'index-finger-tip', frame, ref)
    const thumb = other?.hand && jointPose(other.hand, 'thumb-tip', frame, ref)
    nearDial = !!finger && tip.copy(finger).distanceToSquared(dial.position) < 0.043 ** 2
    const close = !!finger && !!thumb && tip.distanceToSquared(thumb) < (pinching ? 0.034 : 0.022) ** 2
    const pinch = close && !pinching
    pinching = close
    const poke = nearDial && !down
    down = nearDial
    if (menu.open && other && (other.hand ? !finger : !frame.getPose(other.targetRaySpace, ref))) {
      clear()
      return
    }
    const invoke = ready > 0.17 && !!other?.hand && (poke || pinch)
    const opened = menu.open
    if (x || (!menu.open && invoke) || (menu.open && poke)) {
      menu.toggle()
      tap = ''
      armed = false
      if (menu.open) {
        menu.refresh()
        following = !menu.pinned && raised
        place(true, dt)
      }
    }
    if (menu.open) {
      menu.refresh()
      away = following && !raised ? away + dt : 0
      if (away > 0.14) {
        menu.close()
        tap = ''
        return
      }
      if (opened) place(false, dt)
      if (finger && !nearDial) {
        local.copy(tip).sub(panel.position).applyQuaternion(q.copy(panel.quaternion).invert())
        const u = 0.5 + local.x / panel.scale.x,
          v = 0.5 + local.y / panel.scale.y
        const id = menu.press(u, v)
        if (local.z > 0.03) armed = true
        if (local.z >= -0.025 && local.z < 0.05) direct = id
        if (armed && id && local.z >= -0.025 && local.z < 0.012) {
          tap = id
          armed = false
        }
        if (tap) {
          if (!id || tap !== id || local.z < -0.05) tap = ''
          else if (local.z > 0.018) {
            menu.confirm(tap)
            tap = ''
          }
        }
      } else {
        tap = ''
        armed = false
      }
      panel.updateMatrixWorld(true)
    }
  }
  return {
    update,
    clear,
    get visible() {
      return !!source
    },
    get hover() {
      return direct
    },
    get occupied() {
      return menu.open || nearDial || (!!other?.hand && ready > 0.17 && pinching)
    },
    blocks(input: XRInputSource) {
      return !!input.hand && (nearDial || (ready > 0.17 && !menu.open))
    },
  }
}
