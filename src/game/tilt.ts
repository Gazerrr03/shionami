import { Euler, MathUtils, Quaternion, Vector3 } from 'three'

const forward = new Vector3()
const up = new Vector3(0, 1, 0)
const head = new Euler()

// A headset tells us which way it faces, not what the wearer is looking at.
// Yaw cancels out of the roll. Looking down at the controls isn't a cue.
export function facingRoll(pose: Quaternion, yaw: number, toward: Vector3) {
  forward.set(0, 0, -1).applyQuaternion(pose).applyAxisAngle(up, yaw)
  if (forward.dot(toward) <= 0.97 * toward.length()) return
  return head.setFromQuaternion(pose, 'YXZ').z
}

// A single, delayed response, even if the visitor keeps their head tilted.
// Require a fresh neutral pose after every interruption or change of focus.
export class HeadTilt {
  private neutral = 0
  private dwell = 0
  private age = Infinity
  private angle = 0

  update(dt: number, roll?: number) {
    this.age += dt
    if (roll === undefined) {
      this.neutral = this.dwell = this.angle = 0
      return 0
    }
    if (this.age < 3.5) return this.angle * (1 - MathUtils.smoothstep(this.age, 1, 1.77))
    const size = Math.abs(roll)
    if (size < 0.085) this.neutral += dt
    else if (this.neutral < 0.16 || size > 0.53) this.neutral = 0
    if (this.neutral < 0.16 || size < 0.18 || this.dwell * roll < 0) this.dwell = 0
    else this.dwell += Math.sign(roll) * dt
    if (Math.abs(this.dwell) < 0.26) return 0
    this.neutral = this.dwell = this.age = 0
    this.angle = MathUtils.clamp(roll * 0.48, -0.136, 0.136)
    return this.angle
  }
}
