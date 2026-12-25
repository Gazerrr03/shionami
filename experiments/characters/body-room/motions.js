import { daily, dailyKeys } from './daily.js'
// The order of the numeric IDs is the pose file contract. Keep the four
// imported GLB clips at 0..3. A new entry describes a complete movement.
export const departments = ['日常', '移动', '身法', '交流', '互动', '情绪', '触碰']
const entry = (key, label, group, duration, poster, activity, beats, view = 0.38) => ({
  key,
  label,
  group,
  duration,
  poster,
  activity,
  beats,
  view,
})
export const library = [
  entry('listen', '倾听', 0, 0, 0.34, 0.34, 5),
  entry('dance', '侧移舞步', 2, 0, 0.32, 0.82, 4),
  entry('kick', '踢踏舞步', 2, 0, 0.62, 0.67, 3),
  entry('run', '原地跑步', 1, 0, 0.25, 0.64, 5, 1.02),
  entry('rest', '自然站立', 0, 8, 0.32, 0.72, 2, 0.77),
  entry('scan', '环顾四周', 0, 6.8, 0.24, 0.5, 2, -0.67),
  entry('ear', '侧耳细听', 0, 4.4, 0.47, 0.36, 1, -0.46),
  entry('stretch', '伸懒腰', 0, 5.3, 0.45, 0.75, 1, 0.38),
  entry('doze', '打盹惊醒', 0, 6.5, 0.56, 0.22, 1, 0.73),
  entry('walk', '原地散步', 1, 4.08, 0.27, 0.74, 3, 1.02),
  entry('step', '起步站定', 1, 4.5, 0.41, 0.57, 2, 1.06),
  entry('back', '退后避让', 1, 3.7, 0.34, 0.75, 2, 0.92),
  entry('sidestep', '侧步并脚', 1, 4.1, 0.39, 0.72, 2, -0.34),
  entry('turn', '转身回望', 1, 5.1, 0.53, 0.68, 2, 0.24),
  entry('squat', '下蹲起身', 2, 3.8, 0.48, 0.48, 1, 0.93),
  entry('toes', '踮脚探看', 2, 3.6, 0.52, 0.42, 1, 0.81),
  entry('jump', '轻跳落地', 2, 2.5, 0.39, 0.78, 1, 0.7),
  entry('balance', '单腿平衡', 2, 5.8, 0.48, 0.7, 2, -0.58),
  entry('wave', '挥手问好', 3, 3.2, 0.44, 0.78, 2, 0.16),
  entry('nod', '点头回应', 3, 2.5, 0.3, 0.43, 1, 0.76),
  entry('no', '摇头婉拒', 3, 2.95, 0.35, 0.42, 1, 0.07),
  entry('bow', '欠身行礼', 3, 3.6, 0.45, 0.39, 1, 0.78),
  entry('explain', '摊手解释', 3, 4.7, 0.49, 0.59, 2, 0.4),
  entry('point', '指向远处', 3, 3.7, 0.52, 0.56, 1, -0.36),
  entry('invite', '伸手相邀', 4, 4.1, 0.52, 0.59, 1, 0.71),
  entry('highfive', '击掌示意', 4, 2.6, 0.43, 0.85, 2, 0.17),
  entry('offer', '双手递出', 4, 4.6, 0.56, 0.42, 1, 0.68),
  entry('welcome', '张臂迎接', 4, 4.4, 0.46, 0.92, 2, 0.18),
  entry('beckon', '招手过来', 4, 3.9, 0.5, 0.81, 2, 0.56),
  entry('fetch', '俯身探手', 4, 5.6, 0.42, 0.55, 1, 0.85),
  entry('laugh', '笑弯了腰', 5, 4.1, 0.5, 0.97, 3, 0.53),
  entry('startle', '受惊缩肩', 5, 2.8, 0.27, 0.82, 1, 0.31),
  entry('cheer', '握拳加油', 5, 3.4, 0.37, 1, 3, 0.31),
  entry('sad', '失落垂肩', 5, 5.8, 0.52, 0.19, 1, 0.73),
  entry('shy', '害羞侧身', 5, 4.9, 0.49, 0.61, 2, -0.44),
  entry('flourish', '摆尾回看', 5, 5.9, 0.42, 1, 2, 1.53),
  entry('pat', '被摸头', 6, 2.6, 0.47, 0.56, 1, 0.28),
  entry('face', '被戳脸', 6, 1.85, 0.34, 0.65, 1, 0.42),
  entry('curl', '碰到呆毛', 6, 2.3, 0.38, 0.63, 1, 0.22),
  entry('fin', '碰到耳鳍', 6, 2.45, 0.46, 0.55, 1, 0.87),
  entry('body', '怕痒躲闪', 6, 3.1, 0.45, 0.83, 3, 0.42),
  entry('tail', '拍到尾巴', 6, 3.45, 0.39, 0.28, 1, 2.51),
]
const { sin, cos, PI, max, min } = Math
export const tau = 2 * PI
export const smooth = (a, b, u) => {
  const x = max(0, min(1, (u - a) / (b - a)))
  return x * x * (3 - 2 * x)
}
export const bell = (u, a, b, c, d) => smooth(a, b, u) * (1 - smooth(c, d, u))
export const wrap = (x) => x - Math.floor(x)
const ease = (v) => v * v * (3 - 2 * v)
const sCurve = (u, ...points) => {
  let [time, value] = points[0]
  for (let i = 1; i < points.length; i++) {
    const [end, to] = points[i]
    if (u <= end) return value + (to - value) * ease(max(0, (u - time) / (end - time)))
    time = end
    value = to
  }
  return value
}

