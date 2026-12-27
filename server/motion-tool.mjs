import { arr, obj, oneOf, num, opt } from '@earendil-works/pi-schema'
import {
  motionAccess,
  motionLimits,
  motionStates,
  motionTargets,
  parts,
  paths,
  resolveTargets,
  validPlan,
} from '../src/game/motion.mjs'
import { withoutAddress } from '../src/game/mate.mjs'
import { adultProfile } from './mate-config.mjs'

const numbers = Object.fromEntries(
  Object.entries(motionLimits).map(([key, [minimum, maximum]]) => [key, opt(num({ minimum, maximum }))]),
)
const nearby = {
  ear: '耳侧',
  cheek: '脸颊',
  lips: '双唇',
  brow: '额头',
  waist: '腰侧',
  back: '上背',
}

function motionAvailable(input, config) {
  return (
    config.skills.compose_motion?.enabled === true &&
    input.body?.version === 1 &&
    input.body.free === true &&
    !input.held &&
    !input.reference &&
    !input.invite &&
    !input.seated &&
    !input.recital &&
    !input.stroll
  )
}

// The enabled inventory is a game fact, including when the model is offline.
export function toolInventory(input, config) {
  const ja = input.language === 'ja'
  const labels = []
  if (motionAvailable(input, config)) {
    const enabled = input.body.touchEnabled !== false
    if (input.place === 'kazemachi') {
      if (input.body.townWalk === true && !input.town?.walking) labels.push(ja ? '呼ばれた場所まで歩いたり' : '应邀走近你')
      labels.push(ja ? '手を振ったりうなずいたり' : '挥手、点头')
    } else labels.push(ja ? '近づいたり手を振ったり' + (enabled ? '手をつないだり' : '') :
      '走近你、挥手' + (enabled ? '、牵手' : ''))
  }
  if (config.skills.read_clock?.enabled) labels.push(ja ? '時刻を調べたり' : '查时间')
  if (config.skills.inspect_keepsake?.enabled) labels.push(ja ? '思い出の品を見たり' : '看纪念物')
  if (input.place !== 'kazemachi' && config.skills.ring_chime?.enabled)
    labels.push(ja ? '居間やベランダで風鈴を鳴らしたり' : '在客厅或阳台摇风铃')
  return labels.length
    ? (ja ? '今は' : '我可以') + labels.join('、') + (ja ? 'できるよ。' : '。')
    : ja
      ? '今はお話だけできるよ。'
      : '现在我只能陪你聊天。'
}

