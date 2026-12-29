// #64 Composable local expressive capabilities (Layer 2 -> Layer 3).
// Composes checkSkill-valid performance takes from atomic body/facial capabilities
// instead of relying on hardcoded monolithic scripts.
//
// Blind-test calibration (Face V5.1):
// - "hide" (稳稳忍住) uses firm symmetric lip pinch + full smile suppression +
//   calm eyes with zero smile leakage so it reads clearly distinct from "leak".
// - "leak" (憋笑差点露馅) deliberately avoids unilateral Lip.Slip.L (which reads
//   as a teasing smirk / 戏谑) and instead uses bilateral pinch/puff -> symmetric
//   micro-smile + cheek lift + ear-fin twitch -> composure recovery.
// - Never park Lid.Happy at partial weights (0.3-0.85): Lid.Happy descends from
//   the closed-eye mesh and reads as sneaky/half-lidded when left partway open.
//   Keep open-eyed happiness sparkling (cheekRaise + smile + open laugh/small mouth),
//   and reserve full Lid.Happy = 1.0 strictly for full closed-eye laughing arcs.

import { checkSkill, performanceTake } from './performance.mjs'

export const CAPABILITIES = Object.freeze({
  'press-corners': {
    part: 'corners',
    label: '双侧压平并收住嘴角',
    intents: ['hide', 'leak'],
    pose: { suppress: 1, pinch: 0.94 },
  },
  'cheek-puff': {
    part: 'cheeks',
    label: '轻微鼓腮憋气',
    intents: ['hide', 'leak'],
    pose: { puff: 0.58, cheekRaise: 0.48 },
  },
  'steady-brows': {
    part: 'brows',
    label: '绷住眉眼强装镇定',
    intents: ['hide', 'leak'],
    pose: { worry: 0.34, eyes: 0.08 },
  },
  'bilateral-micro-leak': {
    part: 'corners',
    label: '双侧嘴角短促松动与脸颊轻提',
    intents: ['leak'],
    pose: { suppress: 0.42, smile: 0.56, kind: 0.55, squint: 0.18, cheekRaise: 0.78, blush: 0.46 },
  },
  'fin-twitch': {
    part: 'fins',
    label: '耳鳍不受控轻颤',
    intents: ['leak', 'warm', 'beam', 'burst'],
    pose: { fins: 0.38 },
  },
  'avert-glimpse': {
    part: 'gaze',
    label: '短暂移开视线再回望',
    intents: ['shy', 'leak'],
    pose: { avert: 0.34, down: 0.22 },
  },
  'soft-warmth': {
    part: 'brows',
    label: '眉眼稍松',
    intents: ['soften', 'warm'],
    pose: { warm: 0.42, eyes: 0.08, smile: 0.28 },
  },
  'open-smile': {
    part: 'corners',
    label: '放开笑意',
    intents: ['beam', 'burst', 'pause', 'yield'],
    pose: { smile: 0.88, burst: 0.72, show: 0.42, warm: 0.82, cheekRaise: 0.72, blush: 0.38, fins: 0.42 },
  },
  'wide-wonder': {
    part: 'lids',
    label: '先睁大眼睛愣住/惊喜',
    intents: ['burst', 'pause'],
    pose: { eyes: 0.70, brow: 0.66, wonder: 0.68, fins: 0.48 },
  },
})

export function describeCapabilities() {
  return Object.entries(CAPABILITIES).map(([id, item]) => ({
    id,
    part: item.part,
    label: item.label,
    intents: [...item.intents],
  }))
}

function makeSkill({ id, speaker, intent, beats, strength = [0.35, 0.95], duration = [1.4, 2.4], release = 0.18 }) {
  return checkSkill({
    id,
    version: 1,
    status: 'live',
    speaker,
    intent,
    source: 'Composed · Face V5.1 local capabilities',
    user: ['语境组合'],
    reply: ['语境组合'],
    avoid: ['不适用'],
    example: ['语境触发', '局部能力组合'],
    strength,
    duration,
    beats,
    release,
  })
}

