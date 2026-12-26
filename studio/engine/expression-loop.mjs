// Curated core expression & motion starter set for Playground, plus offline recall.
// Legacy raw-Euler motions (public/motions.json) and draft micro-expression skills
// (src/game/expressions.json) are intentionally shelved until rebuilt against Face V5.1 / BodyRig.
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

// Sculpted Face V5.1 core expressions aligned with src/game/body.ts & v4-poses.json.
// Three distinct happiness tiers (no awkward half-squinted slit eyes):
//   1. smile (温柔浅笑): clear open eyes + lifted warm brows + gentle closed pressed-lip arc
//   2. happy (亮眼开心): brightened wide eyes (Lid.Wide) + lifted brows + open laughing mouth + head/fin lift
//   3. laugh (笑弯了眼): full clean closed crescent eyes (Blink 1.0) + wide laugh + cheek raise
export const CORE_EXPRESSIONS = Object.freeze([
  { id: 'neutral', label: '自然平静', role: '基线态 · 微暖嘴角 + 周期眨眼 + 视线微动', keywords: ['平静', '正常', '发呆', '停下'] },
  { id: 'smile', label: '温柔浅笑', role: '一档笑 · 眼睛清澈睁开 + 柔眉微扬 + 轻抿笑弧', keywords: ['笑', '微笑', '温柔', '真好', '喜欢', '谢谢', '记得', '早安', '晚安'] },
  { id: 'happy', label: '亮眼开心', role: '二档笑 · 眼眸微睁发亮 + 眉飞色舞 + 开口笑 + 耳鳍轻扬', keywords: ['开心', '高兴', '好耶', '太好了', '棒极了', '兴奋', '甩尾', '跳舞'] },
  { id: 'laugh', label: '笑弯了眼', role: '三档笑 · 干脆闭眼弯弧 + 畅快大笑 + 颊提红晕', keywords: ['哈哈', '大笑', '笑死', '太好笑了', '庆祝', '超开心'] },
  { id: 'surprise', label: '轻讶', role: '挑眉睁眼 + 小 O 嘴 + 自动下颌避让牙齿', keywords: ['哇', '真的吗', '居然', '竟然', '吓', '没想到', '惊喜', '惊讶'] },
  { id: 'pout', label: '鼓气嘟嘴', role: '鼓腮 + 嘟唇 + 皱眉侧头', keywords: ['哼', '不理我', '生气', '讨厌', '笨', '欺负', '鼓气', '吃醋'] },
  { id: 'shy', label: '害羞微垂', role: '腮红 + 柔和垂眸 + 微微低头耳鳍轻垂', keywords: ['害羞', '脸红', '不好意思', '夸', '好看', '可爱', '喜欢你', '贴贴'] },
])

// Core 4 world-axis anatomical motions verified on avatar.glb V6.1 (no raw local Euler arm twists).
export const CORE_PROCEDURAL_MOTIONS = Object.freeze([
  {
    id: 'nod',
    name: '点头回应',
    kind: 'articulation',
    slot: 'head',
    category: 'core',
    seconds: 1.4,
    expression: 'smile',
    agent: { tags: ['nod', 'agree', 'yes', '点头', '好的', '嗯', '答应', '明白'], intent: '轻快点头回应，上身微随动、呆毛轻弹' },
    tracks: [
      { group: 'head', role: 'primary', channel: 'nod', value: 14, envelope: [0, 0.18, 0.82, 1], wave: { amp: 10, cycles: 1.5 } },
      { group: 'torso', role: 'secondary', channel: 'lean', value: 4, delayMs: 70, envelope: [0, 0.2, 0.8, 1] },
      { group: 'curl', role: 'secondary', channel: 'curlBounce', value: 10, delayMs: 110, envelope: [0, 0.25, 0.78, 1] },
    ],
  },
  {
    id: 'shake_head',
    name: '轻摇头',
    kind: 'articulation',
    slot: 'head',
    category: 'core',
    seconds: 1.6,
    expression: 'neutral',
    agent: { tags: ['shake', 'no', '摇头', '不要', '不是', '不行', '没有'], intent: '左右轻摇头否认，耳鳍轻微随动' },
    tracks: [
      { group: 'head', role: 'primary', channel: 'look', value: 0, envelope: [0, 0.15, 0.85, 1], wave: { amp: 24, cycles: 2 } },
      { group: 'fin', role: 'secondary', channel: 'sweep', value: 6, delayMs: 90, envelope: [0, 0.2, 0.8, 1] },
    ],
  },
  {
    id: 'tilt_listen',
    name: '歪头倾听',
    kind: 'articulation',
    slot: 'head',
    category: 'core',
    seconds: 2.2,
    expression: 'smile',
    agent: { tags: ['tilt', 'listen', 'curious', '歪头', '看我', '听我说', '怎么了', '好奇'], intent: '歪头专注看着玩家，上身微倾、耳鳍轻抬' },
    tracks: [
      { group: 'head', role: 'primary', channel: 'tilt', value: 16, envelope: [0, 0.22, 0.78, 1] },
      { group: 'head', role: 'primary', channel: 'nod', value: 6, envelope: [0, 0.24, 0.76, 1] },
      { group: 'torso', role: 'secondary', channel: 'sway', value: 4, delayMs: 90, envelope: [0, 0.25, 0.78, 1] },
      { group: 'fin', role: 'secondary', channel: 'fin', value: 7, delayMs: 110, envelope: [0, 0.25, 0.75, 1] },
    ],
  },
  {
    id: 'tail_wag',
    name: '开心甩尾',
    kind: 'articulation',
    slot: 'accent',
    category: 'core',
    seconds: 2.4,
    expression: 'happy',
    agent: { tags: ['tail', 'wag', 'happy', '尾巴', '甩尾', '晃尾', '开心'], intent: '尾巴轻快上扬左右摆动，上身与耳鳍自然随动' },
    tracks: [
      { group: 'tail', role: 'primary', channel: 'tailLift', value: 18, envelope: [0, 0.16, 0.82, 1] },
      { group: 'tail', role: 'primary', channel: 'tailYaw', value: 0, envelope: [0, 0.14, 0.86, 1], wave: { amp: 34, cycles: 3 } },
      { group: 'torso', role: 'secondary', channel: 'sway', value: 5, delayMs: 90, envelope: [0, 0.2, 0.78, 1] },
      { group: 'fin', role: 'secondary', channel: 'fin', value: 6, delayMs: 120, envelope: [0, 0.24, 0.76, 1] },
    ],
  },
])

