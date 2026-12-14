// Shared by the Pi tool and the headset. Coordinates are relative to the
// character, paths are offsets in metres. No world positions or joint angles.
export const parts = ['feet', 'head', 'torso', 'left', 'right', 'both']
export const paths = ['still', 'across', 'vertical', 'circle', 'heart', 'sway']
const targets = {
  feet: ['near', 'left', 'right'],
  head: ['player', 'down', 'up', 'left', 'right'],
  torso: ['front', 'left', 'right'],
  hand: ['high', 'out', 'front', 'chest', 'palm', 'shoulder'],
}
export const intimate = ['ear', 'cheek', 'lips', 'brow', 'waist', 'back']
export const motionStates = [
  'idle',
  'running',
  'waiting',
  'contact',
  'completed',
  'cancelled',
  'blocked',
  'released',
  'expired',
]
const stop =
  /^(?:先|请|你|快|马上|给我|就|够了)*(?:停(?:下|一下|一停|下来|止|手)?|别动|别过来|离远点|松(?:开)?(?:手|我|我的手)?|放开(?:手|我|我的手)?|收手|不要了|不用了|算了|やめて|離して|止まって|ストップ|stop)(?:吧|啦|啊|了)?$/i
const hypothetical =
  /[「『“”」』"'‘’]|如果|要是|假如|假设|比如|想象|梦见|上次|昨天|之前|明天|下次|以后|小时候|曾经|教我|怎么做|本来|[他她我你]说|有人|听说|故事|歌词|开玩笑|刚才|もし|昨日|明日|って言/
const declined =
  /不要|不想|不能|不可以|不用|不许|不准|不让|不愿|不同意|不行|没同意|没准备好|反悔|害怕|(?<!特)别|拒绝|不喜欢|没让|没有|先不|不需要|等一下|等等|保持距离|やめ|ないで|嫌だ|だめ/
// The client must release an active offer even when the player says
// “不抱了” instead of using a separate stop command.
const withdrawal =
  /(?:不(?:再|要|用|想|必|准|许|能|可以|愿意)?|(?<!特)别)(?:再|继续|跟我|跟你|和我|和你|一起|来|过来|靠近|主动){0,4}(?:拥?抱|牵|握|击掌|拍掌|靠近|过来|走近|走过来|挥手|伸手|碰我|摸我)|(?:ハグ|握手)しないで|手をつながないで|近づかないで/
export function stopMotion(text) {
  const line = text.replace(/能不能|可不可以/g, '可以').replace(/[，。！、,.!？?\s]/g, '')
  return stop.test(line) || (!hypothetical.test(line) && withdrawal.test(line))
}

const question =
  /工具|能力|会什么|能做什么|能做哪些|会哪些|有哪些|什么动作|能干嘛|什么功能|会不会|支持|できること|ツール/
const directed =
  /走[到来向近过]|来我|过来|我身边|近一点|靠近|站[到在]|挪过|挥|抬|伸|举|招手|摆手|[击拍](?:个|一下)?掌|握[一握下]*手|牵|握住|抱|比[个颗]?心|画.{0,5}[圈心圆弧]|鞠个?躬|弯腰|歪|侧身|转[头身向过]|看[看着向]?[我你]|看左|看右|点(?:点|个|一下)?头|摇(?:摇|个|一下)?头|摸|搭|亲亲|吻|搂|揽|贴贴|跳舞|慢舞|右手|左手|双手|两手|换[只个一另]?手|动作|こっち|近く|手を|握手|ハグ|お辞儀|うなず|こっちを見て|振って|キス|抱き|寄り添/
const social =
  /好累|累了|难过|伤心|失落|开心|想你|想念|孤单|寂寞|陪陪|安慰|鼓励|太棒|成功了|回来啦|你好呀|再见|拜拜|晚安|疲れた|寂しい|悲しい|うれしい|ただいま|おやすみ/

// Language only limits what may be proposed. It never supplies a movement.
// In particular an open invitation cannot become unsolicited close contact.
export function motionAccess(text, adult = false) {
  const line = text.replace(/能不能|可不可以/g, '可以').trim()
  const capabilities = question.test(line) || /^(?:你|请问你)(?:还|都)?会.+(?:吗|么)[？?。!！]?$/.test(line)
  const report =
    /^(?:我刚|我正|我已经)|我想起|看过|记得|之前|曾经|[他她]|(?:别人|你)的(?:故事|照片)|我(?:和|跟).+?(?:了|过)/.test(
      line,
    )
  const denied =
    !line ||
    capabilities ||
    stopMotion(line) ||
    hypothetical.test(line) ||
    // つないで is a request to hold hands. つながないで negates it.
    declined.test(line.replace(/手をつないで/g, '手をつなぐ')) ||
    report ||
    /聊聊|谈谈|讨论|讲讲|什么是|是什么|如何|怎么|为什么|什么意思|还记得|解释|我喜欢|你喜欢|梦到/.test(line)
  const zones = []
  const personal =
    /亲(?:亲|吻|我|一下|一口|脸)|吻|贴耳|耳边|耳旁|额头|搂腰|揽腰|抱紧|紧抱|贴身|キス|耳元|おでこ|ぎゅっと|(?<!弯)腰|搂背/.test(
      line,
    )
  // A topic, a report or a remembered preference is not an invitation.
  const invite =
    /请|跟我|和我|一起|(?:贴|靠|亲|吻|搂|抱|揽|凑|扶|环|搭|到).{0,5}我|我想(?:和你|让你)|(?:吧|好吗|好不好)[呀啊啦？?。!！]*$|して|しよう|くれる|ください/.test(
      line,
    )
  if (
    adult === true &&
    invite &&
    !denied &&
    !/我不|我怕|不敢|别人|其他人|他|她|感觉|疼|受伤|看到|看见|电影|视频|紧张|不确定/.test(line)
  ) {
    if (/贴耳|(?:凑|靠|贴|在|到|来).{0,6}耳[边旁]|耳元で/.test(line)) zones.push('ear')
    if (/亲|吻|キス/.test(line)) {
      if (/脸|颊|頬|ほっぺ/.test(line)) zones.push('cheek')
      else if (/嘴|唇|接吻|口づけ|唇にキス/.test(line)) zones.push('lips')
    }
    if (/(贴|靠|碰|亲|吻).{0,6}(额头|前额)|(额头|前额).{0,3}(贴|碰)|おでこを/.test(line)) zones.push('brow')
    if (/(搂|揽|扶|环|抱|搭).{0,6}腰|腰.{0,4}(搂|揽|抱|手を)/.test(line)) zones.push('waist')
    if (/紧抱|抱紧|紧紧.{0,3}抱|贴身|搂背|搂住.{0,3}背|ぎゅっと/.test(line)) zones.push('back')
  }
  const eligible = !denied && (!personal || zones.length > 0)
  const tap = /[击拍](?:个|一下)?掌|high.?five|ハイタッチ/i.test(line)
  const command = line.replace(/抱歉|抱怨|抱负|掌握|把握|牵挂|牵涉|发挥|挥霍|拥抱生活/g, '')
  // Mentions like “我在抱猫” and “我握着杯子” must not grant an
  // approach. Look for the player, a hand or a standalone invitation.
  const request = command.replace(/[，。！、,.!？?\s]/g, '')
  const hug = /抱(?:抱|一抱|一下|一会儿?)?(?:我|你)|(?:拥抱|抱抱|抱一下|抱一抱|抱一个|抱个|抱)(?:吧|呀|嘛|吗|好吗|好不好|可以吗)?$|ハグ/.test(request)
  const palm = /(?:牵|握)(?:着|住|牵|握|个|一下|一会儿?)?(?:你|我)?的?(?:左|右)?手|手给|手借|伸手|手をつな/.test(request)
  const mention = (/抱/.test(request) && !hug) || (/[牵握]/.test(request) && !palm) ||
    /(?:还|正在|已经|现在).*(?:抱|牵|握)着.*(?:吗|么|嘛)$/.test(request)
  const walk = palm || hug || tap || /走[到来向近过]|来我|过来|我身边|近一点|靠近|站[到在]|挪过|こっち|近く/.test(command)
  const direct = eligible && (zones.length > 0 || (!mention && (directed.test(command) || tap || palm)))
  const offer = eligible && !direct && !mention &&
    (social.test(line) || /陪我|来一个|做个|试着|模仿|表演|庆祝|给我看看|用身体|用手|来点|来个|试试看|やって/.test(line))
  return { capabilities, direct, offer, zones, tap, walk, palm: palm || offer, hug: hug || offer, eligible: direct || offer }
}

export function motionTargets(access) {
  return [...new Set([...Object.values(targets).flat(), ...access.zones])].filter(
    (t) => (t !== 'palm' || access.palm) && (t !== 'shoulder' || access.hug),
  )
}

const limits = {
  at: [0, 4],
  seconds: [0.4, 6],
  size: [0.25, 1.35],
  x: [-0.14, 0.14],
  y: [-0.14, 0.14],
  z: [-0.09, 0.09],
}
export const motionLimits = limits
export const trackDuration = (s) => s.seconds ?? (s.to === 'palm' ? 6 : s.to === 'shoulder' ? 5 : 2.6)
export const arm = (part) => part === 'left' || part === 'right' || part === 'both'

// "player" is a relative anchor. Feet stop at conversational distance,
// attention targets the eyes, a hand can only offer an open palm.
export function resolveTargets(plan) {
  if (!Array.isArray(plan)) return plan
  return plan.map((s) =>
    s?.to !== 'player'
      ? s
      : s.part === 'feet'
        ? { ...s, to: 'near' }
        : arm(s.part)
          ? { ...s, to: 'palm' }
          : s,
  )
}

// Reject the entire plan if a single track is invalid. Never run a prefix of
// a rejected interaction. Validate again in the client before moving.
export function validPlan(plan, access) {
  if (!access.eligible || !Array.isArray(plan) || !plan.length || plan.length > 6) return false
  let walks = 0,
    touches = 0
  const occupied = new Map()
  for (const s of plan) {
    if (!s || !parts.includes(s.part) || !paths.includes(s.path ?? 'still')) return false
    const group = arm(s.part) ? 'hand' : s.part
    if (Object.hasOwn(s, 'at') && !Number.isFinite(s.at)) return false
    if (Object.hasOwn(s, 'seconds') && !Number.isFinite(s.seconds)) return false
    if (intimate.includes(s.to)) {
      const part = ['waist', 'back'].includes(s.to) ? 'both' : 'head'
      if (!access.zones.includes(s.to) || s.part !== part || ++touches > 1) return false
    } else if (!targets[group].includes(s.to)) return false
    if (s.to === 'shoulder' && (!access.hug || s.part !== 'both' || ++touches > 1)) return false
    // A joint may be used again after its preceding track has finished.
    for (const channel of s.part === 'both' ? ['left', 'right'] : [s.part]) {
      const at = s.at ?? 0
      if (at < (occupied.get(channel) ?? 0)) return false
      occupied.set(channel, at + trackDuration(s))
    }
    if (s.part === 'feet' && (!access.walk || ++walks > 1 || s.at || (s.path && s.path !== 'still'))) return false
    if (s.to === 'palm' && (s.part === 'both' || ++touches > 1 || !access.palm)) return false
    for (const [k, value] of Object.entries(s)) {
      if (['part', 'to', 'path'].includes(k)) continue
      if (
        !Object.hasOwn(limits, k) ||
        !Number.isFinite(value) ||
        value < limits[k][0] ||
        value > limits[k][1]
      )
        return false
      if (['x', 'y', 'z'].includes(k) && (group !== 'hand' || intimate.includes(s.to) || s.to === 'shoulder' || s.to === 'palm'))
        return false
    }
  }
  if (access.zones.length) return plan.some(s => access.zones.includes(s.to))
  // Hand and hug offers own the contact sensors until release.
  return !touches || plan.filter((s) => arm(s.part)).length === 1
}
