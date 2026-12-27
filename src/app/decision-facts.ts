import type { ConversationPlace, Story } from './conversation'
import type { PerformanceHistory } from '../game/performance-observation.ts'

type Agreement = {
  terms: { activity?: string, rule?: string, caller?: string, cue?: string, response?: string }
  by: string, turn: number, acceptedBy: string, acceptedTurn: number
} | null
type Memory =
  | { route: 'ordinary', recentTurns: number, saved: number, notes: number, selection: 'matched' | 'disabled' | 'no-match' }
  | { route: 'explicit', selected: 'saved' | 'recent' | 'home' | 'episode' | 'none' }
  | { route: 'direct' | 'card' | 'scene' }
type Dialogue = { id: string, turn: number }
export type Selection = {
  residentId: string, dialogue: Dialogue, revoked: number, active: Agreement, story: Story, memory: Memory
  room: { place: ConversationPlace, companion: ConversationPlace, night: boolean, holdingHand: boolean }
}

// This is a local view, never a journal or a source of permissions. Only
// delivered rules persist across turns. A new utterance has no search result.
export class DecisionFacts {
  private residentId?: string
  private id: string
  private turn = 0
  private active: Agreement = null
  private selection?: Selection
  private withdrawn = false
  private confirmed = false
  private presented = 0
  private presentedTurn?: number
  private revoked = 0

  constructor(id: string, residentId?: string, revoked = 0) {
    this.id = id
    this.residentId = residentId
    this.revoked = revoked
  }

  private matches(dialogue: Dialogue) {
    return !!this.residentId && dialogue.id === this.id && dialogue.turn === this.turn
  }

  private observed(history: PerformanceHistory) {
    const { smile, attempts } = history.read(this.residentId)
    if (smile === 'corners-raised') return smile
    return attempts.some(a => a.firstChangeAtMs !== undefined) ? 'changed' : 'unknown'
  }

  begin(dialogue: Dialogue, history: PerformanceHistory, exit: boolean) {
    if (!this.residentId || dialogue.id !== this.id || dialogue.turn <= this.turn || !history.active) return
    this.turn = dialogue.turn
    this.selection = undefined
    this.withdrawn = this.confirmed = false
    this.presented = 0
    if (exit) this.active = null
    return { residentId: this.residentId, observed: this.observed(history), presentedTurn: this.presentedTurn }
  }

  select(value: Selection) {
    if (!this.matches(value.dialogue) || value.residentId !== this.residentId ||
        value.revoked < this.revoked || this.withdrawn || this.selection) return false
    this.selection = structuredClone(value)
    this.active = this.selection.active
    return true
  }

  confirm(dialogue: Dialogue, active: Agreement) {
    if (!this.matches(dialogue) || !this.selection || this.confirmed) return false
    this.confirmed = true
    const changed = this.active?.acceptedTurn !== active?.acceptedTurn || this.active?.by !== active?.by
    this.active = structuredClone(active)
    return changed
  }

  revoke(version: number) {
    if (version <= this.revoked) return false
    this.revoked = version
    const memory = this.selection?.memory
    const affected = memory?.route === 'card' || (memory?.route === 'ordinary' && memory.saved > 0) ||
      (memory?.route === 'explicit' && memory.selected === 'saved')
    if (affected) {
      this.selection = undefined
      this.withdrawn = true
    }
    return affected
  }

  show(dialogue: Dialogue) {
    if (this.matches(dialogue)) this.presented++
  }

  complete(dialogue: Dialogue) {
    if (this.matches(dialogue) && this.presented) this.presentedTurn = dialogue.turn
  }

  listening(history: PerformanceHistory, story: Story, place?: ConversationPlace) {
    if (!this.residentId || !history.active) return
    return { active: structuredClone(this.active), observed: this.observed(history), story, place }
  }

  current(history: PerformanceHistory) {
    if (!this.selection || !history.active) return
    const { story, memory, room } = this.selection
    return {
      phase: this.presented ? 'presented' : 'confirmed', presentedClauses: this.presented, heard: 'unknown',
      ...this.listening(history, story), ...room, memory: { ...memory },
    }
  }
}
