import { eye } from '../../studio/engine/walk.mjs'

// Calibrate once per posture. Continuous compensation would cancel nodding,
// leaning down to read a sign and crouching. The walking capsule stays put.
export function townOrigin(floor, pose, manual = false) {
  const { position, orientation } = pose.transform
  const up = 1 - 2 * (orientation.x ** 2 + orientation.z ** 2)
  // A low, strongly reclined or side-lying head needs a new local up axis.
  // A standing player looking at the sky should keep the real horizon.
  const reclined = up < .57 && (position.y < 1.28 || manual)
  if (reclined) {
    // Offset the entire tracking space so controllers, gaze, wrists and both
    // eyes keep their rigid relationship. The head is now at local (0,0,0).
    return { space: floor.getOffsetReferenceSpace(pose.transform), lift: eye }
  }
  return { space: floor, lift: eye - position.y }
}

// Keep the horizontal heading through the singularity at the zenith.
export function streetHeading(forward, previous) {
  if (forward.x ** 2 + forward.z ** 2 < .015) return previous
  return Math.atan2(-forward.z, forward.x)
}

// Critically damp the floor, never the measured head pose. Closed form for a
// constant target over a frame. Keep the collision solver on the real treads.
export function walkingFloor() {
  let y, speed = 0, last
  return (height, dt, reset = false) => {
    if (reset || last == null || Math.abs(height - last) > .48) {
      y = height
      speed = 0
    } else {
      const k = 17, e = Math.exp(-k * dt), d = y - height
      const b = speed + k*d
      y = height + (d + b*dt)*e
      speed = (speed - k*b*dt)*e
    }
    last = height
    return y
  }
}
