// Choreography for the pet's reactions. Every gesture is a pure function of
// progress (0..1) that folds small rotations onto the baked animation, so the
// idle loop keeps breathing underneath.
import * as THREE from 'three'

const { clamp, smoothstep } = THREE.MathUtils

const smooth = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t))
const pulse = (t, a, b, c, d) => smooth((t - a) / Math.max(1e-6, b - a)) * (1 - smooth((t - c) / Math.max(1e-6, d - c)))

export const LINES = {
  head: ['诶嘿…再摸一下', '头发要乱啦～', '唔…很舒服', '你的手好暖', '被摸头了。'],
  cheek: ['别捏脸啦…', '有点痒…', '脸、脸红了啦', '唔，不许捏。'],
  hand: ['啪！', '击掌～', '手给你。', '嘿，接住。'],
  tail: ['呀！尾巴！', '鲸尾可不是玩具…', '再拍我就跑了。', '尾巴会痛的。'],
  body: ['痒…住手啦', '哈哈，别闹～', '我、我怕痒。', '再闹我要生气了。'],
  curl: ['呀！呆毛！', '别碰那撮头发～', '唔，头发竖起来了。', '那是天线啦。'],
  fin: ['耳、耳朵…有点痒', '别揪耳鳍啦', '呜…', '那里很敏感的。'],
  face: ['唔！', '别戳鼻子啦', '噗——', '脸要变形了…'],
  hair: ['嗯…舒服', '再顺一下嘛', '头发被你梳顺了。', '这样就整齐了。'],
  skirt: ['别、别掀啦！', '裙子要飞起来了', '你在看哪里啦。', '压住压住…'],
  leg: ['呀！痒！', '别碰脚啦', '鞋子要掉了。', '踢你了哦。'],
  skirtHold: ['压住了…别拽啦。', '再掀就真的生气了。', '裙摆不是门帘啦。', '手、手别乱摸。'],
  legHold: ['脚底不行啦…', '痒、痒死了！', '再摸我就踢你了。', '鞋、鞋要飞了。'],
  hug: ['好、好吧…就抱一下。', '抱一下就好…', '再抱一会儿也行。', '别、别松手。'],
  headpatLong: ['唔…好舒服…', '再摸一会儿。', '就、就一下下哦。', '被摸头会睡着的…'],
  hands: ['手…给你牵着。', '别放开。', '你的手好暖。', '牵一会儿就好。'],
  squish: ['脸要被揉变形了…', '别揉啦…', '唔——', '脸、脸会红的。'],
  combo: ['够、够了啦！', '再摸就要生气了。', '你摸上瘾了？', '别一直摸同一处。'],
  dance: ['看我跳一个！', '哒哒～', '这个舞步，学过的。', '要不要一起？'],
  run: ['跑两步～', '等等我！', '鞋要掉了。'],
  drag: ['哇——放我下来', '我要掉下去了！', '你要带我去哪？', '轻、轻一点…'],
  drop: ['呼…落地了', '下次轻一点嘛', '站稳了。', '吓我一跳。'],
  wake: ['唔…醒了醒了', '我刚刚在打盹。', '早上好…？'],
  sleep: ['Zzz…', '再睡五分钟…'],
  poke: ['在的在的。', '怎么啦？', '嗯？'],
  pick: (list, last) => {
    if (!list?.length) return ''
    if (list.length === 1) return list[0]
    for (let i = 0; i < 6; i++) {
      const line = list[Math.floor(Math.random() * list.length)]
      if (line !== last) return line
    }
    return list[0]
  },
}

// A soft hand wave: raise the right arm, then flick the forearm.
function wave(p, rig) {
  const lift = pulse(p, 0.05, 0.3, 0.7, 0.95)
  const flick = Math.sin(p * Math.PI * 6) * 0.28 * pulse(p, 0.2, 0.35, 0.7, 0.9)
  rig.rot('UpperArm.R', -0.1 * lift, 0, 1.0 * lift)
  rig.rot('Forearm.R', 0.25 * lift, 0, flick)
  rig.rot('Hand.R', 0, 0, flick * 0.7)
  rig.rot('Chest', 0, 0.08 * lift, -0.05 * lift)
}