// Plan the support points in metres. The shins are solved afterwards. In a
// fixed-floor step, only the airborne foot advances. The treadmill has two
// equal-speed support intervals, rather than a sine wave skating on the floor.
function feetFor(key, u, p, v, clipSeconds) {
  const a = p.feet.L,
    b = p.feet.R
  const lift = (q) => sin(PI * q) ** 2
  function step(foot, start, end, x, y, z, yaw = 0) {
    const q = max(0, min(1, (u - start) / (end - start)))
    foot.x += x * ease(q)
    foot.z += z * ease(q)
    foot.y += y * lift(q)
    foot.yaw += yaw * ease(q)
  }
  if (key === 'walk') {
    const cycle = u * 3
    for (const [i, f] of [a, b].entries()) {
      const q = wrap(cycle + i * 0.5),
        t = (q - 0.6) / 0.4
      f.z = q <= 0.6 ? 0.155 - (0.31 * q) / 0.6 : -0.155 + 0.31 * (t - 0.265 * sin(t * tau))
      f.y = t > 0 ? 0.087 * lift(t) : 0
      f.pitch = t > 0 ? 10 * sin(t * tau) * lift(t) : 0
    }
    v.drop = 2.45 + 1.33 * cos(cycle * 2 * tau)
    v.shift = 4.15 * sin(cycle * tau)
    v.hip = -7.5 * cos(cycle * tau)
    v.turn = -1.62 * v.hip
    v.lean = 5
    v.sway = 2.3 * sin(cycle * tau - 0.3)
    v['L.swing'] = 2 - 20 * cos(cycle * tau - 0.32)
    v['R.swing'] = 2 + 20 * cos(cycle * tau - 0.32)
    v['L.bend'] = 14 - 9 * cos(cycle * tau - 0.74)
    v['R.bend'] = 14 + 9 * cos(cycle * tau - 0.74)
  }
  if (['step', 'back', 'sidestep'].includes(key)) {
    const side = key === 'sidestep',
      retreat = key === 'back'
    const x = side ? 0.236 : 0,
      z = side ? 0 : retreat ? -0.217 : 0.258,
      height = side ? 0.068 : 0.082
    step(a, 0.12, 0.31, x, height, z)
    step(b, 0.33, 0.47, x, height * 0.78, z)
    step(b, 0.58, 0.76, -x, height, -z)
    step(a, 0.78, 0.918, -x, height * 0.8, -z)
    const amount = bell(u, 0.137, 0.425, 0.603, 0.89)
    const weight = sCurve(
      u,
      [0, 0],
      [0.14, -1],
      [0.24, -0.74],
      [0.344, 1],
      [0.412, 0.62],
      [0.516, 0],
      [0.598, 1],
      [0.683, 0.8],
      [0.791, -1],
      [0.862, -0.72],
      [0.98, 0],
    )
    v.shift = 100 * x * amount + weight * 4.25
    v.advance = z * 100 * amount
    v.drop += 1.7 * bell(u, 0.05, 0.13, 0.86, 0.98) + 1.2 * (1 - Math.abs(weight)) * bell(u, 0.1, 0.16, 0.84, 0.94)
    v.hip = weight * (retreat ? -7 : 7)
    v.turn = -v.hip * 1.6
    v.sway = 2.6 * weight
    v.lean = (retreat ? -5 : 5) * bell(u, 0.03, 0.17, 0.36, 0.54) - 3 * bell(u, 0.46, 0.53, 0.55, 0.68)
    v.look = (side ? 26 : retreat ? -18 : 7) * bell(u, 0.01, 0.115, 0.37, 0.6)
    v.nod = 5 * bell(u, 0.38, 0.48, 0.54, 0.63)
    v['L.swing'] = (retreat ? -1 : 1) * 13 * weight
    v['R.swing'] = -v['L.swing']
    if (retreat) {
      p.arms.L = [bell(u, 0.045, 0.2, 0.48, 0.78), 0.064, -0.008, 0.28, 0.09, 0.45, 0.9, 0.1, -0.82, 0.63]
      v['L.spread'] = 39 * p.arms.L[0]
    }
  }
  if (key === 'turn') {
    const yaw = bell(u, 0.115, 0.436, 0.586, 0.913)
    const rad = 1.62
    const x = 0.092 * (cos(rad) - 1),
      z = 0.092 * sin(rad)
    step(b, 0.133, 0.297, -x, 0.07, -z, -rad)
    step(a, 0.312, 0.465, x, 0.066, z, -rad)
    // Turning to her right, the right foot lifts and pivots first.
    step(a, 0.6, 0.757, -x, 0.074, -z, rad)
    step(b, 0.784, 0.917, x, 0.054, z, rad)

    const w =
      bell(u, 0.02, 0.13, 0.19, 0.282) -
      bell(u, 0.24, 0.318, 0.35, 0.49) -
      bell(u, 0.51, 0.601, 0.64, 0.748) +
      bell(u, 0.71, 0.797, 0.839, 0.978)
    v.shift = w * 5 * cos(rad * yaw)
    v.advance = w * 5 * sin(rad * yaw)
    v.drop += 1.95 * bell(u, 0.038, 0.13, 0.87, 0.964)
    p.heading = -rad * yaw
    v.turn = -18 * bell(u, 0.04, 0.2, 0.4, 0.585) + 24 * bell(u, 0.5, 0.666, 0.75, 0.94)
    v.look = -36 * bell(u, 0.016, 0.14, 0.35, 0.49) + 48 * bell(u, 0.38, 0.524, 0.74, 0.89)
    v.tilt = -8 * bell(u, 0.382, 0.522, 0.57, 0.746)
    v['R.swing'] = 24 * w
    v['L.swing'] = -19 * w
  }
  if (key === 'toes') {
    const up = bell(u, 0.114, 0.33, 0.64, 0.84),
      second = bell(u, 0.385, 0.484, 0.54, 0.628)
    p.heels = up * 0.057 + second * 0.014
    v.drop += 1.6 * bell(u, 0.018, 0.085, 0.118, 0.23) + 1.25 * bell(u, 0.723, 0.856, 0.87, 0.98)
    v.advance = 6.4 * up
    v.lean = 9 * up
    v.nod = -10 * up
    v.look = -17 * up + 31 * bell(u, 0.33, 0.56, 0.635, 0.84)
    v['L.swing'] = v['R.swing'] = -12 * up
    v['L.lift'] = v['R.lift'] = 6 * up
  }
  if (key === 'jump') {
    const crouch = bell(u, 0.025, 0.181, 0.215, 0.29),
      land = bell(u, 0.484, 0.587, 0.61, 0.857)
    const q = min(1, max(0, (u - 0.306) / 0.178))
    const air = 4 * q * (1 - q)
    p.air = ((9.81 * (0.178 * clipSeconds) ** 2) / 8) * air
    v.drop += 16 * crouch + 18 * land + 5.5 * air
    a.y = b.y = 0.044 * air
    a.pitch = b.pitch = 14 * air
    v.lean = 20 * crouch + 16 * land - 4 * air
    v.nod = 7 * crouch + 6 * land
    const sw = bell(u, 0.19, 0.38, 0.445, 0.64)
    v['R.swing'] = v['L.swing'] = 53 * sw - 28 * crouch - 14 * land
    v['R.open'] += 36 * sw + 18 * land
    v['L.open'] += 36 * sw + 18 * land
    v['R.bend'] = v['L.bend'] = 9 + 17 * sw
    p.smile = sw * 0.7
    p.close = 0.75 * bell(u, 0.51, 0.55, 0.59, 0.648)
  }
  if (key === 'balance') {
    const lean = bell(u, 0.03, 0.219, 0.775, 0.974),
      up = bell(u, 0.206, 0.403, 0.64, 0.833)
    v.shift = 8.4 * lean
    v.sway = 2 * lean + 3 * up * sin(tau * 3 * u)
    v.drop += 1.3 * lean
    v.lean = 10 * up
    v.nod = 6 * up
    b.y = 0.239 * up
    b.z = -0.28 * up
    b.x = -0.055 * up
    b.pitch = 38 * up
    v['L.open'] += 69 * lean + 6 * up * sin(tau * 3 * u + 0.37)
    v['R.open'] += 83 * lean
    v['L.wrist'] = -10 * lean
    v['R.wrist'] = 10 * lean
    v['L.roll'] = v['R.roll'] = -38 * lean
    v['L.spread'] = v['R.spread'] = 44 * lean
  }
}