// Compose a playable performance take from a #64 decision.
// Returns null for none / hold / settle (handled directly by the caller).
export function composeExpressionTake(decision, { speaker = 'mate', listening = false } = {}) {
  if (!decision) return null
  const { action, motive, feeling, state } = decision
  if (!action || action === 'none' || action === 'hold' || action === 'settle') return null

  const role = listening ? 'listener' : speaker === 'user' ? 'listener' : 'mate'
  const level = Math.max(1, Math.min(5, feeling?.level || 2))
  const mirth = state?.mirth ?? level / 5

  // 1. hide: firm, symmetric restraint (A in blind test — clearly locked-in, zero smile leak, zero slipL)
  if (action === 'hide') {
    const used = ['press-corners', 'steady-brows', 'cheek-puff']
    const skill = makeSkill({
      id: 'composed-hide',
      speaker: role,
      intent: '稳稳压住笑意',
      duration: [1.6, 2.5],
      strength: [0.55, 1],
      beats: [
        [0.16, { suppress: 1, pinch: 0.96, press: 0.86, roll: 0.30, puff: 0.28, cheekRaise: 0.34, eyes: -0.22, worry: 0.34, blush: 0.14 }],
        [0.48, { suppress: 1, pinch: 0.96, press: 0.88, roll: 0.32, puff: 0.32, cheekRaise: 0.34, eyes: -0.24, worry: 0.36, blush: 0.16 }],
        [0.76, { suppress: 1, pinch: 0.88, press: 0.72, roll: 0.24, puff: 0.22, cheekRaise: 0.28, eyes: -0.18, worry: 0.28, blush: 0.12 }],
      ],
      release: 0.2,
    })
    const strength = Math.min(1, 0.78 + 0.22 * mirth)
    const duration = listening ? 1.85 : 2.35
    return { ...performanceTake(skill, strength, duration), composed: true, capabilities: used }
  }

  // 2. leak: bilateral stifled-laugh slip (NO unilateral slipL, NO half-lidded happyLids!).
  // Separates involuntary leak (tries to pull back) vs voluntary yield (softens into genuine warmth).
  if (action === 'leak') {
    if (motive === 'voluntary-yield') {
      const used = ['press-corners', 'cheek-puff', 'open-smile', 'fin-twitch']
      const skill = makeSkill({
        id: 'composed-yield',
        speaker: role,
        intent: '心软松开克制',
        duration: [1.8, 2.6],
        strength: [0.55, 1],
        beats: [
          [0.16, { suppress: 1, pinch: 0.86, press: 0.74, roll: 0.24, puff: 0.38, cheekRaise: 0.42, eyes: 0.08, worry: 0.28, blush: 0.22 }],
          [0.36, { suppress: 0.62, kind: 0.48, cheekRaise: 0.56, eyes: 0.14, warm: 0.55, blush: 0.32 }],
          [0.64, { smile: 0.78, kind: 0.72, show: 0.26, eyes: 0.16, squint: 0.12, warm: 0.86, cheekRaise: 0.66, blush: 0.42, fins: 0.36 }],
          [0.80, { smile: 0.64, kind: 0.55, eyes: 0.10, warm: 0.72, cheekRaise: 0.52, blush: 0.32, fins: 0.20 }],
        ],
        release: 0.22,
      })
      return { ...performanceTake(skill, 0.92, listening ? 1.95 : 2.5), composed: true, capabilities: used }
    }

    // Involuntary stifled-laugh leak:
    // puff+pinch -> clean release gap -> bright-eyed bilateral chuckle leak
    // + cheek raise + ear-fin twitch -> hurried pull-back.
    const used = ['press-corners', 'cheek-puff', 'bilateral-micro-leak', 'fin-twitch', 'avert-glimpse']
    const skill = makeSkill({
      id: 'composed-leak',
      speaker: role,
      intent: '憋笑差点露馅后收住',
      duration: [1.8, 2.7],
      strength: [0.55, 1],
      beats: [
        [0.15, { suppress: 1, pinch: 0.92, press: 0.76, roll: 0.24, puff: 0.72, cheekRaise: 0.56, eyes: 0.12, worry: 0.42, blush: 0.28 }],
        [0.30, { suppress: 1, puff: 0.58, cheekRaise: 0.62, eyes: 0.18, worry: 0.48, blush: 0.34 }],
        [0.48, { suppress: 0.40, smile: 0.56, kind: 0.68, width: 0.38, show: 0.22, eyes: 0.22, squint: 0.18, cheekRaise: 0.78, blush: 0.48, fins: 0.42 }],
        [0.64, { suppress: 0.88, puff: 0.48, cheekRaise: 0.52, eyes: 0.10, worry: 0.56, avert: 0.28, blush: 0.52, fins: 0.24 }],
        [0.80, { suppress: 0.95, pinch: 0.78, press: 0.72, roll: 0.22, puff: 0.36, cheekRaise: 0.40, worry: 0.42, avert: 0.16, blush: 0.40 }],
      ],
      release: 0.2,
    })
    return { ...performanceTake(skill, Math.min(1, 0.85 + 0.15 * mirth), listening ? 2.0 : 2.6), composed: true, capabilities: used }
  }

  // 3. soften (L1): subtle ease without bursting into a big grin
  if (action === 'soften') {
    const used = ['soft-warmth']
    const skill = makeSkill({
      id: 'composed-soften',
      speaker: role,
      intent: '眉眼稍松',
      duration: [1.1, 1.7],
      strength: [0.35, 0.7],
      beats: [
        [0.24, { warm: 0.42, eyes: 0.08, smile: 0.24, press: 0.38 }],
        [0.62, { warm: 0.52, eyes: 0.10, smile: 0.32, cheekRaise: 0.28, press: 0.45, fins: 0.16 }],
      ],
      release: 0.18,
    })
    return { ...performanceTake(skill, listening ? 0.42 : 0.55, 1.35), composed: true, capabilities: used }
  }

  // 4. warm (L2): bright sparkling eyes + light gentle open smile (NO squinting slit!)
  if (action === 'warm') {
    const used = ['soft-warmth', 'fin-twitch']
    const skill = makeSkill({
      id: 'composed-warm',
      speaker: role,
      intent: '轻快微笑',
      duration: [1.2, 1.9],
      strength: [0.45, 0.85],
      beats: [
        [0.20, { eyes: 0.22, warm: 0.56, smile: 0.46, kind: 0.45, fins: 0.26 }],
        [0.52, { eyes: 0.26, brow: 0.18, warm: 0.74, smile: 0.72, kind: 0.65, width: 0.32, cheekRaise: 0.48, blush: 0.26, fins: 0.36 }],
        [0.76, { eyes: 0.16, warm: 0.52, smile: 0.48, kind: 0.40, fins: 0.18 }],
      ],
      release: 0.18,
    })
    return { ...performanceTake(skill, listening ? 0.58 : 0.78, 1.55), composed: true, capabilities: used }
  }

  // 5. beam (L3 shared joy): bright wide-eyed laugh with open mouth & teeth (zero half-lidded smirk!)
  if (action === 'beam') {
    const used = ['open-smile', 'fin-twitch']
    const skill = makeSkill({
      id: 'composed-beam',
      speaker: role,
      intent: '直接笑开',
      duration: [1.3, 2.2],
      strength: [0.55, 1],
      beats: [
        [0.18, { eyes: 0.34, brow: 0.36, smile: 0.58, burst: 0.52, width: 0.48, show: 0.32, warm: 0.64, fins: 0.40 }],
        [0.46, { eyes: 0.28, brow: 0.26, squint: 0.14, smile: 0.90, burst: 0.86, width: 0.76, show: 0.48, oralLift: 0.24, warm: 0.88, cheekRaise: 0.76, blush: 0.40, fins: 0.56 }],
        [0.76, { eyes: 0.20, smile: 0.74, burst: 0.62, width: 0.54, show: 0.32, warm: 0.70, cheekRaise: 0.54, blush: 0.28, fins: 0.26 }],
      ],
      release: 0.2,
    })
    return { ...performanceTake(skill, listening ? 0.70 : 0.92, 1.8), composed: true, capabilities: used }
  }

  // 6. shy (L3 remembered): glance away & blush -> warm look back with soft smile
  if (action === 'shy') {
    const used = ['avert-glimpse', 'soft-warmth', 'fin-twitch']
    const skill = makeSkill({
      id: 'composed-shy',
      speaker: role,
      intent: '被记住时的迟疑回望',
      duration: [1.4, 2.2],
      strength: [0.45, 0.92],
      beats: [
        [0.18, { eyes: 0.40, brow: 0.34, avert: 0.30, down: 0.20, blush: 0.34, fins: 0.30 }],
        [0.44, { eyes: 0.04, avert: 0.62, down: 0.38, blush: 0.68, smile: 0.34, kind: 0.35, fins: 0.22 }],
        [0.74, { eyes: 0.18, warm: 0.68, smile: 0.74, kind: 0.52, cheekRaise: 0.54, blush: 0.56, fins: 0.38 }],
      ],
      release: 0.2,
    })
    return { ...performanceTake(skill, listening ? 0.66 : 0.88, 1.9), composed: true, capabilities: used }
  }

  // 7. burst (L4 surprise): wide-eyed "oh!" wonder -> bright open-eyed laughing grin
  if (action === 'burst') {
    const used = ['wide-wonder', 'open-smile', 'fin-twitch']
    const skill = makeSkill({
      id: 'composed-burst',
      speaker: role,
      intent: '先惊喜再笑开',
      duration: [1.4, 2.2],
      strength: [0.55, 1],
      beats: [
        [0.16, { eyes: 0.78, brow: 0.74, wonder: 0.84, oralLift: 0.30, show: 0.18, fins: 0.58, locks: 0.32 }],
        [0.44, { eyes: 0.46, brow: 0.48, smile: 0.84, wonder: 0.32, burst: 0.72, width: 0.62, show: 0.42, oralLift: 0.24, warm: 0.78, cheekRaise: 0.68, blush: 0.36, fins: 0.64 }],
        [0.76, { eyes: 0.34, brow: 0.32, smile: 0.90, burst: 0.90, width: 0.76, show: 0.50, warm: 0.86, cheekRaise: 0.74, blush: 0.44, fins: 0.34 }],
      ],
      release: 0.2,
    })
    return { ...performanceTake(skill, listening ? 0.76 : 0.95, 1.95), composed: true, capabilities: used }
  }

  // 8. pause (L5 long-wait): still at 0-225ms -> wide wonder ~850ms -> full ecstatic closed-arc laugh (happyLids=1.0!)
  if (action === 'pause') {
    const used = ['wide-wonder', 'open-smile', 'fin-twitch']
    const skill = makeSkill({
      id: 'composed-pause',
      speaker: role,
      intent: '先愣住再明显流露笑意',
      duration: [2.2, 2.8],
      strength: [0.6, 1],
      beats: [
        [0.14, { eyes: 0.04 }],
        [0.34, { eyes: 0.72, brow: 0.62, wonder: 0.68, oralLift: 0.24, fins: 0.42 }],
        [0.74, { smile: 0.94, burst: 0.94, width: 0.84, show: 0.52, oralLift: 0.26, happyLids: 1.0, warm: 0.92, cheekRaise: 0.80, blush: 0.52, fins: 0.62 }],
      ],
      release: 0.22,
    })
    return { ...performanceTake(skill, 0.98, 2.5), composed: true, capabilities: used }
  }

  return null
}

