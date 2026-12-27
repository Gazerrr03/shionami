import { Vector3, type Group } from 'three'
import type { Body } from '../game/body.ts'

const sides = ['L','R'] as const

// Require a new approach by the player. An arm animation passing through
// a stationary controller, or restoring tracking inside a palm, is silent.
class Approach {
  private source?: XRInputSource
  private last = -Infinity
  private from = new Vector3()
  private goal = new Vector3()
  private travel = new Vector3()

  reset() { this.source = undefined }
  sample(source: XRInputSource, time: number, hand: Vector3, palm: Vector3, head: Vector3) {
    const gap = hand.distanceTo(palm)
    if (time - this.last > 220 || time < this.last || source !== this.source) this.reset()
    this.last = time
    if (gap > .145) {
      this.from.subVectors(hand,head)
      this.goal.subVectors(palm,hand).normalize()
      this.source = source
    }
    if (!this.source || !(gap < .088)) return false
    this.reset()
    return this.travel.subVectors(hand,head).sub(this.from).dot(this.goal) > .042
  }
}

export function trackedPalm(input: XRInputSource, frame: XRFrame, ref: XRReferenceSpace) {
  if (input.hand) {
    const wrist = input.hand.get('wrist')
    const joint = input.hand.get('middle-finger-phalanx-proximal')
    const anchor = wrist && frame.getJointPose?.(wrist, ref)
    if (anchor && !anchor.emulatedPosition && joint) return frame.getJointPose?.(joint, ref)
  } else if (input.gripSpace) return frame.getPose(input.gripSpace, ref)
}

// Sample one stable point per hand. Fingertips continue to handle pointing,
// stroking hair and the much slower hand-holding interaction independently.
export class HighFive {
  private pairs = {
    left: {L:new Approach(), R:new Approach()},
    right: {L:new Approach(), R:new Approach()},
  }
  private hand = new Vector3()
  private palm = new Vector3()
  reset() {
    for (const side of sides) {
      this.pairs.left[side].reset()
      this.pairs.right[side].reset()
    }
  }
  update(body: Body, frame: XRFrame, ref: XRReferenceSpace, rig: Group, eyes: Vector3) {
    const time = frame.predictedDisplayTime ?? performance.now()
    for (const side of sides) {
      const offered = body.acceptsHighFive(side)
      if (offered) body.handCenter(side,this.palm)
      for (const owner of ['left','right'] as const) {
        const pair = this.pairs[owner][side]
        let tracked = false
        if (offered) for (const input of frame.session.inputSources) {
          if (input.handedness !== owner) continue
          const pose = trackedPalm(input,frame,ref)
          if (!pose || pose.emulatedPosition) continue
          this.hand.copy(pose.transform.position).applyMatrix4(rig.matrixWorld)
          if (!Number.isFinite(this.hand.lengthSq())) continue
          tracked = true
          if (pair.sample(input,time,this.hand,this.palm,eyes)) {
            this.reset()
            return input
          }
          break
        }
        if (!tracked) pair.reset()
      }
    }
  }
}
