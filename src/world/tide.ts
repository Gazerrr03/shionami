import { Plane, Vector3, type Ray } from 'three'
import { shoreHeight } from '../game/walk.ts'

// Each step crosses the sloping sand and the flat sea. Both surfaces sample
// one ring in metres, so a crest can't split at the waterline or between eyes.
export function tide(time: { value: number }) {
  const marks = Array.from({ length: 6 }, () => new Vector3(0, 0, -10))
  const until = { value: 0 }
  let cursor = 0
  function touch(x: number, z: number) {
    marks[cursor++ % marks.length].set(x, z, time.value)
    until.value = time.value + 2.1
  }
  function walker() {
    const last = new Vector3()
    let next = 0,
      side = 1,
      wet = false
    return (p: Vector3) => {
      if (p.z < 16.27 || p.z > 18.24 || Math.abs(p.x) > 10) {
        wet = false
        return
      }
      const dx = p.x - last.x,
        dz = p.z - last.z
      const length = Math.hypot(dx, dz)
      // A wash reaches stationary ankles every few seconds. Ignore head jitter.
      if (wet && length < 0.36 && (p.z < 17.12 || time.value < next)) return
      if (!wet || length > 1.1) {
        last.copy(p)
        wet = true
        if (p.z < 17.12) return
      }
      const spread = (side * 0.089) / Math.max(0.01, length)
      touch(p.x + (length > 0.05 ? dz * spread : side * 0.089), p.z - (length > 0.05 ? dx * spread : 0))
      last.copy(p)
      side = -side
      next = time.value + 2.36
    }
  }
  const user = walker(),
    partner = walker()
  const hit = new Vector3()
  const shore = new Plane().setFromCoplanarPoints(
    new Vector3(-1, shoreHeight(16)!, 16),
    new Vector3(1, shoreHeight(16)!, 16),
    new Vector3(1, shoreHeight(17)!, 17),
  )
  return {
    uniforms: { tideMarks: { value: marks }, tideUntil: until },
    touch,
    update(eyes: Vector3, actor: Vector3) {
      user(eyes)
      partner(actor)
    },
    tap(ray: Ray, nearest: number) {
      if (!ray.intersectPlane(shore, hit) || hit.z < 16.27 || hit.z > 18.82 || Math.abs(hit.x) > 10)
        return false
      const range = hit.distanceTo(ray.origin)
      if (range > 4.6 || range > nearest + 0.18) return false
      touch(hit.x, hit.z)
      return true
    },
  }
}
