import { scene as homeScene } from './scene.mjs'
import { Euler, MathUtils, Matrix4, Quaternion, Vector3, type Object3D } from 'three'
import { reachWrist } from './arms.ts'
import { score, eighth, length, opening } from './recital.ts'
import layout from './layout.json' with { type: 'json' }

const { scale, bridge, gap, length: diapason } = layout.guitar
const { smoothstep, lerp } = MathUtils
const Y = new Vector3(0, 1, 0)
const euler = new Euler()
const point = new Vector3(),
  hint = new Vector3(),
  wrist = new Quaternion(),
  offset = new Vector3()
function basis(x: Vector3, y: Vector3, side: number) {
  return new Quaternion()
    .setFromRotationMatrix(new Matrix4().makeBasis(x, y, x.clone().cross(y)))
    .multiply(new Quaternion().setFromAxisAngle(Y, side * 0.28))
}
const slant = 0.677
const fretGrip = basis(
  new Vector3(Math.sin(slant), 0, Math.cos(slant)),
  new Vector3(Math.cos(slant), 0, -Math.sin(slant)),
  1,
)
// Pivot the index pad in towards the guitar. The forearm crosses the
// lacquer on the way to the strings, leaving room for the knitted cuff.
const sweep = 0.95,
  tilt = 0.368
const radial = new Vector3(0, 0, -1)
const along = new Vector3(-Math.sin(sweep), -Math.cos(sweep), 0)
const palmX = radial.clone().multiplyScalar(Math.cos(tilt)).addScaledVector(along, Math.sin(tilt))
const palmY = along.clone().multiplyScalar(Math.cos(tilt)).addScaledVector(radial, -Math.sin(tilt))
const pickGrip = basis(palmX, palmY, -1)
const pickAnchor = new Vector3(0, 0.212, 0.061)
  .addScaledVector(palmX, -0.058)
  .addScaledVector(palmY, 0.111)
  .addScaledVector(palmX.clone().cross(palmY), -0.0264)
const neck = (f: number) => (bridge + diapason * 2 ** (-f / 12)) * scale + 0.008
const tail = (string: number) => gap * (string - 2.5) * scale
const changes = score.filter((n, i) => i > 0 && n.chord !== score[i - 1].chord)

// The pose is sampled at the audio clock. Skipping a display frame does
// not accumulate timing error. Guitar coordinates are across, along, out.
export class Guitar {
  readonly origin = new Vector3()
  readonly rotation = new Quaternion()
  private along = neck(2)
  private across = tail(2)
  private stretch = 1
  private stroke = 0
  gaze = 0
  glance = 0
  sway = 0
  time = 0
  paused = false
  private heard = false

  // Replays are distinct encounters. Cancelling while loading, or before
  // the first note, must not create a memory of a shared performance.
  follow(playing: boolean, seconds: number) {
    this.paused = !playing
    if (!playing) {
      this.heard = false
      return false
    }
    if (seconds < this.time) this.heard = false
    this.time = seconds
    if (this.heard || seconds < opening) return false
    this.heard = true
    return true
  }

  update(still = false, dt = 1 / 60) {
    const time = MathUtils.clamp(this.time, 0, length)
    let i = 0
    while (i < score.length - 1 && score[i + 1].time <= time) i++
    const now = score[i],
      next = score[i + 1] ?? now
    const t = Math.max(0, time - now.time)
    this.across = lerp(
      tail(now.string),
      tail(next.string),
      smoothstep(t, 0.044, next.time - now.time - 0.064),
    )
    const nearest = Math.min(Math.abs(time - now.time), Math.abs(time - next.time))
    this.stroke = this.paused ? MathUtils.damp(this.stroke, 0, 22, dt) : 1 - smoothstep(nearest, 0, 0.112)
    const move = smoothstep(t, 0.063, next.time - now.time - 0.099)
    this.along = lerp(neck(now.chord), neck(next.chord), move)
    this.stretch = (this.along - neck(9)) / (neck(2) - neck(9))
    const life = smoothstep(time, 0, 0.82) * (1 - smoothstep(time, length - 2.2, length - 0.31))
    // Look at the next chord before the fingers move. Between changes
    // leave time to look up at the listener, especially on the last note.
    let shift = 0
    for (const chord of changes) {
      const delta = time - chord.time
      const glance = smoothstep(delta, -0.78, -0.29) * (1 - smoothstep(delta, 0.04, 0.66))
      shift = Math.max(shift, glance)
    }
    const picking = 0.5 + 0.5 * Math.cos((time - 1.49) * 1.141)
    this.gaze = this.paused || still ? 0 : life * Math.max(shift, 0.16 + 0.69 * picking)
    this.glance = lerp(-0.172, 0.39 + 0.203 * this.stretch, shift)
    this.sway = still
      ? 0
      : this.paused
        ? MathUtils.damp(this.sway, 0, 6, dt)
        : life * Math.sin((time * Math.PI) / (4 * eighth))
    this.rotation.setFromEuler(
      euler.set(-0.263 + 0.012 * this.sway, -0.291, -1.274 + 0.018 * this.sway, 'YXZ'),
    )
    this.origin.set(-0.101, -0.033 + 0.0036 * this.sway, 0.226).sub(
      offset
        .copy(Y)
        .applyQuaternion(this.rotation)
        .multiplyScalar(0.239 * scale),
    )
  }

  pose(side: number, upper: Object3D, lower: Object3D, hand: Object3D) {
    const fret = side > 0
    if (fret) {
      point.set(0.092, this.along - 0.0264, 0.034)
      hint.set(0.83, -1, -0.51)
    } else {
      point.copy(pickAnchor)
      point.x += this.across
      point.z += 0.004 * (1 - this.stroke)
      hint.set(-1, 0.018, 0)
    }
    point.applyQuaternion(this.rotation).add(this.origin)
    // Hands are authored under the narrowed sweater. Compensate X at
    // the contact point so the guitar itself keeps its physical scale.
    offset
      .set(fret ? 0 : this.across, fret ? this.along : 0.214, 0.061)
      .applyQuaternion(this.rotation)
      .add(this.origin)
    point.x += offset.x * (1 / 0.905 - 1)
    wrist.copy(this.rotation).multiply(fret ? fretGrip : pickGrip)
    reachWrist(upper, lower, hand, point, hint, wrist, 1, wrist)
    return fret ? this.stretch : this.stroke
  }
}

export function instrument(house: Object3D, actor: Object3D) {
  const object = house.getObjectByName(homeScene.nodes.guitar)!
  const rest = object.position.clone(),
    tilt = object.quaternion.clone()
  const chest = actor.getObjectByName('Chest')!
  let held = false
  return (song?: Guitar) => {
    if (song) {
      held = true
      chest.getWorldQuaternion(object.quaternion)
      chest.getWorldPosition(object.position)
      object.position.add(offset.copy(song.origin).applyQuaternion(object.quaternion))
      object.quaternion.multiply(song.rotation)
    } else if (held) {
      object.position.copy(rest)
      object.quaternion.copy(tilt)
      held = false
    }
  }
}