export const GESTURES = {
  pat: {
    seconds: 1.8,
    expression: 'happy',
    hearts: 4,
    line: () => LINES.pick(LINES.head),
    apply(p, rig) {
      const press = pulse(p, 0, 0.2, 0.55, 1)
      const rub = Math.sin(p * Math.PI * 4) * 0.06 * pulse(p, 0.1, 0.3, 0.7, 0.95)
      // She leans into the hand, on whichever side it landed.
      const side = rig.pokeSide || 1
      rig.rot('Head', (0.11 + rub) * press, side * 0.05 * press, -0.06 * press)
      rig.rot('Neck', 0.05 * press, side * 0.02 * press, 0.03 * press)
      rig.rot('Chest', 0.03 * press, 0, 0)
      rig.rot('Curl', -0.3 * press, 0, 0)
    },
  },
  cheek: {
    seconds: 1.5,
    expression: 'shy',
    hearts: 3,
    line: () => LINES.pick(LINES.cheek),
    apply(p, rig) {
      const push = pulse(p, 0, 0.18, 0.6, 1)
      const turn = pulse(p, 0.1, 0.4, 0.7, 1)
      // Turn away from the cheek that was poked.
      const away = -(rig.pokeSide || 1)
      rig.rot('Head', 0.04 * push, away * 0.3 * turn, away * 0.16 * turn)
      rig.rot('Neck', 0, away * 0.09 * turn, away * 0.05 * turn)
      rig.rot('Fin.L', 0, 0, -0.5 * push)
      rig.rot('Fin.R', 0, 0, 0.35 * push)
      rig.rot('Shoulder.L', 0, 0, 0.12 * push)
    },
  },
  hand: {
    seconds: 1.4,
    expression: 'happy',
    hearts: 2,
    line: () => LINES.pick(LINES.hand),
    apply(p, rig) {
      const up = pulse(p, 0.02, 0.25, 0.7, 1)
      const clap = Math.sin(p * Math.PI * 4) * 0.16 * pulse(p, 0.2, 0.3, 0.55, 0.8)
      // A measured high five: hand in front of the face, palm to the viewer.
      // The arm that answers is the one that was touched, mirrored by side.
      const near = (rig.pokeSide || 1) > 0 ? 'L' : 'R'
      const s = near === 'R' ? 1 : -1
      rig.rot('UpperArm.' + near, -0.6 * up, 0, s * 1.2 * up)
      rig.rot('Forearm.' + near, -0.6 * up + s * clap, 0, s * 0.3 * up)
      rig.rot('Hand.' + near, -0.25 * up, 0, 0)
      rig.rot('Chest', 0, -s * 0.1 * up, s * 0.04 * up)
      rig.rot('Head', -0.04 * up, s * 0.08 * up, s * 0.04 * up)
    },
  },
  tail: {
    seconds: 1.5,
    expression: 'surprise',
    hearts: 1,
    line: () => LINES.pick(LINES.tail),
    apply(p, rig) {
      const hit = pulse(p, 0, 0.12, 0.5, 1)
      const flick = Math.sin(p * Math.PI * 5) * 0.35 * pulse(p, 0.02, 0.2, 0.55, 0.95)
      const side = rig.pokeSide || 1
      for (let i = 1; i <= 4; i++) rig.rot('Tail' + i, 0, 0, (flick * side + 0.25 * hit) / i)
      rig.rot('Fluke.L', 0, 0, 0.3 * hit)
      rig.rot('Fluke.R', 0, 0, -0.3 * hit)
      rig.rot('Hips', 0, 0, -0.06 * hit)
      rig.rot('Head', -0.05 * hit, 0.12 * hit, 0)
    },
  },
  body: {
    seconds: 1.6,
    expression: 'happy',
    hearts: 3,
    line: () => LINES.pick(LINES.body),
    apply(p, rig) {
      const tickle = Math.sin(p * Math.PI * 9) * 0.045 * pulse(p, 0, 0.15, 0.65, 1)
      rig.rot('Hips', 0, 0, tickle)
      rig.rot('Chest', 0, 0, -tickle * 1.4)
      rig.rot('Head', 0, tickle * 2.4, tickle * 1.5)
      rig.rot('Shoulder.L', 0, 0, -0.18)
      rig.rot('Shoulder.R', 0, 0, 0.18)
      rig.rot('UpperArm.L', 0, 0, -0.25)
      rig.rot('UpperArm.R', 0, 0, 0.25)
    },
  },
  hug: {
    seconds: 2.0,
    expression: 'shy',
    hearts: 5,
    line: () => LINES.pick(LINES.hug),
    apply(p, rig) {
      const open = pulse(p, 0, 0.35, 0.65, 1)
      const close = pulse(p, 0.25, 0.5, 0.8, 1)
      rig.rot('UpperArm.L', -1.0 * open, 0, -0.15 * open - 0.1 * close)
      rig.rot('UpperArm.R', -1.0 * open, 0, 0.15 * open + 0.1 * close)
      rig.rot('Forearm.L', -0.9 * close, 0, -0.2 * close)
      rig.rot('Forearm.R', -0.9 * close, 0, 0.2 * close)
      rig.rot('Chest', 0.05 * close, 0, 0)
      rig.rot('Head', 0.08 * close, 0, -0.04 * close)
    },
  },
  dance: {
    seconds: 4.6,
    expression: 'happy',
    clip: 'dance',
    hearts: 5,
    line: () => LINES.pick(LINES.dance),
  },
  kick: {
    seconds: 2.65,
    expression: 'happy',
    clip: 'kick',
    timeScale: 1.4,
    hearts: 3,
    line: () => '看这个踢步！',
  },
  run: {
    seconds: 5.2,
    expression: 'attention',
    clip: 'run',
    timeScale: 1,
    hearts: 2,
    line: () => LINES.pick(LINES.run),
  },
  stretch: {
    seconds: 2.2,
    expression: 'sleepy',
    line: () => '伸个懒腰…',
    apply(p, rig) {
      const up = pulse(p, 0.05, 0.35, 0.6, 1)
      const wobble = Math.sin(p * Math.PI * 2) * 0.06 * pulse(p, 0.3, 0.4, 0.6, 0.8)
      rig.rot('UpperArm.L', -0.3 * up, 0, -2.3 * up + wobble)
      rig.rot('UpperArm.R', -0.3 * up, 0, 2.3 * up - wobble)
      rig.rot('Chest', -0.09 * up, 0, 0)
      rig.rot('Head', -0.12 * up, 0, 0)
      rig.rot('Hips', 0, 0, 0.03 * up)
    },
  },
  wink: {
    seconds: 1.0,
    expression: 'smile',
    hearts: 2,
    // A wink is a gesture, not a sentence: no bubble and no TTS.
    silent: true,
    apply(p, rig) {
      rig.wink = { side: 'L', amount: pulse(p, 0.05, 0.2, 0.6, 0.9) }
      rig.rot('Head', -0.03, 0, 0.06)
      if (p > 0.95) rig.wink = null
    },
  },
  sleep: {
    seconds: 1.6,
    expression: 'sleepy',
    line: () => LINES.pick(LINES.sleep),
    apply(p, rig) {
      rig.rot('Head', 0.18 * smooth(p), 0, 0.05)
      rig.rot('Neck', 0.1 * smooth(p), 0, 0)
      rig.sleeping = true
    },
  },
  wake: {
    seconds: 1.8,
    expression: 'surprise',
    hearts: 1,
    line: () => LINES.pick(LINES.wake),
    apply(p, rig) {
      rig.sleeping = false
      const stretch = pulse(p, 0.1, 0.4, 0.7, 1)
      rig.rot('Head', -0.08 * stretch, 0, 0)
      rig.rot('UpperArm.L', 0, 0, -0.6 * stretch)
      rig.rot('UpperArm.R', 0, 0, 0.6 * stretch)
    },
  },
  drop: {
    seconds: 1.15,
    expression: 'shy',
    hearts: 1,
    line: () => LINES.pick(LINES.drop),
    apply(p, rig) {
      const settle = Math.exp(-p * 5) * Math.sin(p * Math.PI * 3)
      const brace = pulse(p, 0, 0.1, 0.55, 1)
      // Knees take the landing, then the shake settles through the hips.
      rig.rot('Thigh.L', -0.11 * brace, 0, 0.05 * brace)
      rig.rot('Thigh.R', -0.09 * brace, 0, -0.04 * brace)
      rig.rot('Shin.L', 0.18 * brace, 0, 0)
      rig.rot('Shin.R', 0.15 * brace, 0, 0)
      rig.rot('Foot.L', -0.06 * brace, 0, 0)
      rig.rot('Foot.R', -0.05 * brace, 0, 0)
      rig.rot('UpperArm.L', 0, 0, -0.16 * brace)
      rig.rot('UpperArm.R', 0, 0, 0.16 * brace)
      rig.rot('Head', 0.06 * settle, 0, 0.02 * settle)
      rig.rot('Hips', 0, 0, 0.05 * settle)
    },
  },
  poke: {
    seconds: 0.9,
    expression: 'smile',
    line: () => LINES.pick(LINES.poke),
    apply(p, rig) {
      const hop = Math.sin(p * Math.PI) * 0.05
      rig.rot('Head', -hop * 2, 0, 0)
      rig.rot('Chest', -hop, 0, 0)
    },
  },
}

