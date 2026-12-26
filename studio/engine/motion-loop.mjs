// Minimal closed-loop prototype for dual-loop motion recall & articulation crafting.
// Strictly confined to studio/engine/ for architecture verification; writes drafts
// only to .work/engine/motions/ and never mutates public/motions.json.
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

export const SLOTS = ['base', 'upper', 'head', 'accent']

// Adjacent coupling table: secondary groups allowed to follow a primary group.
// Legs remain locked for non-locomotion accents so feet do not skate or float.
export const COUPLING = Object.freeze({
  tail: ['torso', 'fin'],
  head: ['torso', 'fin', 'curl'],
  upper: ['torso', 'head'],
  torso: ['head', 'tail', 'fin'],
})

// Anatomical degree/cm envelopes aligned with src/game/body-profile.ts.
export const CHANNELS = Object.freeze({
  tail: {
    tailYaw: [-55, 55],
    tailLift: [-18, 55],
    tailRoll: [-40, 40],
    segment1: [-13, 16],
    segment2: [-13, 16],
    segment3: [-13, 16],
    segment4: [-13, 16],
  },
  torso: {
    lean: [-20, 40],
    turn: [-55, 55],
    sway: [-30, 30],
    chest: [-15, 14],
    drop: [0, 28],
  },
  head: {
    look: [-70, 70],
    nod: [-32, 43],
    tilt: [-32, 32],
  },
  upper: {
    open: [-44, 106],
    swing: [-36, 115],
    bend: [0, 125],
    lift: [-12, 23],
  },
  fin: {
    fin: [-22, 26],
    tip: [-28, 30],
    sweep: [-24, 26],
  },
  curl: {
    curlBounce: [-25, 25],
  },
  leg: {
    stride: [-28, 100],
    knee: [0, 98],
  },
})

const ID_RE = /^[a-z][a-z0-9_-]{0,62}$/
const SECONDARY_RATIO = 0.3
const DEFAULT_DELAY_MS = 90
const round = n => Math.round(n * 100) / 100

// Map legacy motions.json entries onto the 4-slot model without editing the asset file.
export function slotOfMotion(motion) {
  if (motion.slot && SLOTS.includes(motion.slot)) return motion.slot
  if (motion.kind === 'clip' || ['drop', 'sleep', 'wake', 'run', 'dance', 'kick'].includes(motion.id)) return 'base'
  if (['tail', 'tailTurn', 'fin', 'curl'].includes(motion.id)) return 'accent'
  if (['pat', 'headpatLong', 'face', 'cheek', 'squish', 'poke', 'wink', 'hair'].includes(motion.id)) return 'head'
  return 'upper'
}

function loadLibrary(root) {
  return JSON.parse(readFileSync(join(root, 'public/motions.json'), 'utf8'))
}

function deterministicHit(text) {
  const s = text.replace(/[\s，。！？,.!?]/g, '')
  if (/^(停|停下|松开|别动|不要了|算了)$/.test(s)) return { action: 'stop', slots: {} }
  if (/抱抱我|拥抱我/.test(s)) return { action: 'hit', slots: { upper: 'hug' } }
  if (/击掌/.test(s)) return { action: 'hit', slots: { upper: 'hand' } }
  if (/摸摸头|摸头/.test(s)) return { action: 'hit', slots: { head: 'pat' } }
  return null
}

function detectGroups(text) {
  const groups = []
  if (/尾巴|甩尾|晃尾|尾鳍/.test(text)) groups.push({ slot: 'accent', group: 'tail' })
  if (/耳鳍/.test(text)) groups.push({ slot: 'accent', group: 'fin' })
  if (/呆毛/.test(text)) groups.push({ slot: 'accent', group: 'curl' })
  if (/歪头|点头|摇头|眨眼|wink/i.test(text)) groups.push({ slot: 'head', group: 'head' })
  if (/挥手|拍手|捂脸|叉腰|举手|比心/.test(text)) groups.push({ slot: 'upper', group: 'upper' })
  if (/查尔斯顿|跳舞|舞步/.test(text)) groups.push({ slot: 'base', group: 'base', clipHint: 'dance' })
  if (/踢踏/.test(text)) groups.push({ slot: 'base', group: 'base', clipHint: 'kick' })
  if (/小跑|跑两步/.test(text)) groups.push({ slot: 'base', group: 'base', clipHint: 'run' })
  return groups
}

