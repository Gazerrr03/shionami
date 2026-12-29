import { MathUtils, Object3D, Quaternion, Vector3, type SkinnedMesh } from 'three'
import { chain } from './fit.ts'
import {
  digits,
  effectors,
  isPoint,
  ranges,
  sides,
  type BodyPose,
  type Side,
  type Effector,
} from './body-profile.ts'

// Exact full-length fist curls for whale-01's ORIGINAL finger lengths (zero
// shortening; Pinky's broken +21.4° dorsal bow straightened in rest pose).
const closedFingers = [
  [76, 104, 72],
  [76, 102, 68],
  [76, 100, 68],
  [74, 98, 66],
]
const fistAdduct = [0, 9, 2, -4.5, -7]
const fistCup = [0, 0, 1, 3, 6]
const fingerMax = [104, 108, 82]
const { clamp, degToRad, radToDeg } = MathUtils
const vec = (x = 0, y = 0, z = 0) => new Vector3(x, y, z)
const X = vec(1),
  Y = vec(0, 1),
  Z = vec(0, 0, 1)
const world = (o: Object3D) => o.getWorldPosition(vec())
const orient = (o: Object3D) => o.getWorldQuaternion(new Quaternion())
type Bones = Record<string, Object3D>
type Reach = { requested: Vector3; actual: Vector3; error: number }
type Joint = { rotation: Quaternion; inverseAxes: Quaternion; position: Vector3 }

// Construct before sampling any animation. Every call to apply starts with a
// freshly sampled frame. The real, skinned joints are the sole metric reference.
export class BodyRig {
  readonly bones: Bones
  readonly bind: Record<string, Joint> = {}
  readonly limited = new Set<string>()
  readonly result = new Map<Effector, Reach>()
  private touched = new Set<string>()
  private pose!: BodyPose
  constructor(bones: Bones) {
    this.bones = bones
    for (const [id, b] of Object.entries(bones)) {
      this.bind[id] = { rotation: b.quaternion.clone(), inverseAxes: orient(b).invert(), position: world(b) }
    }
  }

  lengths(side: Side) {
    const length = (a: string, b: string) => this.bind[a + side].position.distanceTo(this.bind[b + side].position)
    return {
      upper: length('UpperArm', 'Forearm'),
      lower: length('Forearm', 'Hand'),
      thigh: length('Thigh', 'Shin'),
      shin: length('Shin', 'Foot'),
    }
  }

  // The older chest-space authoring frame uses screen side names. Preserve
  // authored direction vectors while measuring shoulder origins and lengths.
  calibrate(controls: Object3D) {
    for (const s of sides) {
      const helper = (k: string) => controls.getObjectByName(k + (s === 'L' ? 'R' : 'L'))!
      const l = this.lengths(s)
      helper('Upper').position.subVectors(this.bind['UpperArm' + s].position, this.bind.Chest.position)
      helper('Lower').position.setLength(l.upper)
      helper('Hand').position.setLength(l.lower)
      helper('Thigh').position.subVectors(this.bind['Thigh' + s].position, this.bind.Hips.position)
      helper('Calf').position.setLength(l.thigh)
      helper('Shoe').position.setLength(l.shin)
    }
  }

  private angle(key: string) {
    const r = ranges.get(key),
      n = this.pose.values[key]
    if (!r || !Number.isFinite(n)) return 0
    return this.limit(key, n, r.min, r.max)
  }
  private limit(id: string, n: number, lo: number, hi: number) {
    const val = clamp(n, lo, hi)
    if (val !== n) this.limited.add(id)
    return val
  }

