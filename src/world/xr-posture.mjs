// Use the head orientation only at calibration. Continuously compensating
// height or tilt would also erase leaning, nodding and looking up.
export function reclined(pose, manual = false) {
  const {position,orientation} = pose.transform
  const up = 1 - 2 * (orientation.x ** 2 + orientation.z ** 2)
  return up < .57 && (position.y < 1.28 || manual)
}