// ---------------------------------------------------------------------------
// Zones added in the second pass. Each one names a body part the viewer is
// actually touching, so the reaction can be specific without new art.
// ---------------------------------------------------------------------------
Object.assign(GESTURES, {
  curl: {
    seconds: 1.2,
    expression: 'surprise',
    hearts: 1,
    line: () => LINES.pick(LINES.curl),
    apply(p, rig) {
      const hit = pulse(p, 0, 0.12, 0.45, 1)
      const wobble = Math.sin(p * Math.PI * 7) * 0.22 * pulse(p, 0.05, 0.2, 0.7, 1)
      rig.rot('Curl', (-0.9 * hit) + wobble, 0, 0.3 * hit)
      rig.rot('CurlTip', -0.6 * hit + wobble * 0.8, 0, 0)
      rig.rot('Head', -0.07 * hit, 0, 0)
      rig.rot('Chest', -0.035 * hit, 0, 0)
      rig.rot('Fin.L', 0, 0, -0.2 * hit)
      rig.rot('Fin.R', 0, 0, 0.2 * hit)
    },
  },
  fin: {
    seconds: 1.3,
    expression: 'shy',
    hearts: 2,
    line: () => LINES.pick(LINES.fin),
    apply(p, rig) {
      const hit = pulse(p, 0, 0.15, 0.5, 1)
      const shake = Math.sin(p * Math.PI * 9) * 0.18 * pulse(p, 0.05, 0.2, 0.6, 0.9)
      const near = (rig.pokeSide || 1) > 0 ? 'L' : 'R'
      const s = near === 'L' ? 1 : -1
      rig.rot('Fin.' + near, 0, 0, s * (-0.95 * hit + shake))
      rig.rot('Fin.' + (near === 'L' ? 'R' : 'L'), 0, 0, -s * (0.95 * hit - shake) * 0.6)
      rig.rot('Head', 0.05 * hit, s * 0.16 * hit, s * 0.15 * hit)
      rig.rot('Neck', 0, s * 0.06 * hit, s * 0.05 * hit)
    },
  },
  face: {
    seconds: 1.0,
    expression: 'pout',
    hearts: 1,
    line: () => LINES.pick(LINES.face),
    apply(p, rig) {
      const hit = pulse(p, 0, 0.15, 0.4, 1)
      const boop = Math.exp(-p * 7) * Math.sin(p * Math.PI * 4)
      rig.rot('Head', -0.12 * hit - boop * 0.05, -(rig.pokeSide || 1) * 0.03 * hit, 0)
      rig.rot('Neck', -0.05 * hit, -(rig.pokeSide || 1) * 0.02 * hit, 0)
      rig.rot('Chest', 0.03 * hit, 0, 0)
      rig.rot('Curl', 0.25 * hit, 0, 0)
    },
  },
  hair: {
    seconds: 1.7,
    expression: 'sleepy',
    hearts: 2,
    line: () => LINES.pick(LINES.hair),
    apply(p, rig) {
      const stroke = pulse(p, 0, 0.3, 0.6, 1)
      const follow = Math.sin(p * Math.PI * 2) * 0.06 * stroke
      rig.rot('Head', 0.05 * stroke + follow, follow * 1.6, 0.04 * stroke)
      rig.rot('Neck', 0.03 * stroke, follow, 0)
      rig.rot('Lock.L', 0, 0, 0.12 * stroke)
      rig.rot('Lock.R', 0, 0, -0.12 * stroke)
      rig.rot('HairTip', 0, 0, follow)
    },
  },
  skirt: {
    seconds: 1.5,
    expression: 'shy',
    hearts: 3,
    line: () => LINES.pick(LINES.skirt),
    apply(p, rig) {
      const press = pulse(p, 0, 0.2, 0.6, 1)
      const twitch = Math.sin(p * Math.PI * 5) * 0.04 * press
      const side = rig.pokeSide || 1
      // Both hands snap down to hold the hem.
      rig.rot('UpperArm.L', -0.25 * press, 0, -0.55 * press)
      rig.rot('UpperArm.R', -0.25 * press, 0, 0.55 * press)
      rig.rot('Forearm.L', -0.45 * press, 0, -0.25 * press)
      rig.rot('Forearm.R', -0.45 * press, 0, 0.25 * press)
      rig.rot('Hips', 0, 0, side * 0.03 * press + twitch)
      rig.rot('Head', 0.16 * press, side * 0.06 * press, side * 0.05 * press)
      rig.rot('Chest', 0.05 * press, 0, 0)
      rig.rot('Thigh.L', 0.06 * press, 0, 0.05 * press)
      rig.rot('Thigh.R', 0.06 * press, 0, -0.05 * press)
    },
  },
  leg: {
    seconds: 1.4,
    expression: 'surprise',
    hearts: 1,
    line: () => LINES.pick(LINES.leg),
    apply(p, rig) {
      const hop = pulse(p, 0, 0.18, 0.55, 1)
      const kick = Math.sin(p * Math.PI * 3) * 0.2 * pulse(p, 0.1, 0.25, 0.6, 0.95)
      // Lift the leg that was actually touched.
      const near = (rig.pokeSide || 1) > 0 ? 'L' : 'R'
      const m = near === 'L' ? 1 : -1
      rig.rot('Thigh.' + near, -0.55 * hop, 0, m * 0.08 * hop)
      rig.rot('Shin.' + near, 0.75 * hop + kick, 0, 0)
      rig.rot('Foot.' + near, -0.4 * hop, 0, 0)
      rig.rot('Hips', 0, m * 0.05 * hop, -m * 0.05 * hop)
      rig.rot('Chest', 0, -m * 0.04 * hop, m * 0.03 * hop)
      rig.rot('Head', -0.05 * hop, -m * 0.08 * hop, -m * 0.05 * hop)
    },
  },
  // Holding is a longer sentence than tapping: she keeps her hands there and
  // protests for the whole hold instead of a single flinch.
  skirtHold: {
    seconds: 2.4,
    expression: 'shy',
    hearts: 4,
    line: () => LINES.pick(LINES.skirtHold),
    apply(p, rig) {
      const side = rig.pokeSide || 1
      const press = pulse(p, 0, 0.18, 0.78, 1)
      const fidget = Math.sin(p * Math.PI * 3.4) * 0.03 * pulse(p, 0.15, 0.3, 0.8, 0.95)
      rig.rot('UpperArm.L', -0.35 * press, 0, -0.7 * press)
      rig.rot('UpperArm.R', -0.35 * press, 0, 0.7 * press)
      rig.rot('Forearm.L', -0.7 * press, 0, -0.3 * press)
      rig.rot('Forearm.R', -0.7 * press, 0, 0.3 * press)
      // Knees press together while the hem is held down.
      rig.rot('Thigh.L', -0.05 * press, 0, -0.1 * press)
      rig.rot('Thigh.R', -0.05 * press, 0, 0.1 * press)
      rig.rot('Shin.L', 0.1 * press, 0, 0)
      rig.rot('Shin.R', 0.1 * press, 0, 0)
      rig.rot('Hips', 0, 0, side * 0.035 * press + fidget)
      rig.rot('Chest', 0.06 * press, 0, -side * 0.03 * press)
      rig.rot('Head', 0.2 * press, side * 0.05 * press, side * 0.04 * press)
    },
  },
  legHold: {
    seconds: 2.2,
    expression: 'surprise',
    hearts: 3,
    line: () => LINES.pick(LINES.legHold),
    apply(p, rig) {
      const near = (rig.pokeSide || 1) > 0 ? 'L' : 'R'
      const far = near === 'L' ? 'R' : 'L'
      const m = near === 'L' ? 1 : -1
      const hop = pulse(p, 0, 0.15, 0.65, 1)
      const wiggle = Math.sin(p * Math.PI * 10) * 0.14 * pulse(p, 0.05, 0.2, 0.7, 0.9)
      rig.rot('Thigh.' + near, -0.45 * hop, 0, m * 0.12 * hop)
      rig.rot('Shin.' + near, 0.9 * hop + wiggle, 0, 0)
      rig.rot('Foot.' + near, -0.5 * hop, 0, wiggle * 0.4)
      rig.rot('Thigh.' + far, 0.05 * hop, 0, -m * 0.03 * hop)
      rig.rot('Shin.' + far, 0.08 * hop, 0, 0)
      rig.rot('Hips', 0, m * 0.06 * hop, -m * 0.06 * hop)
      rig.rot('Chest', 0, -m * 0.05 * hop, m * 0.04 * hop)
      rig.rot('Head', 0.06 * hop, -m * 0.12 * hop, -m * 0.06 * hop)
    },
  },
  headpatLong: {
    seconds: 2.4,
    expression: 'happy',
    hearts: 5,
    line: () => LINES.pick(LINES.headpatLong),
    apply(p, rig) {
      const warm = pulse(p, 0, 0.25, 0.75, 1)
      const sway = Math.sin(p * Math.PI * 1.5) * 0.05 * warm
      const side = rig.pokeSide || 1
      rig.rot('Head', 0.13 * warm, side * 0.04 * warm + sway, -0.05 * warm + sway * 0.5)
      rig.rot('Neck', 0.06 * warm, sway * 0.6, 0)
      rig.rot('Chest', 0.03 * warm, 0, sway * 0.4)
      rig.rot('Curl', -0.25 * warm, 0, sway)
      rig.rot('Fin.L', 0, 0, -0.2 * warm)
      rig.rot('Fin.R', 0, 0, 0.2 * warm)
    },
  },
  hands: {
    seconds: 2.6,
    expression: 'shy',
    hearts: 4,
    line: () => LINES.pick(LINES.hands),
    apply(p, rig) {
      const reach = pulse(p, 0, 0.3, 0.75, 1)
      const hold = pulse(p, 0.2, 0.45, 0.8, 1)
      const near = (rig.pokeSide || 1) > 0 ? 'L' : 'R'
      const s = near === 'R' ? 1 : -1
      rig.rot('UpperArm.' + near, -0.75 * reach, 0, s * 1.05 * reach)
      rig.rot('Forearm.' + near, -0.95 * reach, 0, s * 0.35 * reach)
      rig.rot('Hand.' + near, -0.2 * reach, 0, s * 0.1 * reach)
      rig.rot('UpperArm.' + (near === 'R' ? 'L' : 'R'), -0.15 * hold, 0, -s * 0.12 * hold)
      rig.rot('Chest', 0.04 * hold, s * 0.05 * hold, 0)
      rig.rot('Head', 0.1 * hold, -s * 0.06 * hold, -s * 0.04 * hold)
    },
  },
  squish: {
    seconds: 2.2,
    expression: 'shy',
    hearts: 4,
    line: () => LINES.pick(LINES.squish),
    apply(p, rig) {
      const squish = pulse(p, 0, 0.25, 0.7, 1)
      const knead = Math.sin(p * Math.PI * 6) * 0.05 * pulse(p, 0.15, 0.3, 0.7, 0.95)
      // She covers her own face with both hands instead of enduring it.
      rig.rot('UpperArm.L', -1.15 * squish, 0, -0.55 * squish)
      rig.rot('UpperArm.R', -1.15 * squish, 0, 0.55 * squish)
      rig.rot('Forearm.L', -1.15 * squish, 0, -0.3 * squish)
      rig.rot('Forearm.R', -1.15 * squish, 0, 0.3 * squish)
      rig.rot('Head', (0.12 + knead) * squish, 0, knead * 1.5)
      rig.rot('Chest', 0.05 * squish, 0, 0)
    },
  },
})

