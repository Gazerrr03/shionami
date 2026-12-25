import { Euler, MathUtils, Matrix4, Quaternion, Vector3 } from 'three'
import { chain } from '../../../src/game/fit.ts'
import { compileMotionGesture } from '../../../shared/motions.js'
import libraryFile from '../../../public/motions.json' with { type: 'json' }
import { score, bell, tau, wrap } from './motions.js'
const { sin, cos, PI, atan2 } = Math
const rad = PI / 180
const { clamp, lerp } = MathUtils
const v = (...xs) => new Vector3(...xs)
const unit = (o) => o.getWorldQuaternion(new Quaternion())
const at = (o) => o.getWorldPosition(v())
const y = v(0, 1, 0),
  x = v(1, 0, 0)
const faceMax = (a) => clamp(a, 0, 1)
const gestures = new Map(
  libraryFile.motions
    .filter((m) => m.status === 'published' && m.kind === 'procedural')
    .map((m) => [m.id, compileMotionGesture(m)]),
)
function axes(forward, normal) {
  const a = forward.normalize(),
    b = a.clone().cross(normal).normalize()
  return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(a, b, a.clone().cross(b)))
}

// Each recorded pose is evaluated from the bind axes. The arm has two
// endpoints, a preferred elbow plane and an independently oriented palm.
export function makeMotionPlayer(rig, face, marks) {
  const { bones: b, bind } = rig
  const rest = (id) => bind[id].position.clone()
  const neutral = (id) => bind[id].inverseAxes.clone().invert()
  // Roll the shoe around the actual front sole instead of its toe joint.
  const ball = {}
  for (const s of ['L', 'R']) {
    const m = marks.find((m) => m.id === 'BallOut' + s)
    ball[s] = v().fromBufferAttribute(m.mesh.geometry.attributes.position, m.index)
  }
  const shoe = marks.find((m) => m.id === 'BallOutL').mesh
  const vertices = shoe.geometry.attributes.position,
    sole = []
  for (let i = 0; i < vertices.count; i++) {
    if (vertices.getY(i) < 0.035) sole.push(i)
  }
  const hands = {}
  for (const s of ['L', 'R']) {
    const along = rest('Middle01' + s)
      .sub(rest('Hand' + s))
      .normalize()
    const normal = rest('Pinky01' + s)
      .sub(rest('Index01' + s))
      .cross(along)
      .multiplyScalar(s === 'L' ? 1 : -1)
    hands[s] = axes(along, normal)
      .invert()
      .multiply(neutral('Hand' + s))
  }
  function arm(s, goal, key) {
    if (!goal || goal[0] < 1e-6) return
    const [weight, h, k, l, fx, fy, fz, nx, ny, nz] = goal
    const sign = s === 'L' ? 1 : -1
    const chest = unit(b.Chest).multiply(bind.Chest.inverseAxes)
    const upper = b['UpperArm' + s],
      elbow = b['Forearm' + s],
      hand = b['Hand' + s]
    const before = [upper, elbow, hand].map((o) => o.quaternion.clone())
    const end = at(upper).add(v(sign * h, k, l).applyQuaternion(chest))
    const pole = v(sign * 0.75, -0.96, -0.58).applyQuaternion(chest)
    chain(upper, elbow, hand, end, pole, 1, 131 * rad)
    const target = axes(v(sign * fx, fy, fz), v(sign * nx, ny, nz))
    const home = bind[hand.name]
    const q = unit(elbow).invert().multiply(chest).multiply(target).multiply(hands[s])
    // Split palm roll from wrist flexion. Limit bend independently and
    // distribute the rotation over the two skinned forearm sections.
    const axis = rest(hand.name).sub(rest(elbow.name)).normalize()
    const local = axis.clone().applyQuaternion(home.inverseAxes)
    const delta = home.rotation.clone().invert().multiply(q).normalize()
    const dot = local.x * delta.x + local.y * delta.y + local.z * delta.z
    const angle = 2 * atan2(delta.w < 0 ? -dot : dot, Math.abs(delta.w))
    const swing = delta.clone().multiply(new Quaternion().setFromAxisAngle(local, -angle))
    const bend = swing.angleTo(new Quaternion())
    // A palm facing up can cross the -pi / pi seam during a gesture.
    // Keep the forearm on the supination side throughout the whole arc.
    const up = ['explain', 'invite', 'offer', 'beckon'].includes(key)
    const continuous = up && sign * angle > 1.65 ? angle - tau * sign : angle
    const roll = clamp(continuous, -2.45, 2.45)
    hand.quaternion
      .copy(home.rotation)
      .multiply(new Quaternion().slerp(swing, Math.min(1, 1.04 / Math.max(0.001, bend))))
      .multiply(new Quaternion().setFromAxisAngle(local, roll))
    for (const [id, f] of [
      ['Twist02', 1 / 3],
      ['Twist01', 2 / 3],
    ]) {
      const name = id + s
      const target = bind[name].rotation
        .clone()
        .multiply(
          new Quaternion().setFromAxisAngle(axis.clone().applyQuaternion(bind[name].inverseAxes), roll * f),
        )
      b[name].quaternion.slerp(target, weight)
    }
    for (const [i, o] of [upper, elbow, hand].entries()) o.quaternion.copy(before[i].slerp(o.quaternion, weight))
  }
  function foot(s, p) {
    const f = p.feet[s],
      id = 'Foot' + s
    const thigh = b['Thigh' + s],
      knee = b['Shin' + s],
      shoe = b[id]
    const tip = ball[s]
    const pitch = rad * f.pitch + p.heels / 0.136
    const tilt = new Quaternion().setFromAxisAngle(x, pitch)
    const goal = rest(id)
    if (p.heels) goal.sub(tip).applyQuaternion(tilt).add(tip)
    goal.add(v(f.x, f.y + p.air, f.z))
    const orientation = new Quaternion().setFromAxisAngle(y, f.yaw).multiply(tilt).multiply(neutral(id))
    const hint = v(s === 'L' ? 0.085 : -0.085, 0, 1).applyAxisAngle(y, (f.yaw + p.heading) * 0.5)
    chain(thigh, knee, shoe, goal, hint, 1, 105 * rad)
    shoe.quaternion.copy(unit(knee).invert().multiply(orientation))
    if (p.heels) b['Toe' + s].quaternion.copy(orientation.invert().multiply(neutral('Toe' + s)))
  }
  function expression(p, u, duration) {
    const morph = (name, val) => {
      face.morphTargetInfluences[face.morphTargetDictionary[name]] = faceMax(val)
    }
    const blink = (when) => bell(u * duration, when - 0.075, when, when + 0.03, when + 0.143)
    const blinkAt = duration * 0.746
    const blinkValue = p.blink ?? Math.max(p.close, blink(blinkAt), duration > 5 ? blink(0.94) : 0)
    for (const s of ['L', 'R']) {
      morph('Blink.' + s, blinkValue)
      morph('Lip.Smile.' + s, p.smile * 0.89)
      morph('Lid.Soft.' + s, 0.16 * p.droop)
      morph('Cheek.Raise.' + s, p.smile * 0.44)
      morph('Lid.Wide.' + s, p.wide * (1 - blinkValue))
      morph('Brow.Lift.' + s, p.wide * 0.9)
      morph('Brow.Worry.' + s, p.droop * 0.81)
      morph('Brow.Warm.' + s, p.smile * 0.49)
    }
    if (p.gaze) face.morphTargetInfluences[face.morphTargetDictionary.LookSide] = p.gaze
    morph('LookDown', p.down)
    morph('Blush', p.blush)
    morph('Lip.Open', 0.68 * p.mouth)
    morph('Jaw.Open', 0.55 * p.mouth)
  }
  function primary(clip, u) {
    const p = score(clip, u)
    const { shift, advance, drop, ...edits } = p.v
    rig.apply({ values: edits, targets: {}, replace: false, support: false, follow: false })
    const rise = p.heels
      ? rest('FootL')
          .sub(ball.L)
          .applyAxisAngle(x, p.heels / 0.136)
          .add(ball.L).y - rest('FootL').y
      : 0
    b.Hips.position.add(v(0.01 * shift, 0.01 * -drop + p.air + rise, 0.01 * advance))
    b.Hips.quaternion.premultiply(new Quaternion().setFromAxisAngle(y, p.heading))
    if (clip.group === 6) {
      const track = gestures.get(clip.key)
      if (!track) throw Error('Missing gesture ' + clip.key)
      const t = clamp((u - 0.065) / 0.84, 0, 1)
      track.apply(t, {
        pokeSide: 1,
        rot(name, rx, ry, rz) {
          const bone = b[name.replaceAll('.', '')]
          if (!bone) throw Error('Missing joint ' + name)
          bone.quaternion.multiply(new Quaternion().setFromEuler(new Euler(rx, ry, rz)))
        },
      })
    }
    for (const side of ['L', 'R']) {
      foot(side, p)
      arm(side, p.arms[side], clip.key)
    }
    if (p.heels > 0) {
      // The forefoot rolls onto a different contact patch as its sole bends.
      // Correct the complete body by the lowest point of the deformed sole.
      b.Hips.updateWorldMatrix(true, true)
      let clearance = Infinity
      const vertex = v()
      for (const i of sole) clearance = Math.min(clearance, shoe.getVertexPosition(i, vertex).y)
      if (Number.isFinite(clearance)) b.Hips.position.y -= clearance
    }
    // Under gravity the heavy ends of the hair stay below the head.
    const inclination = clamp(p.v.lean + p.v.nod, 0, 62) * rad
    b.Hair.quaternion.premultiply(new Quaternion().setFromAxisAngle(x, -inclination * 0.38))
    const local = x.clone().applyQuaternion(bind.Hair.inverseAxes)
    b.HairTip.quaternion.premultiply(new Quaternion().setFromAxisAngle(local, -inclination * 0.36))
    for (let i = 1; i <= 5; i++)
      b['Wake' + i].quaternion.premultiply(new Quaternion().setFromAxisAngle(local, -inclination * 0.26))
    expression(p, u, clip.duration)
    return p
  }
  return { primary }
}

