import { MathUtils, type Vector3 } from 'three'
import plan from './layout.json' with { type: 'json' }
import { shoreHeight } from './walk.ts'

import { stairFoot } from './spiral.ts'
const { porch } = plan
const { clamp, lerp, smoothstep } = MathUtils
// The headset travels over a ramp. Her ankle has to clear the back edge
// of a real tread before the foot can drop to the next one. The phase
// comes from position, so slowing down never skips a step.
export function descent({ x, y, z }: Vector3, settle = 0) {
  const indoor = stairFoot(x, y, z)
  if (!indoor && (z < 4 || z > 5.7 || y > 1)) return
  const span = indoor?.run ?? porch.run
  const p = indoor?.phase ?? (z - porch.edge) / span + 0.5
  const end = indoor?.end ?? 3
  const blend = smoothstep(p, -0.87, -0.12) * (1 - smoothstep(p, end + 0.69, end + 1.29))
  if (!blend) return
  const height = (i: number) =>
    indoor
      ? indoor.top - clamp(i, 0, end) * indoor.rise
      : Math.max(porch.paving, -Math.max(i, 0) * porch.rise)
  const k = Math.round(p)
  // When asked to wait mid-stride, keep one foot planted. Bring the
  // other shoe back along its arc before setting it on the same tread.
  const v = lerp(p - k + 0.5, 0.411, smoothstep(settle, 0, 0.64))
  const plant = smoothstep(settle, 0.45, 1)
  const moving = height(p) + 0.851 - (indoor ? 0.078 : 0.058) * Math.sin(Math.PI * p) ** 2
  const pelvis = lerp(moving, height(k) + 0.855, plant)
  return {
    blend,
    phase: (p * 0.5 + 1.25) % 1,
    lift: pelvis - y - 0.889,
    foot(side: number) {
      let contact = k,
        sole = height(k),
        pitch = 0
      if ((k % 2 === 0) === side > 0) {
        contact = k - 1 + 2 * smoothstep(v, 0, 0.822)
        const arc = Math.sin(Math.PI * v)
        const passing = lerp(height(k - 1), height(k), smoothstep(v, 0.35, 0.63))
        const swing = lerp(passing, height(k + 1), smoothstep(v, 0.724, 0.995)) + 0.062 * arc
        sole = lerp(swing, height(k), plant)
        pitch = 0.154 * arc * (1 - plant)
      }
      return { reach: (contact - p) * span, drop: pelvis - sole - 0.084, pitch }
    },
  }
}

// Small changes in height need a contact point but no separate animation.
// The runner, drain cover and kerb are higher than the smooth travel surface.
export function footing(z: number, yaw: number, side: number, reach: number) {
  const front = Math.cos(yaw),
    across = -Math.sin(yaw)
  const ankle = z + front * reach + across * side * 0.113
  if (z > 10.35) {
    const y = (d: number) => shoreHeight(ankle + d)!
    const grade = (y(0.065) - y(-0.065)) / 0.13
    return {
      sole: y(0) + 0.084 * (Math.hypot(1, grade) - 1),
      pitch: -Math.atan(grade * front),
      roll: Math.atan(grade * across),
    }
  }
  const half = 0.132 * Math.abs(front) + 0.071 * Math.abs(across)
  const center = ankle + 0.05 * front
  const lower = center - half,
    upper = center + half
  function spans(a: number, b: number) {
    return smoothstep(upper, a - 0.086, a) * (1 - smoothstep(lower, b, b + 0.087))
  }
  const street =
    -0.329 +
    0.09 * spans(6.538, 6.776) +
    0.022 * (spans(6.98, 7.093) + spans(8.855, 8.97)) -
    0.129 * smoothstep(lower, 9.01, 9.13)
  const sole = z < 4 ? 0.035 * spans(2.316, 3.611) : z < 6.74 ? Math.max(porch.paving, street) : street
  return { sole, pitch: 0, roll: 0 }
}
