import { CircleGeometry, Group, Mesh, MeshBasicMaterial, Quaternion, RingGeometry, Vector3 } from 'three'

// Keep index pinches available for pointing and the system menu. Each side
// owns its own origin. Switching devices or losing a joint requires reopening.
class Clutch {
  source?: XRInputSource
  private ready = false
  private since = 0
  private previous = -Infinity
  private origin = new Vector3()
  private local = new Quaternion()
  private delta = new Vector3()
  private target = new Vector3()
  private thumb = new Vector3()
  private marker = new Group()
  private dot: Mesh
  pinched = false
  x = 0
  y = 0

  private turn: boolean
  constructor(rig: Group, turn: boolean) {
    this.turn = turn
    const ink = new MeshBasicMaterial({color: turn ? 0xffdaa0 : 0x80edff, depthWrite:false, transparent:true, opacity:.9})
    const rim = new Mesh(new RingGeometry(.020, .022, 36), ink)
    this.dot = new Mesh(new CircleGeometry(.005, 16), ink)
    if (turn) rim.scale.y = .48
    this.marker.add(rim, this.dot)
    this.marker.visible = false
    rig.add(this.marker)
  }
  reset() {
    this.ready = this.pinched = this.marker.visible = false
    this.source = undefined
    this.x = this.y = 0
  }
  read(input: XRInputSource | undefined, frame: XRFrame, ref: XRReferenceSpace, view: XRRigidTransform) {
    const hand = input?.hand
    if (!hand || !frame.getJointPose) return this.reset()
    const time = frame.predictedDisplayTime ?? performance.now()
    if (input !== this.source || time - this.previous > 220 || time < this.previous) this.reset()
    this.previous = time
    this.source = input
    const joint = (key: XRHandJoint) => {
      const space = hand.get(key)
      const pose = space && frame.getJointPose!(space, ref)
      if (pose && !pose.emulatedPosition) return pose.transform.position
    }
    const thumb = joint('thumb-tip'), middle = joint('middle-finger-tip'), index = joint('index-finger-tip')
    if (!thumb || !middle || !index || !joint('wrist')) return this.reset()
    this.thumb.copy(thumb)
    const gap = this.thumb.distanceTo(middle)
    const select = this.thumb.distanceTo(index)
    if (!(select > .032) || !Number.isFinite(gap + select + time)) return this.reset()
    if (gap >= .037) {
      this.reset()
      this.source = input
      this.ready = true
      return
    }
    if (!this.ready || (!this.pinched && gap > .022)) return
    this.delta.lerpVectors(thumb, middle, .5).sub(view.position)
    if (!this.pinched) {
      this.pinched = true
      this.since = time
      this.origin.copy(this.delta)
      // Freeze the view axes at engagement. Looking around cannot steer.
      this.marker.quaternion.copy(view.orientation)
      this.local.copy(this.marker.quaternion).invert()
    }
    if (time - this.since < 140) return
    this.delta.sub(this.origin).applyQuaternion(this.local)
    if (!(this.delta.lengthSq() < .38 ** 2)) return this.reset()
    // A small eye-relative plane works with elbows resting on a chair or bed.
    // The left stick accepts both lifting the hand and pushing it forward.
    const dx = this.delta.x, dy = this.turn ? 0 : .8*this.delta.y - .6*this.delta.z
    const r = Math.hypot(dx,dy)
    const gain = Math.min(1, Math.max(0,(r-.012)/.085)) / Math.max(.001,r)
    this.target.set(dx*gain,dy*gain,0)
    const k = 1 - Math.exp(-(time - this.since - 140)/65)
    this.x = this.target.x*k
    this.y = this.target.y*k
    this.marker.visible = true
    this.marker.position.addVectors(view.position,this.origin)
    this.dot.position.copy(this.target).multiplyScalar(.02)
  }
}

export class HandDrive {
  left: Clutch
  right: Clutch
  constructor(rig: Group) {
    this.left = new Clutch(rig,false)
    this.right = new Clutch(rig,true)
  }
  get engaged() { return this.left.pinched || this.right.pinched }
  reset() { this.left.reset(); this.right.reset() }
  update(frame: XRFrame, ref: XRReferenceSpace, pose: XRViewerPose, blocked: boolean) {
    if (blocked || pose.emulatedPosition || frame.session.visibilityState !== 'visible') return this.reset()
    let left: XRInputSource | undefined, right: XRInputSource | undefined
    for (const input of frame.session.inputSources) {
      if (input.handedness === 'left' && (!left || !input.hand)) left = input
      if (input.handedness === 'right' && (!right || !input.hand)) right = input
    }
    // A secondary hand may have joints but no system select gesture.
    // Never promote a controller lying on a table to a button or stick.
    const extras = (frame.session as XRSession & {trackedSources?: XRInputSourceArray}).trackedSources
    if (extras && (!left || !right)) for (const input of extras) {
      if (!input.hand) continue
      if (!left && input.handedness === 'left' && right?.gamepad && !right.hand) left = input
      if (!right && input.handedness === 'right' && left?.gamepad && !left.hand) right = input
    }
    this.left.read(left,frame,ref,pose.transform)
    this.right.read(right,frame,ref,pose.transform)
  }
}
