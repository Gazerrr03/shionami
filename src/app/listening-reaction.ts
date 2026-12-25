import type { DecisionFacts } from './decision-facts.ts'
import type { SpeechProgress } from './listen.ts'
import type { DeepSeekPerformance } from '../game/deepseek-performance.ts'
import type { PerformanceHistory } from '../game/performance-observation.ts'
import { routePerformance, skipListening } from '../game/performance-router.mjs'
import { createContextualRouter } from '../game/contextual-router.mjs'
import { hasSmileAgreement, RestraintState } from '../game/expression-decision.mjs'

type Phase = 'tentative' | 'confirmed'
type View = (phase: Phase) => ReturnType<DecisionFacts['listening'] | DecisionFacts['current']>
type Cue = { id: string, version: number, status: string }
export type SemanticJudge = (
  input: {
    text: string
    speaker: 'user' | 'mate'
    agreement?: unknown
    observed?: string
    phase: Phase
  },
  signal: AbortSignal,
) => Promise<unknown>
type ListenerOptions = {
  state?: RestraintState
  judge?: SemanticJudge
  contextual?: boolean
}
const quiet = /没说|关麦|安静|别反应|不用回应|不要回应|别做表情|别说话|只听|先听我说完/
const unsure = /要是|万一|会不会|还没出|希望|差点|是不是|怀疑|谁被|听说|举例|例如|假设/
const transition = /结果|后来|最后|实际上|不对|说错了|更正一下|其实|但是|可是/

function reliable(text: string) {
  if (quiet.test(text) || skipListening(text) || unsure.test(text)) return ''
  // “以为最后被录取了” is speculation. A completed prediction followed
  // by a distinct outcome such as “以为没戏，结果录取了” can be acted on.
  const prediction = text.split('以为')
  if (prediction.length > 2) return ''
  if (prediction.length === 2) {
    const prior = prediction[1].split(transition)[0].replace(/[\p{P}\s]/gu, '')
    if (!transition.test(prediction[1]) || !/(?:没戏|能过|没过|失败|没希望|落选|通过|录取|成功)了?$/.test(prior)) return ''
  }
  const last = text.split(transition).at(-1)!.trim()
  if (/没想到$|不过$|但$|却$/.test(last)) return ''
  return last
}

export class ListeningReaction {
  private actor: DeepSeekPerformance
  private pool: Cue[]
  private history?: PerformanceHistory
  private facts?: View
  private decide: (input: Parameters<typeof routePerformance>[0] & { facts?: unknown }, approved?: Cue[], semantic?: unknown) => ReturnType<typeof routePerformance> & { needsModel?: boolean }
  private judge?: SemanticJudge
  private pendingJudge?: AbortController
  private utterance = 0
  private revision = 0
  private previous?: string
  private closed = false
  private generation = 0
  private seen = new Set<string>()

  constructor(actor: DeepSeekPerformance, pool: Cue[], history?: PerformanceHistory,
              facts?: View, options?: ListenerOptions) {
    this.facts = facts
    this.actor = actor
    this.pool = pool
    this.history = history
    this.judge = options?.judge
    const contextual = Boolean(options?.contextual || options?.judge || options?.state)
    this.decide = (contextual
      ? createContextualRouter({ state: options?.state ?? new RestraintState() })
      : routePerformance) as never
  }

  private abortJudge() {
    this.pendingJudge?.abort()
    this.pendingJudge = undefined
  }

  private choose(text: string, phase: Phase, semantic: unknown = null) {
    const clause = reliable(text)
    if (!clause) return
    const view = this.facts?.(phase)
    const facts = view && { ...view, phase, utteranceId: this.utterance, revision: this.revision }
    const input = { text: clause, speaker: 'user' as const, place: view?.place, facts }
    return { clause, view, input, choice: this.decide(input, this.pool, semantic) }
  }

  private withdraw() {
    this.abortJudge()
    if (this.previous && this.actor.active === this.previous) this.actor.release()
    this.previous = undefined
  }

