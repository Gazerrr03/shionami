import { MathUtils, Quaternion, Vector3, type Object3D } from 'three'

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
      if (!inside) return
      const depth = .058 - p.y
      // Fit the two tangent angles to DeepSeek's flared cut. Account for the
      // smaller depth at the sides and keep room for the lining and ink.
      const allowance = radius + .016 + .36 * (Math.abs(p.x) - .09)
      pressure.front = max(pressure.front, (atan2(p.z + allowance - .099, depth) - .19) * inside)
      pressure.back = max(pressure.back, (atan2(-p.z + allowance - .104, depth) - .19) * inside)
    }
    return () => {
      pressure.front = pressure.back = 0
      // Sample the tapered shin and both ends of the shoe after IK, relative
      // to the waistband. Turning the actor in world space cannot change this.
      rot.copy(thigh.quaternion)
      knee.copy(shin.position).applyQuaternion(rot).add(thigh.position)
      rot.multiply(shin.quaternion)
      ankle.copy(foot.position).applyQuaternion(rot).add(knee)
      contact(knee, .066)
      contact(point.lerpVectors(knee, ankle, .45), .062)
      contact(point.lerpVectors(knee, ankle, .76), .054)
      contact(ankle, .052)
      rot.multiply(foot.quaternion)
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
      hem.quaternion.premultiply(q.setFromAxisAngle(axis, sign * (.28 * trailing - .85 * opening)))
    }
  }
  function row(name: string, sign: number) {
    const middle = panel(name, sign), l = panel(name + 'L', sign), r = panel(name + 'R', sign)
    return (a: number, b: number, dt: number) => {
      // The continuous centre panel covers either knee. Share less of the
      // lift with the far side so the whole skirt never rises as one bell.
      middle(max(a, b), dt)
      l(max(1.09 * a, .34 * b), dt)
      r(max(1.09 * b, .34 * a), dt)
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
  return (dt: number, weight: number, seated: boolean) => {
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
    leftArm(weight)
    rightArm(weight)
  }
}