function tokenize(text) {
  const lower = text.toLowerCase()
  const out = new Set()
  for (const m of lower.matchAll(/[a-z0-9_-]{2,}|[\u4e00-\u9fff]{1,4}/g)) {
    const tok = m[0]
    out.add(tok)
    if (/^[\u4e00-\u9fff]{2,}$/.test(tok)) {
      for (const ch of tok) out.add(ch)
    }
  }
  return out
}

function scoreMotion(motion, query, tokens) {
  let score = 0
  const name = motion.name || ''
  const tags = motion.agent?.tags || []
  const intent = motion.agent?.intent || ''
  if (name && query.includes(name)) score += 6
  for (const t of tags) {
    if (query.toLowerCase().includes(t.toLowerCase())) score += 4
  }
  for (const tok of tokens) {
    if (tok.length >= 2 && (name.includes(tok) || intent.includes(tok))) score += 2
    else if (tok.length === 1 && (name.includes(tok) || intent.includes(tok))) score += 0.4
  }
  return round(score)
}

function compactFewShot(motion) {
  return {
    id: motion.id,
    name: motion.name,
    slot: slotOfMotion(motion),
    seconds: motion.seconds,
    expression: motion.expression,
    tags: motion.agent?.tags || [],
    intent: motion.agent?.intent || '',
  }
}

// Progressive disclosure: only expand the requested primary group and its coupled secondaries.
export function discloseSchema(primaryGroup) {
  const coupled = COUPLING[primaryGroup] ?? []
  const schema = { primary: { group: primaryGroup, channels: CHANNELS[primaryGroup] ?? {} } }
  if (coupled.length) {
    schema.secondary = {
      budgetRatio: SECONDARY_RATIO,
      suggestedDelayMs: DEFAULT_DELAY_MS,
      groups: Object.fromEntries(coupled.map(g => [g, CHANNELS[g] ?? {}])),
    }
  }
  schema.locked = ['leg']
  return schema
}

// Three-stage fast-loop funnel: deterministic -> context filter + slot recall -> escalate missing parts.
export function recallMotion(root, text, context = {}) {
  const library = loadLibrary(root)
  const query = String(text ?? '').trim()
  const posture = context.posture ?? 'standing'
  const touchEnabled = context.touchEnabled !== false
  const capabilities = new Set(context.capabilities ?? ['biped', 'hand', 'tail', 'fin', 'curl'])
  const recentIds = new Set(context.recentIds ?? [])

  const stage1 = deterministicHit(query)
  if (stage1 && (!(/拥抱|击掌/.test(query)) || touchEnabled)) {
    return {
      stage: 1,
      mode: 'deterministic',
      query,
      selected: stage1.slots,
      action: stage1.action,
      escalate: [],
    }
  }

  const tokens = tokenize(query)
  const filtered = library.motions.filter(m => {
    if (!touchEnabled && m.category === 'touch') return false
    if (posture === 'seated' && ['dance', 'kick', 'run', 'leg', 'legHold'].includes(m.id)) return false
    if (['tail', 'tailTurn'].includes(m.id) && !capabilities.has('tail')) return false
    if (m.id === 'fin' && !capabilities.has('fin')) return false
    if (m.id === 'curl' && !capabilities.has('curl')) return false
    return true
  })

  const slots = { base: [], upper: [], head: [], accent: [] }
  for (const m of filtered) {
    const slot = slotOfMotion(m)
    const raw = scoreMotion(m, query, tokens)
    const penalty = recentIds.has(m.id) ? 1.5 : 0
    const score = Math.max(0, round(raw - penalty))
    if (score > 0) slots[slot].push({ ...compactFewShot(m), score })
  }
  for (const slot of SLOTS) {
    slots[slot].sort((a, b) => b.score - a.score)
    slots[slot] = slots[slot].slice(0, 3)
  }

  const wanted = detectGroups(query)
  const selected = {}
  const escalate = []
  const novelHint = /学|模仿|打节拍|节奏|偷偷|害羞地|轻轻地|开心地|一边/.test(query)

  for (const w of wanted) {
    const top = slots[w.slot][0]
    if (w.clipHint && filtered.some(m => m.id === w.clipHint)) {
      selected[w.slot] = w.clipHint
      continue
    }
    if (top && top.score >= 4 && !novelHint) {
      selected[w.slot] = top.id
      continue
    }
    const fewShots = library.motions
      .filter(m => slotOfMotion(m) === w.slot || (m.agent?.tags || []).includes(w.group))
      .slice(0, 3)
      .map(compactFewShot)
    escalate.push({
      slot: w.slot,
      group: w.group,
      reason: top ? `候选动作匹配度不足 (${top.id}: ${top.score}) 或含新表达修饰` : '快环槽位无合适动作',
      fewShots,
      schema: discloseSchema(w.group),
    })
  }

  return {
    stage: escalate.length ? 3 : 2,
    mode: escalate.length ? (Object.keys(selected).length ? 'hybrid' : 'slow-craft') : 'fast-recall',
    query,
    selected,
    slots,
    escalate,
    fallback: { base: 'idle', head: 'wink' },
  }
}