  // Project only the twist around this channel. Preserve orthogonal swing
  // already present on the clip. No rest-pose reset of unrelated joints.
  private rotate(key: string, axis: Vector3, degrees: number, min = -180, max = 180) {
    const bone = this.bones[key],
      rest = this.bind[key]
    if (!degrees || !bone) return
    if (this.pose.replace && !this.touched.has(key)) bone.quaternion.copy(rest.rotation)
    this.touched.add(key)
    const local = axis.clone().applyQuaternion(rest.inverseAxes).normalize()
    const rel = rest.rotation.clone().invert().multiply(bone.quaternion).normalize()
    const projection = local.x * rel.x + local.y * rel.y + local.z * rel.z
    const prior = radToDeg(2 * Math.atan2(rel.w < 0 ? -projection : projection, Math.abs(rel.w)))
    // Never snap an authored frame outside the manual envelope back to a limit.
    const next = this.limit(key, prior + degrees, Math.min(prior, min), Math.max(prior, max))
    bone.quaternion.multiply(new Quaternion().setFromAxisAngle(local, degToRad(next - prior))).normalize()
  }
  private direction(a: string, b: string) {
    return this.bind[b].position.clone().sub(this.bind[a].position).normalize()
  }
  private torso() {
    const v = (key: string) => this.angle(key)
    const hip = this.bones.Hips
    hip.position.x += v('shift') * 0.01
    hip.position.z += v('advance') * 0.01
    hip.position.y -= v('drop') * 0.01
    this.rotate('Hips', Y, v('hip'), -40, 40)
    for (const [name, w] of [
      ['Spine', 0.42],
      ['Chest', 0.58],
    ] as const) {
      this.rotate(name, X, w * v('lean') - (name === 'Chest' ? v('chest') : 0), -26, 34)
      this.rotate(name, Y, w * v('turn'), -35, 35)
      this.rotate(name, Z, -w * v('sway'), -24, 24)
    }
    for (const [name, w] of [
      ['Neck', 0.4],
      ['Head', 0.6],
    ] as const) {
      this.rotate(name, X, w * v('nod'), -28, 32)
      this.rotate(name, Y, w * v('look'), -46, 46)
      this.rotate(name, Z, -w * v('tilt'), -24, 24)
    }
    for (let n = 1; n <= 4; n++) {
      const name = 'Tail' + n
      this.rotate(name, Y, -v('tailYaw') / 4, -20, 20)
      this.rotate(name, X, v('tailLift') / 4 + v('segment' + n), -15, 23)
      this.rotate(name, Z, v('tailRoll') / 4, -18, 18)
    }
  }

