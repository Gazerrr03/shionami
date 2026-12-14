import { checkSkill, performanceTake, samplePerformance } from './performance.mjs'
import type { FacePose } from './mio-face.ts'

export type Accent = Partial<Record<'eyes' | 'brow' | 'warm' | 'smile' | 'down' | 'avert' | 'blush'
  | 'curl' | 'fins' | 'tilt' | 'locks', number>>
type Take = ReturnType<typeof performanceTake>
const rest: Accent = Object.freeze({})

// No queue. A cancellation invalidates even a decision which has not arrived yet.
export class MioPerformance {
  private clock = 0
  private current?: Take
  private elapsed = 0
  private fading?: { pose: Accent, duration: number }
  private value: Accent = rest
  private generation = 0

  get token() { return this.generation }
  get active() { return this.current?.skill.id as string | undefined }
  get displaying() { return !!this.current && !this.fading && this.elapsed >= .08 }
  get busy() { return !!this.current || !!this.fading }
  get now() { return this.clock }

  play(take: Take, token: number, mode: 'fresh' | 'correction' = 'fresh') {
    if (token !== this.token) return 'expired'
    // A corrected transcript replaces the same listening event. Finish
    // fading the prior pose first, with at most one cancellable replacement.
    if (this.current || (this.fading && mode !== 'correction')) return 'occupied'
    if (take.skill.status !== 'live') return 'unpublished'
    this.current = performanceTake(take.skill, take.strength, take.duration)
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
    this.generation++
    this.settle()
  }

  // A change of meaning can end one accent without cancelling the turn.
  settle() {
    if (!this.current) return
    if (this.fading) {
      this.current = undefined
      return
    }
    this.fading = { pose: this.value, duration: this.current.skill.release }
    this.current = undefined
    this.elapsed = 0
  }

  reset() {
    this.generation++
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
        this.fading = undefined
        this.elapsed = 0
        this.value = rest
      } else {
        this.value = Object.fromEntries(Object.entries(this.fading.pose).map(([k, v]) => [k, w * v]))
      }
    } else if (this.current) {
      const { skill, duration, strength } = this.current
      const phase = this.elapsed / duration
      if (phase >= 1) {
        this.current = undefined
        this.value = rest
      } else this.value = samplePerformance(skill, phase, strength)
    }
    return this.value
  }
}

// Speech and blink still go through composeMioFace. The gameplay gaze has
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
    ] as const) {
      const name = `${key}.${side}` as const
      const prior = base[name] ?? 0
      base[name] = prior + (1-prior) * amount
    }
  }
  if (canLook) {
    base.LookSide = (base.LookSide ?? 0) + (a.avert ?? 0)
    base.LookDown = Math.max(base.LookDown ?? 0, a.down ?? 0)
  }
  base['Iris.Soft'] = Math.max(base['Iris.Soft'] ?? 0, -eyes)
  base.Blush = Math.max(base.Blush ?? 0, a.blush ?? 0)
  return base
}
