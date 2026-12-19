// #82 Final body observation for ear-fin motion.
// Distinguishes intended fin pulses from confirmed active motion after
// PartArbitration (pat suppression) and HairMotion spring dynamics.
// Touch rebound, walking bounce, cancelled intents, and missing bones are
// never miscounted as active ear-fin pulses.

import { finRoll } from './part-arbitration.ts'
import type { HairCue } from './deepseek-hair.ts'

export type FinStatus = 'confirmed' | 'partial' | 'suppressed' | 'cancelled' | 'unknown'
export type FinReason =
  | 'completed'
  | 'interrupted'
  | 'cancelled-before-start'
  | 'touch-occupied'
  | 'missing-bones'
  | 'expired'
export type ExternalMotion = 'none' | 'touch' | 'rebound' | 'locomotion'

export type FinRecord = {
  attemptId: number
  intendedPulses: number
  accepted: boolean
  confirmedPulses: number
  unrealizedPulses: number
  status: FinStatus
  reason: FinReason
  externalMotion: ExternalMotion
  peakActiveRad: number
  startedAtMs: number
  endedAtMs?: number
}

type ActiveAttempt = {
  attemptId: number
  intendedPulses: number
  accepted: boolean
  confirmedPulses: number
  peakActiveRad: number
  startedAtMs: number
  everDriven: boolean
  everVisible: boolean
  touchSuppressed: boolean
  externalMotion: ExternalMotion
  pulseArmed: boolean
  inPulse: boolean
  drivenRecent: number
  finalized: boolean
}

const WINDOW_MS = 30_000
const LIMIT = 12
const PULSE_ENTER_RAD = 0.036 // ~2.1 deg active fin excursion
const PULSE_EXIT_RAD = 0.016 // hysteresis reset threshold
const DRIVEN_EPS = 0.018
const SPRING_HZ = 4.24
const SPRING_DAMP = 0.65

class ActiveSpring {
  roll = 0
  vel = 0
  reset() {
    this.roll = 0
    this.vel = 0
  }
  step(dt: number, target: number) {
    const n = Math.max(1, Math.ceil(dt * 144))
    const h = dt / n
    const w = SPRING_HZ * Math.PI * 2
    for (let i = 0; i < n; i++) {
      this.vel += h * (w * w * (target - this.roll) - 2 * SPRING_DAMP * w * this.vel)
      this.roll += h * this.vel
    }
    return this.roll
  }
}

// Count distinct active fin peaks in a performance skill's beats.
export function countIntendedFinPulses(beats: ReadonlyArray<readonly [number, Record<string, number>]>): number {
  let pulses = 0
  let high = false
  for (const [, pose] of beats) {
    const mag = Math.abs(pose.fins ?? 0) + Math.abs(pose.tilt ?? 0) * 0.5
    if (mag >= 0.12) {
      if (!high) {
        pulses++
        high = true
      }
    } else if (mag <= 0.04) {
      high = false
    }
  }
  return pulses
}

export class FinObserver {
  private residentId?: string
  private closed = false
  private readonly now: () => number
  private sequence = 0
  private current?: ActiveAttempt
  private records: FinRecord[] = []
  private readonly left = new ActiveSpring()
  private readonly right = new ActiveSpring()
  private prevPat = 0

  constructor(residentId?: string, now = () => performance.now()) {
    this.residentId = residentId
    this.now = now
  }

  get active() {
    return !this.closed
  }

  bind(residentId?: string) {
    if (this.residentId !== residentId) {
      this.close()
      this.closed = false
      this.residentId = residentId
    }
  }

  close() {
    this.closed = true
    this.residentId = undefined
    this.current = undefined
    this.records = []
    this.left.reset()
    this.right.reset()
    this.prevPat = 0
  }

  private trim(now: number) {
    while (this.records.length && now - this.records[0].startedAtMs >= WINDOW_MS) {
      this.records.shift()
    }
  }

  // Register a new intended fin performance. Returns an attemptId (or 0 if inactive).
  begin(intendedPulses: number, accepted = true): number {
    if (this.closed || !this.residentId || !Number.isFinite(intendedPulses) || intendedPulses < 0) return 0
    if (this.current && !this.current.finalized) this.finish(this.current.attemptId, 'interrupted')
    const attemptId = ++this.sequence
    const startedAtMs = this.now()
    if (!accepted) {
      this.pushRecord({
        attemptId,
        intendedPulses: Math.round(intendedPulses),
        accepted: false,
        confirmedPulses: 0,
        unrealizedPulses: Math.round(intendedPulses),
        status: 'cancelled',
        reason: 'cancelled-before-start',
        externalMotion: 'none',
        peakActiveRad: 0,
        startedAtMs,
        endedAtMs: startedAtMs,
      })
      return attemptId
    }
    this.current = {
      attemptId,
      intendedPulses: Math.round(intendedPulses),
      accepted: true,
      confirmedPulses: 0,
      peakActiveRad: 0,
      startedAtMs,
      everDriven: false,
      everVisible: false,
      touchSuppressed: false,
      externalMotion: 'none',
      pulseArmed: true,
      inPulse: false,
      drivenRecent: 0,
      finalized: false,
    }
    return attemptId
  }

