import { MathUtils, Quaternion, Vector3, type Matrix4 } from 'three'
import { contactOnly, grabbable, type Hit, type DeepSeekSurface } from './deepseek-surface.ts'

const { clamp, smoothstep } = MathUtils
const up = new Vector3(0, 1, 0)
const v = new Vector3()
const direct = new Vector3()
const across = new Vector3()
const toward = new Vector3()
const inverse = new Quaternion()
const local = new Vector3()
const localIndex = new Vector3()
const localThumb = new Vector3()
export type Touch = 'touch' | 'stroke' | 'pinch' | 'wrap'
export type HandSide = 'left' | 'right'
export const belt = { x: 0.15, y: 0.123, z: 0.12 }

// One pose in game metres. Only semantic events may leave this object.
// An XR viewer pose is the view origin, not a measurement of the user's lips.
export class PlayerFrame {
  head = new Vector3()
  orientation = new Quaternion()
  forward = new Vector3()
  chest = new Vector3()
  hips = new Vector3()
  side = new Vector3()
  span = 0.36
  source: 'desktop' | 'head' | 'torso' | 'lost' = 'desktop'
  private last = new Vector3()
  private valid = false
  reset() {
    this.source = 'desktop'
    this.valid = false
  }
  sample(
    eyes: Vector3,
    q: Quaternion,
    dt: number,
    tracked: boolean,
    left?: Vector3,
    right?: Vector3,
    chest?: Vector3,
    hips?: Vector3,
  ) {
    this.head.copy(eyes)
    this.orientation.copy(q)
    if (!tracked) {
      this.source = 'lost'
      this.valid = false
      return
    }
    const observed = !!(
      left &&
      right &&
      chest &&
      hips &&
      left.distanceTo(right) > 0.18 &&
      left.distanceTo(right) < 0.65 &&
      chest.distanceTo(eyes) < 0.65 &&
      chest.distanceTo(hips) < 0.68 &&
      chest.y > hips.y + 0.055 &&
      left.distanceTo(chest) < 0.45 &&
      right.distanceTo(chest) < 0.45
    )
    const next = observed ? 'torso' : 'head'
    const snap = !this.valid || eyes.distanceTo(this.last) > 0.35
    const s = snap ? 1 : 1 - Math.exp(-dt * 13)
    if (observed) {
      across.subVectors(right!, left!).setY(0).normalize()
      direct.crossVectors(up, across).normalize()
      this.chest.lerp(chest!, s)
      this.hips.lerp(hips!, s)
    } else {
      // A short sideways glance should not swivel the entire rib cage.
      direct.set(0, 0, -1).applyQuaternion(q).setY(0)
      if (direct.lengthSq() < 0.12) direct.copy(this.valid ? this.forward : toward.set(0, 0, -1))
      direct.normalize()
      this.chest.lerp(v.copy(eyes).addScaledVector(up, -0.255).addScaledVector(direct, -0.045), s)
      this.hips.lerp(v.copy(eyes).addScaledVector(up, -0.56).addScaledVector(direct, -0.075), s)
    }
    this.span += ((observed ? clamp(left!.distanceTo(right!), 0.29, 0.5) : 0.36) - this.span) * s
    if (snap) this.forward.copy(direct)
    else {
      const turn = Math.atan2(this.forward.z * direct.x - this.forward.x * direct.z, this.forward.dot(direct))
      this.forward.applyAxisAngle(up, turn * (1 - Math.exp(-dt * (observed ? 14 : 4))))
    }
    this.side.crossVectors(this.forward, up).normalize()
    this.source = next
    this.valid = true
    this.last.copy(eyes)
  }
  desktop(eyes: Vector3, root: Vector3) {
    if (this.source !== 'desktop') return
    this.head.copy(eyes)
    this.forward.subVectors(root, eyes).setY(0).normalize()
    this.side.crossVectors(this.forward, up).normalize()
    this.orientation.setFromUnitVectors(direct.set(0, 0, -1), this.forward)
    this.chest.copy(eyes).addScaledVector(up, -0.255).addScaledVector(this.forward, -0.045)
    this.hips.copy(eyes).addScaledVector(up, -0.56).addScaledVector(this.forward, -0.075)
    this.span = 0.36
  }
  face(zone: string, out: Vector3) {
    if (zone === 'ear') out.set(0.102, -0.043, -0.025)
    else if (zone === 'cheek') out.set(0.063, -0.054, 0.002)
    else if (zone === 'brow') out.set(0, 0.046, -0.033)
    else out.set(0, -0.09, -0.025)
    return out.applyQuaternion(this.orientation).add(this.head)
  }
  lookingAt(root: Vector3) {
    toward.subVectors(root, this.head).setY(0).normalize()
    return toward.dot(v.set(0, 0, -1).applyQuaternion(this.orientation))
  }
  back(sign: number, waist: boolean, out: Vector3) {
    return out
      .copy(this.chest)
      .lerp(this.hips, waist ? 0.69 : 0.06)
      .addScaledVector(this.side, sign * this.span * (waist ? 0.37 : 0.39))
      .addScaledVector(this.forward, waist ? -0.077 : -0.085)
  }
}

