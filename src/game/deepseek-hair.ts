import { MathUtils, Quaternion, Vector3, type Object3D } from 'three'

type Bones = Record<string, Object3D>
export type HairCue = { curl?: number, fins?: number, tilt?: number, locks?: number }
export const detailBone = /^(Wake[1-5]|Bang(End)?[1-3]|Wisp[LR])$/
const { clamp } = MathUtils
const x = new Vector3(1, 0, 0), z = new Vector3(0, 0, 1)
const q = new Quaternion(), rz = new Quaternion()
const position = new Vector3(), facing = new Vector3(), speed = new Vector3()
const inverse = new Quaternion()

// Radians about the bind-frame X and Z axes. Small substeps also cover 24 Hz baking.
class Spring {
  pitch = 0
  roll = 0
  private dx = 0
  private dz = 0
  reset() { this.pitch = this.roll = this.dx = this.dz = 0 }
  follow(dt: number, hz: number, damping: number, pitch: number, roll: number) {
    const n = Math.ceil(dt * 144), h = dt / n, w = hz * 2 * Math.PI
    for (let i = 0; i < n; i++) {
      this.dx += h * (w * w * (pitch - this.pitch) - 2 * damping * w * this.dx)
      this.dz += h * (w * w * (roll - this.roll) - 2 * damping * w * this.dz)
      this.pitch += h * this.dx
      this.roll += h * this.dz
    }
  }
}

// This layer only measures the actor, never the viewer or camera. The same
// motion is sampled offline for the four clips and live after locomotion/IK.
export class HairMotion {
  readonly channels: Record<string, Spring> = {}
  private last = new Vector3()
  private forward = new Vector3()
  private velocity = new Vector3()
  private ready = false
  private time = 0
  constructor() {
    for (const name of ['Hair', 'Curl', 'FinL', 'FinR', 'LockTipL', 'LockTipR', 'WispL', 'WispR',
      'Wake1', 'Wake2', 'Wake3', 'Wake4', 'Wake5', 'Bang1', 'Bang2', 'Bang3', 'BangEnd1', 'BangEnd2', 'BangEnd3'])
      this.channels[name] = new Spring()
  }
  reset() {
    this.ready = false
    this.velocity.setScalar(0)
    this.time = 0
    for (const spring of Object.values(this.channels)) spring.reset()
  }
  step(head: Object3D, dt: number, cue: HairCue = {}, pat = 0, seated = false, wind = false) {
    head.updateWorldMatrix(true, false)
    position.setFromMatrixPosition(head.matrixWorld)
    facing.setFromMatrixColumn(head.matrixWorld, 2).normalize()
    if (dt > .12 || (this.ready && (position.distanceToSquared(this.last) > .21 || facing.dot(this.forward) < .45))) this.reset()
    const first = !this.ready
    if (first || dt <= 0 || dt > .12) {
      this.last.copy(position)
      this.forward.copy(facing)
      this.ready = true
      return
    }
    this.time += dt
    inverse.setFromRotationMatrix(head.matrixWorld).normalize().invert()
    speed.subVectors(position, this.last).multiplyScalar(1 / dt).applyQuaternion(inverse)
    this.last.copy(position)
    const yaw = clamp((facing.x * this.forward.z - facing.z * this.forward.x) / dt, -3, 3)
    const nod = clamp((facing.y - this.forward.y) / dt, -2, 2)
    this.forward.copy(facing)
    // High-pass head velocity supplies the load on landing, braking and changing direction.
    const ax = clamp(speed.x - this.velocity.x, -1.1, 1.1)
    const surge = clamp(speed.z - this.velocity.z, -1.5, 1.5)
    const bounce = clamp(speed.y - this.velocity.y, -.82, .82)
    this.velocity.lerp(speed, 1 - Math.exp(-dt * 8))
    const run = clamp(this.velocity.z / 2.5, 0, 1)
    const sway = wind ? .017 * (Math.sin(this.time * 2.1) + .44 * Math.sin(this.time * 3.7)) : 0
    const side = clamp(.053 * yaw - .15 * ax - .05 * this.velocity.x + sway, -.21, .21)
    const trail = .145 * run + surge * .082 - bounce * .113 + nod * .036
    const a = this.channels
    // Keep the existing crown and the upper back clear of the collar. Most
    // displacement belongs below the shoulders, with a slower centre layer.
    a.Hair.follow(dt, 2.25, .76, clamp(.46 * trail + (seated ? .024 : 0), .022, .092), side * .24)
    for (let i = 1; i <= 5; i++) {
      const s = (i - 3) / 2, edge = Math.abs(s)
      const lift = trail * (1 - .26 * edge) + .034 * s * yaw
      const spread = s * (.061 * run - .073 * bounce + .025 * surge)
      a['Wake' + i].follow(dt, 2.28 + edge * .96 + s * .17, .58 + .08 * edge,
        clamp(lift, -.085, .245), clamp(side * (.63 + edge * .25) + spread, -.205, .205))
    }
    // The fringe sits on a convex face. Limit its inward arc and keep the
    // root almost still. End bones add a small second, delayed turn.
    for (let i = 1; i <= 3; i++) {
      const s = i - 2
      const b = a['Bang' + i]
      b.follow(dt, 4.4 + .33 * s, .75, clamp(-.17 * trail - .015 * pat, -.037, .006),
        clamp(-.13 * side + .004 * s * bounce, -.026, .026))
      a['BangEnd' + i].follow(dt, 3.65 + .29 * s, .63, b.pitch * .63, b.roll * 1.31)
    }
    const flinch = cue.fins ?? 0, angle = cue.tilt ?? 0
    for (const id of ['L', 'R']) {
      const s = id === 'L' ? 1 : -1
      const open = (cue.locks ?? 0) * (1 - pat * .75)
      const swing = clamp(-side * .48 + s * (.055 * open + .019 * bounce), -.092, .092)
      // Chest side of the front locks has much less room than the outside.
      const away = clamp(-.04 * run - .03 * bounce - .042 * open - .017 * nod, -.09, .008)
      a['LockTip' + id].follow(dt, 3.25 + .14 * s, .72, away, swing)
      a['Wisp' + id].follow(dt, 2.82 + .23 * s, .53, away * .65 - .022 * run, swing * 1.17 + sway)
      a['Fin' + id].follow(dt, 4.24, .65, -.018 * nod, s * (.223 * flinch * (1 - pat) - .32 * pat - .037 * bounce) + .097 * angle * (1 - pat))
    }
    a.Curl.follow(dt, 3.45, .48, -.052 * yaw - .055 * run + 1.3 * sway,
      .24 * pat - .206 * (cue.curl ?? 0) * (1 - pat) + .057 * bounce + .04 * nod)
  }
}

