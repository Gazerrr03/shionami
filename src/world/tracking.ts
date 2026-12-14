import { Quaternion, Vector3, type Group } from 'three'
import type { PlayerFrame } from '../game/contact'

// The WebXR body module is optional. Browsers can omit it, report a null
// skeleton, or lose a joint for a few frames even after granting the feature.
type Skeleton = { get(name: string): XRSpace | undefined }
const orientation = new Quaternion()
const left = new Vector3(),
  right = new Vector3(),
  chest = new Vector3(),
  hips = new Vector3()
export function readViewer(
  viewer: PlayerFrame,
  eyes: Vector3,
  pose: XRViewerPose,
  frame: XRFrame,
  ref: XRReferenceSpace,
  rig: Group,
  dt: number,
) {
  const r = pose.transform.orientation
  orientation.set(r.x, r.y, r.z, r.w).premultiply(rig.quaternion)
  const tracked = !pose.emulatedPosition && Number.isFinite(eyes.lengthSq() + orientation.lengthSq())
  const skeleton = (frame as XRFrame & { body?: Skeleton | null }).body
  if (tracked && skeleton?.get) {
    const joint = (name: string, out: Vector3) => {
      const space = skeleton.get(name)
      const m = space && frame.getPose(space, ref)
      if (!m || m.emulatedPosition) return
      const p = m.transform.position
      if (Number.isFinite(p.x + p.y + p.z)) return out.set(p.x, p.y, p.z).applyMatrix4(rig.matrixWorld)
    }
    try {
      viewer.sample(
        eyes,
        orientation,
        dt,
        tracked,
        joint('left-shoulder', left),
        joint('right-shoulder', right),
        joint('chest', chest),
        joint('hips', hips),
      )
      return
    } catch {
      // A partial vendor implementation must never interrupt headset tracking.
    }
  }
  viewer.sample(eyes, orientation, dt, tracked)
}
