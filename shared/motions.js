// Shared motion asset schema, validator, and procedural track compiler.
// Used by the Mate Console server/UI and ready to be consumed by both VR and
// Mobile runtimes without depending on pet-private code.

export const MOTION_KINDS = ['procedural', 'clip']
export const MOTION_MODEL = '/models/quest3/deepseek.glb'
export const MOTION_CATEGORIES = ['touch', 'idle', 'state', 'menu', 'clip']
export const MOTION_STATUSES = ['draft', 'published']
export const MOTION_SURFACES = ['vr', 'mobile']
export const VR_POSTURES = ['any', 'standing', 'seated']
export const MOTION_EXPRESSIONS = [
  'neutral',
  'smile',
  'happy',
  'shy',
  'surprise',
  'sad',
  'sleepy',
  'pout',
  'attention',
]

export const MOTION_ZONES = [
  { id: 'head', label: '头发 / 头顶' },
  { id: 'face', label: '鼻子 / 嘴' },
  { id: 'cheek', label: '脸颊' },
  { id: 'curl', label: '呆毛' },
  { id: 'fin', label: '耳鳍' },
  { id: 'hand', label: '手' },
  { id: 'body', label: '上身 / 腰' },
  { id: 'skirt', label: '裙摆两侧' },
  { id: 'leg', label: '小腿 / 鞋' },
  { id: 'tailTurn', label: '裙摆正中（转身）' },
  { id: 'tail', label: '鲸尾' },
]

export const COMMON_BONES = [
  'Head',
  'Neck',
  'Chest',
  'Hips',
  'Curl',
  'CurlTip',
  'Fin.L',
  'Fin.R',
  'Lock.L',
  'Lock.R',
  'HairTip',
  'Shoulder.L',
  'Shoulder.R',
  'UpperArm.L',
  'UpperArm.R',
  'Forearm.L',
  'Forearm.R',
  'Hand.L',
  'Hand.R',
  'Thigh.L',
  'Thigh.R',
  'Shin.L',
  'Shin.R',
  'Foot.L',
  'Foot.R',
  'Tail1',
  'Tail2',
  'Tail3',
  'Tail4',
  'Fluke.L',
  'Fluke.R',
]

export class MotionError extends Error {}

const ID_RE = /^[a-z][a-zA-Z0-9_-]{0,62}$/
const BONE_RE = /^[A-Za-z][A-Za-z0-9._-]{0,48}$/
const ZONE_IDS = new Set(MOTION_ZONES.map((item) => item.id))

const smooth = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t))
const pulse = (t, a, b, c, d) =>
  smooth((t - a) / Math.max(1e-6, b - a)) * (1 - smooth((t - c) / Math.max(1e-6, d - c)))

function finite(value, min, max, label) {
  const num = Number(value)
  if (!Number.isFinite(num) || num < min || num > max) {
    throw new MotionError(`${label} 需在 ${min} 至 ${max} 之间。`)
  }
  return Math.round(num * 1000) / 1000
}

function cleanText(value, max, label, required = false) {
  if (typeof value !== 'string') {
    if (required) throw new MotionError(`${label} 不能为空。`)
    return ''
  }
  const text = value.trim()
  if (required && !text) throw new MotionError(`${label} 不能为空。`)
  if (text.length > max) throw new MotionError(`${label} 不能超过 ${max} 个字符。`)
  return text
}

function validateEnvelope(env, label) {
  if (!Array.isArray(env) || env.length !== 4) {
    throw new MotionError(`${label} 包络需要 4 个 0–1 的时间点。`)
  }
  const nums = env.map((v) => finite(v, 0, 1, `${label} 包络`))
  if (nums[0] > nums[1] || nums[1] > nums[2] || nums[2] > nums[3]) {
    throw new MotionError(`${label} 包络时间点需按升序排列。`)
  }
  return nums
}

function validateTrack(track, index) {
  if (!track || typeof track !== 'object' || Array.isArray(track)) {
    throw new MotionError(`第 ${index + 1} 条骨骼轨道格式无效。`)
  }
  const bone = cleanText(track.bone, 49, `第 ${index + 1} 条轨道骨骼`, true)
  if (!BONE_RE.test(bone)) throw new MotionError(`骨骼名 "${bone}" 格式无效。`)
  const sideMode = track.sideMode ?? 'fixed'
  if (!['fixed', 'near', 'far'].includes(sideMode)) {
    throw new MotionError(`轨道 "${bone}" 的左右侧模式无效。`)
  }
  const out = {
    bone,
    sideMode,
    rx: finite(track.rx ?? 0, -3.2, 3.2, `轨道 "${bone}" X 轴`),
    ry: finite(track.ry ?? 0, -3.2, 3.2, `轨道 "${bone}" Y 轴`),
    rz: finite(track.rz ?? 0, -3.2, 3.2, `轨道 "${bone}" Z 轴`),
    envelope: validateEnvelope(track.envelope ?? [0, 0.2, 0.65, 1], `轨道 "${bone}"`),
  }
  if (track.mirrorX) out.mirrorX = true
  if (track.mirrorY) out.mirrorY = true
  if (track.mirrorZ) out.mirrorZ = true
  if (track.awayY) out.awayY = true
  if (track.awayZ) out.awayZ = true
  if (track.wave) {
    const w = track.wave
    if (!['rx', 'ry', 'rz'].includes(w.axis)) {
      throw new MotionError(`轨道 "${bone}" 波动轴向无效。`)
    }
    out.wave = {
      axis: w.axis,
      amp: finite(w.amp ?? 0, -1.6, 1.6, `轨道 "${bone}" 波动幅度`),
      cycles: finite(w.cycles ?? 2, 0.25, 12, `轨道 "${bone}" 波动频率`),
      window: validateEnvelope(w.window ?? out.envelope, `轨道 "${bone}" 波动窗口`),
    }
    if (w.mirror) out.wave.mirror = true
  }
  return out
}