// The motion sampler also drives the tail when the editor is paused or
// seeking backwards. Pre-integrate damped joints in clip time, never wall
// time. Two warm-up passes make looping periodic without a random seed.
export function followCurve(clip, readNative) {
  const { duration, activity, beats, key } = clip
  const n = Math.ceil(duration * 96),
    dt = duration / n
  const drive = Array.from({ length: n }, (_, i) => {
    const u = i / n
    if (readNative) return readNative(u * duration)
    const { v, heading, flick, raise, air, droop, heels } = score(clip, u)
    return {
      x: v.shift * 0.01,
      y: air + heels - v.drop * 0.01,
      yaw: heading + rad * (v.hip + v.turn * 0.42),
      flick,
      raise,
      droop,
      nod: v.nod,
    }
  })
  const cap = (a, r) => clamp(a, -r, r)
  const targets = drive.map((p, i) => {
    const u = i / n,
      w = u * tau
    const prev = drive[(i + n - 1) % n],
      next = drive[(i + 1) % n]
    const speed = (k, r) => cap((next[k] - prev[k]) / (dt * 2), r)
    const vx = speed('x', 0.8),
      vy = speed('y', 1.54),
      spin = speed('yaw', 2.8)
    const pulse = 0.48 + 0.52 * (0.5 - 0.5 * cos(w + (key === 'rest' ? 1.6 : 0.21)))
    const strength = (1 - p.droop * 0.94) * pulse * activity
    const swish = sin(beats * w) + 0.23 * sin(w * (beats + 1) + 0.8) + 0.12 * sin(w * (2 * beats + 1) - 0.25)
    // Drift while listening is intermittent. Turning and weight shifts
    // pull the tail counter to the hip. Motion propagates out to the flukes.
    const listen =
      key === 'listen' ? 23 * bell(u, 0.19, 0.25, 0.28, 0.34) - 24 * bell(u, 0.662, 0.72, 0.741, 0.804) : 0
    const side = cap(
      (readNative ? 20 : key === 'flourish' ? 9 : 34) * strength * swish + listen + p.flick - 16 * vx - 6.1 * spin,
      54,
    )
    const rise = cap(
      (readNative ? 2.4 : 12) + strength * (6 + 5 * sin(w * beats * 2 - 0.4)) + p.raise - 8 * vy,
      37,
    )
    return [
      side,
      rise,
      0.41 * side - 3 * spin,
      4 * sin(w * beats * 2) * strength - 8 * vy,
      cap(-0.23 * speed('nod', 95) - 7.5 * vy, 13),
      cap(-4.5 * spin - 12 * vx, 14),
    ]
  })
  const count = 18
  const pose = new Float64Array(count),
    velocity = pose.slice()
  const samples = []
  for (let k = 0; k < n * 3; k++) {
    const target = targets[k % n]
    for (let j = 0; j < count; j++) {
      const segment = Math.floor(j / 3),
        angle = j % 3
      // Slots 0..11 track the four joints, 12..14 the tail fin, and
      // 15..17 the landing impulse, hair pitch and roll.
      const desired = j >= 15 ? target[j - 12] : segment === 0 ? target[angle] : pose[j - 3]
      const freq = tau * (j >= 16 ? 3.64 : 3.48 - 0.29 * segment),
        drag = 2 * freq * (segment === 4 ? 0.57 : 0.77)
      velocity[j] += dt * (freq * freq * (desired - pose[j]) - drag * velocity[j])
      pose[j] += dt * velocity[j]
    }
    if (k >= 2 * n) samples.push(Float32Array.from(pose))
  }
  return (t) => {
    const i = wrap(t / duration) * n,
      k = Math.floor(i)
    return samples[k].map((a, j) => lerp(a, samples[(k + 1) % n][j], i - k))
  }
}