  private limbs(s: Side) {
    const sign = s === 'L' ? 1 : -1,
      v = (id: string) => this.angle(s + '.' + id)
    const bone = (part: string, axis: Vector3, d: number, min?: number, max?: number) =>
      this.rotate(part + s, axis, d, min, max)
    bone('Shoulder', Z, sign * v('lift'), -24, 24)
    bone('Shoulder', Y, -sign * v('reach'), -28, 28)
    bone('UpperArm', Z, sign * v('open'), -112, 112)
    bone('UpperArm', X, -v('swing'), -115, 48)
    bone('UpperArm', this.direction('UpperArm' + s, 'Forearm' + s), sign * v('spin'), -60, 60)
    const flex = this.direction('Forearm' + s, 'Hand' + s)
      .cross(Z)
      .normalize()
    bone('Forearm', flex, v('bend'), -3, 125)

    const along = this.direction('Forearm' + s, 'Hand' + s)
    const across = this.direction('Index01' + s, 'Pinky01' + s)
    const palmAxis = across.clone().multiplyScalar(sign)
    const down = this.direction('Hand' + s, 'Middle01' + s)
    const fan = down.clone().cross(across).normalize()
    const roll = v('roll') * sign
    if (roll) {
      for (const i of ['01', '02']) {
        const delta = this.bind['Twist' + i + s].position.clone().sub(this.bind['Forearm' + s].position)
        const ratio = clamp(delta.dot(along) / this.lengths(s).lower, 0, 1)
        bone('Twist' + i, along, roll * ratio, -90 * ratio, 90 * ratio)
      }
      bone('Hand', along, roll, -90, 90)
    }
    bone('Hand', palmAxis, v('wrist'), -52, 55)
    bone('Hand', fan, v('deviate'), -24, 24)
    const grip = v('grip') / 100,
      spread = v('spread') / 100
    for (const [i, d] of digits.entries()) {
      const total = Math.min(1, grip + v(d + 'Curl') / 100)
      // Fade out existing finger curls as the user closes the hand. A full
      // grip should converge to the same pose even over a running clip.
      if (total && !this.pose.replace) {
        for (const suffix of i ? ['Palm', '01', '02', '03'] : ['01', '02', '03']) {
          const key = d + suffix + s
          this.bones[key].quaternion.slerp(this.bind[key].rotation, Math.min(1, total * 1.6))
        }
      }
      // A closed hand has less room for lateral spread and cupping. In
      // particular, the little finger otherwise goes through the ring finger.
      const closing = MathUtils.smoothstep(total, 0.65, 1)
      const adduct =
        closing * fistAdduct[i] +
        (1 - 0.85 * closing) * spread * [-10, -10, -2, 5, 12][i] +
        v(d + 'Fan') * (i < 3 ? -1 : 1)
      if (i) {
        const cup =
          (1 - 0.58 * closing) * (v('cup') / 100) * [0, 2, 4, 8, 12][i] +
          closing * fistCup[i] +
          v(d + 'Palm')
        bone(d + 'Palm', palmAxis, cup, -6, 16)
        bone(d + '01', fan, adduct, -22, 22)
        // Ease from a relaxed prop grip into a snug, parallel fist wall.
        const amounts = [47, 58, 33].map((n, j) => n + closing * (closedFingers[i - 1][j] - n))
        for (let n = 1; n <= 3; n++) {
          const label = d + '0' + n
          const max = fingerMax[n - 1]
          const dgr = this.limit(label + s, v(label) + total * amounts[n - 1], n === 1 ? -12 : -6, max)
          bone(label, palmAxis, dgr, -15, max)
        }
      } else {
        // Pronate and lift the thumb into opposition, then bend it cleanly
        // across the front of the parallel curled index/middle phalanges.
        const opposed = v('oppose') / 100
        const acrossThumb = MathUtils.smoothstep(total, 0.55, 1)
        const t1p = this.limit('Thumb01' + s, v('Thumb01') + 12 * total + 12 * acrossThumb + opposed * 22, -18, 56)
        bone('Thumb01', palmAxis, t1p, -18, 56)
        bone('Thumb01', down.clone().multiplyScalar(sign), 24 * total, -24, 52)
        bone('Thumb01', fan, adduct + 20 * acrossThumb, -22, 32)
        const t2f = this.limit('Thumb02' + s, v('Thumb02') + 44 * acrossThumb, -15, 52)
        const t3f = this.limit('Thumb03' + s, v('Thumb03') + 22 * acrossThumb, -15, 48)
        bone('Thumb02', fan, t2f, -15, 52)
        bone('Thumb02', palmAxis, 22 * acrossThumb, -24, 48)
        bone('Thumb03', fan, t3f, -15, 48)
        bone('Thumb03', palmAxis, 14 * acrossThumb, -20, 45)
      }
    }

    bone('Thigh', X, -v('stride'), -100, 28)
    bone('Thigh', Z, sign * v('apart'), -50, 50)
    bone('Thigh', Y, sign * v('thigh'), -32, 32)
    bone('Shin', X, v('knee'), 0, 98)
    bone('Foot', X, v('ankle'), -32, 45)
    bone('Foot', Z, sign * v('bank'), -20, 20)
    bone('Toe', X, -v('toe'), -27, 8)
    bone('Fin', Z, sign * v('fin'), -27, 27)
    bone('Fin', Y, sign * v('sweep'), -28, 28)
    bone('FinTip', Z, sign * v('tip'), -30, 30)
    bone('Fluke', Z.clone().multiplyScalar(sign), v('fluke'), -25, 18)
    bone('Fluke', X, v('fan'), -12, 12)
  }

