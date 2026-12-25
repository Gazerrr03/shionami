// #64 Contextual expression decision engine.
// Separates Layer 1 (subjective feeling), Layer 2 (expressive intent), and
// Layer 3 (continuous local restraint state) so restraint outcomes emerge
// dynamically instead of being scripted the moment a reaction starts.

export const defaultPersonality = Object.freeze({
  humorSensitivity: 0.72,
  competitiveness: 0.78,
  restraintSkill: 0.56,
  expressiveness: 0.74,
  softHearted: 0.58,
})

const LONG_WAIT_TIMELINE = Object.freeze([
  { atMs: 0, phase: 'still' },
  { atMs: 225, phase: 'still' },
  { atMs: 850, phase: 'open' },
  { atMs: 1850, phase: 'smile' },
])

const SMILE_AGREEMENT = /比谁先笑|谁先笑|憋笑|不许笑|忍笑|嘴角动就算|露齿才算|笑了就算/
const INTERRUPT_BOUNDARY = /先停|别闹了|不玩了|停一下|安静|别说|别演|别动|不要表情|先让我说完|等一下|别提了/
const SERIOUS_BOUNDARY = /我是认真的|认真地说|不是开玩笑|别笑我|不要笑我|没过|难过|难受|崩溃|伤心|去世|离世|受伤|分手|委屈|失业|失去|生病|痛苦|哭了|搞砸/
const QUOTATION = /[“”「」『』"]|(?:他|她|别人|朋友|同事)(?:们)?(?:对我)?说|原话|转述|举个例子|假如|反话|讽刺|才怪/
const NEGATIVE_REVERSAL = /一点也不想去|一点都高兴不起来|一点都不开心|并不开心|不想去|并不想去|没被录取|没拿到|没通过|说错|记错|并非|搞错|才不是|(?:没|未|并不|不是|不再|不太|不).{0,4}(?:开心|高兴|想去|可爱|好看|漂亮|喜欢|记得|成功|通过|录取|考上|做到了|好消息|拿到|搞定)/
const UNCERTAIN = /如果|或许|也许|好像|可能|不确定|不知道|难道|吗[？?。！!]*$|[?？]/
const BARE_STOP_WORD = /^(?:别笑|不要笑|忍住|笑|嗯|啊|哦)[。！!？?…\s]*$/

const LONG_WAIT_CUE = /等了.*(?:年|久|好久)|整整.*年|多年.*(?:心愿|约定|终于)|终于有了答复/
const SURPRISE_CUE = /没想到|居然入围|真的入围|竟然入围|意外|居然赢了|真的赢了|第一次参赛/
const REMEMBERED_CUE = /我还记得你|我一直记得你|记得你最爱|记得你喜欢|特意给你|给你带了|给你留了|为你准备/
const SHARED_JOY_CUE = /拿到.*证|潜水证|考上了|被录取了|录取了|通过了|入围了|做到了|搞定了|好消息/
const AMUSED_CUE = /学[你我]走路|太好笑|逗你|冷笑话|搞笑|滑稽|笑死|噗|哈哈|开个玩笑/
const HOBBY_CUE = /一起去看海|约好散步|一起散步|一起听歌|一起去海边|周末一起|今晚可以一起/
const SMALL_TASK_CUE = /小纸船|扶正|摆正|修好了|擦干净|叠好了|拼好了/
const ACHIEVEMENT_CUE = /真的成了|成了|成功了|做成了/

const clamp = (v, lo = 0, hi = 1) => (Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : lo)
const normalizeKey = (s) => String(s || '').normalize('NFKC').replace(/[\p{P}\s]+/gu, '').toLowerCase()

export function hasSmileAgreement(input) {
  if (!input) return false
  if (typeof input === 'string') return SMILE_AGREEMENT.test(input)
  const active = input.facts?.active ?? (typeof input.agreement === 'object' ? input.agreement : null)
  const raw = typeof input.agreement === 'string'
    ? input.agreement
    : active?.terms
      ? [active.terms.activity, active.terms.rule, active.terms.cue, active.terms.response].filter(Boolean).join(' ')
      : ''
  return SMILE_AGREEMENT.test(raw)
}

function resolvePrior(input) {
  if (typeof input.prior === 'string' && input.prior.trim()) return input.prior.trim()
  if (Array.isArray(input.history) && input.history.length) {
    return input.history.map((h) => h?.text || '').filter(Boolean).join(' ')
  }
  return ''
}

// Fast local contextual evaluator for Layer 1 (feeling) and Layer 2 (intent).
// Reads #63 facts (active agreement, observed smile, memory route, phase)
// as well as #60 snapshot fields. Never inflates L1 intensity from punctuation.
export function assessContextLocally(input) {
  const speaker = input.speaker || 'user'
  const text = String(input.text || '').trim()
  const prior = resolvePrior(input)
  const event = input.event || 'line'
  const active = Boolean(input.active || input.lastPlayed?.state === 'active')
  const agreement = hasSmileAgreement(input)
  const observed = input.facts?.observed || 'unknown'
  const both = prior ? `${prior}。${text}` : text
  const evidenceKey = `${speaker}:${normalizeKey(prior)}|${normalizeKey(text)}`

  const make = (feeling, intent, needsModel = false) => ({
    feeling,
    intent,
    evidenceKey,
    needsModel,
  })

  if (!text) {
    return make(
      { kind: 'neutral', level: 0, cause: '缺少文本', novelty: 0 },
      { stance: 'none', effort: 0 },
    )
  }

  // Hard interrupts, quiet cues and explicit stop always settle immediately.
  if (event === 'interrupt' || event === 'quiet' || INTERRUPT_BOUNDARY.test(text)) {
    return make(
      { kind: 'serious', level: 0, cause: '对方叫停或要求安静', novelty: 0 },
      { stance: active ? 'settle' : 'none', effort: 0 },
    )
  }

  // Pause, repeat, or mate's own in-progress caption while a reaction is active: hold.
  if (event === 'pause' || event === 'repeat') {
    return make(
      { kind: 'neutral', level: 0, cause: '重复或停顿，延续当前反应', novelty: 0 },
      { stance: active ? 'hold' : 'none', effort: agreement ? 0.7 : 0 },
    )
  }
  if (speaker === 'mate' && active && (/…|\.{3}$/.test(text) || agreement)) {
    return make(
      { kind: 'neutral', level: 0, cause: '自身字幕延续倾听中的反应', novelty: 0 },
      { stance: 'hold', effort: agreement ? 0.7 : 0 },
    )
  }

  // Semantic reversal (even without conjunctions like 可是/但是) settles immediately.
  if (NEGATIVE_REVERSAL.test(text) || (event === 'revision' && NEGATIVE_REVERSAL.test(both))) {
    return make(
      { kind: 'negative', level: 0, cause: '后半句否定了原先的喜悦', novelty: 0 },
      { stance: active ? 'settle' : 'none', effort: 0 },
    )
  }

  // Serious boundaries, bare fragments without agreement, quotes and speculation.
  if (SERIOUS_BOUNDARY.test(both) || input.mood === 'care') {
    return make(
      { kind: 'serious', level: 0, cause: '对方处于认真或难过语境', novelty: 0 },
      { stance: active ? 'settle' : 'none', effort: 0 },
    )
  }
  if (BARE_STOP_WORD.test(text) && !agreement) {
    return make(
      { kind: 'neutral', level: 0, cause: '片段过短且无生效约定', novelty: 0 },
      { stance: 'none', effort: 0 },
    )
  }
  if (QUOTATION.test(both)) {
    return make(
      { kind: 'neutral', level: 0, cause: '对方在转述或举例', novelty: 0 },
      { stance: 'none', effort: 0 },
    )
  }
  if (speaker === 'user' && UNCERTAIN.test(text)) {
    return make(
      { kind: 'neutral', level: 0, cause: '不确定或询问语气', novelty: 0 },
      { stance: 'none', effort: 0 },
    )
  }

  // Layer 1: Classify cause & L1-L5 inner intensity independently of punctuation.
  let feeling = null

  if (LONG_WAIT_CUE.test(both) && (ACHIEVEMENT_CUE.test(text) || SHARED_JOY_CUE.test(text))) {
    feeling = { kind: 'long-wait', level: 5, cause: '多年心愿终于实现', novelty: 1 }
  } else if (SURPRISE_CUE.test(both)) {
    feeling = { kind: 'surprise', level: 4, cause: '意外的共同突破', novelty: 0.95 }
  } else if (REMEMBERED_CUE.test(both)) {
    feeling = { kind: 'remembered', level: 3, cause: '自己的喜好被对方记住', novelty: 0.85 }
  } else if (SHARED_JOY_CUE.test(text)) {
    feeling = { kind: 'shared-joy', level: 3, cause: '替对方取得好消息高兴', novelty: 0.85 }
  } else if (AMUSED_CUE.test(both)) {
    feeling = { kind: 'amused', level: 3, cause: '被对方的话逗乐', novelty: 0.9 }
  } else if (HOBBY_CUE.test(both)) {
    feeling = { kind: 'shared-joy', level: 2, cause: '共同期待的小事', novelty: 0.65 }
  } else if (SMALL_TASK_CUE.test(both) && ACHIEVEMENT_CUE.test(text)) {
    // Exclamation marks on a small everyday task stay L1.
    feeling = { kind: 'shared-joy', level: 1, cause: '日常小事顺利完成', novelty: 0.4 }
  } else if (ACHIEVEMENT_CUE.test(text)) {
    feeling = { kind: 'shared-joy', level: 2, cause: '事情顺利完成', novelty: 0.6 }
  }

  if (!feeling) {
    // Unfamiliar utterance (e.g. a novel joke): defer to async semantic judge if available.
    const longEnough = normalizeKey(text).length >= 5
    return make(
      { kind: 'neutral', level: 0, cause: '未命中本地已知线索', novelty: 0 },
      { stance: 'none', effort: agreement ? 0.65 : 0 },
      longEnough,
    )
  }

  // Layer 2: Expressive intent incorporates active agreement and #62 observed evidence.
  if (agreement && ['amused', 'shared-joy', 'surprise'].includes(feeling.kind) && feeling.level >= 2) {
    if (speaker === 'mate' && observed === 'corners-raised' && /好吧|算你赢|忍不住|破功/.test(text)) {
      return make(feeling, { stance: 'release', effort: 0.1 })
    }
    return make(feeling, { stance: 'restrain', effort: 0.82 })
  }

  return make(feeling, { stance: 'natural', effort: 0 })
}

// Validate structured Layer 1 + Layer 2 output coming from an LLM (/api/express).
const VALID_KINDS = new Set(['amused', 'shared-joy', 'remembered', 'surprise', 'long-wait', 'neutral', 'serious', 'negative'])
const VALID_STANCES = new Set(['natural', 'restrain', 'yield', 'release', 'hold', 'settle', 'none'])

export function sanitizeSemanticJudgment(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const f = raw.feeling
  const i = raw.intent
  if (!f || !i || typeof f !== 'object' || typeof i !== 'object') return null
  if (!VALID_KINDS.has(f.kind) || !VALID_STANCES.has(i.stance)) return null
  const level = Number.isInteger(f.level) ? Math.max(0, Math.min(5, f.level)) : Math.round(clamp(Number(f.level), 0, 5))
  const cause = typeof f.cause === 'string' && f.cause.trim() ? f.cause.trim().slice(0, 60) : '语境判断'
  const novelty = clamp(f.novelty === undefined ? 0.85 : Number(f.novelty), 0, 1)
  const effort = clamp(i.effort === undefined ? (i.stance === 'restrain' ? 0.8 : 0) : Number(i.effort), 0, 1)
  return {
    feeling: { kind: f.kind, level, cause, novelty },
    intent: { stance: i.stance, effort },
  }
}

// Layer 3: Continuous local restraint state (Solution C).
// Tracks only mirth, effort, and accumulated restraint load.
// Non-monotonic: recovers during pauses, adapts to repeated punchlines,
// and resets immediately on serious boundaries or stop cues.
export class RestraintState {
  constructor(initial = {}) {
    this.mirth = clamp(initial.mirth ?? 0)
    this.effort = clamp(initial.effort ?? 0)
    this.load = clamp(initial.load ?? 0)
    this.lastOutcome = initial.lastOutcome ?? 'none'
    this.lastEvidenceKey = initial.lastEvidenceKey ?? ''
    this.recentKeys = new Map(initial.recentKeys ?? [])
  }

  snapshot() {
    return {
      mirth: this.mirth,
      effort: this.effort,
      load: this.load,
      lastOutcome: this.lastOutcome,
      lastEvidenceKey: this.lastEvidenceKey,
      recentKeys: [...this.recentKeys.entries()],
    }
  }

  clone() {
    return new RestraintState(this.snapshot())
  }

  reset() {
    this.mirth = 0
    this.effort = 0
    this.load = 0
    this.lastOutcome = 'none'
    this.lastEvidenceKey = ''
    this.recentKeys.clear()
  }

  // Time recovery during pauses prevents a deterministic "always break" meter.
  tick(dtSeconds) {
    if (!Number.isFinite(dtSeconds) || dtSeconds <= 0) return
    this.load = clamp(this.load * Math.exp(-dtSeconds * 0.34))
    this.mirth = clamp(this.mirth * Math.exp(-dtSeconds * 0.16))
    if (this.mirth < 0.02) this.mirth = 0
    if (this.load < 0.02) this.load = 0
  }

  holdCapacity(effort, personality = defaultPersonality) {
    const skill = clamp(personality.restraintSkill ?? defaultPersonality.restraintSkill)
    const competitive = clamp(personality.competitiveness ?? defaultPersonality.competitiveness)
    return 0.22 + effort * (0.44 + 0.26 * skill + 0.08 * competitive)
  }

  apply({ feeling, intent, observed = 'unknown', evidenceKey = '', dt = 0, personality = defaultPersonality }) {
    if (dt > 0) this.tick(dt)
    const stance = intent.stance

    if (stance === 'settle') {
      this.mirth = 0
      this.load = 0
      this.effort = 0
      this.lastOutcome = 'settle'
      return { action: 'settle', motive: 'settled', couldHold: true, state: this.snapshot() }
    }
    if (stance === 'hold') {
      this.lastOutcome = 'hold'
      return { action: 'hold', motive: 'continued', couldHold: true, state: this.snapshot() }
    }
    if (stance === 'none') {
      this.lastOutcome = 'none'
      return { action: 'none', motive: 'quiet', couldHold: true, state: this.snapshot() }
    }

    // Update mirth ONLY on new semantic evidence, with adaptation on repeated jokes.
    const levelBase = clamp(feeling.level / 5)
    const sensitivity = clamp(personality.humorSensitivity ?? defaultPersonality.humorSensitivity)
    const expressiveness = clamp(personality.expressiveness ?? defaultPersonality.expressiveness)

    if (evidenceKey && evidenceKey !== this.lastEvidenceKey && levelBase > 0) {
      const seen = this.recentKeys.get(evidenceKey) ?? 0
      this.recentKeys.set(evidenceKey, seen + 1)
      if (this.recentKeys.size > 16) {
        const oldest = this.recentKeys.keys().next().value
        this.recentKeys.delete(oldest)
      }
      const adaptation = Math.pow(0.55, seen)
      const novelty = clamp(feeling.novelty ?? 0.85)
      const target = clamp(levelBase * (0.78 + 0.35 * sensitivity) * novelty * adaptation)
      this.mirth = clamp(Math.max(this.mirth * 0.65 + target * 0.55, target))
      this.lastEvidenceKey = evidenceKey
    } else if (!evidenceKey && levelBase > 0) {
      this.mirth = clamp(Math.max(this.mirth, levelBase * (0.78 + 0.35 * sensitivity)))
    }

    const pressure = this.mirth * (0.76 + 0.32 * expressiveness) + this.load * 0.36
    const maxCapacity = this.holdCapacity(Math.max(intent.effort, 0.9), personality)
    const couldHold = pressure <= maxCapacity

    if (stance === 'restrain') {
      this.effort = clamp(intent.effort || 0.8)
      const capacity = this.holdCapacity(this.effort, personality)
      if (pressure <= capacity) {
        // Still holding steady; accumulate bounded load without guaranteeing failure.
        this.load = clamp(this.load + this.mirth * 0.28, 0, 0.85)
        this.lastOutcome = 'hide'
        return { action: 'hide', motive: 'held', couldHold: true, state: this.snapshot() }
      }
      // Involuntary leak despite active effort to hold back.
      this.load = clamp(this.load * 0.55)
      this.lastOutcome = 'leak'
      return { action: 'leak', motive: 'involuntary', couldHold: false, state: this.snapshot() }
    }

    if (stance === 'yield') {
      // Soften restraint intentionally. Only counts as voluntary yield if
      // counterfactual high effort would actually have held!
      this.effort = clamp(Math.min(intent.effort || 0.25, 0.35))
      this.load = clamp(this.load * 0.4)
      this.lastOutcome = 'leak'
      return {
        action: 'leak',
        motive: couldHold ? 'voluntary-yield' : 'involuntary',
        couldHold,
        state: this.snapshot(),
      }
    }

    if (stance === 'release') {
      const afterLeak = observed === 'corners-raised' || this.lastOutcome === 'leak'
      this.effort = 0
      this.load = 0
      this.lastOutcome = 'beam'
      return {
        action: 'beam',
        motive: afterLeak ? 'after-leak-release' : 'released',
        couldHold,
        state: this.snapshot(),
      }
    }

    // Natural expression: map cause + L1-L5 intensity cleanly.
    this.effort = 0
    this.load = clamp(this.load * 0.5)
    const mapped = mapNaturalAction(feeling)
    this.lastOutcome = mapped.action
    return { ...mapped, motive: 'natural', couldHold: true, state: this.snapshot() }
  }
}

function mapNaturalAction(feeling) {
  const { kind, level } = feeling
  if (kind === 'long-wait' || level >= 5) {
    return { action: 'pause', timeline: LONG_WAIT_TIMELINE.map((p) => ({ ...p })) }
  }
  if (kind === 'remembered') return { action: 'shy' }
  if (kind === 'surprise' || level === 4) return { action: 'burst' }
  if (kind === 'amused') return { action: level >= 4 ? 'beam' : 'warm' }
  if (kind === 'shared-joy') {
    if (level <= 1) return { action: 'soften' }
    if (level === 2) return { action: 'warm' }
    return { action: 'beam' }
  }
  return { action: 'none' }
}

// Counterfactual verification from Codex L4647:
// Given identical joke, personality and pre-decision state, compare
// keeping effort high vs softening restraint. Only if Branch A holds and
// Branch B smiles/leaks is there evidence she voluntarily let the player win.
export function compareYieldCounterfactual({
  feeling,
  stateSnapshot = {},
  evidenceKey = '',
  personality = defaultPersonality,
  effortHigh = 0.9,
  effortYield = 0.25,
}) {
  const a = new RestraintState(stateSnapshot)
  const b = new RestraintState(stateSnapshot)
  const branchA = a.apply({
    feeling,
    intent: { stance: 'restrain', effort: effortHigh },
    evidenceKey,
    personality,
  })
  const branchB = b.apply({
    feeling,
    intent: { stance: 'yield', effort: effortYield },
    evidenceKey,
    personality,
  })
  return {
    provedVoluntaryYield: branchA.action === 'hide' && branchB.action !== 'hide',
    branchA,
    branchB,
  }
}

// Unified #64 entry point. Accepts either #60 replay snapshots or live #63 inputs.
// An optional `semantic` judgment (from /api/express) supplies Layer 1/2 for novel
// context, but local hard safety boundaries (interrupt, serious, quote, reversal)
// always retain veto power.
export function decideExpression(input, options = {}) {
  const { state = new RestraintState(), semantic = null, dt = 0, personality = defaultPersonality } = options
  const local = assessContextLocally(input)
  const safeSemantic = sanitizeSemanticJudgment(semantic)

  // Local safety boundaries always override model output.
  const hardVeto =
    ['settle', 'hold'].includes(local.intent.stance) ||
    local.feeling.kind === 'serious' ||
    local.feeling.kind === 'negative' ||
    QUOTATION.test(resolvePrior(input) + '。' + String(input.text || ''))

  const chosen = !hardVeto && safeSemantic
    ? {
        feeling: safeSemantic.feeling,
        intent: adjustIntentForAgreement(safeSemantic, input),
        source: 'semantic',
      }
    : {
        feeling: local.feeling,
        intent: local.intent,
        source: 'local',
      }

  const outcome = state.apply({
    feeling: chosen.feeling,
    intent: chosen.intent,
    observed: input.facts?.observed || 'unknown',
    evidenceKey: local.evidenceKey,
    dt,
    personality,
  })

  return {
    ...outcome,
    feeling: chosen.feeling,
    intent: chosen.intent,
    evidenceKey: local.evidenceKey,
    needsModel: local.needsModel && !safeSemantic,
    source: chosen.source,
  }
}

function adjustIntentForAgreement(semantic, input) {
  const agreement = hasSmileAgreement(input)
  if (!agreement) return semantic.intent
  // If an active smile-restraint agreement is in effect and the model reported
  // strong amusement/joy with stance 'natural', enforce active restraint unless
  // it explicitly chose 'yield', 'release', 'hold', or 'settle'.
  if (
    semantic.intent.stance === 'natural' &&
    ['amused', 'shared-joy', 'surprise'].includes(semantic.feeling.kind) &&
    semantic.feeling.level >= 2
  ) {
    return { stance: 'restrain', effort: 0.82 }
  }
  return semantic.intent
}
