import { Quaternion, Vector3, MathUtils } from 'three'
const { smootherstep } = MathUtils
const deg = Math.PI / 180
const vec = (...a) => new Vector3(...a)
const axis = vec(0, 1, 0)
const at = (b) => b.getWorldPosition(vec())
const world = (b) => b.getWorldQuaternion(new Quaternion())
const rotation = (axis, angle) => new Quaternion().setFromAxisAngle(axis, angle * deg)
const beat = (t, a, b, c, d) => smootherstep(t, a, b) * (1 - smootherstep(t, c, d))
const blink = (t, b) => beat(t, b - 0.082, b, b + 0.036, b + 0.162)

export const dailyKeys = new Set(['rest', 'scan', 'doze'])

// Seconds on the original take. Eyes can leave a fixation before the neck,
// and the pelvis can finish settling after the shoulders have stopped.
function weight(t) {
  return beat(t, 0.78, 2.28, 5.29, 6.92)
}
function glance(t) {
  return beat(t, 0.31, 1.12, 2.41, 3.38) - 1.13 * beat(t, 2.7, 3.83, 5.06, 6.14)
}
function drowse(t) {
  return 0.32 * beat(t, 0.26, 1.56, 1.6, 2.23) + beat(t, 1.71, 3.65, 4.43, 4.82)
}
function catchBreath(t) {
  return beat(t, 4.48, 4.83, 4.85, 5.42)
}
function breath(t, duration) {
  const w = (t / duration) * Math.PI * 2
  return Math.sin(2 * w + 0.35) * 0.71 + 0.29 * Math.sin(w - 0.7)
}
export function daily(clip, t, p) {
  const { v } = p,
    air = breath(t, clip.duration)
  Object.assign(v, {
    shift: -1.64,
    advance: 0.34,
    drop: 1.18 - 0.22 * air,
    hip: 3,
    turn: -4,
    lean: 1.8,
    chest: -1.05 * air,
    sway: 1.12,
    tilt: 1.7,
    nod: 1.1 + 0.72 * air,
    look: 1,
  })
  v['L.lift'] = -3.2 + 1.45 * air
  v['R.lift'] = -5.3 + 1.04 * breath(t - 0.105, clip.duration)
  v['L.reach'] = 6
  v['R.reach'] = 2
  p.smile = 0.139
  if (clip.key === 'rest') {
    const w = weight(t),
      settle = weight(t - 0.23),
      scan = beat(t, 0.31, 1.34, 3.28, 4.6)
    const exhale = beat(t, 1.91, 2.47, 2.56, 3.56)
    v.shift += 6.34 * w
    v.drop += 0.53 * exhale - 0.42 * w + 0.44 * beat(t, 5.33, 5.96, 6.04, 6.79)
    v.hip -= 8.3 * w
    v.sway -= 4.24 * settle
    v.turn += 10.8 * settle
    v.tilt -= 5.72 * scan - 1.95 * exhale
    v.look += 10.2 * scan - 3.5 * settle
    v.nod += 2.6 * exhale - 1.4 * scan
    v['L.lift'] -= 3.1 * settle
    v['R.lift'] += 2.2 * w
    v['L.reach'] += 3.1 * exhale
    p.gaze = 0.58 * beat(t, 0.18, 0.36, 0.46, 1.4) - 0.25 * beat(t, 3.19, 3.35, 3.48, 4.55)
    p.down = 0.25 * exhale
    p.blink = blink(t, 2.23) + blink(t, 5.66)
    p.smile += 0.13 * beat(t, 3.54, 4.45, 4.96, 6.35)
    p.flick = -24 * beat(t, 0.66, 2, 2.5, 3.4) + 16 * beat(t, 3.5, 4.44, 4.65, 5.7)
  } else if (clip.key === 'scan') {
    const neck = glance(t),
      turn = glance(t - 0.225),
      hip = glance(t - 0.41)
    const examine = beat(t, 3.56, 4.42, 4.69, 5.64)
    v.look += 34 * neck + 5.5 * (neck - turn) - 4.8 * examine
    v.turn += 17.1 * turn
    v.hip += 6.4 * hip
    v.shift += 2.9 * hip
    v.lean += 3.84 * examine
    v.nod -= 5.8 * neck - 3 * examine
    v.tilt += 4.8 * examine - 3 * glance(t - 0.124)
    v['L.reach'] -= 4.3 * turn
    v['R.reach'] += 5 * turn
    v['L.lift'] += 2.9 * examine
    p.gaze =
      0.83 * beat(t, 0.15, 0.32, 0.39, 1.18) -
      0.88 * beat(t, 2.34, 2.54, 3.03, 3.98) +
      0.55 * beat(t, 5.02, 5.21, 5.3, 6.06)
    p.wide = 0.22 * beat(t, 0.14, 0.39, 0.65, 1.75)
    p.down = 0.4 * examine
    p.blink = blink(t, 2.36) + blink(t, 5.05)
    v['L.fin'] += 8 * beat(t, 0.2, 0.72, 1.3, 2.05)
    v['R.fin'] += 7 * examine
  } else {
    const sleep = drowse(t),
      dip = beat(t, 3.83, 4.43, 4.45, 4.73),
      jump = catchBreath(t)
    const late = catchBreath(t - 0.112),
      settle = beat(t, 4.92, 5.34, 5.4, 6.26)
    v.look -= 5 * sleep + 7 * settle
    v.nod += 22 * sleep + 12 * dip - 13.1 * jump + 5 * settle
    v.lean += 6.6 * drowse(t - 0.046) - 4 * late + 3 * settle
    v.drop += 2.7 * sleep + 0.94 * dip - 0.88 * late + 0.64 * settle
    v.turn -= 4.2 * sleep - 5.5 * late
    v.tilt += 11.2 * sleep + 4 * dip - 6 * jump
    v.shift += 2.91 * sleep - 1.17 * late
    v.sway += 2.7 * sleep
    for (const s of ['L', 'R']) {
      v[s + '.lift'] += -6 * sleep + (s === 'L' ? 17 * jump : 10 * catchBreath(t - 0.056))
      v[s + '.reach'] += 3 * sleep + (s === 'L' ? 10 : 2) * late
      v[s + '.fin'] += -20 * sleep + 18 * catchBreath(t - 0.055)
    }
    p.blink = Math.max(0.83 * beat(t, 0.47, 1.24, 1.37, 1.95), beat(t, 1.91, 2.92, 4.44, 4.62), blink(t, 5.33))
    p.down = sleep * 0.81
    p.wide = 0.92 * beat(t, 4.49, 4.68, 4.97, 5.35)
    p.mouth = 0.24 * sleep + 0.46 * jump
    p.droop = 0.86 * sleep
    p.smile = 0.139 * (1 - sleep) + 0.23 * beat(t, 5.25, 5.75, 5.93, 6.46)
    p.raise = 12 * late
    p.flick = 24 * beat(t, 4.45, 4.97, 5, 5.91)
  }
  return p
}

