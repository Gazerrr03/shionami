import type { Accent } from './deepseek-performance.ts'

type Source = 'listener' | 'audio' | 'caption'
type State = 'proposed' | 'rejected' | 'expired' | 'started' | 'releasing' | 'cancelled' | 'completed'
type Attempt = {
  attemptId: number
  source: Source
  skillId: string
  version: number
  state: State
  proposedAtMs: number
  firstChangeAtMs?: number
  smileAtMs?: number
  endedAtMs?: number
}

const windowMs = 30_000
const limit = 12
const minimumChange = .025

// Evidence is limited to controls emitted by the performance player.
// It says nothing about the baseline pose, speech or the viewer.
export class PerformanceHistory {
  private residentId?: string
  private closed = false
  private readonly now: () => number
  private sequence = 0
  private attempts: Attempt[] = []

  constructor(residentId?: string, now = () => performance.now()) {
    this.residentId = residentId
    this.now = now
  }

  get active() { return !this.closed }

  close() {
    this.closed = true
    this.residentId = undefined
    this.attempts = []
  }

  private trim(now: number) {
    while (this.attempts.length && now - this.attempts[0].proposedAtMs >= windowMs) this.attempts.shift()
  }

  read(residentId: string | undefined) {
    if (!this.residentId || residentId !== this.residentId)
      return { smile: 'unknown', attempts: [] } as const
    this.trim(this.now())
    const attempts = this.attempts.map(entry => ({
      ...entry,
      smile: entry.smileAtMs === undefined ? 'unknown' : 'corners-raised',
    } as const))
    const smile = attempts.some(entry => entry.smile === 'corners-raised') ? 'corners-raised' : 'unknown'
    return { smile, attempts } as const
  }

  propose(source: Source, { id, version }: { id: string, version: number }) {
    if (!this.residentId || !['listener', 'audio', 'caption'].includes(source) ||
        typeof id !== 'string' || !/^[a-z][a-z0-9-]{1,47}$/.test(id) ||
        !Number.isSafeInteger(version) || version < 1) return
    const entry: Attempt = {
      attemptId: ++this.sequence, source, skillId: id, version, state: 'proposed', proposedAtMs: this.now(),
    }
    this.trim(entry.proposedAtMs)
    this.attempts.push(entry)
    if (this.attempts.length > limit) this.attempts.shift()
    return {
      start: () => { if (entry.state === 'proposed') entry.state = 'started' },
      sample: (pose: Accent) => {
        if (entry.state !== 'started' || entry.smileAtMs !== undefined) return
        const now = this.now()
        if ((pose.smile ?? 0) >= minimumChange) entry.smileAtMs = now
        if (entry.firstChangeAtMs === undefined && Object.values(pose).some(v => Math.abs(v) >= minimumChange)) {
          entry.firstChangeAtMs = now
        }
      },
      release: () => { if (entry.state === 'started') entry.state = 'releasing' },
      end: (state: 'rejected' | 'expired' | 'cancelled' | 'completed') => {
        if (entry.endedAtMs !== undefined) return
        entry.state = state
        entry.endedAtMs = this.now()
      },
    }
  }
}

export type Observation = ReturnType<PerformanceHistory['propose']>