  // Sample every frame after PartArbitration.hair(). Subtracts the passive
  // pat/locomotion baseline so touch rebound and walking bounce never count.
  step(
    dt: number,
    rawCue: HairCue,
    effectiveCue: HairCue,
    pat: number,
    hasFinBones: boolean,
    walking = false,
  ) {
    if (!Number.isFinite(dt) || dt <= 0 || dt > 0.3) return
    const active = this.current && !this.current.finalized ? this.current : undefined

    // Detect external motion (touch, release rebound, or locomotion) independently.
    const patNow = Math.max(0, Math.min(1, Number.isFinite(pat) ? pat : 0))
    const patReleasing = this.prevPat > 0.15 && patNow < this.prevPat - 0.01
    this.prevPat = patNow

    if (!hasFinBones) {
      this.left.reset()
      this.right.reset()
      if (active) {
        this.finalizeAttempt(active, 'unknown', 'missing-bones')
      }
      return
    }

    const rawMag =
      Math.max(Math.abs(finRoll(1, rawCue, 0)), Math.abs(finRoll(-1, rawCue, 0)))
    // Differential active-only drive: removes pat contact offset completely.
    const driveL = finRoll(1, effectiveCue, patNow) - finRoll(1, {}, patNow)
    const driveR = finRoll(-1, effectiveCue, patNow) - finRoll(-1, {}, patNow)
    const driveMag = Math.max(Math.abs(driveL), Math.abs(driveR))

    const rollL = this.left.step(dt, driveL)
    const rollR = this.right.step(dt, driveR)
    const activeMag = Math.max(Math.abs(rollL), Math.abs(rollR))

    if (!active) return

    if (patNow >= 0.25) active.externalMotion = 'touch'
    else if (patReleasing && active.externalMotion === 'none') active.externalMotion = 'rebound'
    else if (walking && active.externalMotion === 'none') active.externalMotion = 'locomotion'

    if (rawMag >= DRIVEN_EPS) {
      active.everDriven = true
      if (patNow >= 0.5 && driveMag < rawMag * 0.35) active.touchSuppressed = true
    }

    if (driveMag >= DRIVEN_EPS) {
      active.drivenRecent = 0.22
      active.everVisible = true
    } else {
      active.drivenRecent = Math.max(0, active.drivenRecent - dt)
    }

    if (active.drivenRecent > 0) {
      active.peakActiveRad = Math.max(active.peakActiveRad, activeMag)
    }

    // Hysteresis pulse detection: only count peaks caused while actively driven.
    if (active.drivenRecent > 0 && active.pulseArmed && activeMag >= PULSE_ENTER_RAD) {
      active.confirmedPulses++
      active.pulseArmed = false
      active.inPulse = true
    } else if (active.inPulse && (activeMag <= PULSE_EXIT_RAD || driveMag < DRIVEN_EPS * 0.5)) {
      active.inPulse = false
      active.pulseArmed = true
    }
  }

  // Idempotent completion: late receipts or duplicate notifications never double-count.
  finish(attemptId: number, outcome: 'completed' | 'interrupted' | 'cancelled' = 'completed'): FinRecord | undefined {
    const active = this.current
    if (!active || active.attemptId !== attemptId || active.finalized) return undefined
    if (outcome === 'cancelled' && !active.everVisible && active.confirmedPulses === 0) {
      return this.finalizeAttempt(active, 'cancelled', 'cancelled-before-start')
    }
    if (active.touchSuppressed && active.confirmedPulses === 0) {
      return this.finalizeAttempt(active, 'suppressed', 'touch-occupied')
    }
    if (outcome === 'interrupted') {
      const status: FinStatus =
        active.confirmedPulses === 0
          ? active.touchSuppressed
            ? 'suppressed'
            : 'cancelled'
          : active.confirmedPulses < active.intendedPulses
            ? 'partial'
            : 'confirmed'
      return this.finalizeAttempt(active, status, 'interrupted')
    }
    if (active.intendedPulses > 0 && active.confirmedPulses === 0) {
      return this.finalizeAttempt(
        active,
        active.touchSuppressed ? 'suppressed' : 'cancelled',
        active.touchSuppressed ? 'touch-occupied' : 'cancelled-before-start',
      )
    }
    const status: FinStatus =
      active.confirmedPulses >= active.intendedPulses ? 'confirmed' : 'partial'
    return this.finalizeAttempt(active, status, 'completed')
  }

  private finalizeAttempt(active: ActiveAttempt, status: FinStatus, reason: FinReason): FinRecord {
    active.finalized = true
    const record: FinRecord = {
      attemptId: active.attemptId,
      intendedPulses: active.intendedPulses,
      accepted: active.accepted,
      confirmedPulses: status === 'unknown' ? 0 : active.confirmedPulses,
      unrealizedPulses:
        status === 'unknown'
          ? active.intendedPulses
          : Math.max(0, active.intendedPulses - active.confirmedPulses),
      status,
      reason,
      externalMotion: active.externalMotion,
      peakActiveRad: status === 'unknown' ? 0 : Number(active.peakActiveRad.toFixed(4)),
      startedAtMs: active.startedAtMs,
      endedAtMs: this.now(),
    }
    this.current = undefined
    this.pushRecord(record)
    return record
  }

  private pushRecord(record: FinRecord) {
    this.trim(record.startedAtMs)
    this.records.push(record)
    if (this.records.length > LIMIT) this.records.shift()
  }

  read(residentId: string | undefined) {
    if (this.closed || !this.residentId || residentId !== this.residentId) {
      return { status: 'unknown' as const, confirmedPulses: 0, records: [] as FinRecord[] }
    }
    this.trim(this.now())
    const latest = this.records.at(-1)
    if (!latest) {
      return { status: 'unknown' as const, confirmedPulses: 0, records: [] as FinRecord[] }
    }
    return {
      status: latest.status,
      confirmedPulses: latest.confirmedPulses,
      records: this.records.map((r) => ({ ...r })),
    }
  }
}