// Turning to show the tail is a whole-body move, so it lives outside the
// gesture table's rotation helpers.
Object.assign(GESTURES, {
  tailTurn: {
    seconds: 2.2,
    expression: 'surprise',
    hearts: 2,
    line: () => LINES.pick(LINES.tail),
    apply(p, rig) {
      // Turn away to show the tail, then come back.
      const show = pulse(p, 0.05, 0.32, 0.68, 0.95)
      rig.turn.target = -1.9 * show
      const flick = Math.sin(p * Math.PI * 5) * 0.34 * show
      for (let i = 1; i <= 4; i++) rig.rot('Tail' + i, 0, 0, (flick + 0.3 * show) / i)
      rig.rot('Fluke.L', 0, 0, 0.35 * show)
      rig.rot('Fluke.R', 0, 0, -0.35 * show)
      rig.rot('Head', -0.05 * show, 0.25 * show, 0)
      rig.rot('Hips', 0, 0.06 * show, 0)
    },
  },
})

export function startGesture(rig, name) {
  const gesture = GESTURES[name]
  if (!gesture) return null
  gesture.key = name
  if (name !== 'wake' && rig.sleeping) rig.sleeping = false
  if (name === 'sleep') rig.forceBlink(0.3)
  rig.startGesture(gesture)
  return gesture
}
