import { MathUtils, Object3D, Quaternion, Vector3 } from 'three'
import { reachWrist } from './arms.ts'

const hint = new Vector3(-0.74, -1, 0.06)
const x = new Vector3(1, 0, 0),
  y = new Vector3(0, 1, 0),
  turn = new Quaternion(),
  wrist = new Quaternion()
const target = new Vector3(),
  desired = new Vector3()
const { damp, clamp, smoothstep } = MathUtils

// Only the companion's free arm moves. A tracked hand supplies a point,
// never a joint constraint on the player. Loss of tracking means release.
export class Palm {
  private life = 0
  private grace = 0
  private pressed = false
  private closest = Infinity
  private tip = new Vector3()
  private center = new Vector3()
  private drift = new Vector3()
  private compact = false
  reach = 0
  curl = 0
  connected = false
  side: 'L' | 'R' = 'L'
  lift = 0
  private raised = false
  met = false
  get offered() {
    return this.life > 0
  }
  get ready() {
    return this.offered && this.reach > 0.78
  }

  invite(side: 'L' | 'R' = 'L', raised = false) {
    this.stop()
    this.side = side
    this.raised = raised
    this.life = 12
  }
  stop() {
    this.lift = 0
    this.life = this.grace = 0
    this.pressed = this.connected = this.met = false
    this.closest = Infinity
  }
  press() {
    if (!this.ready) return false
    this.pressed = true
    return true
  }
  release() {
    if (this.pressed) this.stop()
  }
  touch(point: Vector3, palm: Vector3) {
    if (!this.ready) return false
    const d = point.distanceToSquared(palm)
    if (d > (this.connected ? 0.119 : 0.082) ** 2) return false
    if (d < this.closest) {
      this.tip.copy(point)
      this.closest = d
    }
    return true
  }

  update(dt: number, chest: Object3D, compact: boolean, eyeLevel: number) {
    this.met = false
    if (!this.offered && this.reach === 0) return
    if (this.pressed || this.closest < Infinity) {
      this.grace = 0.16
      this.met = !this.connected
      this.connected = true
    } else if (this.connected) {
      this.grace -= dt
      if (this.grace <= 0) this.stop()
    } else this.life = Math.max(0, this.life - dt)
    this.reach = clamp(this.reach + (this.offered ? 1.81 : -2.14) * dt, 0, 1)
    this.curl = damp(this.curl, this.connected ? 1 : 0, 10, dt)
    if (!this.reach) {
      this.curl = 0
      this.drift.set(0, 0, 0)
      return
    }
    this.compact = compact
    if (compact) this.center.set(-0.058, 0.215, 0.365)
    else if (this.raised) this.center.set(-0.185, clamp(eyeLevel - 1.29, -0.09, 0.31), 0.45)
    else this.center.set(-0.211, clamp(eyeLevel - 1.355, -0.133, 0.258), 0.544)
    if (this.side === 'R') this.center.x *= -1
    this.center.y += this.lift
    desired.set(0, 0, 0)
    if (this.closest < Infinity) {
      chest.worldToLocal(desired.copy(this.tip))
      desired.sub(this.center)
      desired.y -= 0.031
      desired.clampLength(0, 0.102)
    }
    this.drift.lerp(desired, 1 - Math.exp(-12 * dt))
    this.closest = Infinity
  }
  pose(upper: Object3D, lower: Object3D, hand: Object3D) {
    if (!this.reach) return
    const grip = this.curl
    // Angle the open palm up toward the eyes, then relax the wrist.
    const mirror = this.side === 'L' ? 1 : -1
    wrist
      .setFromAxisAngle(y, 0.64 * mirror)
      .multiply(turn.setFromAxisAngle(x, -Math.PI / 2 - 0.144 - 0.059 * grip))
      .multiply(turn.setFromAxisAngle(y, (-Math.PI / 2 + 0.042) * mirror))
    hint.x = (this.compact ? -0.91 : -0.72) * mirror
    target.set(0, 0.067, 0).applyQuaternion(wrist).add(this.center).add(this.drift)
    target.y -= grip * 0.018
    reachWrist(upper, lower, hand, target, hint, wrist, smoothstep(this.reach, 0, 1))
  }
}