export class Hand {
  palm = new Vector3()
  index = new Vector3()
  thumb = new Vector3()
  present = false
  fingers = false
  pointing = false
  grip?: boolean
  hit?: Hit
  action?: Exclude<Touch, 'wrap'>
  grabbing = false
  armed = false
  squeezed = false
  near = false
  age = 0
  pressure = 0
  travel = 0
  start = new Vector3()
  wrapSide = 0
  clear() {
    this.hit = this.action = undefined
    this.grabbing = false
    this.armed = this.squeezed = this.near = false
    this.age = this.pressure = this.travel = this.wrapSide = 0
  }
  input(palm: Vector3, index?: Vector3, thumb?: Vector3, matrix?: Matrix4, grip?: boolean) {
    if ((this.grip === undefined) !== (grip === undefined)) this.clear()
    this.present = true
    this.palm.copy(palm)
    this.fingers = !!(index && thumb)
    this.pointing = !!index
    this.grip = grip
    if (index) this.index.copy(index)
    if (thumb) this.thumb.copy(thumb)
    if (matrix) {
      this.palm.applyMatrix4(matrix)
      if (index) this.index.applyMatrix4(matrix)
      if (thumb) this.thumb.applyMatrix4(matrix)
    }
  }
}

// Narrow shell on the clothed abdomen. Points deep inside the mesh or
// behind it cannot trigger a pinch. Two palms must reach opposite flanks.
function skin(p: Vector3, allowance: number) {
  if (Math.abs(p.y) > belt.y || p.z < -0.045) return false
  const radial = Math.hypot(p.x / belt.x, p.z / belt.z)
  return radial >= 0.62 && radial <= 1 + allowance / belt.z
}
export class Contact {
  surface?: DeepSeekSurface
  player = new PlayerFrame()
  left = new Hand()
  right = new Hand()
  center = new Vector3()
  rotation = new Quaternion()
  debug = false
  enabled = true
  showHands = true
  wrapped = false
  reciprocated = false
  recent?: Touch
  private age = 99
  private wrapTime = 0
  private missing = 0
  private apart = 0
  private lock = 0
  private pulse = 0
  private origin = 0
  private which: Touch = 'touch'
  get reaction() {
    return this.pulse
  }
  get kind() {
    return this.which
  }
  get side() {
    return this.origin
  }
  get embracing() {
    return this.wrapped || this.wrapTime > 0
  }
  get atWaist() {
    return this.surface
      ? this.left.hit?.zone === 'apron' || this.right.hit?.zone === 'apron'
      : this.left.near || this.right.near
  }
  get active() {
    return this.left.near || this.right.near || this.embracing
  }
  begin() {
    this.left.present = this.right.present = false
  }
  reset(keepRecent = false) {
    this.begin()
    this.left.clear()
    this.right.clear()
    this.wrapped = false
    this.wrapTime = this.missing = this.apart = this.pulse = this.lock = 0
    // A recovery step releases the hands. The last event can still inform
    // the next line of dialogue, without replaying any physical response.
    if (keepRecent) this.age = Math.max(this.age, 1.3)
    else {
      this.age = 99
      this.recent = undefined
      this.reciprocated = false
    }
  }
  private fire(type: Touch, side: number) {
    this.reciprocated = false
    this.recent = this.which = type
    this.age = 0
    this.origin = side
    this.lock = type === 'wrap' ? 1.2 : 0.55
  }
  apron(type: Exclude<Touch, 'wrap'>, side: number) {
    if (this.enabled && !this.embracing && (!this.lock || type === 'pinch' || this.which === 'touch'))
      this.fire(type, side)
  }
  // On the live DeepSeek rig, accept only the visible garment or exposed skin.
  // Keep the compact belt for other rigs and for the two-palm wrap test.
  private inspectSurface(h: Hand, dt: number, surface: DeepSeekSurface) {
    const p = h.pointing ? h.index : h.palm
    const pad = h.grip !== undefined
    // A missing thumb can still leave a valid index touch. Reacquiring
    // the same hand closed must not turn that touch into a pinch.
    if (!pad && !h.fingers) h.armed = false
    const width = pad ? (h.grip ? 0 : 0.06) : h.fingers ? h.index.distanceTo(h.thumb) : Infinity
    if (width > 0.044) {
      h.squeezed = h.grabbing = false
      h.pressure = 0
    }
    if (h.grabbing && h.hit) {
      const { mesh, index } = h.hit
      const anchor = mesh.getVertexPosition(index, local).applyMatrix4(mesh.matrixWorld)
      if (p.distanceToSquared(anchor) < 0.102 ** 2) return
      h.clear()
      return
    }
    const hit = surface.near(p, h.near ? 0.033 : h.pointing ? 0.023 : 0.028)
    if (!hit || hit.zone === 'hand' || hit.zone === 'crown') {
      h.clear()
      return
    }
    if (hit.zone !== h.hit?.zone || (hit.side !== h.hit.side && !grabbable(hit.zone)))
      h.clear()
    h.hit = hit
    localIndex.subVectors(p, this.center).applyQuaternion(inverse)
    if (!h.near) h.start.copy(localIndex)
    h.near = true
    if (contactOnly(hit.zone)) return
    h.age += dt
    const cloth = grabbable(hit.zone)
    if (cloth && width > 0.044 && width < 0.105 && (pad || surface.near(h.thumb, 0.042)?.zone === hit.zone))
      h.armed = true
    const closed = cloth && width < 0.026 && (pad || surface.near(h.thumb, 0.033)?.zone === hit.zone)
    if (!closed) h.pressure = 0
    if (closed && !h.armed) h.squeezed = true
    if (closed && h.armed && !h.squeezed) {
      h.pressure += dt
      if (h.pressure >= 0.055) {
        h.armed = false
        h.squeezed = h.grabbing = true
        h.action = 'pinch'
      }
    }
    if (!closed && !h.squeezed) {
      const old = h.travel
      h.travel = Math.max(h.travel, h.start.distanceTo(localIndex))
      if (h.travel >= 0.052 && old < 0.052 && h.age >= 0.085) h.action = 'stroke'
      else if (h.age >= 0.052 && h.age - dt < 0.052) h.action = 'touch'
    }
    // Only the established abdominal gesture vocabulary goes to dialogue.
    if (hit.zone === 'apron' && h.action) this.apron(h.action, hit.side)
  }
  private flank(h: Hand) {
    if (!h.present) return 0
    local.subVectors(h.palm, this.center).applyQuaternion(inverse)
    const shell = Math.hypot(local.x / belt.x, local.z / belt.z)
    // Require a deliberate wrap to enter. Once the arms close, leave room
    // for both the visitor's tracking jitter and Mate's own weight shift.
    const hold = this.wrapped
    return Math.abs(local.y) < (hold ? 0.19 : 0.155) &&
      local.z < (hold ? 0.078 : 0.042) &&
      shell > (hold ? 0.48 : 0.66) &&
      shell < (hold ? 1.88 : 1.54) &&
      Math.abs(local.x) > (hold ? 0.05 : 0.073)
      ? Math.sign(local.x)
      : 0
  }
  private inspect(h: Hand, dt: number, side: number) {
    h.action = undefined
    if (!h.present || this.embracing) {
      h.clear()
      h.wrapSide = side
      return
    }
    h.wrapSide = side
    if (this.surface) {
      // A fingertip leaving a garment must not erase independent evidence
      // from the palm. In a hug the fingertips can be behind the avatar.
      this.inspectSurface(h, dt, this.surface)
      h.wrapSide = side
      return
    }
    if (!h.fingers) {
      h.near = h.armed = h.squeezed = false
      h.age = h.pressure = h.travel = 0
      return
    }
    localIndex.subVectors(h.index, this.center).applyQuaternion(inverse)
    localThumb.subVectors(h.thumb, this.center).applyQuaternion(inverse)
    const width = localIndex.distanceTo(localThumb)
    if (width > 0.044) {
      h.squeezed = false
      h.pressure = 0
    }
    const margin = h.near ? 0.04 : 0.025
    const on = skin(localIndex, margin)
    if (!on) {
      h.armed = h.near = false
      h.age = h.pressure = h.travel = 0
      return
    }
    if (!h.near) h.start.copy(localIndex)
    h.near = true
    h.age += dt
    if (width > 0.041 && width < 0.105 && skin(localThumb, 0.049)) h.armed = true
    const closed = width < 0.026 && skin(localThumb, 0.032)
    if (!closed) h.pressure = 0
    if (closed && !h.armed) h.squeezed = true
    if (closed && h.armed && !h.squeezed) {
      h.pressure += dt
      if (h.pressure >= 0.055) {
        h.squeezed = true
        h.armed = false
        if (!this.wrapped && (this.which !== 'pinch' || !this.lock))
          this.fire('pinch', Math.sign(localIndex.x))
      }
    }
    if (h.squeezed || closed || this.wrapped || h.wrapSide) return
    const old = h.travel
    h.travel = Math.max(h.travel, h.start.distanceTo(localIndex))
    if (h.travel >= 0.061 && old < 0.061 && h.age >= 0.09 && (!this.lock || this.which === 'touch'))
      this.fire('stroke', Math.sign(localIndex.x))
    else if (!this.lock && h.age >= 0.095 && h.age - dt < 0.095) this.fire('touch', Math.sign(localIndex.x))
  }
  // Each frame consumes a fresh set of hands. Only an established hold
  // gets a short grace interval for occlusion behind the character.
  update(dt: number, interactive: boolean) {
    this.age += dt
    this.lock = Math.max(0, this.lock - dt)
    if (this.age > 14 && !this.wrapped) {
      this.recent = undefined
      this.reciprocated = false
    }
    if (!this.enabled || !interactive) {
      this.reset(this.enabled && this.player.source !== 'lost')
      return
    }
    inverse.copy(this.rotation).invert()
    // Decide the two-hand gesture before either finger can fire a touch,
    // haptic or pinch during the confirmation interval.
    const left = this.flank(this.left)
    const right = this.flank(this.right)
    const around =
      left * right === -1 &&
      this.player.chest.distanceTo(this.center) < 0.9 &&
      this.player.lookingAt(this.center) > 0.22
    if (around) {
      this.missing = this.apart = 0
      this.wrapTime += dt
      if (!this.wrapped && this.wrapTime >= 0.16) {
        this.wrapped = true
        this.fire('wrap', 0)
      }
    } else {
      this.wrapTime = 0
      this.missing += dt
      // A hand that has just reappeared might be noisy. Missing frames
      // aren't evidence that two visible hands have actually moved apart.
      this.apart = this.left.present && this.right.present ? this.apart + dt : 0
      if (this.apart > 0.12 || this.missing > 0.22) this.wrapped = false
    }
    this.inspect(this.left, dt, left)
    this.inspect(this.right, dt, right)
    const duration = this.which === 'pinch' ? 0.74 : this.which === 'wrap' ? 1.3 : 0.96
    this.pulse = smoothstep(this.age, 0, 0.105) * (1 - smoothstep(this.age, 0.18, duration))
  }
}