export function followBody(rig, flow, amount, native) {
  const { bones: b, bind } = rig
  function turn(id, rx, ry, rz) {
    const local = bind[id].inverseAxes
    const d = new Quaternion().setFromEuler(new Euler(rx * rad, ry * rad, rz * rad, 'YXZ'))
    b[id].quaternion.multiply(local.clone().multiply(d).multiply(local.clone().invert()))
  }
  if (amount > 0) {
    for (let i = 0; i < 4; i++) {
      const gain = [0.42, 0.28, 0.21, 0.14][i] * amount,
        side = gain * flow[3 * i]
      turn('Tail' + (i + 1), gain * flow[3 * i + 1], -side * 0.74, side * 0.62 + gain * flow[3 * i + 2] * 0.31)
    }
    for (const s of ['L', 'R']) {
      const sign = s === 'L' ? 1 : -1
      turn(
        'Fluke' + s,
        amount * (flow[15] - 0.14 * flow[12]),
        amount * 0.14 * flow[12],
        amount * (0.53 * sign * flow[15] + 0.23 * flow[14]),
      )
    }
  }
  if (!native) {
    // Hair and the small fins lag sharp stops, independent of the tail control.
    turn('Hair', Math.max(0, flow[16] * 0.26), 0, flow[17] * 0.3)
    turn('Curl', -0.78 * flow[16], 0, -0.92 * flow[17])
    for (let i = 1; i <= 5; i++) turn('Wake' + i, flow[16] * 0.43, 0, flow[17] * 0.46)
    for (const s of ['L', 'R']) turn('FinTip' + s, flow[16] * 0.43, 0, (s === 'L' ? 1 : -1) * flow[16] * 0.54)
  }
}
