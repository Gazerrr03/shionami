// Metres relative to the headset. Moving the whole body, turning the
// virtual camera or teleporting must not look like a wave.
type Point = { x: number; y: number; z: number }
export class Wave {
  private last = -Infinity
  private until = -Infinity
  private x = 0
  private z = 0
  private direction = 0
  private previous = -Infinity
  private earlier = -Infinity

  sample(ms: number, hand: Point, head: Point) {
    if (ms < this.until) return false
    const x = hand.x - head.x,
      y = hand.y - head.y,
      z = hand.z - head.z
    const radius = Math.hypot(x, z)
    if (y < -0.24 || y > 0.38 || radius < 0.17 || radius > 0.91) {
      this.last = -Infinity
      return false
    }
    const fresh = ms - this.last > 270
    this.last = ms
    if (fresh) {
      this.direction = 0
      this.earlier = this.previous = -Infinity
    }
    // Project the motion onto the sideways axis of the current reach.
    // Only update the extreme on extension or a distinct change of direction.
    const delta = (this.x * z - this.z * x) / radius
    const sweep = !fresh && delta * this.direction <= 0 && Math.abs(delta) > 0.119
    if (fresh || sweep || delta * this.direction > 0) {
      this.x = x
      this.z = z
    }
    if (!sweep) return false
    // Time three successive sweeps. Waiting with the hand raised must
    // never split a single wave across two fixed detection windows.
    this.direction = Math.sign(delta)
    const span = ms - this.earlier
    this.earlier = this.previous
    this.previous = ms
    if (span < 310 || span > 1410) return false
    this.until = ms + 4900
    return true
  }
}
