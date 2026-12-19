// #79 Lightweight moment diagnosis trace.
// Maps subjective player feedback ("刚才太淡了" / "没看懂" / "不喜欢") to the
// earliest verifiable stage without storing private transcripts or mutating persona.

export type FeedbackKind = 'faint' | 'unclear' | 'dislike'
export type DiagnosisStage =
  | 'not-selected'
  | 'cancelled-or-expired'
  | 'yielded-by-part'
  | 'played-but-subtle'
  | 'unknown'

export type MomentRecord = {
  momentIndex: number
  source: 'listener' | 'audio' | 'caption'
  atMs: number
  delayMs: number
  hasAgreement: boolean
  decisionAction: string
  decisionReason: string
  skillId?: string
  playbackResult: string
  displayed: boolean
  peakControl?: number
  yieldedBy: Array<'speech' | 'touch' | 'blink'>
  device: 'desktop' | 'quest' | 'simulation'
}

export type DiagnosisReport = {
  feedback: FeedbackKind
  ambiguous: boolean
  earliestStage: DiagnosisStage
  moment?: MomentRecord
  candidates: MomentRecord[]
  verified: string[]
  unknowns: string[]
}

const MAX_RECORDS = 32

export class DiagnosisLog {
  private sequence = 0
  private entries: MomentRecord[] = []

  record(entry: Omit<MomentRecord, 'momentIndex'>): MomentRecord {
    const item: MomentRecord = {
      momentIndex: ++this.sequence,
      source: entry.source,
      atMs: entry.atMs,
      delayMs: entry.delayMs,
      hasAgreement: Boolean(entry.hasAgreement),
      decisionAction: entry.decisionAction,
      decisionReason: entry.decisionReason,
      skillId: entry.skillId,
      playbackResult: entry.playbackResult,
      displayed: Boolean(entry.displayed),
      peakControl: entry.peakControl,
      yieldedBy: [...entry.yieldedBy],
      device: entry.device,
    }
    this.entries.push(item)
    if (this.entries.length > MAX_RECORDS) this.entries.shift()
    return item
  }

  all(): MomentRecord[] {
    return this.entries.map((e) => ({ ...e, yieldedBy: [...e.yieldedBy] }))
  }

  clear() {
    this.entries = []
  }
}

export function diagnoseMoment(
  records: readonly MomentRecord[],
  query: { momentIndex?: number; atMs?: number; windowMs?: number; feedback: FeedbackKind },
): DiagnosisReport {
  const { momentIndex, atMs, windowMs = 2500, feedback } = query
  let candidates: MomentRecord[] = []

  if (momentIndex !== undefined) {
    candidates = records.filter((r) => r.momentIndex === momentIndex)
  } else if (atMs !== undefined) {
    candidates = records.filter((r) => Math.abs(r.atMs - atMs) <= windowMs)
    candidates.sort((a, b) => Math.abs(a.atMs - atMs) - Math.abs(b.atMs - atMs))
  } else if (records.length) {
    candidates = [records[records.length - 1]]
  }

  if (!candidates.length) {
    return {
      feedback,
      ambiguous: false,
      earliestStage: 'unknown',
      candidates: [],
      verified: [],
      unknowns: ['missing-moment-record', 'viewer-perception-unverified'],
    }
  }

  const ambiguous = momentIndex === undefined && candidates.length > 1
  const moment = candidates[0]
  const verified: string[] = [
    `context:agreement=${moment.hasAgreement}`,
    `decision:${moment.decisionAction}(${moment.decisionReason})`,
    `playback:${moment.playbackResult}`,
  ]
  const unknowns: string[] = ['viewer-perception-unverified']

  if (moment.yieldedBy.length) verified.push(`yielded:${moment.yieldedBy.join(',')}`)
  if (moment.peakControl !== undefined) verified.push(`peak:${moment.peakControl.toFixed(3)}`)
  else unknowns.push('frame-peak-unrecorded')

  let earliestStage: DiagnosisStage
  if (moment.decisionAction !== 'play' || !moment.skillId) {
    earliestStage = 'not-selected'
  } else if (
    moment.playbackResult !== 'started' ||
    !moment.displayed
  ) {
    earliestStage = 'cancelled-or-expired'
  } else if (moment.yieldedBy.length > 0 && (moment.peakControl ?? 0) < 0.35) {
    earliestStage = 'yielded-by-part'
  } else if (moment.peakControl !== undefined && moment.peakControl > 0) {
    earliestStage = 'played-but-subtle'
  } else {
    earliestStage = 'unknown'
  }

  return {
    feedback,
    ambiguous,
    earliestStage,
    moment,
    candidates,
    verified,
    unknowns,
  }
}