  private applyChoice(choice: { action: string, skill?: { id: string, version: number } } & Record<string, unknown>) {
    if (choice.action !== 'play' || !choice.skill) return 'listen'
    const id = choice.skill.id
    if (this.previous && this.previous !== id) {
      if (this.actor.active === this.previous) this.actor.release()
      this.previous = undefined
    }
    if (this.seen.has(id)) return 'hold'
    const observation = this.history?.propose('listener', choice.skill)
    const result = this.actor.play(choice as never, this.actor.token, this.seen.size ? 'correction' : 'fresh', observation)
    if (result === 'started') {
      this.previous = id
      this.seen.add(id)
    }
    return result
  }

  update(event: SpeechProgress) {
    if (this.history?.active === false || event.utteranceId < this.utterance) return 'stale'
    if (event.utteranceId !== this.utterance) {
      this.withdraw()
      this.utterance = event.utteranceId
      this.seen.clear()
      this.revision = 0
      this.closed = false
    }
    if (this.closed || event.revision < this.revision) return 'stale'
    if (event.kind === 'revoke') {
      if (event.reason !== 'finish') this.generation++
      this.closed = event.reason === 'finish' || event.reason === 'reset'
      this.revision = event.revision
      this.withdraw()
      return 'revoked'
    }
    if (this.revision === event.revision) return 'stale'
    this.abortJudge()
    this.generation++
    this.revision = event.revision
    const evaluated = event.audioMs >= 900 ? this.choose(event.text, 'tentative') : undefined
    if (!evaluated) {
      this.withdraw()
      return 'listen'
    }
    const { choice, clause, view, input } = evaluated
    if (choice.action === 'play' && 'skill' in choice) {
      return this.applyChoice(choice as never)
    }
    if (choice.action === 'hold') return 'hold'
    if (choice.action === 'release') {
      this.withdraw()
      return 'listen'
    }
    // Novel utterance that local cues could not classify: run async #64/#65
    // semantic judge in the background without blocking ASR or dialogue.
    if (this.judge && (choice as { needsModel?: boolean }).needsModel) {
      const controller = new AbortController()
      this.pendingJudge = controller
      const utteranceId = this.utterance
      const revision = this.revision
      const generation = this.generation
      void this.judge({
        text: clause,
        speaker: 'user',
        agreement: view?.active ?? null,
        observed: view?.observed ?? 'unknown',
        phase: 'tentative',
      }, controller.signal).then((semantic) => {
        if (controller.signal.aborted || this.pendingJudge !== controller) return
        this.pendingJudge = undefined
        if (this.closed || this.history?.active === false || this.utterance !== utteranceId ||
            this.revision !== revision || this.generation !== generation || !semantic) return
        const refined = this.decide(input, this.pool, semantic)
        if (refined.action === 'play' && 'skill' in refined) this.applyChoice(refined as never)
        else if (refined.action === 'release') this.withdraw()
      }).catch(() => {
        if (this.pendingJudge === controller) this.pendingJudge = undefined
      })
      return 'listen'
    }
    this.withdraw()
    return 'listen'
  }

  // Called before finish() releases the gate. Only a reaction actually seen
  // during this utterance can consume the answering accent.
  handoff(utteranceId: number) {
    const generation = this.generation
    const shown = !this.closed && this.utterance === utteranceId &&
      (this.actor.active === undefined || this.actor.displaying) ? this.previous : undefined
    return (final: string, reply: string) => {
      if (!shown || generation !== this.generation || this.history?.active === false) return false
      const evaluated = this.choose(final, 'confirmed')
      if (!evaluated) return false
      const { choice, view } = evaluated
      if (shown.startsWith('composed-')) {
        if (hasSmileAgreement({ facts: view }) && /没笑|才没|忍住|不算/.test(reply)) return true
        return choice.action === 'play' && 'skill' in choice && choice.skill.id === shown
      }
      if (choice.action !== 'play' || !('skill' in choice) || choice.skill.id !== shown) return false
      // A short fragment like “原来” alone cannot veto “原来你还记得”.
      const line = reply.replace(/[呀啦呢啊吧！。，…\s]+$/gu, '')
      return choice.skill.reply.some((cue: string) =>
        cue.length > 2 ? reply.includes(cue) : line.endsWith(cue))
    }
  }
}
