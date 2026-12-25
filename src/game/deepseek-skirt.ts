import type { Goals } from './body-profile.ts'
import { MathUtils, Quaternion, Vector3, type Object3D, type SkinnedMesh } from 'three'

const x = new Vector3(1, 0, 0)
const { max, atan2 } = Math

// Contact against the dress in hip space (metres, +Z forward). The top panel
// starts 58 mm above the hips. Beyond the lower ruffle the foot can swing free.
export function walkingSkirt(bones: Record<string, Object3D>) {
  const q = new Quaternion(), rot = new Quaternion(), axis = new Vector3()
  const knee = new Vector3(), ankle = new Vector3(), point = new Vector3()
  function leg(side: string) {
    const thigh = bones['Thigh' + side], shin = bones['Shin' + side], foot = bones['Foot' + side]
    const toe = bones['Toe' + side]
    const pressure = { front: 0, back: 0 }
    function contact(p: Vector3, radius: number) {
      const inside = MathUtils.smoothstep(p.y + radius, -.665, -.552)
      if (p.y + radius <= -.735) return
      const depth = .058 - p.y
      // Fit the two tangent angles to DeepSeek's flared cut. Account for the
      // smaller depth at the sides and keep room for the lining and ink.
      const allowance = radius + .016 + .36 * (Math.abs(p.x) - .09)
      pressure.front = max(pressure.front, (atan2(p.z + allowance - .099, depth) - .19) * inside)
      // On a long stride the heel is already below the hem while the calf
      // still crosses the rear lining. Release the rear panel a little later.
      const rear = MathUtils.smoothstep(p.y + radius, -.735, -.575)
      pressure.back = max(pressure.back, (atan2(-p.z + allowance - .104, depth) - .19) * rear)
    }
    return () => {
      pressure.front = pressure.back = 0
      // Sample the tapered shin and both ends of the shoe after IK, relative
      // to the waistband. Turning the actor in world space cannot change this.
      rot.copy(thigh.quaternion)
      knee.copy(shin.position).applyQuaternion(rot).add(thigh.position)
      rot.multiply(shin.quaternion)
      ankle.copy(foot.position).applyQuaternion(rot).add(knee)
      // The V6 lining extends to the thigh. Check its wider upper half
      // before the knee so a shallow first step already opens the fabric.
      contact(point.lerpVectors(thigh.position, knee, .34), .092)
      contact(knee, .078)
      contact(point.lerpVectors(knee, ankle, .45), .062)
      contact(point.lerpVectors(knee, ankle, .76), .054)
      contact(ankle, .052)
      // The rear edge of the V6.1 heel sweeps behind the ankle on descent.
      rot.multiply(foot.quaternion)
      contact(point.set(0, -.052, -.026).applyQuaternion(rot).add(ankle), .047)
      contact(point.set(0, -.007, .029).applyQuaternion(rot).add(ankle), .054)
      contact(point.copy(toe.position).applyQuaternion(rot).add(ankle), .059)
      return pressure
    }
  }
  const left = leg('L'), right = leg('R')
  function panel(name: string, sign: number) {
    const upper = bones['Skirt' + name], hem = bones['Hem' + name]
    let opening = 0, trailing = 0
    return (target: number, dt: number) => {
      // Hard contact on the rising step. Let gravity close the cloth more slowly.
      if (dt <= 0 || dt > .12) {
        opening = trailing = target
      } else {
        opening = max(target, MathUtils.damp(opening, target, 15, dt))
        trailing = MathUtils.damp(trailing, opening, 19, dt)
      }
      const angle = sign * opening
      upper.quaternion.premultiply(q.setFromAxisAngle(x, angle))
      axis.copy(x).applyQuaternion(rot.copy(upper.quaternion).invert())
      hem.quaternion.premultiply(q.setFromAxisAngle(axis, sign * (.28 * trailing - .68 * opening)))
    }
  }
  function row(name: string, sign: number) {
    const middle = panel(name, sign), l = panel(name + 'L', sign), r = panel(name + 'R', sign)
    return (a: number, b: number, dt: number) => {
      // The continuous centre panel covers either knee. Share less of the
      // lift with the far side so the whole skirt never rises as one bell.
      middle(1.08 * max(a, b), dt)
      l(max(1.16 * a, .34 * b), dt)
      r(max(1.16 * b, .34 * a), dt)
    }
  }
  // A lifted apron occupies part of the relaxed arm swing. Keep the hand
  // outside its curved side, leaving raised gestures and seated poses alone.
  function arm(side: string, sign: number) {
    const upper = bones['UpperArm' + side]
    const tip = bones['Middle03' + side]
    return (weight: number) => {
      point.set(0, .012, 0)
      for (let joint = tip; joint !== bones.Hips; joint = joint.parent!)
        point.applyQuaternion(joint.quaternion).add(joint.position)
      if (point.y >= 0) return
      const width = .231 - .28 * point.y
      const clearance = width * Math.sqrt(max(0, 1 - (point.z / .525) ** 2)) - sign * point.x
      if (clearance <= 0) return
      rot.identity()
      for (let joint = upper.parent!; joint !== bones.Hips; joint = joint.parent!)
        rot.premultiply(joint.quaternion)
      axis.set(0, 0, 1).applyQuaternion(rot.invert())
      const angle = Math.min(weight * .68, .255, clearance / (.299 - point.y)) * MathUtils.smoothstep(-point.y, 0, .07)
      upper.quaternion.premultiply(q.setFromAxisAngle(axis, sign * angle))
    }
  }
  const leftArm = arm('L', 1), rightArm = arm('R', -1)
  const front = row('Front', -1), back = row('Back', 1)
  let active = false
  return (dt: number, weight: number, seated: boolean, pinned?: Goals) => {
    // Preserve the recorded idle and the authored seated pose exactly.
    if (seated || weight < .0001) {
      active = false
      return
    }
    if (!active) dt = 0
    active = true
    const a = left(), b = right()
    front(a.front, b.front, dt)
    back(a.back, b.back, dt)
    if (!pinned?.HandL) leftArm(weight)
    if (!pinned?.HandR) rightArm(weight)
  }
}

