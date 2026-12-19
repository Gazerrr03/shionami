import type { DecisionFacts } from './decision-facts.ts'
import type { SpeechProgress } from './listen.ts'
import type { DeepSeekPerformance } from '../game/deepseek-performance.ts'
import type { PerformanceHistory } from '../game/performance-observation.ts'
import { routePerformance, skipListening } from '../game/performance-router.mjs'

type Phase = 'tentative' | 'confirmed'
type View = (phase: Phase) => ReturnType<DecisionFacts['listening'] | DecisionFacts['current']>
type Cue = { id: string, version: number, status: string }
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
  private decide = routePerformance
  private utterance = 0
  private revision = 0
  private previous?: string
  private closed = false
  private generation = 0
  private seen = new Set<string>()

  constructor(actor: DeepSeekPerformance, pool: Cue[], history?: PerformanceHistory,
              facts?: View) {
    this.facts = facts
    this.actor = actor
    this.pool = pool
    this.history = history
  }

  private choose(text: string, phase: Phase) {
    const clause = reliable(text)
    if (!clause) return
    const view = this.facts?.(phase)
    const facts = view && { ...view, phase, utteranceId: this.utterance, revision: this.revision }
    const choice = this.decide({ text: clause, speaker: 'user', place: view?.place, facts }, this.pool)
    if (choice.action === 'play' && 'skill' in choice) return choice
  }

  private withdraw() {
    if (this.previous && this.actor.active === this.previous) this.actor.release()
    this.previous = undefined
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
    this.generation++
    this.revision = event.revision
    const choice = event.audioMs >= 900 ? this.choose(event.text, 'tentative') : undefined
    if (!choice) {
      this.withdraw()
      return 'listen'
    }
    const id = choice.skill.id
    if (this.previous && this.previous !== id) this.withdraw()
    if (this.seen.has(id)) return 'hold'
    const observation = this.history?.propose('listener', choice.skill)
    const result = this.actor.play(choice, this.actor.token, this.seen.size ? 'correction' : 'fresh', observation)
    if (result === 'started') {
      this.previous = id
      this.seen.add(id)
    }
    return result
  }

  // Called before finish() releases the gate. Only a reaction actually seen
  // during this utterance can consume the answering accent.
  handoff(utteranceId: number) {
    const generation = this.generation
    const shown = !this.closed && this.utterance === utteranceId &&
      (this.actor.active === undefined || this.actor.displaying) ? this.previous : undefined
    return (final: string, reply: string) => {
      if (!shown || generation !== this.generation || this.history?.active === false) return false
      const choice = this.choose(final, 'confirmed')
      if (!choice || choice.skill.id !== shown) return false
      // A short fragment like “原来” alone cannot veto “原来你还记得”.
      const line = reply.replace(/[呀啦呢啊吧！。，…\s]+$/gu, '')
      return choice.skill.reply.some((cue: string) =>
        cue.length > 2 ? reply.includes(cue) : line.endsWith(cue))
    }
  }
}
