import type { Vector3 } from 'three'
import { checkSkill, performanceTake, samplePerformance } from './performance.mjs'
import type { FacePose, MouthCue } from './deepseek-face.ts'
import type { Observation } from './performance-observation.ts'
import { countIntendedFinPulses, type FinObserver } from './fin-observation.ts'

export type Accent = Partial<Record<'eyes' | 'brow' | 'warm' | 'smile' | 'down' | 'avert' | 'blush'
  | 'suppress' | 'pinch' | 'slipL' | 'puff' | 'cheekRaise' | 'squint' | 'happyLids' | 'worry'
  | 'press' | 'roll' | 'width' | 'show' | 'kind' | 'wonder' | 'burst' | 'oralLift'
  | 'tongueOut' | 'mouthOpen'
  | 'curl' | 'fins' | 'tilt' | 'locks', number>>
type Take = ReturnType<typeof performanceTake>
const rest: Accent = Object.freeze({})

// No queue. A cancellation invalidates even a decision which has not arrived yet.
export class DeepSeekPerformance {
  private clock = 0
  private current?: Take & { observation?: Observation; finAttemptId?: number }
  private elapsed = 0
  private fading?: { pose: Accent, duration: number, observation?: Observation }
  private value: Accent = rest
  private generation = 0
  private readonly fins?: FinObserver

  constructor(fins?: FinObserver) {
    this.fins = fins
  }

  private color?: { eyes: string, blush: number, start: number }

  colorFace(eyes: string, blush: number) {
    if (!['natural','heart','star'].includes(eyes) || !Number.isFinite(blush)) return
    this.color = { eyes, blush: Math.max(0, Math.min(1, blush)), start:this.clock }
  }
  tint(target: Vector3, allowed: boolean) {
    const c = this.color
    if (!allowed || !c || this.clock - c.start > 4.8) {
      this.color = undefined
      return target.set(0,0,0)
    }
    const t = this.clock - c.start
    const ramp = Math.min(1, t/.28, (4.8-t)/1.1)
    const w = ramp*ramp*(3-2*ramp)
    return target.set(c.eyes==='heart' ? w : 0, c.eyes==='star' ? w : 0, c.blush*w)
  }

  // Private session cues are fixed accents, never a draft or a library lookup.
  private feeling?: { shy: boolean, start: number, strength: number }
  express(face: string, strength: number) {
    if ((face !== 'warmth' && face !== 'bashful') || !Number.isFinite(strength) || this.busy) return false
    this.feeling = { shy: face === 'bashful', start: this.clock, strength: Math.min(1, Math.max(0, strength)) }
    return true
  }

  get token() { return this.generation }
  get active() { return this.current?.skill.id as string | undefined }
  get displaying() { return !!this.current && !this.fading && this.elapsed >= .08 }
  get releasing() { return !!this.fading }
  get busy() { return !!this.current || !!this.fading }
  get now() { return this.clock }

  play(take: Take, token: number, mode: 'fresh' | 'correction' = 'fresh', observation?: Observation) {
    const intendedFins = countIntendedFinPulses(take.skill.beats)
    if (token !== this.token) {
      observation?.end('expired')
      if (intendedFins > 0) this.fins?.begin(intendedFins, false)
      return 'expired'
    }
    // A corrected transcript replaces the same listening event. Finish
    // fading the prior pose first, with at most one cancellable replacement.
    if (this.current || (this.fading && mode !== 'correction')) {
      observation?.end('rejected')
      if (intendedFins > 0) this.fins?.begin(intendedFins, false)
      return 'occupied'
    }
    if (take.skill.status !== 'live') {
      observation?.end('rejected')
      if (intendedFins > 0) this.fins?.begin(intendedFins, false)
      return 'unpublished'
    }
    const finAttemptId = intendedFins > 0 ? this.fins?.begin(intendedFins, true) : undefined
    this.current = { ...performanceTake(take.skill, take.strength, take.duration), observation, finAttemptId }
    observation?.start()
    if (!this.fading) this.elapsed = 0
    return 'started'
  }

  // A preview never promotes a draft or adds it to the automatic repertoire.
  rehearse(draft: unknown, token = this.token) {
    if (token !== this.token) return false
    try {
      const skill = checkSkill(draft)
      if (skill.status !== 'draft' || skill.speaker !== 'mate') return false
      const take = performanceTake(skill, skill.strength[1], skill.duration[1])
      this.reset()
      this.current = take
      this.elapsed = 0
      return true
    } catch {
      return false
    }
  }

  release() {
    this.feeling = this.color = undefined
    this.generation++
    this.settle()
  }

  // A change of meaning can end one accent without cancelling the turn.
  settle() {
    if (!this.current) return
    const { observation, finAttemptId } = this.current
    if (finAttemptId) this.fins?.finish(finAttemptId, this.elapsed > 0 ? 'interrupted' : 'cancelled')
    if (this.fading) {
      observation?.end('cancelled')
      this.current = undefined
      return
    }
    observation?.release()
    this.fading = { pose: this.value, duration: this.current.skill.release, observation }
    this.current = undefined
    this.elapsed = 0
  }

  reset() {
    this.feeling = this.color = undefined
    this.generation++
    if (this.current?.finAttemptId) {
      this.fins?.finish(this.current.finAttemptId, this.elapsed > 0 ? 'interrupted' : 'cancelled')
    }
    this.current?.observation?.end('cancelled')
    this.fading?.observation?.end('cancelled')
    this.current = this.fading = undefined
    this.value = rest
  }