function validEnvelope(env) {
  return Array.isArray(env) && env.length === 4 &&
    env.every(v => Number.isFinite(v) && v >= 0 && v <= 1) &&
    env[0] <= env[1] && env[1] <= env[2] && env[2] <= env[3]
}

// Validate, soft-repair, and persist a slow-loop articulation draft to .work/engine/motions/.
export function craftMotion(root, draft, options = {}) {
  const { save = true, retryCount = 0 } = options
  const library = loadLibrary(root)
  const repairs = []
  const issues = []

  if (!draft || typeof draft !== 'object' || Array.isArray(draft)) {
    return { status: retryCount < 1 ? 'retry' : 'fallback', issues: ['草稿必须是 JSON 对象'], repairs, fallback: 'idle' }
  }
  const id = typeof draft.id === 'string' ? draft.id.trim() : ''
  if (!ID_RE.test(id)) issues.push('动作 id 无效（需小写字母开头，仅含字母/数字/-/_）')
  const primary = typeof draft.primary === 'string' ? draft.primary : ''
  if (!CHANNELS[primary] || primary === 'leg') issues.push(`不支持的主声部 "${primary}"`)
  const seconds = Number(draft.seconds ?? 2)
  if (!Number.isFinite(seconds) || seconds < 0.3 || seconds > 12) issues.push('seconds 需在 0.3–12 秒之间')
  const rawTracks = Array.isArray(draft.tracks) ? draft.tracks : []
  if (!rawTracks.length) issues.push('tracks 不能为空')

  if (issues.length) {
    return { status: retryCount < 1 ? 'retry' : 'fallback', issues, repairs, fallback: 'idle' }
  }

  const allowedSecondary = new Set(COUPLING[primary] ?? [])
  const seen = new Set()
  const repairedTracks = []

  for (const t of rawTracks) {
    if (!t || typeof t !== 'object') {
      repairs.push({ action: 'drop', reason: '忽略格式无效的轨道项' })
      continue
    }
    const group = String(t.group ?? '')
    const channel = String(t.channel ?? '')
    const role = t.role === 'secondary' ? 'secondary' : 'primary'
    const range = CHANNELS[group]?.[channel]
    if (!range) {
      repairs.push({ action: 'drop', group, channel, reason: '未知声部或通道，已丢弃' })
      continue
    }
    if (role === 'primary' && group !== primary) {
      repairs.push({ action: 'demote', group, channel, reason: `主声部为 ${primary}，已将 ${group} 降为随动声部检查` })
    }
    const effectiveRole = group === primary ? 'primary' : 'secondary'
    if (effectiveRole === 'secondary' && !allowedSecondary.has(group)) {
      repairs.push({ action: 'drop', group, channel, reason: `${group} 不在 ${primary} 的邻接耦合表内（已锁定保护）` })
      continue
    }
    const key = `${group}.${channel}`
    if (seen.has(key)) {
      issues.push(`通道冲突：${key} 出现重复轨道`)
      continue
    }
    seen.add(key)

    const [lo, hi] = range
    const span = Math.max(Math.abs(lo), Math.abs(hi))
    let value = Number(t.value ?? 0)
    if (!Number.isFinite(value)) value = 0
    const origVal = value

    if (effectiveRole === 'secondary') {
      const capLo = Math.max(lo, -round(span * SECONDARY_RATIO))
      const capHi = Math.min(hi, round(span * SECONDARY_RATIO))
      if (value < capLo || value > capHi) {
        value = Math.min(capHi, Math.max(capLo, value))
        repairs.push({
          action: 'cap-secondary',
          group,
          channel,
          from: origVal,
          to: round(value),
          reason: `随动幅度超出主声部 30% 预算，已压限至 [${capLo}, ${capHi}]`,
        })
      }
    } else if (value < lo || value > hi) {
      value = Math.min(hi, Math.max(lo, value))
      repairs.push({
        action: 'clamp',
        group,
        channel,
        from: origVal,
        to: round(value),
        reason: `超出解剖学安全范围 [${lo}, ${hi}]，已 Soft-Clamp`,
      })
    }

    let envelope = t.envelope ?? [0, 0.2, 0.75, 1]
    if (!validEnvelope(envelope)) {
      envelope = [0, 0.2, 0.75, 1]
      repairs.push({ action: 'fix-envelope', group, channel, reason: '包络非升序或越界，已重置为默认平滑包络' })
    }

    const out = {
      group,
      role: effectiveRole,
      channel,
      value: round(value),
      envelope,
    }

    if (effectiveRole === 'secondary') {
      const delay = Number(t.delayMs)
      if (!Number.isFinite(delay) || delay < 0 || delay > 400) {
        out.delayMs = DEFAULT_DELAY_MS
        repairs.push({ action: 'add-delay', group, channel, to: DEFAULT_DELAY_MS, reason: '补充随动滞后 delayMs 以增强自然惯性' })
      } else {
        out.delayMs = Math.round(delay)
      }
    }

    if (t.wave && typeof t.wave === 'object') {
      const maxAmp = effectiveRole === 'secondary' ? round(span * SECONDARY_RATIO) : round(span)
      let amp = Number(t.wave.amp ?? 0)
      const origAmp = amp
      if (Math.abs(amp) > maxAmp) {
        amp = Math.sign(amp) * maxAmp
        repairs.push({ action: 'clamp-wave', group, channel, from: origAmp, to: round(amp), reason: `波动幅度超出上限 ±${maxAmp}，已压限` })
      }
      const cycles = Math.min(8, Math.max(0.25, Number(t.wave.cycles ?? 1)))
      out.wave = { amp: round(amp), cycles: round(cycles) }
    }
    repairedTracks.push(out)
  }

  if (!repairedTracks.some(t => t.role === 'primary')) {
    issues.push(`缺乏有效的主声部 (${primary}) 轨道`)
  }
  if (issues.length) {
    return {
      status: retryCount < 1 ? 'retry' : 'fallback',
      issues,
      repairs,
      fallback: primary === 'tail' ? 'tail' : 'idle',
    }
  }

  const slot = SLOTS.includes(draft.slot) ? draft.slot : (primary === 'tail' || primary === 'fin' || primary === 'curl' ? 'accent' : primary)
  const motion = {
    id,
    name: String(draft.name ?? id).slice(0, 40),
    kind: 'articulation',
    slot,
    status: 'draft',
    primary,
    seconds: round(seconds),
    expression: String(draft.expression ?? 'neutral'),
    requires: Array.isArray(draft.requires) && draft.requires.length ? draft.requires : [primary],
    optional: [...new Set(repairedTracks.filter(t => t.role === 'secondary').map(t => t.group))],
    tracks: repairedTracks,
    agent: {
      tags: Array.isArray(draft.agent?.tags) ? draft.agent.tags.slice(0, 8) : [primary],
      intent: String(draft.agent?.intent ?? '').slice(0, 120),
    },
  }

  const fewShotsUsed = library.motions
    .filter(m => slotOfMotion(m) === slot || (m.agent?.tags || []).includes(primary))
    .slice(0, 3)
    .map(m => m.id)

  let savedPath = null
  if (save) {
    const dir = join(root, '.work/engine/motions')
    mkdirSync(dir, { recursive: true })
    const target = join(dir, `${id}.json`)
    const tmp = `${target}.tmp`
    writeFileSync(tmp, JSON.stringify(motion, null, 2) + '\n', 'utf8')
    renameSync(tmp, target)
    savedPath = `.work/engine/motions/${id}.json`
  }

  return {
    status: repairs.length ? 'soft-repaired' : 'pass',
    motion,
    repairs,
    issues: [],
    fewShotsUsed,
    savedPath,
  }
}