// Player-directed V5.1 oral showcase requests (e.g. "吐个舌头试试", "吐舌头，嘴张大").
// Triggered AFTER spoken playback finishes (speech.weight === 0) so Tongue.Out
// is never suppressed by vocal lip-sync.
const ORAL_QUOTED = /[“”「」『』"]|(?:他|她|别人|朋友|同事)(?:们)?(?:对我)?说|转述|举例|假设/
const ORAL_DENIED = /(?:别|不要|不许|不用|不想|不能|别再).{0,4}(?:吐舌|伸舌|张嘴|张开嘴|嘴张)/
const ORAL_REFUSAL = /不行|才不|不要[啊啦呀吧。！!]|不给看|才不要|不吐|不张|做不到/
const TONGUE_OUT_REQ = /吐(?:个|一下|一吐|出)?舌头?|伸(?:个|一下|出)?舌头?|舌头(?:吐|伸)出来|吐舌/
const OPEN_MOUTH_REQ = /张大嘴|把嘴张(?:大|开)|嘴张(?:大|开)|张开嘴|张一下嘴|张嘴看看|张个嘴|张大一点/

export function detectOralRequest(userText, replyText = '') {
  const user = String(userText || '').trim()
  if (!user || ORAL_QUOTED.test(user) || ORAL_DENIED.test(user)) return null
  if (replyText && ORAL_REFUSAL.test(String(replyText))) return null
  if (TONGUE_OUT_REQ.test(user)) return 'tongue-out'
  if (OPEN_MOUTH_REQ.test(user)) return 'open-mouth'
  return null
}

export function composeOralShowTake(kind) {
  if (kind === 'tongue-out') {
    const skill = makeSkill({
      id: 'composed-tongue-out',
      speaker: 'mate',
      intent: '静默展示张嘴吐舌头',
      duration: [2.0, 2.6],
      strength: [0.6, 1],
      beats: [
        [0.16, { tongueOut: 0.96, mouthOpen: 0.36, eyes: 0.16, tilt: 0.18, blush: 0.24, fins: 0.32 }],
        [0.56, { tongueOut: 1.0, mouthOpen: 0.40, eyes: 0.12, tilt: 0.18, blush: 0.28, fins: 0.24 }],
        [0.80, { tongueOut: 0.72, mouthOpen: 0.22, eyes: -0.06, tilt: 0.08, blush: 0.18 }],
      ],
      release: 0.24,
    })
    return { ...performanceTake(skill, 1, 2.4), composed: true, capabilities: ['tongue-out'] }
  }
  if (kind === 'open-mouth') {
    const skill = makeSkill({
      id: 'composed-open-mouth',
      speaker: 'mate',
      intent: '静默展示张大嘴',
      duration: [1.8, 2.4],
      strength: [0.6, 1],
      beats: [
        [0.18, { mouthOpen: 0.95, show: 0.36, oralLift: 0.32, eyes: 0.24, brow: 0.22, fins: 0.22 }],
        [0.60, { mouthOpen: 0.98, show: 0.40, oralLift: 0.35, eyes: 0.20, brow: 0.18, fins: 0.16 }],
        [0.82, { mouthOpen: 0.52, show: 0.16, eyes: 0.06 }],
      ],
      release: 0.22,
    })
    return { ...performanceTake(skill, 1, 2.2), composed: true, capabilities: ['open-mouth'] }
  }
  return null
}
