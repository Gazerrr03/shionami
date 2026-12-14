import { MathUtils, Quaternion, Vector3, type Object3D } from 'three'
import type { Mio } from './mio.ts'
import type { PlayerFrame } from './contact.ts'

const { clamp, smoothstep } = MathUtils
const up = new Vector3(0, 1, 0)
const worldQ = new Quaternion(),
  parentQ = new Quaternion(),
  delta = new Quaternion(),
  identity = new Quaternion()
const a = new Vector3(),
  b = new Vector3(),
  c = new Vector3(),
  d = new Vector3(),
  axis = new Vector3(),
  elbow = new Vector3()
const v = new Vector3(),
  aim = new Vector3(),
  pole = new Vector3()
const footL = new Vector3(),
  footR = new Vector3(),
  footQL = new Quaternion(),
  footQR = new Quaternion()
const wrist = new Vector3(),
  fingers = new Vector3(),
  balance = new Vector3()
const toWorld = (part: Object3D, out: Vector3) => part.getWorldPosition(out)

// Rotate a real, already retargeted joint in world space, preserving twist.
function turn(part: Object3D, from: Vector3, to: Vector3, weight: number, limit = Math.PI) {
  if (weight <= 0 || from.lengthSq() < 1e-9 || to.lengthSq() < 1e-9) return
  delta.setFromUnitVectors(from.normalize(), to.normalize())
  const angle = identity.angleTo(delta)
  if (angle < 1e-5) return
  delta.slerp(identity, 1 - weight * Math.min(1, limit / angle))
  part.parent!.getWorldQuaternion(parentQ)
  worldQ.copy(parentQ)
  part.quaternion.premultiply(parentQ.invert().multiply(delta).multiply(worldQ))
}

// Two real links with an anatomical bend direction. A distant target is
// clamped to the arm's reach. No bone scales or camera transforms change.
function chain(base: Object3D, hinge: Object3D, end: Object3D, goal: Vector3, hint: Vector3, weight: number) {
  toWorld(base, a)
  toWorld(hinge, b)
  toWorld(end, c)
  const upper = a.distanceTo(b),
    lower = b.distanceTo(c)
  axis.subVectors(goal, a)
  const len = clamp(axis.length(), Math.abs(upper - lower) + 0.001, upper + lower - 0.001)
  axis.normalize()
  const along = (upper * upper - lower * lower + len * len) / (2 * len)
  elbow
    .copy(hint)
    .addScaledVector(axis, -hint.dot(axis))
    .normalize()
    .multiplyScalar(Math.sqrt(Math.max(0, upper * upper - along * along)))
    .addScaledVector(axis, along)
  turn(base, b.sub(a), d.copy(elbow), weight)
  toWorld(hinge, b)
  toWorld(end, c)
  turn(hinge, c.sub(b), d.copy(a).addScaledVector(axis, len).sub(b), weight)
}

function placeFoot(actor: Mio, side: string, point: Vector3, rotation: Quaternion) {
  const k = actor.bones,
    foot = k['Foot' + side]
  pole.set(0, 0, 1).applyQuaternion(actor.quaternion)
  chain(k['Thigh' + side], k['Shin' + side], foot, point, pole, 1)
  foot.parent!.getWorldQuaternion(parentQ)
  // A high target can lift the heel. Pivot about the ball of the foot
  // rather than translating the whole foot off the floor.
  const rise = clamp(foot.getWorldPosition(a).y - point.y, 0, 0.055)
  foot.quaternion.copy(parentQ).invert().multiply(rotation)
  if (rise > 0.001) {
    const toe = k['Toe' + side]
    const lever = toWorld(toe, b).sub(a)
    const length = lever.length()
    d.copy(lever).applyQuaternion(worldQ.copy(actor.quaternion).invert())
    d.y = Math.max(-length + 0.002, d.y - rise)
    d.z = Math.sqrt(Math.max(0.001, length * length - d.y * d.y - d.x * d.x))
    d.applyQuaternion(actor.quaternion)
    turn(foot, lever, d, 1, 0.51)
  }
}

