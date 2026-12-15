import type { Spot } from './home'
import { stairSample } from './spiral.ts'
import { ground, clearLine } from './walk.ts'
import layout from './layout.json' with { type: 'json' }

// The view is a safe place to stand one stride behind DeepSeek. A player can walk
// there, aim a teleport, or explicitly take the offered cut. Never steer an HMD.
type Landing = { stop: Spot; view: Spot; via?: Spot[] }
const up = (x: number, z: number): Spot => [x, ground(x, z, layout.storey)!, z]
const down = (x: number, z: number): Spot => [x, ground(x, z, 0)!, z]
// Travel through the side opening and around the actual 18 treads. A
// front-to-back wait at each landing keeps both paths out of the railing.
const turn = Array.from({ length: 37 }, (_, i) => stairSample(0, 1 - i / 36))
export const departure = { feet: up(3.735, 1.276), partner: up(2.864, 0.094) }

export const promenade: Landing[] = [
  { stop: up(3.221, -0.73), view: up(3.112, 0.398) },
  {
    stop: down(3.424, -0.73),
    view: down(2.105, -0.73),
    via: [up(2.003, -0.73), ...turn, down(2.003, -0.73)],
  },
  { stop: down(2.546, 0.102), view: down(3.234, -0.764), via: [down(3.416,.108)] },
  { stop: down(2.179, 1.273), view: down(2.461, 0.172) },
  { stop: down(2.152, 2.482), view: down(2.152, 1.336) },
  { stop: down(2.152, 4.019), view: down(2.152, 2.559) },
  { stop: down(2.156, 7.815), view: down(2.15, 6.358) },
  { stop: down(2.631, 10.735), view: down(2.372, 9.315) },
  { stop: down(2.416, 13.43), view: down(2.566, 12.016) },
  { stop: down(1.824, 16.12), view: down(2.766, 15.024) },
]

export class Stroll {
  trail?: Trail
  pace = 1
  paused = false
  private index = -1
  private rest = 0
  private near = false
  finished = false
  get waiting() {
    if (this.paused || this.finished || this.near || this.index < 0 || this.rest < 0.9) return
    return promenade[this.index].view
  }
  get state() {
    return this.paused ? 'paused' : this.waiting ? 'waiting' : 'leading'
  }
  // Called only when the actor has reached a stopping point. The real
  // distance matters, not how long it took or which input device was used.
  proceed(dt: number, [x, y, z]: Spot) {
    if (this.paused || this.finished) return []
    this.rest += dt
    const step = promenade[this.index]
    if (!step && this.rest < 1.37) return []
    if (step) {
      const [a, b, c] = step.stop
      this.near =
        Math.hypot(x - a, z - c) <= 2.02 && Math.abs(y - b) <= 1.78 && clearLine([x, y, z], step.stop)
      if (this.index === promenade.length - 1 && this.rest < 1.78) return []
      if (!this.near || (this.rest > 0.48 && this.rest < 2.23)) return []
    }
    this.rest = 0
    const next = promenade[++this.index]
    if (!next) {
      this.finished = true
      return []
    }
    return [...(next.via ?? []), next.stop]
  }
}

// On a flat screen a visitor can choose a continuous tracking shot. Walk
// along the ground already crossed by DeepSeek rather than cutting a diagonal
// through the banister. Only the last stride is needed.
const gap = (a: Spot, b: Spot) => Math.hypot(a[0] - b[0], a[2] - b[2])
export class Trail {
  private points: Spot[]
  private distance: number
  private length: number
  constructor(eye: Spot, partner: Spot) {
    this.points = [eye, partner]
    this.distance = this.length = gap(eye, partner)
  }
  advance(partner: Spot): Spot {
    const points = this.points
    const step = gap(points.at(-1)!, partner)
    if (step > 0.0001) {
      points.push(partner)
      this.length += step
    }
    let edge = gap(points[0], points[1])
    while (points.length > 2 && this.length - edge >= this.distance) {
      this.length -= edge
      points.shift()
      edge = gap(points[0], points[1])
    }
    const [a, b] = points,
      f = (this.length - this.distance) / edge
    return [a[0] + f * (b[0] - a[0]), a[1] + f * (b[1] - a[1]), a[2] + f * (b[2] - a[2])]
  }
}