// Use the artist's open fingers and forearm roll in Listening as the zero
// pose. Swing each link in the pelvis frame, retaining its original length.
// The elbows trail a transfer of support. Fingertips follow the wrist last.
export function relaxedArms({ bones: b, bind }) {
  const base = Object.values(b)
    .filter((o) => /^(UpperArm|Forearm|Twist|Hand|Thumb|Index|Middle|Ring|Pinky)/.test(o.name))
    .map((o) => [o, o.quaternion.clone()])
  const hands = {}
  for (const s of ['L', 'R']) {
    const flex = bind['Pinky01' + s].position
      .clone()
      .sub(bind['Index01' + s].position)
      .normalize()
      .multiplyScalar(s === 'L' ? 1 : -1)
    hands[s] = { q: world(b['Hand' + s]), flex }
  }
  function swing(bone, end, to) {
    const change = new Quaternion().setFromUnitVectors(at(end).sub(at(bone)).normalize(), to.normalize())
    bone.quaternion.copy(world(bone.parent).invert().multiply(change).multiply(world(bone)))
  }
  return function play(clip, t, p) {
    for (const [o, q] of base) o.quaternion.copy(q)
    const yaw = p.v.hip * deg
    const sample = (time) => {
      const w = clip.key === 'rest' ? weight(time) : 0,
        g = clip.key === 'scan' ? glance(time - 0.225) : 0
      const d = clip.key === 'doze' ? drowse(time) : 0,
        j = clip.key === 'doze' ? catchBreath(time) : 0
      return { w, g, d, j, b: breath(time, clip.duration) }
    }
    for (const s of ['L', 'R']) {
      const left = s === 'L',
        sign = left ? 1 : -1,
        hand = b['Hand' + s],
        elbow = b['Forearm' + s],
        upper = b['UpperArm' + s]
      const origin = at(b.Hips)
      const local = (o) => at(o).sub(origin).applyAxisAngle(axis, -yaw)
      const aim = (o, end, x, z) => {
        const a = local(o)
        const dx = x * sign - a.x,
          dz = z - a.z
        const len = at(end).distanceTo(at(o))
        return vec(dx, -Math.sqrt(Math.max(0.002, len * len - dx * dx - dz * dz)), dz).applyAxisAngle(axis, yaw)
      }
      const offset = left ? 0 : 0.061
      const release = left && clip.key === 'rest' ? beat(t, 1.45, 2.27, 2.38, 3.63) : 0
      const trail =
        clip.key === 'scan' && !left ? beat(t, 3.04, 3.78, 3.89, 4.47) - 0.18 * beat(t, 5.56, 6.01, 6.08, 6.53) : 0
      const e = sample(t - 0.095 - offset),
        f = sample(t - 0.192 - offset),
        h = sample(t - 0.273 - offset)
      const drag = sample(t).g - f.g
      const lift = left && clip.key === 'doze' ? beat(t, 4.585, 5.012, 5.12, 6.293) : 0
      const ex = left
        ? 0.205 + 0.004 * e.w + 0.012 * e.g + 0.005 * e.d + 0.006 * e.j
        : 0.199 - 0.012 * e.w - 0.011 * e.g + 0.009 * e.j
      const ez = left
        ? 0.054 - 0.014 * e.g + 0.024 * e.w + 0.034 * e.d + 0.011 * e.j
        : 0.017 + 0.034 * e.g + 0.014 * e.w + 0.035 * e.d - 0.016 * e.j
      swing(upper, elbow, aim(upper, elbow, ex, ez))
      const x = left
        ? 0.202 - 0.038 * f.w - 0.014 * release + 0.013 * f.g - 0.006 * f.d
        : 0.246 + 0.015 * trail - 0.004 * f.w - 0.012 * f.g + 0.033 * f.j
      const z = left
        ? 0.185 + 0.026 * f.w + 0.018 * release - 0.005 * f.b - 0.014 * f.g + 0.04 * f.d - 0.004 * drag
        : 0.114 + 0.029 * trail + 0.03 * f.w + 0.028 * f.g + 0.045 * f.d + 0.021 * f.j - 0.004 * f.b
      const fore = aim(elbow, hand, x, z)
      if (lift) {
        const to = vec(-0.109, 0.119, 0.162).applyAxisAngle(axis, yaw)
        fore.applyQuaternion(
          new Quaternion().slerp(
            new Quaternion().setFromUnitVectors(fore.clone().normalize(), to.normalize()),
            lift,
          ),
        )
      }
      swing(elbow, hand, fore)
      const catchHand = left && clip.key === 'doze' ? beat(t, 4.66, 5.052, 5.181, 6.265) : 0
      const roll = left
        ? -29 - 11 * release - 18 * h.w + 15 * h.g - 41 * catchHand
        : 8 - 13 * trail + 7 * h.w + 11 * h.g
      const flex = left
        ? -7 + 5 * release + 3 * h.b + 5 * h.g - 4 * h.d - 111 * catchHand
        : -1 + 3 * h.g - 5 * h.w - 10 * h.d - 16 * h.j
      const side = left ? -2 - 6 * h.w + 5 * drag - 2 * catchHand : 3 + 1 * h.w - 5 * drag + 8 * h.j
      const q = rotation(axis, roll + p.v.hip)
        .multiply(rotation(vec(0, 0, 1), side))
        .multiply(rotation(vec(1, 0, 0), flex))
        .multiply(hands[s].q)
      const palm = bind['Middle01' + s].position
        .clone()
        .sub(bind['Hand' + s].position)
        .normalize()
        .applyQuaternion(bind['Hand' + s].inverseAxes)
        .applyQuaternion(q)
      const direction = at(hand).sub(at(elbow)).normalize()
      const bend = palm.angleTo(direction),
        allow = (left ? 24 + 8 * catchHand : 21) * deg
      // Taper into the wrist limit so the tips do not hitch when the
      // forearm decelerates. The slope falls continuously from one to zero.
      const margin = 6 * deg
      const excess = bend - allow
      if (excess > -margin) {
        const correction = excess >= margin ? excess : (excess + margin) ** 2 / (4 * margin)
        q.premultiply(
          new Quaternion().slerp(new Quaternion().setFromUnitVectors(palm, direction), correction / bend),
        )
      }
      hand.quaternion.copy(world(elbow).invert().multiply(q))
      // Roll through the sleeve, rather than twisting the cuff at a single joint.
      const foreAxis = bind[hand.name].position.clone().sub(bind[elbow.name].position).normalize()
      const localAxis = foreAxis.clone().applyQuaternion(bind[hand.name].inverseAxes)
      const diff = bind[hand.name].rotation.clone().invert().multiply(hand.quaternion)
      const spin =
        (2 * Math.atan2(vec(diff.x, diff.y, diff.z).dot(localAxis) * Math.sign(diff.w), Math.abs(diff.w))) / deg
      for (const [index, weight] of [
        ['01', 0.67],
        ['02', 0.33],
      ]) {
        const id = 'Twist' + index + s
        b[id].quaternion
          .copy(bind[id].rotation)
          .multiply(rotation(foreAxis.clone().applyQuaternion(bind[id].inverseAxes), spin * weight))
      }
      const thumb = 'Thumb01' + s
      const gather = clip.key === 'doze' ? beat(t, 4.93, 5.26, 5.39, 6.13) : 0
      b[thumb].quaternion.multiply(
        rotation(
          hands[s].flex.clone().applyQuaternion(bind[thumb].inverseAxes),
          3 * h.w + 3 * h.g + (left ? 10 : 3) * gather - 4 * h.d + 4 * release,
        ),
      )
      for (const [i, name] of ['Index', 'Middle', 'Ring', 'Pinky'].entries()) {
        const a = sample(t - 0.362 - offset + 0.027 * i)
        const squeeze = left && clip.key === 'doze' ? beat(t + i * 0.021, 4.8, 5.29, 5.43, 6.405) : 0
        const loosen = left && clip.key === 'rest' ? beat(t + 0.057 * i, 1.83, 2.35, 2.44, 3.44) : 0
        const curl =
          -[5, 8, 12, 10][i] * loosen +
          [1.3, 4, 6, 7.4][i] +
          (left ? 4 : -1) * a.w +
          1.85 * a.b +
          (left ? 3 : -3) * a.g -
          4 * a.d +
          8 * a.j +
          17 * squeeze
        for (const [j, factor] of [0.62, 1, 0.49].entries()) {
          const id = name + '0' + (j + 1) + s
          b[id].quaternion.multiply(
            rotation(hands[s].flex.clone().applyQuaternion(bind[id].inverseAxes), curl * factor),
          )
        }
      }
    }
  }
}
