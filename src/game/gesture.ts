import { Euler, MathUtils, Matrix4, Quaternion, Vector3, type Object3D } from 'three'
import { reachWrist } from './arms.ts'
import type { Mood } from './home'

const { smoothstep } = MathUtils
const point = new Vector3(),
  hint = new Vector3(),
  wrist = new Quaternion()
const y = new Vector3(0, 1, 0)
const fingers = new Vector3(0.781, -0.625, 0.018).normalize()
const normal = new Vector3(0, 0, 1)
const thumb = new Vector3().crossVectors(normal, fingers).normalize()
const handToHeart = new Quaternion()
  .setFromRotationMatrix(
    new Matrix4().makeBasis(new Vector3().crossVectors(fingers, thumb), fingers, thumb),
  )
  .multiply(new Quaternion().setFromAxisAngle(y, 0.28))
const openPalm = new Quaternion().setFromEuler(new Euler(-1.82, -1.53, 0))
const tilt = new Quaternion()

// One accent on the first breath of a reply, never on each streamed clause.
// A hand already busy with an object or another person has priority.
export class Gesture {
  private kind?: 'care' | 'bright'
  private time = 0
  private stop = 0
  amount = 0
  start(mood: Mood) {
    if (this.kind || !(mood === 'care' || mood === 'bright')) return false
    this.kind = mood
    this.time = this.stop = 0
    return true
  }
  release() {
    if (this.kind && !this.stop) this.stop = this.time || 0.001
  }
  reset() {
    this.kind = undefined
    this.amount = 0
  }
  update(dt: number, free: boolean) {
    if (!this.kind) return
    if (!free) this.release()
    const t = (this.time += dt)
    const warm = this.kind === 'care'
    const ease = smoothstep(t, 0.08, warm ? 0.91 : 0.61)
    const returnArm = this.stop ? smoothstep(t - this.stop, 0, 0.33) : 0
    const end = warm ? smoothstep(t, 2.44, 3.28) : smoothstep(t, 1.33, 2.07)
    this.amount = ease * (1 - Math.max(end, returnArm))
    if (end === 1 || returnArm === 1) this.kind = undefined
  }
  pose(side: number, compact: boolean, upper: Object3D, lower: Object3D, hand: Object3D) {
    if (!this.amount) return
    if (this.kind === 'care') {
      if (side !== 1) return
      // Clear the small bag on this hip on the way up and down.
      const arc = Math.sin(Math.PI * this.amount)
      upper.rotation.z += 0.32 * arc
      point.set(0.156 + 0.112 * arc, 0.021 + 0.005 * Math.sin(this.time * 3.3), 0.205 + 0.061 * arc)
      hint.set(0.803 + arc, -1, 0.216)
      wrist.copy(handToHeart)
    } else {
      if (side !== -1) return
      const beat = Math.sin((this.time - 0.44) * 5.19)
      if (compact) point.set(-0.133, 0.104 + 0.017 * beat, 0.314)
      else point.set(-0.246, -0.039 + 0.021 * beat, 0.372)
      hint.set(-0.719, -1, -0.12)
      wrist
        .setFromAxisAngle(y, 0.56)
        .multiply(openPalm)
        .multiply(tilt.setFromAxisAngle(y, -0.14 * beat))
    }
    reachWrist(upper, lower, hand, point, hint, wrist, this.amount)
  }
}
