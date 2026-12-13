import layout from './layout.json' with { type: 'json' }
import type { Spot } from './home'

const { shaft, levels } = layout.kagurazaka
const [cx, cz] = shaft.center
const gap = (shaft.gap * Math.PI) / 180,
  span = Math.PI * 2 - gap * 2
const levelAt = (height: number) => levels.findIndex((y) => Math.abs(y - height) < 0.24)

export function stairSample(flight: number, u: number, r = 0.593): Spot {
  const angle = gap + span * u
  const [bottom, top] = [levels[flight], levels[flight + 1]]
  const count = shaft.treads[flight]
  const step = Math.min(count, Math.max(0, u * count + 0.5))
  return [cx + r * Math.cos(angle), bottom + ((top - bottom) * step) / count, cz - r * Math.sin(angle)]
}

// The three turns sit directly above one another. The previous support,
// never the nearest storey to the camera, chooses a candidate. Smooth the
// camera's height through each tread centre. Only the shoes use discrete steps.
export function stairAt(x: number, z: number, previous: number) {
  const dx = x - cx,
    dz = cz - z,
    radius = Math.hypot(dx, dz)
  if (radius > shaft.outer + 0.224) return
  if (radius < 0.491) return null
  const angle = Math.atan2(dz, dx)
  const level = levelAt(previous)
  if (dx > 0.66 && Math.abs(dz) < 0.127 && level !== -1)
    return { height: levels[level], flight: -1, radius, step: 0 }
  if (radius > 0.728) return null
  if (Math.abs(angle) < 0.125)
    return level === -1 ? null : { height: levels[level], flight: -1, radius, step: 0 }
  const u = ((angle < 0 ? 2 * Math.PI + angle : angle) - gap) / span
  for (let i = 0; i < shaft.treads.length; i++) {
    const count = shaft.treads[i]
    const step = Math.max(0, Math.min(count, u * count + 0.5))
    const height = levels[i] + (step / count) * (levels[i + 1] - levels[i])
    if (Math.abs(height - previous) < 0.224) return { height, flight: i, radius, step }
  }
  return null
}

export const onStairs = (x: number, z: number) => Math.hypot(x - cx, z - cz) < shaft.outer
export function stable(x: number, z: number) {
  // Teleport never places a player on a tread or in the moving lane at a bend.
  return Math.hypot(x - cx, z - cz) > shaft.outer + 0.224
}
export function stairFoot(x: number, y: number, z: number) {
  const step = stairAt(x, z, y)
  if (!step || step.flight < 0) return
  const flight = step.flight,
    end = shaft.treads[flight]
  return {
    top: levels[flight + 1],
    rise: (levels[flight + 1] - levels[flight]) / end,
    run: (span * step.radius) / end,
    end,
    phase: end - step.step,
  }
}