export class ContactFit {
  goal = [new Vector3(), new Vector3()]
  actual = [new Vector3(), new Vector3()]
  count = 0
  distance = Infinity
  smallest = Infinity
  reached = false
  touching = false
  private stable = 0
  private smooth = [new Vector3(), new Vector3()]
  private primed = false
  reset() {
    this.distance = this.smallest = Infinity
    this.reached = this.touching = this.primed = false
    this.count = this.stable = 0
  }
  private target(i: number, dt: number) {
    const t = this.smooth[i]
    if (!this.primed) t.copy(this.goal[i])
    return t.lerp(this.goal[i], 1 - Math.exp(-dt * 25))
  }
  // Run after the listening clip and gesture retargeting so their transforms
  // cannot overwrite the contact. Grip strength is independent of gait.
  solve(
    actor: Mio,
    viewer: PlayerFrame,
    age: number,
    remaining: number,
    dt: number,
    returned: boolean,
  ) {
    const k = actor.bones
    const fade = smoothstep(remaining, 0, 0.53)
    const w = smoothstep(age, 0, 0.65) * fade
    this.count = 0
    this.touching = false
    if (w < 0.0001) return
    toWorld(k.FootL, footL)
    toWorld(k.FootR, footR)
    k.FootL.getWorldQuaternion(footQL)
    k.FootR.getWorldQuaternion(footQR)
    // Give the two heads room. Transfer weight, then bring each shoulder
    // forward on its own beat before closing the arms around the back.
    k.Spine.rotateZ(-0.19 * w)
    k.Chest.rotateZ(-0.13 * w)
    k.Neck.rotateZ(0.115 * w)
    k.Head.rotateY(-0.22 * w)
    k.Chest.rotateX(0.12 * w)
    const height = viewer.chest.y - actor.position.y - 1.29
    k.Hips.position.addScaledVector(
      balance.set(0.025, clamp(height * 0.48, -0.14, 0.022), 0.056),
      w,
    )
    for (const side of ['L', 'R']) {
      const sign = side === 'L' ? 1 : -1
      const i = this.count++
      const close = smoothstep(age, side === 'L' ? 0.045 : 0.145, side === 'L' ? 0.68 : 0.79) * fade
      viewer.back(sign, this.goal[i])
      if (returned) this.goal[i].addScaledVector(viewer.side, -sign * 0.014)
      aim.copy(this.target(i, dt))
      // An outside arc prevents the forearms from cutting through the torso.
      aim
        .addScaledVector(viewer.side, sign * 0.137 * (1 - close))
        .addScaledVector(viewer.forward, 0.125 * (1 - close))
      aim.y += (1 - close) * 0.035
      const shoulder = k['Shoulder' + side],
        upper = k['UpperArm' + side],
        lower = k['Forearm' + side],
        hand = k['Hand' + side]
      toWorld(shoulder, a)
      turn(shoulder, toWorld(upper, b).sub(a), c.copy(aim).sub(a), close, 0.41)
      fingers
        .copy(viewer.forward)
        .multiplyScalar(-0.62)
        .addScaledVector(viewer.side, -sign * 0.78)
        .normalize()
      wrist.copy(aim).addScaledVector(fingers, -0.054)
      pole
        .copy(viewer.side)
        .multiplyScalar(sign * 0.92)
        .addScaledVector(up, -0.38)
      chain(upper, lower, hand, wrist, pole, close)
      hand.getWorldQuaternion(worldQ)
      turn(hand, v.copy(up).applyQuaternion(worldQ), d.copy(fingers), close)
      hand.localToWorld(this.actual[i].set(0, 0.054, 0))
    }
    placeFoot(actor, 'L', footL, footQL)
    placeFoot(actor, 'R', footR, footQR)
    this.distance = 0
    for (let i = 0; i < this.count; i++)
      this.distance = Math.max(this.distance, this.actual[i].distanceTo(this.goal[i]))
    this.primed = true
    this.smallest = Math.min(this.smallest, this.distance)
    const threshold = 0.061
    this.stable = w > 0.85 && this.distance < threshold ? this.stable + dt : 0
    this.touching = this.stable >= 0.083
    this.reached ||= this.touching
  }
}