export function loadShelvedCounts(root) {
  let legacyMotions = 0
  let legacySkills = 0
  try {
    const mp = join(root, 'public/motions.json')
    if (existsSync(mp)) legacyMotions = (JSON.parse(readFileSync(mp, 'utf8')).motions ?? []).length
  } catch { /* ignore */ }
  try {
    const ep = join(root, 'src/game/expressions.json')
    if (existsSync(ep)) legacySkills = (JSON.parse(readFileSync(ep, 'utf8')).skills ?? []).length
  } catch { /* ignore */ }
  return { legacyMotions, legacySkills }
}

export function loadExpressionLibrary(root) {
  return {
    presets: CORE_EXPRESSIONS,
    skills: [],
    shelved: loadShelvedCounts(root),
  }
}

export function recallCoreMotion(text) {
  const query = String(text ?? '').trim()
  const lower = query.toLowerCase()
  if (/^(停|停下|松开|别动|算了)/.test(query)) {
    return { stage: 1, mode: 'deterministic', action: 'stop', query, selected: { base: 'idle' }, escalate: [] }
  }
  const selected = {}
  const scored = []

  if (/跳舞|查尔斯顿|舞步/.test(query)) selected.base = 'dance'
  else if (/踢踏/.test(query)) selected.base = 'kick'
  else if (/小跑|跑两步|跑步/.test(query)) selected.base = 'run'

  for (const m of CORE_PROCEDURAL_MOTIONS) {
    let score = 0
    const matched = []
    for (const tag of m.agent.tags) {
      if (lower.includes(tag.toLowerCase())) { score += 4; matched.push(tag) }
    }
    if (query.includes(m.name)) { score += 6; matched.push(m.name) }
    if (score > 0) scored.push({ id: m.id, name: m.name, slot: m.slot, score, matched })
  }
  scored.sort((a, b) => b.score - a.score)
  for (const s of scored) {
    if (!selected[s.slot]) selected[s.slot] = s.id
  }

  return {
    stage: Object.keys(selected).length ? 1 : 2,
    mode: Object.keys(selected).length ? 'core-recall' : 'idle-fallback',
    query,
    selected,
    candidates: scored,
    escalate: [],
  }
}

export function recallExpression(_root, text) {
  const query = String(text ?? '').trim()
  const presetHits = []
  for (const p of CORE_EXPRESSIONS) {
    if (p.id === 'neutral') continue
    const matched = p.keywords.filter(kw => query.includes(kw))
    if (matched.length) presetHits.push({ id: p.id, label: p.label, score: matched.length * 2, matched })
  }
  presetHits.sort((a, b) => b.score - a.score)
  const top = presetHits[0]
  const preset = top?.id ?? 'neutral'
  return {
    query,
    kind: 'preset',
    skill: null,
    preset,
    presetLabel: CORE_EXPRESSIONS.find(p => p.id === preset)?.label ?? preset,
    presetHits: presetHits.slice(0, 3),
    candidates: [],
    vetoed: [],
  }
}

export const PLAYGROUND_PROMPTS = Object.freeze([
  { label: '点头答应', text: '好的，明白啦，点头答应你', hint: '点头回应 + 温柔微笑' },
  { label: '歪头听我说', text: '歪头认真听我说嘛', hint: '歪头倾听 + 温柔微笑' },
  { label: '哇！真的吗（惊讶）', text: '哇，居然真的成功了！', hint: '测试惊讶表情与下颌牙齿避让' },
  { label: '开心甩尾巴', text: '好耶太开心啦，摇摇尾巴', hint: '开心甩尾 + 开心大笑' },
  { label: '原地小跑两步', text: '原地小跑两步看看', hint: '原地小跑（无位移）' },
  { label: '哼，不理我', text: '哼，你居然不理我', hint: '轻摇头 + 鼓气嘟嘴' },
])
