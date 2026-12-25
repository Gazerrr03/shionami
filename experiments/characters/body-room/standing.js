import { Vector3, Quaternion, Matrix4, BufferAttribute, MathUtils } from 'three'
import { emptyPose } from '../../../src/game/body-profile.ts'
import { walkingSkirt } from '../../../src/game/deepseek-skirt.ts'
import { chain } from '../../../src/game/fit.ts'

const v = (...n) => new Vector3(...n),
  Y = v(0, 1, 0),
  Z = v(0, 0, 1)
const deg = Math.PI / 180,
  rot = (axis, d) => new Quaternion().setFromAxisAngle(axis, d * deg)
const world = (o) => o.getWorldQuaternion(new Quaternion())
const setWorld = (o, q) => o.quaternion.copy(world(o.parent).invert().multiply(q))
function basis(axis, inward) {
  const u = axis.clone().normalize(),
    w = u.clone().cross(inward).normalize()
  return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(u, w.clone().cross(u), w))
}

// Authored for V6.1. Elbow and wrist are outward and forward millimetres from
// the pelvis. Height follows the two bone lengths, including the shoulder drop.
// The finger direction and palm normal are independent of the forearm roll.
const studies = {
  A: {
    body: {
      shift: 1.55,
      drop: 0.54,
      hip: -3,
      turn: 4.5,
      sway: -1.1,
      lean: 2.6,
      chest: 2,
      nod: 1.1,
      tilt: 4.4,
      look: -3.5,
      tailYaw: 12,
      tailLift: 2,
      tailRoll: -8,
    },
    bank: 0.5,
    feet: { L: [88, 12, 8], R: [-89, -14, -6] },
    L: {
      shoulder: [-4, 3],
      elbow: [198, -7],
      cuff: 0.4,
      wrist: [240, 46],
      axis: [0.13, -1, 0.188],
      roll: 15,
      curl: [2, 4, 5, 7],
    },
    R: {
      shoulder: [-3, 4],
      elbow: [189, 23],
      cuff: 0.59,
      wrist: [188.25, 110],
      axis: [0.11, -1, 0.268],
      roll: 34,
      curl: [1, 3, 6, 8],
    },
  },
  B: {
    body: {
      shift: 7.6,
      drop: 0.94,
      hip: -7,
      turn: 12,
      sway: 1,
      lean: 2.5,
      chest: 1.8,
      nod: 0.4,
      tilt: 8.3,
      look: -8,
      tailYaw: 20,
      tailLift: 4,
      tailRoll: -12,
    },
    bank: 3.4,
    feet: { L: [86, -5, 7], R: [-105, 50, -14] },
    L: {
      shoulder: [-4, 3],
      elbow: [196, 3],
      cuff: 0.35,
      wrist: [249.9, 50],
      axis: [0.175, -1, 0.18],
      roll: 16,
      curl: [4, 7, 9, 11],
    },
    R: {
      shoulder: [-2, 7],
      elbow: [189, 86],
      cuff: 1,
      wrist: [142, 170.05],
      axis: [-0.245, -1, 0.187],
      roll: 57,
      curl: [0, 1, 1, 3],
    },
  },
  C: {
    body: {
      shift: -1.6,
      drop: 0.68,
      hip: 4,
      turn: -7,
      sway: 0.7,
      lean: 4,
      chest: 2,
      nod: 2.3,
      tilt: -4,
      look: 3,
      tailYaw: -14,
      tailLift: 1,
      tailRoll: 8,
    },
    bank: -1.4,
    feet: { L: [71, 33, 9], R: [-62, -17, -3] },
    L: {
      shoulder: [-3, 11],
      elbow: [189, 110],
      cuff: 0.97,
      wrist: [44, 201.34],
      axis: [-0.86, -0.54, 0.205],
      opposition: -4,
      roll: 121,
      curl: [-1, -2, -1, 1],
      gather: [3, 11, 3, -0.8, -0.4],
    },
    R: {
      gather: [6, 11, 3, -0.7, -0.4],
      shoulder: [-4, 10],
      elbow: [201, 119],
      cuff: 0.9,
      wrist: [70, 164.87],
      axis: [-0.54, -0.84, 0.19],
      roll: 87,
      curl: [-3, -3, -1, 1],
    },
  },
}
const sides = ['L', 'R']
function reference(a) {
  a.sample({ clip: 0, time: 0, pose: emptyPose(), tailMotion: 0 })
  const snap = a.capture()
  const hands = {}
  for (const s of sides) {
    const delta = (from, to) =>
      a
        .position(to + s)
        .sub(a.position(from + s))
        .normalize()
    const axis = delta('Hand', 'Middle01')
    const inward = delta('Index01', 'Pinky01')
      .cross(axis)
      .multiplyScalar(s === 'L' ? 1 : -1)
    hands[s] = basis(axis, inward)
      .invert()
      .multiply(world(a.bones['Hand' + s]))
  }
  return { hands, snap }
}
// The frill is a separate mesh island driven by Twist01. Its tightest folds
// intersect the side of the wrist even in bind. Keep the seam fixed, pulling
// back only the last 32 mm of the ruffle. The original comparison uses zero.
function fitCuffs(a) {
  const body = a.root.getObjectByName('Body'),
    line = a.root.getObjectByName('Body_|_Line')
  const { bind } = a.rig
  for (const mesh of [body, line]) {
    const g = mesh.geometry,
      { position, skinIndex } = g.attributes
    for (const s of sides) {
      const pivot = bind['Hand' + s].position
      const axis = pivot
        .clone()
        .sub(bind['Forearm' + s].position)
        .normalize()
      const morph = new BufferAttribute(new Float32Array(position.count * 3), 3)
      morph.name = 'Ruffle' + s
      for (let i = 0; i < position.count; i++) {
        if (mesh.skeleton.bones[skinIndex.getX(i)].name !== 'Twist01' + s) continue
        const radius = v().fromBufferAttribute(position, i).sub(pivot)
        const depth = radius.dot(axis)
        const amount = MathUtils.smoothstep(depth, -0.023, 0.009)
        if (!amount) continue
        radius.addScaledVector(axis, -depth)
        const open = 1 - 0.76 * MathUtils.smoothstep(radius.length(), 0.031, 0.048)
        const delta = radius
          .setLength(0.0055 * open)
          .addScaledVector(axis, -0.0065)
          .multiplyScalar(amount)
        morph.setXYZ(i, delta.x, delta.y, delta.z)
      }
      g.morphAttributes.position.push(morph)
    }
    mesh.updateMorphTargets()
  }
  line.morphTargetInfluences = body.morphTargetInfluences
  return (s, weight) => {
    body.morphTargetInfluences[body.morphTargetDictionary['Ruffle' + s]] = weight
  }
}
const refs = new WeakMap()
export function takeStand(a, key) {
  const study = studies[key]
  if (!refs.has(a)) refs.set(a, { ...reference(a), cuff: fitCuffs(a) })
  if (key === 'D') {
    a.sample({ clip: a.clips.find((c) => c.key === 'rest').id, time: 2.4, pose: emptyPose() })
    return a.capture()
  }
  const { hands, snap, cuff } = refs.get(a)
  const b = a.bones,
    { bind } = a.rig,
    values = { ...study.body },
    yaw = rot(Y, values.hip)
  a.sample({ clip: -1, time: 0, pose: emptyPose() })
  for (const s of sides) {
    const [lift, reach] = study[s].shoulder
    values[s + '.lift'] = lift
    values[s + '.reach'] = reach
  }
  a.rig.apply({ ...emptyPose(), support: false, follow: false, values })
  b.Hips.quaternion.multiply(rot(Z, study.bank))
  for (const s of sides) {
    const [x, z, turn] = study.feet[s],
      foot = b['Foot' + s]
    const target = v(x * 0.001, bind[foot.name].position.y, z * 0.001)
    chain(b['Thigh' + s], b['Shin' + s], foot, target, v((s === 'L' ? 1 : -1) * 0.15, 0, 1), 1, 105 * deg)
    setWorld(foot, rot(Y, turn).multiply(bind[foot.name].inverseAxes.clone().invert()))
  }
  walkingSkirt(b)(0, 1, false, { HandL: true, HandR: true })
  a.names.forEach((name, i) => {
    if (/^(UpperArm|Forearm|Twist|Hand|Index|Middle|Pinky|Ring|Thumb)/.test(name))
      b[name].quaternion.copy(snap.rotation[i])
  })
  const hip = a.position('Hips')
  for (const s of sides) {
    const sign = s === 'L' ? 1 : -1,
      config = study[s],
      hand = b['Hand' + s],
      elbow = b['Forearm' + s]
    function hang(o, end, [x, z]) {
      const from = a.position(o.name),
        d = a.position(end.name).sub(from)
      const p = from.sub(hip).applyQuaternion(yaw.clone().invert())
      const dx = x * sign * 0.001 - p.x,
        dz = z * 0.001 - p.z
      const height = d.lengthSq() - dx * dx - dz * dz
      if (height <= 0) throw Error('Unreachable ' + key + ' ' + o.name)
      const aim = v(dx, -Math.sqrt(height), dz).applyQuaternion(yaw)
      const change = new Quaternion().setFromUnitVectors(d.normalize(), aim.normalize())
      setWorld(o, change.multiply(world(o)))
    }
    hang(b['UpperArm' + s], elbow, config.elbow)
    hang(elbow, hand, config.wrist)
    cuff(s, config.cuff)
    const [x, y, z] = config.axis
    const inward = v(-sign, 0, 0).applyAxisAngle(Y, -config.roll * sign * deg)
    setWorld(
      hand,
      yaw
        .clone()
        .multiply(basis(v(sign * x, y, z), inward))
        .multiply(hands[s]),
    )
    const foreAxis = bind[hand.name].position.clone().sub(bind[elbow.name].position).normalize()
    const local = foreAxis.clone().applyQuaternion(bind[hand.name].inverseAxes)
    const diff = bind[hand.name].rotation.clone().invert().multiply(hand.quaternion)
    const spin = (2 * Math.atan2(v(diff.x, diff.y, diff.z).dot(local) * Math.sign(diff.w), Math.abs(diff.w))) / deg
    for (const [i, w] of [
      ['01', 0.67],
      ['02', 0.33],
    ]) {
      const id = 'Twist' + i + s
      b[id].quaternion
        .copy(bind[id].rotation)
        .multiply(rot(foreAxis.clone().applyQuaternion(bind[id].inverseAxes), spin * w))
    }
    const across = bind['Pinky01' + s].position
      .clone()
      .sub(bind['Index01' + s].position)
      .normalize()
      .multiplyScalar(sign)
    const down = bind['Middle01' + s].position.clone().sub(bind[hand.name].position).normalize()
    const fan = down.cross(across).normalize().multiplyScalar(sign)
    const thumb = 'Thumb01' + s
    b[thumb].quaternion.multiply(
      rot(across.clone().applyQuaternion(bind[thumb].inverseAxes), config.opposition || 0),
    )
    const close = config.gather || [7, 10.5, 2.2, -0.75, -1.1]
    for (const [i, name] of ['Thumb', 'Index', 'Middle', 'Ring', 'Pinky'].entries()) {
      const id = name + '01' + s
      b[id].quaternion.multiply(rot(fan.clone().applyQuaternion(bind[id].inverseAxes), close[i]))
    }
    for (const [i, digit] of ['Index', 'Middle', 'Ring', 'Pinky'].entries()) {
      for (const [n, w] of [0.62, 1, 0.49].entries()) {
        const id = digit + '0' + (n + 1) + s
        b[id].quaternion.multiply(rot(across.clone().applyQuaternion(bind[id].inverseAxes), config.curl[i] * w))
      }
    }
    const face = a.root.getObjectByName('Face')
    for (const [k, w] of [
      ['Lip.Smile', 0.24],
      ['Brow.Warm', 0.16],
      ['Lid.Soft', 0.19],
    ])
      face.morphTargetInfluences[face.morphTargetDictionary[k + '.' + s]] = w
  }
  const pose = a.capture()
  a.mix(pose, pose, 0)
  return pose
}
