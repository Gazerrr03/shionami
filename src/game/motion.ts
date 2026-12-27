import { Euler, MathUtils, Quaternion, Vector3, type Object3D } from 'three'
import { arm, intimate, motionAccess, trackDuration as duration, validPlan } from './motion.mjs'
import { acceptedOffer } from './desire.mjs'
import { reachWrist } from './arms.ts'
import { ContactFit } from './fit.ts'
import { DeepSeek } from './deepseek.ts'
import type { Body } from './body.ts'
import type { Spot } from './home'

type Track = {
  part: string
  to: string
  path?: string
  at?: number
  seconds?: number
  size?: number
  x?: number
  y?: number
  z?: number
}
type State =
  | 'idle'
  | 'running'
  | 'waiting'
  | 'contact'
  | 'completed'
  | 'cancelled'
  | 'blocked'
  | 'released'
  | 'expired'
const { smoothstep, clamp } = MathUtils
const tau = Math.PI * 2
const pole = new Vector3(),
  target = new Vector3(),
  wrist = new Quaternion(),
  twist = new Euler()
const side = (to: string) => (to === 'left' ? 1 : to === 'right' ? -1 : 0)

// A track drives a goal relative to the chest, never a bone transform. At
// most six tracks are sampled. Gait, IK, the eye tracker and fingers stay local.
export class Motion {
  status: State = 'idle'
  private tracks: Track[] = []
  private age = 0
  private elapsed = 0
  private walking = false
  private personal = false
  private close?: Track
  private fitting = false
  private joining = false
  private wrapUsed = false
  private handLed = false
  private releaseAt = Infinity
  readonly fit = new ContactFit()
  mutual = false
  private closest = Infinity
  private origin = new Vector3()
  private openAt = new Vector3()
  private checkpoint?: Spot
  private destination?: Spot
  private holding?: Track
  private tap = false
  private tapTime = 0
  private closeTime = 0
  private heldFor = 0
  private met = false
  private returning = false
  private body: Body
  adult = false
  eyesClosed = 0
  warmth = 0
  constructor(body: Body) {
    this.body = body
  }