// Convert bind axes once. Existing animated joints get a residual over a
// fresh clip sample. Detail joints are wholly owned by this solver in-game.
export function bindHair(bones: Bones) {
  const motion = new HairMotion()
  const aim = new Vector3()
  const parts = Object.entries(motion.channels).flatMap(([name, spring]) => {
    const bone = bones[name]
    if (!bone) return []
    const rest = detailBone.test(name) ? bone.quaternion.clone() : undefined
    const parent = bone.parent!.getWorldQuaternion(new Quaternion()).invert()
    return [{ bone, spring, rest, pitch: x.clone().applyQuaternion(parent), roll: z.clone().applyQuaternion(parent) }]
  })
  return {
    reset: () => motion.reset(),
    update(dt: number, cue: HairCue, pat: number, seated: boolean, wind: boolean) {
      motion.step(bones.Head, dt, cue, pat, seated, wind)
      for (const { bone, spring, rest, pitch, roll } of parts) {
        if (rest) bone.quaternion.copy(rest)
        q.setFromAxisAngle(pitch, spring.pitch).multiply(rz.setFromAxisAngle(roll, spring.roll))
        bone.quaternion.premultiply(q)
      }
      // The live head can aim independently of the baked torso. Limit the
      // inward arc in chest space before the locks reach DeepSeek's high collar
      // or the outer fan sweeps into a puffed sleeve. Never lag this limit.
      aim.set(0, 0, 1).applyQuaternion(bones.Head.quaternion).applyQuaternion(bones.Neck.quaternion)
      const left = clamp(-aim.y + .47 * aim.x - .09, 0, .28)
      const right = clamp(-aim.y - .47 * aim.x - .09, 0, .28)
      bones.LockL?.quaternion.premultiply(q.setFromAxisAngle(x, -.81 * left))
      bones.LockR?.quaternion.premultiply(q.setFromAxisAngle(x, -.81 * right))
      const shoulder = clamp(Math.abs(aim.x) + .44 * aim.y - .275, 0, .24)
      bones.Hair?.quaternion.premultiply(q.setFromAxisAngle(x, .88 * shoulder))
    },
  }
}
