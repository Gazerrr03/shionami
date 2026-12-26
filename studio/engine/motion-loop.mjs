// Minimal closed-loop prototype for dual-loop motion recall & articulation crafting.
// Strictly confined to studio/engine/ for architecture verification; writes drafts
// only to .work/engine/motions/ and never mutates public/motions.json.
import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, renameSync, unlinkSync, writeFileSync } from 'node:fs'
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

export const PLAYGROUND_SAMPLES = Object.freeze({
  utterances: [
    { label: '抱抱我（快环命中）', text: '抱抱我吧', note: 'Stage 1 确定性命中' },
    { label: '查尔斯顿 + 打节拍甩尾（混合双环）', text: '一边跳查尔斯顿一边用尾巴打节拍', note: 'base 快环 + tail 慢环' },
    { label: '歪头轻轻眨眼（慢环 head）', text: '轻轻地歪头眨眼看我', note: 'head 主声部 + 耦合随动' },
    { label: '耳朵轻晃（accent）', text: '耳鳍轻轻晃一下', note: 'fin 声部召回' },
    { label: '停下（紧急停止）', text: '停下', note: 'Stage 1 安全终止' },
  ],
  drafts: [
    {
      id: 'sample_tail_happy_beat',
      label: '开心打节拍甩尾（干净通过）',
      note: '主声部 tail + 合法耦合 torso/fin 随动',
      draft: {
        id: 'tail_happy_beat',
        name: '打节拍甩尾',
        primary: 'tail',
        slot: 'accent',
        seconds: 2.4,
        expression: 'happy',
        agent: {
          tags: ['tail', 'happy', 'beat', 'dance'],
          intent: '尾巴跟着节拍轻快左右摆动并略微上扬，耳鳍和上身微微随动',
        },
        tracks: [
          { group: 'tail', role: 'primary', channel: 'tailLift', value: 18, envelope: [0, 0.15, 0.8, 1] },
          { group: 'tail', role: 'primary', channel: 'tailYaw', value: 0, envelope: [0, 0.15, 0.85, 1], wave: { amp: 36, cycles: 3 } },
          { group: 'torso', role: 'secondary', channel: 'sway', value: 6, delayMs: 90, envelope: [0, 0.2, 0.75, 1] },
          { group: 'fin', role: 'secondary', channel: 'fin', value: 7, delayMs: 120, envelope: [0, 0.25, 0.75, 1] },
        ],
      },
    },
    {
      id: 'sample_tail_soft_repair',
      label: '超限 + 越权动腿（软修复测试）',
      note: '模拟幻觉模型：tail 超限、torso 超 30%、强行写 leg',
      draft: {
        id: 'tail_overdrive_test',
        name: '过载甩尾测试',
        primary: 'tail',
        seconds: 2.2,
        expression: 'happy',
        agent: { tags: ['tail', 'test'], intent: '验证 Soft-Clamp、30% 随动压限与 leg 锁定' },
        tracks: [
          { group: 'tail', role: 'primary', channel: 'tailLift', value: 88, envelope: [0, 0.2, 0.8, 1] },
          { group: 'tail', role: 'primary', channel: 'tailYaw', value: 0, wave: { amp: 90, cycles: 3 }, envelope: [0, 0.1, 0.9, 1] },
          { group: 'torso', role: 'secondary', channel: 'sway', value: 25, envelope: [0, 0.2, 0.8, 1] },
          { group: 'leg', role: 'secondary', channel: 'stride', value: 40, envelope: [0, 0.2, 0.8, 1] },
        ],
      },
    },
    {
      id: 'sample_head_gentle_tilt',
      label: '温柔歪头倾听（head + 随动）',
      note: '主声部 head + torso/fin/curl 微带随动',
      draft: {
        id: 'head_gentle_tilt',
        name: '温柔歪头',
        primary: 'head',
        slot: 'head',
        seconds: 2.6,
        expression: 'soft',
        agent: { tags: ['head', 'tilt', 'listen'], intent: '歪头听你说话，呆毛与耳鳍轻颤' },
        tracks: [
          { group: 'head', role: 'primary', channel: 'tilt', value: 18, envelope: [0, 0.22, 0.78, 1] },
          { group: 'head', role: 'primary', channel: 'nod', value: 8, envelope: [0, 0.25, 0.75, 1] },
          { group: 'torso', role: 'secondary', channel: 'sway', value: 4, delayMs: 80, envelope: [0, 0.25, 0.78, 1] },
          { group: 'fin', role: 'secondary', channel: 'fin', value: 6, delayMs: 110, envelope: [0, 0.28, 0.75, 1] },
        ],
      },
    },
    {
      id: 'sample_conflict_retry',
      label: '重复通道冲突（retry/fallback 测试）',
      note: '同一通道出现两条轨道，触发硬冲突反馈',
      draft: {
        id: 'dup_tail_conflict',
        name: '重复轨道测试',
        primary: 'tail',
        seconds: 1.5,
        tracks: [
          { group: 'tail', role: 'primary', channel: 'tailYaw', value: 20, envelope: [0, 0.2, 0.8, 1] },
          { group: 'tail', role: 'primary', channel: 'tailYaw', value: -20, envelope: [0, 0.2, 0.8, 1] },
        ],
      },
    },
  ],
})

