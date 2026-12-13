import { MathUtils, Vector4 } from 'three'

const { smoothstep } = MathUtils
// Azimuth (positive toward screen right), elevation in radians. The lighthouse
// lantern is at (.502, .125) as seen from the shore. Both eyes share the sky.
const trails = [
  { start: 4.7, duration: 1.52, x: 0.726, y: 0.467, length: 0.355, light: 0.67 },
  { start: 7.2, duration: 1.24, x: 0.629, y: 0.554, length: 0.214, light: 0.41 },
  { start: 8.97, duration: 2.19, x: 0.782, y: 0.528, length: 0.546, light: 1 },
]

export class Stars {
  readonly streak = new Vector4(0, 0, 0, 0)
  private elapsed = 0
  private seen = false
  private running = false
  get active() {
    return this.running
  }
  get looking() {
    return this.elapsed > 1.3 && this.running
  }
  lift = 0
  point = 0
  start() {
    this.stop()
    this.running = true
  }
  stop() {
    this.running = this.seen = false
    this.elapsed = this.point = this.lift = this.streak.w = 0
  }
  // Wait for the player to face the bay. No camera rotation or gaze data
  // is requested from the agent. Only a single witnessed event can be sent.
  tick(dt: number, facing: boolean, still: boolean) {
    if (!this.running) return false
    if (this.elapsed >= 3.13 && this.elapsed < 4.7 && !facing) return false
    const t = (this.elapsed += dt)
    if (t > 13.8) {
      this.stop()
      return false
    }
    this.point = still ? 0 : smoothstep(t, 3.3, 4.5) * (1 - smoothstep(t, 6.1, 7.74))
    this.lift = smoothstep(t, 1.77, 3.12) * (1 - smoothstep(t, 11.45, 13.65))
    this.streak.w = 0
    if (still) {
      const glow = smoothstep(t, 4.8, 6.1) * (1 - smoothstep(t, 10.3, 12.1))
      this.streak.set(0.389, 0.275, 0.31, glow * 0.82)
    } else {
      for (const line of trails) {
        const age = (t - line.start) / line.duration
        if (age <= 0 || age >= 1.2) continue
        const d = Math.min(1, age) * line.length
        const power = smoothstep(age, 0, 0.18) * (1 - smoothstep(age, 0.7, 1.2))
        this.streak.set(line.x - d * 0.811, line.y - d * 0.585, Math.min(0.33, d), power * line.light)
      }
    }
    if (!this.seen && facing && this.streak.w > 0.42) {
      this.seen = true
      return true
    }
    return false
  }
}