  get active() {
    return this.tracks.length > 0
  }
  get waitingForHeight() {
    return this.status === 'waiting' && this.close?.part === 'head' && this.fitting
  }
  get free() {
    const b = this.body
    return (
      !b.seated &&
      !b.sky &&
      !b.gait.stroll &&
      !b.gait.moving &&
      !b.gait.onSteps &&
      !b.palm.offered &&
      !this.active &&
      !this.returning
    )
  }
  get clearance() {
    return this.returning
      ? 0
      : this.fitting && (this.personal || this.joining)
        ? 0.235
        : this.personal
          ? 0.405
          : 0.71
  }
  get backing() {
    return this.returning
  }
  snapshot(eyes: Vector3) {
    const p = this.body.root.position
    return {
      version: 1,
      free: this.free && this.body.senses.player.source !== 'lost',
      touchEnabled: this.body.senses.enabled,
      adult: this.adult,
      status: this.status,
      touch: this.body.senses.recent,
      mutual: this.body.senses.reciprocated,
      distance: Math.round(Math.hypot(eyes.x - p.x, eyes.z - p.z) * 10) / 10,
    }
  }
  private begin(plan: Track[], eyes: Vector3, close = false, tap = false) {
    this.origin.copy(eyes)
    this.tracks = plan
    this.close = plan.find((s) => intimate.includes(s.to)) ?? plan.find((s) => s.to === 'shoulder')
    this.fitting = !!this.close && this.body.root instanceof DeepSeek && !this.body.costume
    this.fit.reset()
    this.joining = this.mutual = this.handLed = false
    this.releaseAt = Infinity
    this.status = 'running'
    this.age = this.elapsed = this.heldFor = 0
    this.closest = Infinity
    this.met = false
    this.tap = tap && plan.some((s) => arm(s.part) && s.to === 'high' && (!s.path || s.path === 'still'))
    this.personal = close
    this.body.stopLooking()
    this.body.gesture.release()
    this.body.view = undefined
    this.holding = plan.find((s) => s.to === 'palm')
  }
  start(plan: unknown, text: string, eyes: Vector3, floor: number, forward: Vector3, invitation?: string) {
    if (!this.free) return false
    const access = motionAccess(text, this.adult)
    if (invitation) {
      const step = this.adult && this.body.senses.enabled && acceptedOffer(text, invitation)
      if (
        !step ||
        !Array.isArray(plan) ||
        plan.length !== 1 ||
        plan[0]?.part !== step.part ||
        plan[0]?.to !== step.to ||
        Object.keys(plan[0]).length !== 2
      )
        return false
      access.eligible = true
      if (step.to === 'shoulder') access.hug = true
      if (step.to === 'cheek' || step.to === 'lips') access.zones.push(step.to)
    }
    if (!Array.isArray(plan) || !validPlan(plan, access)) {
      this.status = 'blocked'
      return false
    }
    const p = this.body.root.position
    const close = plan.some((s) => intimate.includes(s.to))
    const sensed = this.body.senses.player
    const contact = close || access.tap || plan.some(s => s.to === 'shoulder' || s.to === 'palm')
    if (sensed.source === 'lost' || (contact && !this.body.senses.enabled) ||
        (close && sensed.source !== 'desktop' && sensed.lookingAt(p) < 0.38)) {
      this.status = 'blocked'
      return false
    }
    if (close && (Math.abs(floor - p.y) > 0.22 || Math.abs(eyes.y - floor - 1.55) > 0.32)) {
      this.status = 'blocked'
      return false
    }
    this.begin(plan, eyes, close, access.tap)
    const move = plan.find((s) => s.part === 'feet')
    const offer = this.holding || this.tap || plan.some((s) => s.to === 'shoulder')
    // Only approach the original invitation. A retreat never becomes a chase.
    if (move || close || offer) {
      const offset = move && !close ? side(move.to) : 0
      if (close && Math.hypot(p.x - eyes.x, p.z - eyes.z) <= 1.36) this.checkpoint = [p.x, p.y, p.z]
      this.walking = true
      const length = Math.hypot(forward.x, forward.z)
      const viewer: Spot = [eyes.x, floor, eyes.z]
      if (!offset) {
        const radius = close ? 0.495 : this.holding ? 1.02 : offer ? 0.84 : 0.95
        const ok =
          close && this.fitting
            ? this.body.gait.approach(viewer, this.close?.part === 'head' ? 0.304 : 0.347)
            : this.body.gait.invite(viewer, radius)
        if (ok) this.destination = viewer
      } else if (length > 0.15) {
        // Furniture can occupy the exact point beside the visitor. Try the
        // same side slightly ahead, without crossing the player or a wall.
        const x = forward.x / length,
          z = forward.z / length
        for (const angle of [0, 0.36, 0.64]) {
          const lateral = offset * 0.98 * Math.cos(angle)
          const ahead = 0.98 * Math.sin(angle)
          const goal: Spot = [eyes.x + z * lateral + x * ahead, floor, eyes.z - x * lateral + z * ahead]
          if (this.body.gait.clearLine(goal, viewer) && this.body.gait.invite(goal, 0.2)) {
            this.destination = goal
            break
          }
        }
      }
      if (!this.destination) {
        this.end('blocked')
        return false
      }
    }
    return true
  }
  private end(status: State, recover = true) {
    if (this.walking) this.body.gait.stop()
    if (this.holding) this.body.palm.stop()
    const p = this.body.root.position
    const back = this.checkpoint
    if (
      recover &&
      (this.personal || this.joining) &&
      back &&
      Math.hypot(back[0] - p.x, back[2] - p.z) > 0.08 &&
      this.body.gait.clearLine([p.x, p.y, p.z], back, true)
    ) {
      this.returning = this.body.gait.backstep(back)
    }
    this.walking = this.personal = false
    this.joining = this.fitting = false
    this.close = undefined
    this.fit.count = 0
    this.fit.touching = false
    this.holding = this.destination = this.checkpoint = undefined
    this.status = status
    this.tracks = []
  }
  get invitingHand() {
    return this.active && (this.tap || !!this.holding)
  }
  acceptsTap(bone: 'L' | 'R') {
    if (!this.active || !this.tap || this.status !== 'waiting') return false
    // This rig's positive X arm is named R, the character's own left.
    const part = bone === 'R' ? 'left' : 'right'
    return this.tracks.some(
      (s) => s.to === 'high' && (!s.path || s.path === 'still') && (s.part === 'both' || s.part === part) && this.weight(s) > 0.5,
    )
  }
  tapHand() {
    if (this.active && this.tap && this.status === 'waiting') {
      this.met = true
      this.status = 'contact'
      this.tapTime = this.age
    }
  }
  stop(reset = false) {
    if (this.body.senses.embracing) this.wrapUsed = true
    if (this.active) this.end('cancelled', !reset)
    if (reset) {
      if (this.returning) this.body.gait.stop()
      this.returning = false
      this.status = 'idle'
      this.mutual = false
      this.fit.reset()
    }
  }
  update(dt: number, eyes: Vector3) {
    const b = this.body
    if (this.returning && !b.gait.moving) this.returning = false
    const p = b.root.position
    const viewer = b.senses.player
    if (!b.senses.embracing) this.wrapUsed = false
    if (!this.active && !b.senses.wrapped) return
    const gap = Math.hypot(eyes.x - p.x, eyes.z - p.z)
    const invited = b.senses.wrapped && gap >= 0.236 && gap < 0.67
    // One local shoulder response per fresh wrap. No fabricated utterance,
    // movement request, or access to any of the opt-in contact targets.
    if (invited && !this.wrapUsed) {
      this.wrapUsed = true
      if (
        this.free &&
        b.root instanceof DeepSeek &&
        !b.patted &&
        !b.costume &&
        Math.abs(eyes.y - p.y - 1.55) <= 0.32 &&
        this.body.gait.clearLine([p.x, p.y, p.z], [eyes.x, p.y, eyes.z])
      )
        this.begin([{ part: 'both', to: 'shoulder' }], eyes)
    }
    if (!this.active) return
    this.elapsed += dt
    const retreat = gap - this.closest > 0.14
    this.closest = Math.min(this.closest, gap)
    if (
      b.seated ||
      b.sky ||
      b.gait.stroll ||
      this.elapsed > 22 ||
      (this.personal && (!this.adult || retreat || gap < 0.233 || Math.abs(eyes.y - this.origin.y) > 0.23)) ||
      viewer.source === 'lost' ||
      (this.status === 'waiting' && retreat) ||
      (this.fitting && this.personal && this.close?.part === 'head' && viewer.lookingAt(p) < 0.29) ||
      (this.joining && (retreat || gap < 0.236)) ||
      (this.destination && Math.hypot(eyes.x - this.origin.x, eyes.z - this.origin.z) > 0.42)
    ) {
      this.end('cancelled')
      return
    }
    if (this.close?.to === 'shoulder' && this.fitting && invited) {
      this.handLed = true
      this.releaseAt = Infinity
      if (this.walking) {
        b.gait.stop()
        this.walking = false
      }
    }
    if (this.handLed && !b.senses.wrapped) {
      if (!b.senses.enabled || !this.joining || (!b.senses.left.present && !b.senses.right.present)) return this.end('released')
      this.releaseAt = Math.min(this.releaseAt, this.age + 0.53)
    }
    if (this.walking) {
      if (this.personal && !this.checkpoint && gap >= 0.92 && gap < 1.18) this.checkpoint = [p.x, p.y, p.z]
      if (b.gait.moving) return
      const goal = this.destination!
      if (
        Math.hypot(goal[0] - p.x, goal[2] - p.z) >
        (this.personal || this.joining
          ? 0.57
          : this.tracks.some((s) => s.part === 'feet' && side(s.to))
            ? 0.31
            : 1.03)
      ) {
        this.end('blocked')
        return
      }
      this.walking = false
      // Wait for the planted stance before extending the hands.
    }
    const facing = Math.atan2(eyes.x - p.x, eyes.z - p.z) - b.root.rotation.y
    if (b.gait.weight > 0.12 || (this.age === 0 && this.destination && Math.cos(facing) < Math.cos(0.32)))
      return
    // A late acceptance still gets a full closing beat. A mutual hug
    // may linger while both palms remain on the waist, up to the turn cap.
    if (
      this.close &&
      this.mutual &&
      b.senses.wrapped &&
      this.elapsed < 17 &&
      this.age > (this.close.at ?? 0) + this.duration(this.close) - 0.85
    )
      this.heldFor += dt
    const before = this.age
    this.age += dt
    if (this.age >= this.releaseAt) return this.end('released')
    let last = 0
    for (const s of this.tracks) {
      const at = s.at ?? 0
      if (s.part === 'feet') continue
      last = Math.max(last, at + this.duration(s))
      if (this.age < at) continue
      if (this.tap && s.to === 'high' && (!s.path || s.path === 'still')) {
        if (this.met && this.age > this.tapTime + 0.34) return this.end('completed')
        if (!this.met && this.age - at > 0.33) this.status = 'waiting'
      } else if (s === this.holding) {
        if (before <= at && !b.palm.offered) b.palm.invite(s.part === 'left' ? 'R' : 'L', true)
        if (!b.palm.offered) return this.end(this.met ? 'released' : 'expired')
        this.status = b.palm.connected ? 'contact' : 'waiting'
        this.met ||= b.palm.connected
        if (b.palm.connected && s.path === 'vertical') b.palm.lift = 0.03 * Math.sin(this.age * 9)
      } else if (s.to === 'shoulder') {
        // A verbal offer waits for an approach. A two-palm wrap already
        // closed the gap, so keep the planted stance underneath those hands.
        if (before <= at) this.openAt.copy(eyes)
        if (this.met && (retreat || gap > 0.68)) return this.end('released')
        const initial = Math.hypot(this.openAt.x - p.x, this.openAt.z - p.z)
        if (!this.met && (invited || (this.age - at > 0.38 && gap < 0.59 && initial - gap > 0.08))) {
          this.met = true
          this.closeTime = this.age
          if (this.fitting) {
            this.heldFor = Math.max(0, this.age - at + 2.1 - duration(s))
            this.checkpoint = [p.x, p.y, p.z]
            this.joining = true
            this.origin.copy(eyes)
            this.destination = [eyes.x, p.y, eyes.z]
            if (!invited && !b.gait.approach(this.destination, 0.345)) return this.end('blocked')
            this.walking = b.gait.moving
          }
        }
        this.status = !this.met ? 'waiting' : this.fitting && !this.fit.touching ? 'running' : 'contact'
      }
    }
    if (this.age >= last)
      this.end(this.status === 'waiting' || (this.fitting && !this.fit.reached) ? 'expired' : 'completed')
  }
  // Apply only to the final rendered skeleton. Count measured contact, never
  // a path reaching the last keyframe. Accepting an invitation is separate.
  settle(actor: DeepSeek, dt: number) {
    const t = this.close
    if (!this.fitting || !t || this.walking || (t.to === 'shoulder' && !this.joining)) return
    const began = t.to === 'shoulder' ? this.closeTime : (t.at ?? 0)
    const left = Math.min((t.at ?? 0) + this.duration(t), this.releaseAt) - this.age
    if (this.age < began || left <= 0) return
    const senses = this.body.senses
    this.fit.solve(
      actor,
      senses.player,
      t.to,
      t.part,
      this.age - began,
      left,
      dt,
      this.handLed || senses.wrapped,
    )
    if (this.releaseAt < Infinity) {
      this.fit.touching = false
      this.status = 'released'
      return
    }
    this.status = this.fit.touching ? 'contact' : 'running'
    // A taller visitor can choose to lean down. Give the default gesture a
    // brief extra beat without retiming an explicitly choreographed sequence.
    if (
      t.part === 'head' &&
      this.tracks.length === 1 &&
      t.seconds === undefined &&
      senses.player.source !== 'desktop' &&
      !this.fit.reached &&
      this.fit.count === 1 &&
      this.age - began > 0.82 &&
      left > 0.72 &&
      this.heldFor < 1.5 &&
      this.fit.goal[0].y - this.fit.actual[0].y > 0.04
    ) {
      this.heldFor += dt
      this.status = 'waiting'
    }
    if (this.fit.touching && senses.wrapped && t.part === 'both') this.mutual = senses.reciprocated = true
  }
  private duration(s: Track) {
    return duration(s) + (s === this.close ? this.heldFor : 0)
  }
  private weight(s: Track) {
    if (this.walking && !this.joining) return 0
    const t = this.age - (s.at ?? 0)
    const d = this.duration(s)
    const left = Math.min(d - t, this.releaseAt - this.age)
    return smoothstep(t, 0, Math.min(0.42, d * 0.45)) * smoothstep(left, 0, Math.min(0.49, d * 0.45))
  }
  upper(head: Object3D, chest: Object3D, hips: Object3D, eyes: Vector3) {
    hips.position.z = 0
    this.eyesClosed = this.warmth = 0
    for (const s of this.tracks) {
      const w = this.weight(s)
      if (!w) continue
      const t = (this.age - (s.at ?? 0)) / duration(s)
      const oscillate = Math.sin(t * tau * 2) * w * (s.size ?? 1)
      if (s.path === 'sway' && (s.part === 'torso' || this.personal)) {
        hips.position.x += 0.043 * oscillate
        chest.rotation.z += 0.127 * oscillate
      }
      if (s.part === 'torso') {
        chest.rotation.x += (s.to === 'front' ? 0.48 : 0.12) * w * (s.size ?? 1)
        chest.rotation.z -= 0.29 * side(s.to) * w
      }
      if (s.part !== 'head') continue
      const dir = side(s.to)
      if (intimate.includes(s.to)) {
        const lateral = s.to === 'ear' ? 0.19 : s.to === 'cheek' ? 0.09 : 0
        this.warmth = 0.58 * w
        if (s.to !== 'ear') {
          const near = this.fitting ? 1 - smoothstep(this.fit.distance, 0.05, 0.13) : 1
          this.eyesClosed = near * smoothstep(w, 0.55, 1) * (s.to === 'brow' ? 0.68 : 1)
        }
        const vertical = clamp(eyes.y - this.body.root.position.y - 1.55, -0.18, 0.18)
        // Weight transfer on the live rig is calculated after retargeting.
        hips.position.z = this.fitting ? 0 : 0.07 * w
        chest.rotation.x += (this.fitting ? 0.145 : 0.34) * w
        chest.rotation.z -= lateral * 1.5 * w
        head.rotation.x += ((s.to === 'brow' ? 0.25 : -0.06) - vertical) * w
        head.rotation.y -= lateral * 1.8 * w
        head.rotation.z += (s.to === 'lips' ? 0.23 : -0.1) * w
      } else {
        head.rotation.x += w * (s.to === 'down' ? 0.32 : s.to === 'up' ? -0.26 : 0)
        head.rotation.z -= 0.35 * dir * w
        if (s.path === 'vertical') head.rotation.x += 0.19 * oscillate
        if (s.path === 'across') head.rotation.y += 0.39 * oscillate
      }
    }
  }
  pose(sign: number, upper: Object3D, lower: Object3D, hand: Object3D) {
    let amount = 0
    for (const s of this.tracks) {
      if (!arm(s.part) || (s.part !== 'both' && sign !== side(s.part))) continue
      if (s.to === 'palm' && (s.part !== 'both' || sign < 0)) continue
      const w = this.weight(s)
      if (!w) continue
      const phase = ((this.age - (s.at ?? 0)) / duration(s)) * tau
      const high = s.to === 'high'
      const wrap =
        s.to === 'shoulder' && this.met
          ? smoothstep(this.age - this.closeTime, 0, 0.46)
          : s.to === 'back' || s.to === 'waist'
            ? smoothstep(this.age - (s.at ?? 0), 0.16, 0.68)
            : 0
      const wide = s.to === 'out' || s.to === 'shoulder' || s.to === 'back' || s.to === 'waist'
      const inward = s.to === 'chest'
      const size = s.size ?? 1
      const angle = Math.sin(phase * 3)
      const dx =
        s.path === 'across'
          ? 0.104 * angle
          : s.path === 'circle'
            ? 0.113 * Math.cos(phase)
            : s.path === 'heart'
              ? 0.125 * Math.sin(phase) ** 3
              : 0
      const dy =
        s.path === 'vertical'
          ? 0.094 * angle
          : s.path === 'circle'
            ? 0.113 * Math.sin(phase)
            : s.path === 'heart'
              ? 0.008 *
                (13 * Math.cos(phase) -
                  5 * Math.cos(2 * phase) -
                  2 * Math.cos(3 * phase) -
                  Math.cos(4 * phase))
              : 0
      const x = high
        ? 0.29
        : wide
          ? 0.49 - 0.275 * wrap
          : inward
            ? s.part === 'both'
              ? 0.13
              : 0.015
            : s.to === 'palm'
              ? 0.04
              : 0.215
      const y = high ? 0.36 : s.to === 'waist' ? -0.21 : wide ? 0.098 + 0.017 * wrap : 0.055
      const z = high ? (this.tap ? 0.395 : 0.25) : wide ? 0.26 + 0.254 * wrap : inward ? 0.275 : 0.418
      target.set(sign * (x + dx * size) + (s.x ?? 0), y + dy * size + (s.y ?? 0), z + (s.z ?? 0))
      pole.set(0.84 * sign, -1, -0.2)
      if (high)
        wrist.setFromEuler(
          twist.set(
            0,
            sign * (Math.PI / 2 + 0.28),
            Math.PI + (s.path === 'across' ? sign * 0.32 * angle : 0),
            'ZYX',
          ),
        )
      else wrist.setFromEuler(twist.set(-1.42, -sign * (0.24 + 0.79 * wrap), 0, 'YXZ'))
      reachWrist(upper, lower, hand, target, pole, wrist, w)
      amount = Math.max(amount, w)
    }
    return amount
  }
}
