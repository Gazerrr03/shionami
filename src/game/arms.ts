import { MathUtils, Quaternion, Vector3, type Object3D } from 'three'

// Apply the same rest-pose conversion when wearing a VRM and exporting DeepSeek.
export function restArm(side: number, elbow: Vector3, wrist: Vector3) {
  const axis = new Vector3(side, 0, 0)
  const lift = (part: Vector3) => new Quaternion().setFromUnitVectors(part.clone().normalize(), axis)
  const palm = new Quaternion()
    .setFromAxisAngle(new Vector3(0, 0, 1), (side * Math.PI) / 2)
    .multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), side * 0.28))
  return [lift(elbow), lift(wrist), palm]
}

const line = new Vector3(),
  pole = new Vector3(),
  bend = new Vector3(),
  arm = new Vector3()
const upperPose = new Quaternion(),
  lowerPose = new Quaternion(),
  bind = new Quaternion(),
  local = new Quaternion()
// Solve the two links in chest space. Each arm keeps its authored lengths,
// even if a hand in the real room is beyond the character's reach.
export function reachWrist(
  upper: Object3D,
  lower: Object3D,
  hand: Object3D,
  point: Vector3,
  hint: Vector3,
  orientation: Quaternion,
  weight = 1,
  roll = bind,
) {
  line.subVectors(point, upper.position)
  const a = lower.position.length(),
    b = hand.position.length()
  const d = MathUtils.clamp(line.length(), Math.abs(a - b) + 0.001, a + b - 0.001)
  if (line.lengthSq() < 1e-12) line.copy(lower.position)
  line.normalize()
  pole.copy(hint).addScaledVector(line, -line.dot(hint))
  if (pole.lengthSq() < 1e-10) {
    pole.set(0, 0, 1)
    if (Math.abs(line.z) > .95) pole.set(1, 0, 0)
    pole.addScaledVector(line, -line.dot(pole))
  }
  pole.normalize()
  const along = (a * a - b * b + d * d) / (2 * d)
  bend
    .copy(line)
    .multiplyScalar(along)
    .addScaledVector(pole, Math.sqrt(Math.max(0, a * a - along * along)))
  upperPose.setFromUnitVectors(arm.copy(lower.position).normalize(), bend.normalize())
  // Start from the bind pose for free gestures. When drinking, start from
  // the wrist so a nearly vertical forearm doesn't turn inside out.
  lowerPose
    .setFromUnitVectors(
      arm.copy(hand.position).applyQuaternion(roll).normalize(),
      line.multiplyScalar(d).addScaledVector(bend, -a).normalize(),
    )
    .multiply(roll)
  upper.quaternion.slerp(upperPose, weight)
  lower.quaternion.slerp(local.copy(upperPose).invert().multiply(lowerPose), weight)
  hand.quaternion.slerp(local.copy(lowerPose).invert().multiply(orientation), weight)
}
