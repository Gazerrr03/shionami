import type { BodyRig } from './body-rig.ts'
import { Group, MathUtils } from 'three'
import { clearLine, ground, routeTo } from './walk.ts'
import { descent, footing } from './descent.ts'
import type { Spot } from './home'
import type { Stroll } from './stroll.ts'

const { clamp, damp } = MathUtils
const tau = 2 * Math.PI
const angle = (r: number) => Math.atan2(Math.sin(r), Math.cos(r))

// One trip is tied to the point where the player called. No perpetual following.
export class Gait {
  // Scenes supply the local terrain. Invitations,
  // turns, stopping, footfalls and active motion plans all use the same path.
  navigation?: {
    routeTo: (from: Spot, to: Spot, radius: number) => Spot[] | null
    clearLine: (from: Spot, to: Spot) => boolean
    move: (from: Spot, dx: number, dz: number) => Spot
  }
  private pace = 1
  private givingWay = false
  private path: Spot[] = []
  private speed = 0
  private phase = 0
  private slope = 0
  private treads: ReturnType<typeof descent>
  private parked = false
  private settle = 0
  private sinceStep = 1
  landed?: 'ShoeL' | 'ShoeR'
  weight = 0
  stroll?: Stroll
  private root: Group
  private legSize?: ReturnType<BodyRig['lengths']>[]
  constructor(root: Group) {
    this.root = root
  }
  bindRig(rig: BodyRig) {
    this.legSize = [rig.lengths('R'), rig.lengths('L')]
  }
  get moving() {
    return this.path.length > 0 && !this.stroll?.paused
  }
  get onSteps() {
    return !!this.treads
  }
  get onRoute() {
    return this.parked || !!this.stroll
  }
  stop(mode?: 'relocate') {
    this.parked = mode !== 'relocate' && this.onRoute
    if (!this.parked) {
      this.treads = undefined
      this.settle = this.weight = 0
    }
    this.stroll = undefined
    this.speed = 0
    this.path = []
    this.pace = 1
    this.givingWay = false
  }
  clearLine(a: Spot, b: Spot, actor = false) {
    return this.navigation ? this.navigation.clearLine(a, b) : clearLine(a, b, actor)
  }
  // Refreshing the next stretch of a walk must not reset the current stride.
  proceed(path: Spot[], pace: number, givingWay = false) {
    this.path = path
    this.pace = pace
    this.givingWay = givingWay
  }
  invite(to: Spot, radius = 1.16) {
    const { x, y, z } = this.root.position
    const route = (this.navigation?.routeTo ?? routeTo)([x, y, z], to, radius)
    this.stop(route?.length ? 'relocate' : undefined)
    this.path = route ?? []
    return route !== null
  }
  // The navigation grid is coarser than a hand. End a checked path with
  // one short step along its final approach, without aiming past the user.
  approach(to: Spot, radius: number) {
    const { x, y, z } = this.root.position
    const route = (this.navigation?.routeTo ?? routeTo)([x, y, z], to, Math.max(0.53, radius))
    if (!route) return false
    const a = route.at(-1) ?? [x, y, z]
    const distance = Math.hypot(a[0] - to[0], a[2] - to[2])
    if (distance > radius + 0.005) {
      const s = radius / distance
      const end: Spot = [to[0] + (a[0] - to[0]) * s, a[1], to[2] + (a[2] - to[2]) * s]
      if (!this.clearLine(a, end, true)) return false
      route.push(end)
    }
    this.stop('relocate')
    this.path = route
    return true
  }
  // Only used for a short, already traversed and collision-checked step.
  backstep(to: Spot) {
    if (this.moving || this.onRoute) return false
    this.path = [to]
    return true
  }
  step(dt: number, viewer: Spot, clearance = 0.71, backing = false) {
    const before = this.phase < 0.5
    const pace = this.stroll?.pace ?? this.pace
    this.landed = undefined
    const pause = this.parked || !!this.stroll?.paused
    if (this.stroll && !pause && !this.path.length) this.path = this.stroll.proceed(dt, viewer)
    // Reverse the settling motion before advancing across the next riser.
    this.settle = this.treads ? clamp(this.settle + dt * (pause ? 2.8 : -4), 0, 1) : 0
    const pos = this.root.position,
      waypoint = pause || this.settle > 0 ? undefined : this.path[0]
    let uphill = 0
    if (waypoint) {
      const dx = waypoint[0] - pos.x,
        dz = waypoint[2] - pos.z
      const gap = Math.hypot(dx, dz)
      const turn = angle(Math.atan2(dx, dz) + (backing ? Math.PI : 0) - this.root.rotation.y)
      this.root.rotation.y += clamp(turn, -3.52 * dt, 3.52 * dt)
      // While leading, the player can follow close behind. Stop if they
      // overtake DeepSeek and stand in her way, not when they catch up to her.
      const close =
        Math.abs(pos.y - viewer[1]) < 0.52 &&
        Math.hypot(pos.x - viewer[0], pos.z - viewer[2]) < clearance &&
        ((!this.stroll && !this.givingWay) || (viewer[0] - pos.x) * dx + (viewer[2] - pos.z) * dz > 0)
      const ramp = Math.abs(waypoint[1] - pos.y) > 0.078
      const speed =
        Math.abs(turn) > (this.stroll ? 0.23 : 0.755)
          ? 0
          : backing || (clearance < 0.71 && gap < 0.45)
            ? 0.48
            : this.treads && pos.z < 0
              ? 0.486
              : ramp
                ? 0.74
                : 1.24
      this.speed = damp(this.speed, speed * pace, 11, dt)
      const step = Math.min(gap, dt * this.speed)
      const f = gap > 0 ? step / gap : 1
      const x = pos.x + dx * f,
        z = pos.z + dz * f
      const next = this.navigation?.move([pos.x, pos.y, pos.z], dx * f, dz * f)
      const y = next ? next[1] : ground(x, z, pos.y, true)
      // Reject a deflected step instead of walking diagonally through a corner.
      const blocked = next && Math.hypot(x - next[0], z - next[2]) > 0.00001
      if (y === null || blocked || (close && !this.stroll)) this.stop()
      else if (close) this.speed = 0
      else {
        uphill = step > 0.001 ? (y - pos.y) / step : 0
        // One stair riser can be many times longer than a single XR frame's stride.
        if (this.navigation) uphill = clamp(uphill, -.75, .75)
        pos.set(x, y, z)
        if (step >= gap) this.path.shift()
        this.phase = (this.phase + step / (ramp ? 0.723 : 1.039)) % 1
      }
    } else this.speed = 0
    this.weight = damp(this.weight, Math.min((this.speed * 1.64) / pace, 1), 12, dt)
    this.slope = damp(this.slope, uphill, 7, dt)
    this.treads = !this.navigation && (this.onRoute || this.moving) ? descent(pos, this.settle) : undefined
    if (this.treads) {
      const target = this.treads.phase
      const distance = angle(tau * (target - this.phase)) / tau
      this.phase = (this.phase + this.treads.blend * distance + 1) % 1
    }
    this.sinceStep += dt
    if (before !== this.phase < 0.5 && this.sinceStep > 0.24 && this.speed > 0.2) {
      this.landed = before ? 'ShoeR' : 'ShoeL'
      this.sinceStep = 0
    }
  }
  private onStep(normal: number, target = normal) {
    return this.treads ? MathUtils.lerp(normal, target, this.treads.blend) : normal
  }
  get sway() {
    // Shape lateral pelvis shift so weight settles cleanly over the stance leg
    // instead of bouncing symmetrically like a raw cosine wave.
    const c = Math.cos(tau * this.phase)
    return this.weight * (c * 0.72 + Math.sign(c) * Math.sqrt(Math.abs(c)) * 0.28)
  }
  get lift() {
    // Double-support weight dip (aligned with skirt swing clearance),
    // soft crest at mid-stance.
    let h = this.weight * (-0.029 - 0.020 * Math.cos(tau * 2 * this.phase))
    const { z } = this.root.position
    if (this.onRoute && this.root.position.y < 0.35) {
      const smooth = MathUtils.smoothstep
      h += 0.029 * (smooth(z, 2.18, 2.48) - smooth(z, 3.46, 3.822))
      h -= (0.046 + 0.037 * this.weight) * (smooth(z, 10.59, 10.94) - smooth(z, 14.93, 15.45))
    }
    return this.onStep(h, this.treads?.lift)
  }
  // Two-link leg IK. A planted foot travels back at walking speed, rolls heel-to-toe, then lifts.
  leg(side: number) {
    const t = (this.phase + (side > 0 ? 0.5 : 0)) % 1
    const swing = clamp((t - 0.5) * 2, 0, 1)
    const span = 0.26 - 0.077 * Math.abs(this.slope)
    const foot = this.treads?.foot(side)
    const { z, y } = this.root.position
    const floor = this.onRoute && y < 0.35 && ((z > 1.89 && z < 3.93) || z > 5.49)
    const stride = this.weight
    const reach = this.onStep(
      stride * span * (t < 0.5 ? 1 - 4 * t : MathUtils.smoothstep(swing, 0, 1) * 2 - 1),
      foot?.reach,
    )
    const sole = floor ? footing(z, this.root.rotation.y + 0.051, side, reach) : undefined
    const raise = Math.sin(Math.PI * swing) * (0.106 + 0.063 * Math.abs(this.slope))
    const elevation = sole ? sole.sole - y : Math.max(0, this.slope * reach) * 0.68
    const size = this.legSize?.[side > 0 ? 1 : 0]
    const a = size?.thigh ?? 0.428, b = size?.shin ?? 0.378
    const drop = this.onStep(a + b + this.lift - (raise + 0.002) * stride - elevation,
      foot && foot.drop + a + b - .806)
    const knee = Math.acos(clamp((drop * drop + reach * reach - a * a - b * b) / (2 * a * b), -0.7, 1))
    const hip = -Math.atan2(reach, drop) - Math.atan2(b * Math.sin(knee), a + b * Math.cos(knee))
    // Heel-strike -> planted flat foot -> heel-off push -> gentle swing dorsiflexion.
    let stepPitch = 0
    if (t < 0.12) stepPitch = -0.15 * (1 - MathUtils.smoothstep(t, 0, 0.12))
    else if (t < 0.34) stepPitch = 0
    else if (t < 0.5) stepPitch = 0.18 * MathUtils.smoothstep(t, 0.34, 0.5)
    else stepPitch = 0.18 * (1 - MathUtils.smoothstep(swing, 0, 0.28)) - 0.13 * MathUtils.smoothstep(swing, 0.58, 1)
    const pitch = this.onStep(stride * stepPitch, foot?.pitch) + (sole?.pitch ?? 0)
    return [hip, knee, pitch - hip - knee, sole?.roll ?? 0]
  }
}