// Authored beats are fractions of the clip, independent of the playback rate.
// Arm goals are chest-space offsets from the shoulder, then finger direction
// and palm normal. X is mirrored for the right hand. Feet are world offsets.
export function score(clip, u) {
  const { key } = clip,
    w = u * tau
  const e = (a, b, c, d) => bell(u, a, b, c, d)
  const act = e(0.055, 0.278, 0.63, 0.931),
    settle = e(0.09, 0.39, 0.56, 0.875)
  const breath = sin(w * (clip.duration > 5 ? 2 : 1))
  const shoe = () => ({ x: 0, y: 0, z: 0, pitch: 0, yaw: 0 })
  const v = {
    shift: 0.56 * sin(w),
    advance: 0,
    drop: 1 + 0.24 * breath,
    hip: 0,
    look: 0,
    lean: 1.4,
    nod: 0,
    sway: 0,
    turn: 0,
    tilt: 0,
    chest: 1.6 * breath,
  }
  const p = {
    v,
    feet: { L: shoe(), R: shoe() },
    heading: 0,
    air: 0,
    heels: 0,
    arms: {},
    smile: 0.1,
    close: 0,
    wide: 0,
    blush: 0,
    down: 0,
    mouth: 0,
    flick: 0,
    raise: 0,
    droop: 0,
  }
  const both = (id, n) => (v['L.' + id] = v['R.' + id] = n)
  for (const [s, d] of [
    ['L', 1],
    ['R', -1],
  ]) {
    v[s + '.open'] = -23 + d * 0.8 + breath * 0.45
    v[s + '.swing'] = 3 + d * 1.25
    v[s + '.bend'] = 10 + d * 1.4
    v[s + '.grip'] = 13 + d * 2
    v[s + '.roll'] = 18
    v[s + '.lift'] = breath * 1.25
    v[s + '.fin'] = breath * 1.3
  }
  feetFor(key, u, p, v, clip.duration)
  if (clip.refined && dailyKeys.has(key)) return daily(clip, u * clip.duration, p)
  switch (key) {
    case 'rest': {
      const weight = e(0.028, 0.21, 0.43, 0.567) - 0.81 * e(0.55, 0.701, 0.81, 0.988)
      v.shift = 6.6 * weight
      v.sway = -4.2 * weight
      v.turn = 8 * weight
      v.hip = -6 * weight
      v.look = 9 * sin(w * 2) * act
      v.tilt = 6 * weight
      v['L.swing'] = 4 + 11 * weight
      v['R.swing'] = 4 - 9 * weight
      v.drop += 1.7 * e(0.4, 0.54, 0.59, 0.74)
      p.flick = -24 * e(0.077, 0.252, 0.316, 0.422) + 16 * e(0.38, 0.49, 0.55, 0.69)
      break
    }
    case 'scan': {
      const first = e(0.023, 0.177, 0.31, 0.52),
        second = e(0.41, 0.6, 0.719, 0.93)
      v.look = 43 * first - 50 * second
      v.nod = -6 * first + 7 * second
      v.turn = 22 * e(0.09, 0.264, 0.347, 0.59) - 24 * e(0.475, 0.669, 0.77, 0.951)
      v.hip = 0.32 * v.turn
      v.shift = 0.126 * v.turn
      v.tilt = 6 * second
      v.lean += 5 * second
      p.wide = 0.17 * first
      break
    }
    case 'ear': {
      const lean = e(0.15, 0.363, 0.716, 0.944)
      v.tilt = -21 * act
      v.look = -29 * e(0.024, 0.16, 0.6, 0.89)
      v.lean = 15 * lean
      v.turn = -13 * lean
      v.shift = 3.8 * lean
      v['L.fin'] = 23 * e(0.048, 0.14, 0.45, 0.86)
      v['L.tip'] = 16 * act * sin(w * 4)
      v['R.fin'] = -14 * lean
      v['L.lift'] = -8 * lean
      v['R.swing'] = -12 * lean
      p.wide = 0.36 * act
      p.flick = -14 * e(0.048, 0.18, 0.32, 0.66)
      break
    }
    case 'stretch': {
      for (const [s, t] of [
        ['L', u],
        ['R', u - 0.058],
      ]) {
        const a = bell(t, 0.045, 0.368, 0.584, 0.891)
        v[s + '.lift'] += 18 * a
        v[s + '.reach'] = 7 * a
        v[s + '.spread'] = 40 * a
        p.arms[s] = [a, 0.142 + 0.058 * sin(w), 0.352, 0.065, 0.23, 0.97, 0.04, 0.7, -0.06, 0.85]
      }
      v.lean = -9 * settle
      v.sway = 11 * sin(w * 2) * settle
      v.shift = -v.sway * 0.28
      v.nod = -16 * act
      p.close = 0.94 * settle
      p.smile = 0.46 * act
      p.raise = 16 * settle
      break
    }
    case 'doze': {
      const sleepy = e(0.03, 0.241, 0.682, 0.82),
        fall = e(0.25, 0.62, 0.684, 0.791),
        up = e(0.68, 0.752, 0.775, 0.936)
      v.nod = 10 * sleepy + 27 * fall - 11 * up
      v.tilt = 13 * sleepy + 8 * fall
      v.lean = 8 * fall
      both('lift', -6 * sleepy + 13 * up)
      both('fin', -20 * sleepy + 13 * up)
      p.close = sleepy
      p.wide = 0.89 * up
      p.droop = 0.67 * fall
      p.raise = 12 * up
      p.flick = 27 * e(0.679, 0.766, 0.78, 0.93)
      break
    }
    case 'squat': {
      const low = e(0.082, 0.39, 0.576, 0.943)
      v.drop += 26.3 * low
      v.advance = -12 * low
      v.lean = 30 * low
      v.nod = -10 * low
      v.look = 13 * settle
      for (const s of ['L', 'R'])
        p.arms[s] = [e(0.036, 0.341, 0.64, 0.975), 0.057, 0.135, 0.327, 0.08, 0.29, 1, -0.1, -1, 0.2]
      p.raise = 22 * low
      break
    }
    case 'wave': {
      const a = e(0.052, 0.27, 0.72, 0.96),
        wave = sin((u - 0.259) * tau * 3.12) * e(0.218, 0.277, 0.687, 0.751)
      v['L.lift'] = 10 * a
      v['L.spread'] = 64 * a
      v['L.grip'] = 8 * (1 - a)
      p.arms.L = [a, 0.202 + 0.074 * wave, 0.136 - 0.027 * wave * wave, 0.19, 0.52 * wave, 1, 0.076, 0, -0.1, 1]
      v.shift = -4.2 * act
      v.sway = 6 * act
      v.tilt = 8 * act
      v.look = -9 * act
      p.smile = 0.77 * act
      p.blush = 0.27 * act
      p.flick = -15 * act
      break
    }
    case 'nod': {
      const one = e(0.123, 0.252, 0.283, 0.436),
        two = e(0.413, 0.524, 0.55, 0.73)
      v.nod = -5 * e(0.02, 0.09, 0.118, 0.211) + 22 * one + 13 * two
      v.lean += 6 * one + 3 * two
      v.tilt = 4 * settle
      p.close = 0.79 * one
      p.smile = 0.54 * act
      both('fin', -9 * one - 5 * two)
      p.raise = 9 * one
      break
    }
    case 'no': {
      const side = sin((u - 0.058) * tau * 2.46) * e(0.05, 0.166, 0.664, 0.928)
      v.look = 24 * side
      v.tilt = -6 * act
      v.turn = 6 * side
      v.nod = 5 * act
      v.shift = -2.5 * act
      both('fin', -11 * act)
      p.droop = 0.32 * settle
      break
    }
    case 'bow': {
      const low = e(0.094, 0.396, 0.572, 0.925)
      v.lean = 37 * low
      v.nod = 10 * e(0.033, 0.361, 0.663, 0.956)
      v.advance = -6.4 * low
      v.drop += 3.7 * low
      both('swing', 39 * low)
      both('bend', 8 + 8 * low)
      both('lift', -5 * low)
      p.close = e(0.146, 0.29, 0.632, 0.79)
      p.smile = 0.5 * act
      p.raise = 12 * low
      break
    }
    case 'explain': {
      const left = e(0.031, 0.226, 0.544, 0.82),
        right = e(0.252, 0.458, 0.706, 0.958)
      p.arms.L = [left, 0.12, -0.085 + 0.032 * sin(w * 3), 0.281, 0.4, 0.32, 0.95, -0.14, 0.95, -0.36]
      p.arms.R = [right, 0.162, -0.072 - 0.045 * sin(w * 3), 0.249, 0.32, 0.24, 1, -0.12, 1, -0.32]
      v.turn = 12 * (left - right)
      v.look = 11 * (right - left)
      v.shift = 4 * (left - right)
      v.tilt = -9 * settle
      v['L.spread'] = 34 * left
      v['R.spread'] = 26 * right
      p.wide = 0.23 * settle
      break
    }
    case 'point': {
      const a = e(0.132, 0.357, 0.689, 0.895)
      v.turn = 24 * act
      v.hip = 9 * act
      v.look = 34 * e(0.018, 0.138, 0.426, 0.7)
      v.nod = -6 * act
      p.arms.L = [a, 0.222, 0.062, 0.315, 0.59, 0.21, 0.82, -0.2, -0.96, 0.1]
      for (const d of ['Pinky', 'Ring', 'Middle']) v['L.' + d + 'Curl'] = 74 * a
      v['L.grip'] = 8 * (1 - a)
      v['L.oppose'] = 52 * a
      v['L.reach'] = 12 * a
      v.shift = 4.6 * a
      p.flick = -17 * a
      break
    }
    case 'invite': {
      const a = e(0.135, 0.416, 0.699, 0.941)
      v.shift = 3 * act
      v.turn = -12 * act
      v.tilt = 11 * settle
      v.lean = 8 * act
      v.nod = 4 * act
      v['L.reach'] = 16 * a
      v['L.cup'] = 29 * a
      v['L.grip'] = 9 + 14 * settle
      p.arms.L = [a, -0.043, -0.121, 0.347, -0.17, 0.32, 0.94, 0, 1, -0.32]
      p.smile = 0.57 * act
      break
    }
    case 'highfive': {
      const a = e(0.034, 0.277, 0.631, 0.934),
        tap = e(0.292, 0.41, 0.44, 0.575)
      v['R.lift'] = 13 * a
      v['R.reach'] = 17 * tap
      v['R.grip'] = 9 * (1 - a)
      v['R.spread'] = 61 * a
      p.arms.R = [a, 0.06, 0.134 + 0.019 * tap, 0.209 + 0.132 * tap, -0.08, 1, 0.12, 0, -0.12, 1]
      v.lean = 7 * tap
      v.turn = 12 * tap
      v.shift = -4 * a
      v.nod = 9 * e(0.356, 0.473, 0.502, 0.65)
      p.smile = 0.86 * a
      p.flick = 23 * tap
      p.raise = 11 * tap
      break
    }
    case 'offer': {
      const out = e(0.24, 0.458, 0.648, 0.835)
      for (const s of ['L', 'R']) {
        p.arms[s] = [act, -0.068, -0.17 + 0.086 * out, 0.19 + 0.148 * out, 0.07, 0.25, 1, 0, 1, -0.25]
        v[s + '.cup'] = 41 * act
        v[s + '.grip'] = 14 + 11 * (act - out)
        v[s + '.reach'] = 14 * out
      }
      v.nod = 18 * e(0.033, 0.205, 0.31, 0.481) + 6 * e(0.697, 0.856, 0.888, 0.96)
      v.lean = 11 * out
      v.advance = 3 * out
      p.smile = 0.51 * out
      break
    }
    case 'welcome': {
      for (const s of ['L', 'R']) {
        p.arms[s] = [
          act,
          0.273 - 0.126 * settle,
          0.008 - 0.059 * settle,
          0.205 + 0.142 * settle,
          0.3,
          0.3,
          1,
          -1,
          0.08,
          0.22,
        ]
        v[s + '.spread'] = 31 * act
        v[s + '.lift'] = 7 * act
      }
      v.lean = 11 * settle - 4 * act
      v.tilt = -8 * act
      v.advance = 5 * settle
      p.smile = 0.89 * act
      p.blush = 0.52 * act
      p.raise = 12 * act
      break
    }
    case 'beckon': {
      const curl = (0.5 - 0.5 * cos(w * 3.4)) * e(0.205, 0.259, 0.672, 0.773)
      p.arms.L = [
        act,
        0.024,
        0.036 + 0.06 * curl,
        0.29 - 0.073 * curl,
        0.08,
        0.48 + 0.48 * curl,
        0.71 - 1.14 * curl,
        0.1,
        0.09,
        -1,
      ]
      v['L.grip'] = 10 + 54 * curl
      v.tilt = 9 * act
      v.lean = 7 * act
      v.shift = -4 * act
      p.smile = 0.68 * act
      p.flick = 16 * curl
      break
    }
    case 'fetch': {
      const low = e(0.091, 0.4, 0.509, 0.8),
        grasp = e(0.407, 0.522, 0.809, 0.946),
        reach = e(0.188, 0.363, 0.581, 0.874)
      v.drop += 24 * low
      v.lean = 36 * low
      v.turn = 6 * low
      v.shift = 5 * low
      v.advance = -5 * low
      v.nod = 19 * e(0.031, 0.208, 0.713, 0.91)
      v['L.grip'] = 5 + 49 * grasp
      v['R.swing'] = 7 * low
      v['R.open'] += 21 * low
      p.arms.L = [
        reach,
        0.071,
        -0.136 + 0.12 * low,
        0.223 + 0.147 * low,
        0.04,
        -0.1 + 0.08 * low,
        0.85,
        -1,
        0.2,
        0.15,
      ]
      p.raise = 16 * low
      p.smile = 0.36 * grasp
      break
    }

    case 'laugh': {
      const shake = settle * (0.52 + 0.48 * sin(w * 4.9))
      v.lean = 12 * act + 11 * shake
      v.nod = 10 * shake
      v.tilt = -11 * act
      v.drop += 2 * act + 3 * shake
      v.shift = -4 * act
      both('lift', 8 * shake)
      p.arms.L = [act, -0.103, 0.093, 0.193, -0.45, 0.82, -0.28, -0.06, 0.02, -1]
      v['L.grip'] = 21 * act
      v['R.swing'] = 19 * act
      p.smile = act
      p.close = 0.93 * settle
      p.blush = 0.7 * act
      p.mouth = 0.46 * act + 0.39 * shake
      p.flick = 17 * shake
      break
    }
    case 'startle': {
      const jump = e(0.038, 0.134, 0.21, 0.507),
        recover = e(0.108, 0.225, 0.47, 0.85)
      v.lean = -13 * jump + 5 * recover
      v.advance = -6 * jump
      v.drop += 6 * jump
      v.nod = -9 * jump + 7 * recover
      both('lift', 19 * jump + 4 * recover)
      both('fin', 25 * jump - 12 * recover)
      both('spread', 83 * jump)
      for (const s of ['L', 'R'])
        p.arms[s] = [jump + 0.51 * (1 - jump) * recover, 0.017, 0.02, 0.21, 0.19, 0.97, 0.28, 0, -0.32, 1]
      p.wide = jump
      p.mouth = 0.66 * jump
      p.droop = 0.48 * recover
      p.raise = 28 * jump
      p.flick = -31 * jump
      break
    }
    case 'cheer': {
      const high = e(0.17, 0.334, 0.372, 0.61),
        next = e(0.431, 0.58, 0.612, 0.817)
      for (const [s, h] of [
        ['L', high],
        ['R', next],
      ]) {
        p.arms[s] = [
          e(0.041, 0.197, 0.76, 0.959),
          0.034 + 0.09 * h,
          0.007 + 0.261 * h,
          0.193 - 0.046 * h,
          0,
          1,
          -0.08,
          -1,
          0.16,
          0.17,
        ]
        v[s + '.grip'] = 14 + (clip.refined ? 86 : 81) * e(0.023, 0.153, 0.772, 0.926)
        v[s + '.lift'] = 11 * h
      }
      v.drop += 6 * e(0.013, 0.115, 0.182, 0.31) + 4 * e(0.352, 0.428, 0.474, 0.558)
      v.sway = 7 * (next - high)
      v.nod = 5 * settle
      p.smile = 0.96 * act
      p.mouth = 0.49 * act
      p.blush = 0.52 * act
      p.flick = 28 * (high - next)
      break
    }
    case 'sad': {
      const exhale = e(0.172, 0.408, 0.68, 0.93)
      v.lean = 13 * exhale
      v.nod = 24 * act
      v.tilt = -9 * exhale
      v.turn = -8 * act
      both('lift', 5 * e(0.045, 0.144, 0.19, 0.353) - 11 * exhale)
      both('fin', -18 * act)
      both('tip', -16 * exhale)
      both('swing', -6 * exhale)
      p.down = 0.72 * act
      p.droop = 0.92 * act
      p.smile = 0.1 * (1 - act)
      p.close = 0.69 * e(0.16, 0.328, 0.427, 0.576)
      break
    }
    case 'shy': {
      v.turn = 24 * act
      v.hip = 13 * settle
      v.look = -41 * e(0.044, 0.199, 0.48, 0.814)
      v.tilt = -14 * act
      v.nod = 18 * settle
      v.shift = 5 * act
      v['R.lift'] = 11 * settle
      v['L.swing'] = -14 * act
      p.arms.R = [settle, -0.06, 0.071, 0.164, -0.34, 0.83, -0.33, -0.2, 0.05, -0.97]
      v['R.grip'] = 27 * act
      p.smile = 0.49 * act
      p.blush = 0.94 * act
      p.down = 0.59 * act
      both('fin', -13 * act)
      p.flick = -28 * settle
      break
    }
    case 'flourish': {
      const turn = e(0.119, 0.367, 0.641, 0.907),
        whip = e(0.172, 0.41, 0.459, 0.675)
      v.look = 56 * e(0.042, 0.26, 0.625, 0.824)
      v.turn = 30 * turn
      v.hip = 16 * turn
      v.shift = 4.8 * act
      v.lean = 9 * turn
      v.tilt = 12 * whip
      v['R.swing'] = 23 * turn
      v['L.swing'] = 12 * turn
      p.arms.L = [turn, 0.174, -0.218, 0.157, 0.44, -0.85, 0.24, -0.51, -0.31, -0.73]
      p.flick = 56 * whip - 42 * e(0.43, 0.596, 0.612, 0.876)
      p.raise = 19 * turn
      p.smile = 0.67 * act
      both('fin', 11 * act)
      break
    }
    // Use the existing published joint tracks on top of a full-body response.
    case 'pat':
      p.smile = 0.67 * act
      p.close = 0.9 * settle
      v.lean = 7 * act
      v.tilt = 8 * act
      p.blush = 0.46 * act
      break
    case 'face':
      p.wide = 0.56 * act
      v.shift = -4 * act
      v.tilt = -9 * act
      p.mouth = 0.29 * act
      p.flick = 23 * act
      break
    case 'curl':
      p.wide = 0.56 * act
      v.nod = -18 * act
      p.flick = 17 * e(0.07, 0.147, 0.297, 0.6)
      break
    case 'fin':
      p.close = 0.77 * e(0.084, 0.187, 0.295, 0.48)
      v.turn = 16 * act
      v['L.lift'] = 13 * act
      p.blush = 0.62 * act
      p.flick = 17 * act
      break
    case 'body':
      p.smile = 0.92 * act
      p.close = 0.82 * settle
      v.shift = -6 * act
      v.lean = 16 * act
      v.drop += 4 * act
      v['R.swing'] = 24 * act
      break
    case 'tail':
      v.turn = 26 * act
      v.look = 41 * act
      p.wide = 0.64 * act
      p.raise = 11 * act
      break
  }
  return p
}
