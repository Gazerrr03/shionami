import { MathUtils, Object3D, Quaternion, Vector3 } from 'three'
import { reachWrist } from './arms.ts'
import type { Spot } from './home'

// The settee is a prop, not walkable floor. These two marks keep the
// player outside its collision box and put DeepSeek on the centre cushion.
export const sofa = {
  feet: [-2.475, 2.94, -0.985] as Spot,
  partner: [-3.588, 2.94, 0.196] as Spot,
  facing: 2.122,
  drop: 0.31,
}
const x = new Vector3(1, 0, 0),
  y = new Vector3(0, 1, 0)
const line = new Vector3(),
  pole = new Vector3()
const turn = new Quaternion(),
  wrist = new Quaternion()
const { smoothstep, damp } = MathUtils

// Two-bone arm IK in chest space. The mug and both wrists use one target.
// When she waves, the right side in the viewer's frame still supports it.
export class Tea {
  readonly center = new Vector3()
  private clock = 0
  sip = 0
  get tilt() {
    return -0.43 * this.sip
  }
  update(dt: number, busy: boolean, still: boolean) {
    this.clock = busy || still ? 0 : (this.clock + dt) % 16.3
    const t = this.clock
    const lift = smoothstep(t, 5.5, 6.65) * (1 - smoothstep(t, 7.85, 9.09))
    this.sip = damp(this.sip, lift, busy ? 7 : 13, dt)
    const idle = still ? 0 : 0.006 * Math.sin(t * 1.15)
    this.center.set(
      0,
      -0.018 + 0.248 * this.sip + idle,
      0.301 - 0.096 * this.sip + 0.061 * Math.sin(this.sip * Math.PI),
    )
  }
  pose(side: number, upper: Object3D, lower: Object3D, hand: Object3D) {
    // Both wrists pivot about the same axis as the cup. The fingertips
    // are shaped around the glaze in studio/figure.py.
    line
      .set(side * 0.10272, -0.015, -0.027)
      .applyAxisAngle(x, this.tilt)
      .add(this.center)
    pole.set((0.39 + 0.2 * this.sip) * side, -1, -0.12 + 0.22 * this.sip)
    wrist
      .setFromAxisAngle(x, this.tilt)
      .multiply(turn.setFromAxisAngle(y, -0.65 * side))
      .multiply(turn.setFromAxisAngle(x, -Math.PI / 2 - 0.2))
      .multiply(turn.setFromAxisAngle(y, 0.28 * side))
    reachWrist(upper, lower, hand, line, pole, wrist, 1, wrist)
  }
}