function validateClip(clip, index) {
  if (!clip || typeof clip !== 'object' || Array.isArray(clip)) {
    throw new MotionError(`第 ${index + 1} 条烘焙 Clip 格式无效。`)
  }
  const id = cleanText(clip.id, 63, 'Clip ID', true)
  if (!ID_RE.test(id)) throw new MotionError(`Clip ID "${id}" 格式无效。`)
  const surfaces = Array.isArray(clip.surfaces)
    ? [...new Set(clip.surfaces.filter((s) => MOTION_SURFACES.includes(s)))]
    : ['vr', 'mobile']
  const out = {
    id,
    clip: cleanText(clip.clip, 120, `Clip "${id}" 名称`, true),
    name: cleanText(clip.name, 40, `Clip "${id}" 中文名`, true),
    loop: Boolean(clip.loop),
    seconds: finite(clip.seconds, 0.1, 120, `Clip "${id}" 时长`),
    surfaces,
  }
  if (clip.timeScale !== undefined) {
    out.timeScale = finite(clip.timeScale, 0.25, 3, `Clip "${id}" 倍速`)
  }
  return out
}

export function validateMotion(motion, clipIds) {
  if (!motion || typeof motion !== 'object' || Array.isArray(motion)) {
    throw new MotionError('动作条目必须是对象。')
  }
  const id = cleanText(motion.id, 63, '动作 ID', true)
  if (!ID_RE.test(id)) throw new MotionError(`动作 ID "${id}" 需以小写字母开头，仅含字母、数字、连字符或下划线。`)
  const name = cleanText(motion.name, 40, `动作 "${id}" 名称`, true)
  const category = MOTION_CATEGORIES.includes(motion.category) ? motion.category : 'touch'
  const kind = MOTION_KINDS.includes(motion.kind) ? motion.kind : 'procedural'
  const status = MOTION_STATUSES.includes(motion.status) ? motion.status : 'draft'
  const expression = MOTION_EXPRESSIONS.includes(motion.expression) ? motion.expression : 'neutral'
  const seconds = finite(motion.seconds ?? 1.5, 0.2, 30, `动作 "${id}" 时长`)
  const hearts = Math.round(finite(motion.hearts ?? 0, 0, 12, `动作 "${id}" 爱心数`))
  const silent = Boolean(motion.silent)
  const surfaces = Array.isArray(motion.surfaces)
    ? [...new Set(motion.surfaces.filter((s) => MOTION_SURFACES.includes(s)))]
    : []

  const out = {
    id,
    name,
    category,
    kind,
    status,
    seconds,
    expression,
    hearts,
    silent,
    surfaces,
  }

  if (kind === 'clip') {
    const clip = cleanText(motion.clip, 63, `动作 "${id}" 烘焙 Clip`, true)
    if (clipIds && !clipIds.has(clip)) {
      throw new MotionError(`动作 "${id}" 引用的烘焙 Clip "${clip}" 不存在。`)
    }
    out.clip = clip
    out.timeScale = finite(motion.timeScale ?? 1, 0.25, 3, `动作 "${id}" 倍速`)
  } else {
    const tracks = Array.isArray(motion.tracks) ? motion.tracks : []
    if (tracks.length > 24) throw new MotionError(`动作 "${id}" 最多包含 24 条骨骼轨道。`)
    out.tracks = tracks.map(validateTrack)
    if (motion.turnTarget !== undefined && motion.turnTarget !== 0) {
      out.turnTarget = finite(motion.turnTarget, -3.15, 3.15, `动作 "${id}" 转身角度`)
    }
    if (motion.winkSide === 'L' || motion.winkSide === 'R') {
      out.winkSide = motion.winkSide
    }
    if (motion.sleeping === true || motion.sleeping === false) {
      out.sleeping = motion.sleeping
    }
  }

  const mobile = motion.mobile && typeof motion.mobile === 'object' ? motion.mobile : {}
  const zone = typeof mobile.zone === 'string' && ZONE_IDS.has(mobile.zone) ? mobile.zone : ''
  const trigger = ['tap', 'hold', 'repeat', 'none'].includes(mobile.trigger) ? mobile.trigger : zone ? 'tap' : 'none'
  out.mobile = {
    zone,
    trigger,
    scale: finite(mobile.scale ?? 1, 0.3, 1.5, `动作 "${id}" 移动端幅度`),
  }

  const vr = motion.vr && typeof motion.vr === 'object' ? motion.vr : {}
  out.vr = {
    posture: VR_POSTURES.includes(vr.posture) ? vr.posture : 'any',
    interruptible: vr.interruptible !== false,
    allowContact: Boolean(vr.allowContact),
  }

  const agent = motion.agent && typeof motion.agent === 'object' ? motion.agent : {}
  const tags = Array.isArray(agent.tags)
    ? [...new Set(agent.tags.map((t) => cleanText(String(t), 24, '语义标签')).filter(Boolean))].slice(0, 8)
    : []
  out.agent = {
    tags,
    intent: cleanText(agent.intent ?? '', 120, `动作 "${id}" 意图说明`),
  }

  return out
}