  step(dt: number, reduced = false): Accent {
    if (!Number.isFinite(dt) || dt < 0 || reduced || dt > .3) {
      this.reset()
      return rest
    }
    this.clock += dt
    this.elapsed += dt
    if (this.fading) {
      const u = Math.min(1, this.elapsed / this.fading.duration)
      const w = 1 - u * u * (3 - 2 * u)
      if (u === 1) {
        this.fading.observation?.end('cancelled')
        this.fading = undefined
        this.elapsed = 0
        this.value = rest
      } else {
        this.value = Object.fromEntries(Object.entries(this.fading.pose).map(([k, v]) => [k, w * v]))
      }
    } else if (this.current) {
      const { skill, duration, strength, observation, finAttemptId } = this.current
      const phase = this.elapsed / duration
      if (phase >= 1) {
        if (finAttemptId) this.fins?.finish(finAttemptId, 'completed')
        observation?.end('completed')
        this.current = undefined
        this.value = rest
      } else {
        this.value = samplePerformance(skill, phase, strength)
        observation?.sample(this.value)
      }
    }
    if (this.feeling) {
      const { shy, start, strength } = this.feeling
      const phase = (this.clock - start) / 1.8
      if (phase >= 1 || this.busy) this.feeling = undefined
      else {
        const w = strength * Math.sin(phase * Math.PI) ** 2
        return { smile: .58*w, eyes: -.35*w, warm: .72*w, blush: .5*w,
          down: shy ? .56*w : 0, avert: shy ? .31*w : 0, fins: (shy ? -.28 : .27)*w }
      }
    }
    return this.value
  }
}

// Speech and blink still go through composeDeepSeekFace. The gameplay gaze has
// priority when a prop or a person's hand has the character's attention.
export function layerFace(priorPose: FacePose, a: Accent, canLook: boolean) {
  if (a === rest) return priorPose
  const base = { ...priorPose }
  const eyes = a.eyes ?? 0, brow = a.brow ?? 0
  for (const side of ['L','R'] as const) {
    for (const [key,amount] of [
      ['Lid.Wide', Math.max(0,eyes)], ['Lid.Soft', Math.max(0,-eyes)],
      ['Brow.Inner', Math.max(0,-brow)], ['Brow.Lift', Math.max(0,brow)],
      ['Brow.Warm', a.warm ?? 0], ['Lip.Smile', a.smile ?? 0],
      ['Lid.Squint', a.squint], ['Lid.Happy', a.happyLids], ['Brow.Worry', a.worry],
      ['Cheek.Puff', a.puff], ['Cheek.Raise', a.cheekRaise],
    ] as const) {
      if (!amount) continue
      const name = `${key}.${side}` as const
      const prior = base[name] ?? 0
      base[name] = prior + (1-prior) * amount
    }
    // Suppress only this frame. The underlying mood can change mid-take.
    if (a.suppress) {
      const key = `Lip.Smile.${side}` as const
      base[key] = (base[key] ?? 0) * (1 - a.suppress)
    }
  }
  if (a.pinch) base['Lip.Pinch'] = a.pinch
  if (a.slipL) base['Lip.Slip.L'] = a.slipL
  if (a.mouthOpen) {
    base['Lip.Open'] = Math.max(base['Lip.Open'] ?? 0, a.mouthOpen)
    base['Jaw.Open'] = Math.max(base['Jaw.Open'] ?? 0, a.mouthOpen * 0.65)
  }
  // Let composed laugh / surprise / soft-open cues shape the mouth even in
  // silence (mixLips clears aperture channels automatically when speech takes over).
  if (a.burst) base['Lip.Open.Laugh'] = Math.max(base['Lip.Open.Laugh'] ?? 0, a.burst * 0.78)
  if (a.wonder) base['Lip.Open.Tall'] = Math.max(base['Lip.Open.Tall'] ?? 0, a.wonder * 0.62)
  if (a.kind) base['Lip.Open.Small'] = Math.max(base['Lip.Open.Small'] ?? 0, a.kind * 0.36)
  if (a.tongueOut) {
    base['Tongue.Out'] = Math.max(base['Tongue.Out'] ?? 0, a.tongueOut)
  }
  if (canLook) {
    base.LookSide = (base.LookSide ?? 0) + (a.avert ?? 0)
    base.LookDown = Math.max(base.LookDown ?? 0, a.down ?? 0)
  }
  base['Iris.Soft'] = Math.max(base['Iris.Soft'] ?? 0, -eyes)
  base.Blush = Math.max(base.Blush ?? 0, a.blush ?? 0)
  return base
}

const mouthKeys = ['kind', 'wonder', 'burst', 'width', 'roll', 'press', 'show'] as const

// Merge V5.1 oral cues from the active performance accent with the body's baseline mood cue.
// Suppress dampens baseline smiling mouth cues (kind/burst/width/show) during restraint.
export function mouthCueFromAccent(a: Accent, base: MouthCue = {}): MouthCue {
  if (a === rest) return base
  const out: MouthCue = { ...base }
  const hold = a.suppress ?? 0
  if (hold > 0) {
    const keep = Math.max(0, 1 - hold)
    if (out.kind) out.kind *= keep
    if (out.burst) out.burst *= keep
    if (out.width) out.width *= keep
    if (out.show) out.show *= keep
  }
  for (const key of mouthKeys) {
    const v = a[key]
    if (v) out[key] = Math.max(out[key] ?? 0, v)
  }
  if (a.oralLift) out.tongue = Math.max(out.tongue ?? 0, a.oralLift)
  return out
}