function draftDir(root) {
  return join(root, '.work/engine/motions')
}

function assertSafeDraftPath(filePath) {
  const st = lstatSync(filePath, { throwIfNoEntry: false })
  if (!st) return false
  if (st.isSymbolicLink() || !st.isFile() || st.nlink !== 1) {
    throw Object.assign(new Error('不读取或操作链接/特殊文件'), { code: 'UNSAFE_PATH' })
  }
  return true
}

export function listDraftMotions(root) {
  const dir = draftDir(root)
  if (!existsSync(dir)) return []
  const st = lstatSync(dir, { throwIfNoEntry: false })
  if (!st || st.isSymbolicLink() || !st.isDirectory()) return []
  const items = []
  for (const name of readdirSync(dir).sort()) {
    if (!name.endsWith('.json')) continue
    const id = name.slice(0, -5)
    if (!ID_RE.test(id)) continue
    const filePath = join(dir, name)
    try {
      if (!assertSafeDraftPath(filePath)) continue
      const motion = JSON.parse(readFileSync(filePath, 'utf8'))
      const stat = lstatSync(filePath)
      items.push({
        id,
        path: `.work/engine/motions/${name}`,
        updatedAt: stat.mtime.toISOString(),
        bytes: stat.size,
        motion,
      })
    } catch { /* skip unreadable draft entries */ }
  }
  items.sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)))
  return items
}

export function deleteDraftMotion(root, id) {
  const safeId = String(id ?? '').trim()
  if (!ID_RE.test(safeId)) throw Object.assign(new Error('无效的草稿 id'), { code: 'INVALID_INPUT' })
  const filePath = join(draftDir(root), `${safeId}.json`)
  if (!assertSafeDraftPath(filePath)) throw Object.assign(new Error('找不到该动作草稿'), { code: 'NOT_FOUND' })
  unlinkSync(filePath)
  return { deleted: safeId, path: `.work/engine/motions/${safeId}.json` }
}

export function compareMotions(root, draftA, draftB, options = {}) {
  const retryCount = Number(options.retryCount ?? 0)
  const a = craftMotion(root, draftA, { save: false, retryCount })
  const b = craftMotion(root, draftB, { save: false, retryCount })
  const keysOf = res => new Set((res.motion?.tracks ?? []).map(t => `${t.group}.${t.channel}`))
  const ka = keysOf(a), kb = keysOf(b)
  const shared = [...ka].filter(k => kb.has(k))
  const onlyA = [...ka].filter(k => !kb.has(k))
  const onlyB = [...kb].filter(k => !ka.has(k))
  const valueDiffs = []
  for (const k of shared) {
    const ta = a.motion.tracks.find(t => `${t.group}.${t.channel}` === k)
    const tb = b.motion.tracks.find(t => `${t.group}.${t.channel}` === k)
    if (ta.value !== tb.value || ta.delayMs !== tb.delayMs || JSON.stringify(ta.wave ?? null) !== JSON.stringify(tb.wave ?? null)) {
      valueDiffs.push({
        key: k,
        a: { value: ta.value, delayMs: ta.delayMs ?? 0, wave: ta.wave ?? null },
        b: { value: tb.value, delayMs: tb.delayMs ?? 0, wave: tb.wave ?? null },
      })
    }
  }
  return {
    a,
    b,
    diff: {
      statusChanged: a.status !== b.status,
      repairDelta: (b.repairs?.length ?? 0) - (a.repairs?.length ?? 0),
      issueDelta: (b.issues?.length ?? 0) - (a.issues?.length ?? 0),
      shared,
      onlyA,
      onlyB,
      valueDiffs,
    },
  }
}
