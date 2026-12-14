import { Euler, MathUtils, Quaternion, Vector3, type Object3D } from 'three'
import { arm, motionAccess, trackDuration as duration, validPlan } from './motion.mjs'
import { reachWrist } from './arms.ts'
import { ContactFit } from './fit.ts'
import { Mio } from './mio.ts'
import { clearLine } from './walk.ts'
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
const { smoothstep } = MathUtils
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
  private close?: Track
  private fitting = false
  private joining = false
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
  constructor(body: Body) {
    this.body = body
  }

  get active() {
    return this.tracks.length > 0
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
    return this.returning ? 0 : this.fitting && this.joining ? 0.235 : 0.71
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
      status: this.status,
      touch: this.body.senses.recent,
      mutual: this.body.senses.reciprocated,
      distance: Math.round(Math.hypot(eyes.x - p.x, eyes.z - p.z) * 10) / 10,
    }
  }
  start(plan: unknown, text: string, eyes: Vector3, floor: number, forward: Vector3) {
    if (!this.free) return false
    const access = motionAccess(text)
    if (!Array.isArray(plan) || !validPlan(plan, access)) {
      this.status = 'blocked'
      return false
    }
    const p = this.body.root.position
    if (this.body.senses.player.source === 'lost' ||
        (!this.body.senses.enabled && (access.hug || access.palm || access.tap))) {
      this.status = 'blocked'
      return false
    }
    this.origin.copy(eyes)
    this.tracks = plan
    this.close = plan.find((s) => s.to === 'shoulder')
    this.fitting = !!this.close && this.body.root instanceof Mio && !this.body.costume
    this.fit.reset()
    this.joining = this.mutual = false
    this.status = 'running'
    this.age = this.elapsed = this.heldFor = 0
    this.closest = Infinity
    this.met = false
    this.tap = access.tap && plan.some((s) => arm(s.part) && s.to === 'high')
    this.body.stopLooking()
    this.body.gesture.release()
    this.body.view = undefined
    const move = plan.find((s) => s.part === 'feet')
    this.holding = plan.find((s) => s.to === 'palm')
    const offer = this.holding || this.tap || plan.some((s) => s.to === 'shoulder')
    // Only approach the original invitation. A retreat never becomes a chase.
    if (move || offer) {
      const offset = move ? side(move.to) : 0
      this.walking = true
      const length = Math.hypot(forward.x, forward.z)
      const viewer: Spot = [eyes.x, floor, eyes.z]
      if (!offset) {
        const radius = this.holding ? 1.02 : offer ? 0.84 : 0.95
        const ok = this.body.gait.invite(viewer, radius)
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
          if (clearLine(goal, viewer) && this.body.gait.invite(goal, 0.2)) {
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
      this.joining &&
      back &&
      Math.hypot(back[0] - p.x, back[2] - p.z) > 0.08 &&
      clearLine([p.x, p.y, p.z], back, true)
    ) {
      this.returning = this.body.gait.backstep(back)
    }
    this.walking = false
    this.joining = this.fitting = false
    this.close = undefined
    this.fit.count = 0
    this.fit.touching = false
    this.holding = this.destination = this.checkpoint = undefined
    this.status = status
    this.tracks = []
  }
  acceptsTap(bone: 'L' | 'R') {
    if (!this.active || !this.tap) return true
    if (this.status !== 'waiting') return false
    // This rig's positive X arm is named R, the character's own left.
    const part = bone === 'R' ? 'left' : 'right'
    return this.tracks.some(
      (s) => s.to === 'high' && (s.part === 'both' || s.part === part) && this.weight(s) > 0.5,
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
    if (!this.active) return
    this.elapsed += dt
    const p = b.root.position
    const gap = Math.hypot(eyes.x - p.x, eyes.z - p.z)
    const retreat = gap - this.closest > 0.14
    const viewer = b.senses.player
    this.closest = Math.min(this.closest, gap)
    if (
      b.seated ||
      b.sky ||
      b.gait.stroll ||
      this.elapsed > 22 ||
      viewer.source === 'lost' ||
      (this.joining && (retreat || gap < 0.236)) ||
      (this.status === 'waiting' && retreat) ||
      (this.destination && Math.hypot(eyes.x - this.origin.x, eyes.z - this.origin.z) > 0.42)
    ) {
      this.end('cancelled')
      return
    }
    // Contact already tolerates brief tracking gaps. Once the player's
    // established hold has actually ended, release without waiting for timeout.
    if (this.mutual && !b.senses.wrapped) return this.end('released')
    if (this.walking) {
      if (b.gait.moving) return
      const goal = this.destination!
      if (
        Math.hypot(goal[0] - p.x, goal[2] - p.z) >
        (this.joining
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
    let last = 0
    for (const s of this.tracks) {
      const at = s.at ?? 0
      if (s.part === 'feet') continue
      last = Math.max(last, at + this.duration(s))
      if (this.age < at) continue
      if (this.tap && s.to === 'high') {
        if (this.met && this.age > this.tapTime + 0.34) return this.end('completed')
        if (!this.met && this.age - at > 0.33) this.status = 'waiting'
      } else if (s === this.holding) {
        if (before <= at && !b.palm.offered) b.palm.invite(s.part === 'left' ? 'R' : 'L', true)
        if (!b.palm.offered) return this.end(this.met ? 'released' : 'expired')
        this.status = b.palm.connected ? 'contact' : 'waiting'
        this.met ||= b.palm.connected
        if (b.palm.connected && s.path === 'vertical') b.palm.lift = 0.03 * Math.sin(this.age * 9)
      } else if (s.to === 'shoulder') {
        // A hug starts as an offer. Only the player can close the last gap.
        if (before <= at) this.openAt.copy(eyes)
        if (this.met && (retreat || gap > 0.68)) return this.end('released')
        const initial = Math.hypot(this.openAt.x - p.x, this.openAt.z - p.z)
        const invited = b.senses.wrapped && gap < 0.67
        if (!this.met && this.age - at > 0.38 && (invited || (gap < 0.59 && initial - gap > 0.08))) {
          this.met = true
          this.closeTime = this.age
          if (this.fitting) {
            this.heldFor = Math.max(0, this.age - at + 2.1 - duration(s))
            this.checkpoint = [p.x, p.y, p.z]
            this.joining = true
            this.origin.copy(eyes)
            this.destination = [eyes.x, p.y, eyes.z]
            if (!b.gait.approach(this.destination, 0.345)) return this.end('blocked')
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
  settle(actor: Mio, dt: number) {
    const t = this.close
    if (!this.fitting || !t || this.walking || !this.joining) return
    const began = this.closeTime
    const left = (t.at ?? 0) + this.duration(t) - this.age
    if (this.age < began || left <= 0) return
    const senses = this.body.senses
    this.fit.solve(actor, senses.player, this.age - began, left, dt, senses.wrapped)
    this.status = this.fit.touching ? 'contact' : 'running'
    if (this.fit.touching && senses.wrapped) this.mutual = senses.reciprocated = true
  }
  private duration(s: Track) {
    return duration(s) + (s === this.close ? this.heldFor : 0)
  }
  private weight(s: Track) {
    if (this.walking && !this.joining) return 0
    const t = this.age - (s.at ?? 0)
    const d = this.duration(s)
    return smoothstep(t, 0, Math.min(0.42, d * 0.45)) * smoothstep(d - t, 0, Math.min(0.49, d * 0.45))
  }
  upper(head: Object3D, chest: Object3D, hips: Object3D) {
    hips.position.z = 0
    for (const s of this.tracks) {
      const w = this.weight(s)
      if (!w) continue
      const t = (this.age - (s.at ?? 0)) / duration(s)
      const oscillate = Math.sin(t * tau * 2) * w * (s.size ?? 1)
      if (s.path === 'sway' && s.part === 'torso') {
        hips.position.x += 0.043 * oscillate
        chest.rotation.z += 0.127 * oscillate
      }
      if (s.part === 'torso') {
        chest.rotation.x += (s.to === 'front' ? 0.48 : 0.12) * w * (s.size ?? 1)
        chest.rotation.z -= 0.29 * side(s.to) * w
      }
      if (s.part !== 'head') continue
      const dir = side(s.to)
      head.rotation.x += w * (s.to === 'down' ? 0.32 : s.to === 'up' ? -0.26 : 0)
      head.rotation.z -= 0.35 * dir * w
      if (s.path === 'vertical') head.rotation.x += 0.19 * oscillate
      if (s.path === 'across') head.rotation.y += 0.39 * oscillate
    }
  }
  pose(sign: number, upper: Object3D, lower: Object3D, hand: Object3D) {
    let amount = 0
    for (const s of this.tracks) {
      if (!arm(s.part) || (s.part !== 'both' && sign !== side(s.part))) continue
      if (s.to === 'palm') continue
      const w = this.weight(s)
      if (!w) continue
      const phase = ((this.age - (s.at ?? 0)) / duration(s)) * tau
      const high = s.to === 'high'
      const wrap =
        s.to === 'shoulder' && this.met
          ? smoothstep(this.age - this.closeTime, 0, 0.46)
          : 0
      const wide = s.to === 'out' || s.to === 'shoulder'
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
            : 0.215
      const y = high ? 0.36 : wide ? 0.098 + 0.017 * wrap : 0.055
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