export function validateMotionLibrary(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new MotionError('动作库配置必须是 JSON 对象。')
  }
  if (data.version !== 1) throw new MotionError('不支持的动作库版本。')
  if (data.model !== MOTION_MODEL) throw new MotionError('当前工作台只支持 deepseek.glb 模型。')
  if (!Array.isArray(data.clips) || !Array.isArray(data.motions)) {
    throw new MotionError('动作库必须包含 clips 和 motions 两个数组。')
  }
  const clips = data.clips.map(validateClip)
  const clipIds = new Set()
  for (const clip of clips) {
    if (clipIds.has(clip.id)) throw new MotionError(`存在重复的 Clip ID "${clip.id}"。`)
    clipIds.add(clip.id)
  }
  if (data.motions.length > 120) throw new MotionError('动作库条目数量超过上限（120）。')
  const motions = data.motions.map((item) => validateMotion(item, clipIds))
  const seen = new Set()
  for (const item of motions) {
    if (seen.has(item.id)) throw new MotionError(`存在重复的动作 ID "${item.id}"。`)
    seen.add(item.id)
  }
  return { version: 1, model: MOTION_MODEL, clips, motions }
}

// Resolve a bone name according to near/far side mirroring relative to pokeSide.
// Screen right is the character's left (+1 => .L, -1 => .R).
function resolveTrackBone(bone, sideMode, pokeSide) {
  if (sideMode === 'fixed' || !/\.[LR]$/.test(bone)) return { name: bone, sign: 1 }
  const base = bone.slice(0, -2)
  const near = pokeSide > 0 ? 'L' : 'R'
  const suffix = sideMode === 'near' ? near : near === 'L' ? 'R' : 'L'
  // Tracks authored on `.L` flip Z/Y sign when mirrored to `.R` (and vice versa).
  const authored = bone.slice(-1)
  return { name: base + '.' + suffix, sign: suffix === authored ? 1 : -1 }
}

// Compile a declarative motion record into the gesture contract PetRig expects.
export function compileMotionGesture(motion, { scale = 1 } = {}) {
  const gesture = {
    key: motion.id,
    seconds: motion.seconds,
    expression: motion.expression,
    hearts: motion.hearts,
    silent: motion.silent,
  }
  if (motion.kind === 'clip') {
    gesture.clip = motion.clip
    gesture.timeScale = motion.timeScale ?? 1
    return gesture
  }
  const tracks = motion.tracks || []
  gesture.apply = (p, rig) => {
    const pokeSide = rig.pokeSide || 1
    if (motion.sleeping === true) rig.sleeping = true
    if (motion.sleeping === false) rig.sleeping = false
    if (motion.winkSide) {
      rig.wink = { side: motion.winkSide, amount: pulse(p, 0.05, 0.2, 0.6, 0.9) }
      if (p > 0.95) rig.wink = null
    }
    if (motion.turnTarget) {
      const show = pulse(p, 0.05, 0.32, 0.68, 0.95)
      rig.turn.target = motion.turnTarget * show
    }
    for (const track of tracks) {
      const [a, b, c, d] = track.envelope
      const env = pulse(p, a, b, c, d) * scale
      const { name, sign } = resolveTrackBone(track.bone, track.sideMode, pokeSide)
      const ySign = track.awayY ? -pokeSide : track.mirrorY ? pokeSide : 1
      const zSign = track.awayZ ? -pokeSide : track.mirrorZ ? pokeSide : 1
      let rx = track.rx * env * (track.mirrorX ? pokeSide : 1)
      let ry = track.ry * env * ySign * (track.sideMode !== 'fixed' ? sign : 1)
      let rz = track.rz * env * zSign * (track.sideMode !== 'fixed' ? sign : 1)
      if (track.wave) {
        const [wa, wb, wc, wd] = track.wave.window
        const wEnv = pulse(p, wa, wb, wc, wd) * scale
        const wVal =
          Math.sin(p * Math.PI * 2 * track.wave.cycles) *
          track.wave.amp *
          wEnv *
          (track.wave.mirror ? pokeSide : 1)
        if (track.wave.axis === 'rx') rx += wVal
        if (track.wave.axis === 'ry') ry += wVal
        if (track.wave.axis === 'rz') rz += wVal
      }
      rig.rot(name, rx, ry, rz)
    }
  }
  return gesture
}