// Advertise the current capability separately from granting an action this turn.
// Only a client with the executor can request motion. No raw tracked poses leave it.
export function motionTurn(input, name, config) {
  const state = input.body
  if (state?.version !== 1) return {}
  const adult = state.adult === true && adultProfile(config)
  const access = motionAccess(withoutAddress(input.text, name, input.voice), adult)
  // Only clients with the town's collision-aware Gait can accept a trip.
  const town = input.place === 'kazemachi'
  const canApproach = state.townWalk === true && !input.town?.walking
  if (town && ((access.walk && !canApproach) || access.palm || access.hug || access.tap || access.zones.length))
    return { context: '此刻不能走近或发起接触，别声称已经做了。', adult }
  const touchEnabled = state.touchEnabled !== false
  const available = motionAvailable(input, config)
  const status = motionStates.includes(state.status) ? state.status : 'idle'
  const distance = Number.isFinite(state.distance)
    ? Math.min(30, Math.max(0, state.distance)).toFixed(1) + '米'
    : '未知'
  const body = '你和玩家相距' + distance + '，上次身体状态 ' + status + '。'
  const abilities = town ? (canApproach ? '能应邀走近、转头、鞠躬、挥手、画心。' : '能原地转头、鞠躬、挥手、画心。') : '能走近、转头、鞠躬、挥手、画心' +
    (touchEnabled ? '、伸手击掌或握手、张臂邀请拥抱。' : '。对方关闭了触碰，不能发起接触动作。')
  let context =
    body +
    (available ? abilities : '此刻无法发起新动作。') +
    (adult ? '本次是成年角色与成年玩家互动，亲密接近仅遵循本轮邀请。' : '普通模式，保持日常交往距离。')
  const contact = {
    touch: '对方轻碰了你的腹部',
    stroke: '对方轻抚了你的腹部',
    pinch: '对方轻捏了一下你的腹部',
    wrap: '对方双手环在你的腰侧',
  }
  if (typeof state.touch === 'string' && Object.hasOwn(contact, state.touch))
    context += '刚才' + contact[state.touch] + '。只在相关时自然回应，这不表示新的接近邀请。'
  if (state.mutual === true && state.touch === 'wrap') context += '对方刚刚也回抱了你。'
  if (access.capabilities) {
    context +=
      '对方在问你的能力。本轮只列举，不执行。严格限于下面的例子，不扩展到拿物品或操控设备。' +
      toolInventory(input, config)
  }
  if (!available || !access.eligible ||
      (!touchEnabled && (access.hug || access.palm || access.tap || access.zones.length))) return { context, adult }
  const extra = access.zones
    .map(
      (zone) =>
        nearby[zone] + ' part=' + (['waist', 'back'].includes(zone) ? 'both' : 'head') + ',to=' + zone,
    )
    .join('，')
  // Small local models tend to fill every optional property. Offer timing
  // and offsets for directed composition, keep a plain gesture inexpensive.
  const detailed = /秒|米|先|再|然后|同时|慢|快|轻|大一点|小一点|高一点|低一点|偏|ゆっくり/.test(input.text)
  const guide =
    '用尽量少的steps控制自己的身体，通常1项。' +
    (town && !access.walk ? '站在原地，只做上半身动作。' : 'feet到near走近或left/right站到对方左/右。') +
    'head到player看对方、down低头、up仰头、left/right歪头。torso到front鞠躬或left/right侧倾。' +
    '手臂part为left左手、right右手或both双手，to为high举掌、out张开、front前伸、chest胸前。' +
    (access.hug ? '拥抱邀请只用both shoulder，等对方靠近。' : '') +
    (access.palm ? '邀握只伸出自己的right或left一只手，to=palm。牵手保持still，握手上下动vertical。' : '') +
    'path可选across左右往复、vertical上下往复、circle圆、heart画心、sway慢舞。挥手high+across，击掌high，点头player+vertical，摇头player+across。' +
    '先走再同时动。' +
    (detailed ? 'at延迟秒数，seconds持续秒数，size幅度，x/y/z手的偏移米。' : '')
  const constraint = extra
    ? '本轮必须包含邀请的目标 ' + extra + '，自动靠近，慢舞用path=sway。'
    : '例：右手挥手用right high across，击掌用right high，拥抱用both shoulder，画心用right chest heart，点头用head player vertical，摇头用head player across。' +
      (access.palm ? '对方的手是palm。握手用right palm vertical，牵手用right palm still。' : '')
  return {
    adult,
    context:
      context +
      (access.offer
        ? '现在是你主动关心对方的机会。优先考虑先用compose_motion表达情绪，再用短句接住对方。比如张臂邀请、歪头倾听或挥手庆祝。若不适合就只说话。'
        : ''),
    tool: {
      name: 'compose_motion',
      label: '编排身体动作',
      required: access.direct,
      constraint,
      description: guide + (access.offer ? '不想做动作时，steps传空数组。' : ''),
      parameters: obj({
        steps: arr(
          obj({
            part: oneOf(access.walk ? parts : parts.filter(p => p !== 'feet')),
            to: oneOf(motionTargets(access)),
            path: opt(oneOf(paths)),
            ...(detailed && numbers),
          }),
          { minItems: access.offer ? 0 : 1, maxItems: 6 },
        ),
      }),
      async execute(_id, { steps }, signal) {
        signal?.throwIfAborted()
        if (access.offer && Array.isArray(steps) && !steps.length)
          return { content: [{ type: 'text', text: '这次选择只说话。' }], details: { skipped: true } }
        steps = resolveTargets(steps)
        if (!validPlan(steps, access)) throw Error('身体无法执行这个组合。')
        return {
          content: [
            { type: 'text', text: '计划已发给游戏，仍在等待执行和对方回应。只说自然短句，不宣称已经接触。' },
          ],
          details: { steps },
        }
      },
    },
  }
}