// Fitting 15's vertical support mode. Both fields are authored at +15 mm.
// The two implicit springs share the load. A single bounded relative offset
// keeps the facing close to the lining, even on a landing or a slow frame.
export function garmentSupport(model: Object3D, chest: Object3D) {
  const targets: ((body: number, cloth: number) => void)[] = []
  model.traverse(node => {
    const mesh = node as SkinnedMesh
    for (const name of ['SupportBody', 'SupportCloth']) {
      const index = mesh.morphTargetDictionary?.[name]
      const weights = mesh.morphTargetInfluences
      if (index !== undefined && weights)
        targets.push((body, cloth) => { weights[index] = (name === 'SupportBody' ? body : cloth) / .015 })
    }
  })
  if (!targets.length) return () => {}
  const point = new Vector3()
  let height = NaN, speed = 0
  let u = 0, v = 0, s = 0, w = 0
  return (dt: number) => {
    const y = chest.localToWorld(point.set(0, 0, .134)).y
    if (!Number.isFinite(height) || dt <= 0 || dt > .12 || Math.abs(y - height) > .18) {
      u = v = s = w = speed = 0
    } else {
      const next = (y - height) / dt
      const a = 24 * Math.tanh((speed - next) / (dt * 24))
      speed = next
      const steps = Math.ceil(dt * 120), h = dt / steps
      for (let i = 0; i < steps; i++) {
        const band = 383 + 355 * MathUtils.smoothstep(-u, -.001, .006)
        const coupling = h * (18.2 + h * 2270)
        const body = 1 + h * (11.4 + h * 294) + coupling
        const cloth = .23 + h * (8.6 + h * band) + coupling
        const det = body * cloth - coupling * coupling
        const load = 2270 * (u - s)
        const left = v + h * (a - 294 * u - load)
        const right = .23 * w + h * (.23 * a - band * s + load)
        v = (cloth * left + coupling * right) / det
        w = (body * right + coupling * left) / det
        u += h * v
        s += h * w
      }
    }
    height = y
    const body = .014 * Math.tanh(u / .014)
    const cloth = body + .00225 * Math.tanh((s - u) / .00225)
    for (const apply of targets) apply(body, cloth)
  }
}
