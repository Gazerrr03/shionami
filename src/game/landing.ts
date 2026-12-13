import type { Spot } from './home'
import { stable } from './spiral.ts'
import { ground, clearLine } from './walk.ts'

type Vec = { x: number; y: number; z: number }
export function reachable(from: Spot, to: Spot, actor: Spot) {
  if (!stable(to[0], to[2]) || ground(to[0], to[2], to[1]) === null) return false
  const dx = to[0] - from[0],
    dz = to[2] - from[2],
    length2 = dx * dx + dz * dz
  if (length2 < 0.38 ** 2 || length2 > 4.32 ** 2 || !clearLine(from, to)) return false
  const part = ((actor[0] - from[0]) * dx + (actor[2] - from[2]) * dz) / length2
  const t = Math.max(0, Math.min(1, part))
  const vertical = Math.abs(actor[1] - (from[1] + (to[1] - from[1]) * t))
  if (vertical < 1.35 && Math.hypot(actor[0] - from[0] - dx * t, actor[2] - from[2] - dz * t) < 0.55)
    return false
  return true
}

// Scale the controller ray to a short ballistic arc and intersect the same
// height field used by footsteps. No per-frame mesh ray casts while aiming.
export function destination(from: Spot, start: Vec, dir: Vec, actor: Spot) {
  const end: Spot = [start.x, from[1], start.z]
  const speed = 4.47,
    vy = dir.y * speed
  let duration = 0,
    valid = false
  for (let i = 0; i < 4; i++) {
    duration = Math.min(0.84, (vy + Math.sqrt(vy * vy + 19.62 * Math.max(0, start.y - end[1]))) / 9.81)
    end[0] = start.x + speed * duration * dir.x
    end[2] = start.z + speed * duration * dir.z
    const y = ground(end[0], end[2], from[1])
    if (y === null) break
    valid = Math.abs(y - end[1]) < 0.015
    end[1] = y
    if (valid) break
  }
  const canLand = valid && dir.y < 0.19 && start.y > from[1] + 0.15 && reachable(from, end, actor)
  return { end, duration, canLand }
}
