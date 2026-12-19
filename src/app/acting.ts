import type { DeepSeekPerformance } from '../game/deepseek-performance.ts'
import type { PerformanceHistory } from '../game/performance-observation.ts'
import { checkSkill } from '../game/performance.mjs'
import { routePerformance } from '../game/performance-router.mjs'
import { DiagnosisLog } from './performance-diagnosis.ts'

type Input = Parameters<typeof routePerformance>[0] & { facts?: unknown }
type Score = ReturnType<typeof routePerformance> & { composed?: boolean }
type Clock = 'audio' | 'caption'
type Edition = { id: string, version: number, status: string }
type Decision = (input: Input, pool: Edition[]) => Score | Promise<Score>
type Played = { id: string, version: number, at: number }
type Trace = { source: Clock, atMs: number, precision: 'clause', delayMs: number, result: string }

// A cue starts at playback, not when synthesis is requested. No retained
// transcript or per-word claims. Scope this clock to a single conversation.
export class Acting {
  private actor: DeepSeekPerformance
  private pool: () => Edition[]
  private decide: Decision
  private now: () => number
  private window = 0
  private last?: Played
  readonly trace: Trace[] = []
  readonly diagnosis = new DiagnosisLog()

  constructor(actor: DeepSeekPerformance, pool: () => Edition[], decide: Decision = routePerformance,
              now = () => performance.now()) {
    this.actor = actor
    this.pool = pool
    this.decide = decide
    this.now = now
  }

  invalidate() {
    this.window++
  }

  cancel(hard = false) {
    this.invalidate()
    if (hard) {
      this.actor.reset()
      this.last = undefined
    } else this.actor.release()
  }

  present(input: Input, source: Clock, token: number, history?: PerformanceHistory) {
    const actor = this.actor
    if (actor.token !== token || history?.active === false) return () => {}
    const atMs = this.now()
    const scope = ++this.window
      const log = (result: string, meta?: { action?: string, reason?: string, skillId?: string, displayed?: boolean, peakControl?: number }) => {
      if (history?.active === false) return
      const delayMs = this.now() - atMs
      this.trace.push({ source, atMs, precision: 'clause', delayMs, result })
      if (this.trace.length > 32) this.trace.shift()
      const facts = (input as { facts?: { active?: unknown } }).facts
      this.diagnosis.record({
        source,
        atMs,
        delayMs,
        hasAgreement: Boolean(facts?.active),
        decisionAction: meta?.action ?? 'none',
        decisionReason: meta?.reason ?? result,
        skillId: meta?.skillId,
        playbackResult: result,
        displayed: meta?.displayed ?? (result === 'started'),
        peakControl: meta?.peakControl,
        yieldedBy: source === 'audio' ? ['speech'] : [],
        device: 'desktop',
      })
    }
    const lastPlayed = this.last && { id: this.last.id, version: this.last.version,
      state: actor.active === this.last.id ? 'active' : 'recent', ageMs: atMs - this.last.at }
    const stale = () => history?.active === false || this.window !== scope || actor.token !== token || this.now() - atMs > 240
    // Playback has no dependency on this promise. A failed actor is silent.
    void Promise.resolve().then(async () => {
      if (stale()) return log('expired')
      const choice = await this.decide({ ...input, lastPlayed }, this.pool())
      const play = choice.action === 'play' && 'skill' in choice
      const observation = play ? history?.propose(source, choice.skill) : undefined
      if (stale()) {
        observation?.end('expired')
        return log('expired', { action: choice.action, reason: choice.reason, skillId: play ? choice.skill.id : undefined, displayed: false })
      }
      if (choice.action === 'release' && actor.active) actor.settle()
      if (!play) return log(choice.reason, { action: choice.action, reason: choice.reason, displayed: false })
      // The decision is a reference, never a source of poses. Resolve again
      // in case an edition was withdrawn while the decision was pending.
      // Composed contextual takes from #64 still pass checkSkill validation.
      const current = choice.composed
        ? (() => { try { return checkSkill(choice.skill) } catch { return undefined } })()
        : this.pool().find(s =>
            s.id === choice.skill.id && s.version === choice.skill.version && s.status === 'live')
      if (!current) {
        observation?.end('rejected')
        return log('withdrawn', { action: choice.action, reason: choice.reason, skillId: choice.skill.id, displayed: false })
      }
      const result = actor.play({ ...choice, skill: current }, token, 'fresh', observation)
      if (result === 'started') this.last = { id: choice.skill.id, version: choice.skill.version, at: this.now() }
      log(result, {
        action: choice.action,
        reason: choice.reason,
        skillId: choice.skill.id,
        displayed: result === 'started',
        peakControl: typeof choice.strength === 'number' ? choice.strength : undefined,
      })
    }).catch(() => log('unavailable'))
    return () => { if (this.window === scope) this.window++ }
  }
}