  private reach(id: Effector, goal: Vector3) {
    const b = this.bones
    if (id === 'Tail4') {
      // CCD to the last centre of the tail. Each joint has a total turn
      // budget across iterations. The two flukes retain their own poses.
      const used = [0, 0, 0, 0]
      for (let pass = 0; pass < 7; pass++) {
        for (let i = 3; i >= 1; i--) {
          const joint = b['Tail' + i],
            p = world(joint)
          const a = world(b.Tail4).sub(p),
            z = goal.clone().sub(p)
          if (z.lengthSq() < 1e-10) continue
          const rot = new Quaternion().setFromUnitVectors(a.normalize(), z.normalize())
          const angle = rot.angleTo(new Quaternion())
          const amount = Math.min(degToRad(19) - used[i], angle * 0.76)
          if (amount < 1e-6) continue
          used[i] += amount
          const parent = orient(joint.parent!)
          joint.quaternion.premultiply(
            parent
              .clone()
              .invert()
              .multiply(new Quaternion().slerp(rot, amount / angle))
              .multiply(parent),
          )
        }
      }
      return
    }
    const arm = id.startsWith('Hand'),
      s = id.endsWith('L') ? 'L' : 'R',
      sign = s === 'L' ? 1 : -1
    const start = b[(arm ? 'UpperArm' : 'Thigh') + s],
      mid = b[(arm ? 'Forearm' : 'Shin') + s],
      end = b[id]
    const bodyQ = orient(arm ? b.Chest : b.Hips)
    const keep = orient(end)
    // Preserve the existing elbow/knee plane when a user pins a point in
    // place. Ease toward the anatomical hint as the goal moves away.
    const moved = world(end).distanceTo(goal)
    if (moved < 1e-7) return
    const influence = MathUtils.smoothstep(moved, 0, arm ? 0.135 : 0.24)
    if (arm && this.pose.follow) {
      const a = world(start),
        offset = goal.clone().sub(a),
        l = this.lengths(s)
      const amount = influence * MathUtils.smoothstep(offset.length() / (l.upper + l.lower), 0.74, 1.16)
      const local = offset.normalize().applyQuaternion(bodyQ.clone().invert())
      this.rotate('Shoulder' + s, Y, -sign * clamp(local.z * 22, -12, 22) * amount, -28, 28)
      this.rotate('Shoulder' + s, Z, sign * clamp(local.y * 21, -7, 21) * amount, -24, 24)
    }
    const hint = (arm ? vec(sign * 0.57, -0.82, -0.52) : vec(0, 0, 1)).applyQuaternion(bodyQ)
    const direction = goal.clone().sub(world(start)).normalize()
    const current = world(mid).sub(world(start))
    current.addScaledVector(direction, -current.dot(direction))
    hint.addScaledVector(direction, -hint.dot(direction))
    if (current.lengthSq() > 1e-10 && hint.lengthSq() > 1e-10 && direction.lengthSq() > 0.9) {
      const angle = Math.atan2(direction.dot(current.clone().cross(hint)), current.dot(hint))
      hint.copy(current).applyAxisAngle(direction, influence * angle)
    }
    chain(start, mid, end, goal, hint, 1, degToRad(arm ? 128 : 105))
    if (!arm) end.quaternion.copy(orient(mid).invert().multiply(keep))
  }

  clearResults() {
    this.limited.clear()
    this.touched.clear()
    this.result.clear()
  }

  apply(pose: BodyPose) {
    this.pose = pose
    this.clearResults()
    const anchors = { ...pose.targets }
    if (pose.support && ['shift', 'drop', 'advance', 'hip'].some((key) => pose.values[key])) {
      for (const side of sides) {
        const key = side === 'L' ? 'FootL' : 'FootR'
        if (!anchors[key] && !['stride', 'apart', 'thigh', 'knee'].some((id) => pose.values[side + '.' + id])) {
          anchors[key] = world(this.bones[key]).toArray()
        }
      }
    }
    this.torso()
    for (const s of sides) this.limbs(s)
    for (const name of effectors) {
      const xyz = anchors[name]
      if (!isPoint(xyz)) continue
      const requested = vec(...xyz)
      this.reach(name, requested)
      const actual = world(this.bones[name])
      this.result.set(name, { requested, actual, error: requested.distanceTo(actual) })
    }
    return this.result
  }
}

// Fitting 15 has a continuous tail. Only Tail4 drives its entire end.
// Feather each outer lobe onto its child joint, keeping the seam and root fixed.
// Only a rigid Tail4 vertex can be reassigned; leave authored blends intact.
export function bindFlukes(tail: SkinnedMesh) {
  const { position, skinIndex, skinWeight } = tail.geometry.attributes
  const index = (name: string) => tail.skeleton.bones.findIndex(b => b.name === name)
  const end = index('Tail4'), left = index('FlukeL'), right = index('FlukeR')
  if (end < 0 || left < 0 || right < 0) return
  // Future published models may already carry their own fin weights.
  for (let i = 0; i < position.count; i++) {
    for (let slot = 0; slot < 4; slot++) {
      const joint = skinIndex.getComponent(i, slot)
      if ((joint === left || joint === right) && skinWeight.getComponent(i, slot) > 0) return
    }
  }
  for (let i = 0; i < position.count; i++) {
    if (skinIndex.getX(i) !== end || skinWeight.getX(i) !== 1) continue
    const x = position.getX(i)
    const weight = MathUtils.smoothstep(Math.abs(x), .035, .165) * MathUtils.smoothstep(-position.getZ(i), .65, .85)
    if (!weight) continue
    skinIndex.setY(i, x > 0 ? left : right)
    skinWeight.setXY(i, 1 - weight, weight)
  }
}
