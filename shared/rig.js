// The desk-pet rig.
//
// This is the pet-specific shell over the shared lightweight presentation
// core (PresentationRig in ./presentation-rig.js). It owns only what the
// transparent desktop pet needs and the phone stage / Mate Console do not:
// the 11 touch zones and hit classification, the drag-to-carry pose, the
// landing bounce, the turn-to-show-the-tail state and the touch impulse
// offsets. Clip playback, Face/outline binding, blink/gaze/speech, secondary
// springs, the optional skirt solver and preview reset are shared.
//
// The class name and the `PetRig` export stay stable: pet/renderer/main.js,
// the console motion stage and existing tests import it.
import * as THREE from 'three'
import { PresentationRig } from './presentation-rig.js'

const { clamp, lerp } = THREE.MathUtils

export class PetRig extends PresentationRig {
  constructor(options) {
    super(options)
    this.touchImpulse = null
    this.carry = { active: false, vx: 0, vy: 0, roll: 0, pitch: 0, struggle: 0 }
    this.landing = { t: 99, duration: 0.55 }
  }

  // --- gestures ----------------------------------------------------------
  // A pointer landing on a zone must answer at once; the tap/hold decision only
  // happens on release. This is a short additive flinch, plus a kick to the
  // spring of the part that was touched, so the contact travels through the
  // body instead of leaving a dead frame before the gesture starts.
  touch(zone, side = 1) {
    this.touchImpulse = { zone, side, t: 0 }
    if (zone === 'curl') this.springs.curl.velocity += 2.4
    else if (zone === 'head' || zone === 'face' || zone === 'cheek') this.springs.curl.velocity += 1.2
    else if (zone === 'fin') this.springs.fin.velocity += side > 0 ? -2.4 : 2.4
    else if (zone === 'tail') this.springs.tail.velocity += side > 0 ? 2.2 : -2.2
  }

  updateTouch(dt) {
    const impulse = this.touchImpulse
    if (!impulse) return
    impulse.t += dt
    const p = impulse.t / 0.24
    if (p >= 1) {
      this.touchImpulse = null
      return
    }
    const hit = Math.sin(p * Math.PI) * (1 - p * 0.45)
    const side = impulse.side || 1
    // Viewer right (+X) is her left, matching the model's own bone names.
    const near = side > 0 ? 'L' : 'R'
    const far = near === 'L' ? 'R' : 'L'
    switch (impulse.zone) {
      case 'head':
        this.rot('Head', 0.05 * hit, 0.03 * side * hit, 0)
        this.rot('Neck', 0.02 * hit, 0.01 * side * hit, 0)
        break
      case 'curl':
        this.rot('Curl', -0.34 * hit, 0, 0)
        this.rot('CurlTip', -0.2 * hit, 0, 0)
        break
      case 'face':
        this.rot('Head', -0.05 * hit, 0, 0)
        break
      case 'cheek':
        this.rot('Head', 0.02 * hit, -0.05 * side * hit, 0)
        break
      case 'fin':
        this.rot('Fin.' + near, 0, 0, -0.32 * side * hit)
        this.rot('Fin.' + far, 0, 0, 0.22 * side * hit)
        break
      case 'hand':
        this.rot('UpperArm.' + near, -0.1 * hit, 0, side * 0.2 * hit)
        this.rot('Forearm.' + near, -0.08 * hit, 0, 0)
        break
      case 'body':
        this.rot('Chest', -0.05 * hit, 0.03 * hit, 0)
        this.rot('Hips', 0, -0.02 * hit, 0)
        break
      case 'skirt':
        this.rot('Hips', 0, 0, 0.03 * side * hit)
        break
      case 'leg':
        this.rot('Shin.' + near, 0.12 * hit, 0, 0)
        this.rot('Foot.' + near, -0.06 * hit, 0, 0)
        break
      case 'tail':
        for (let i = 1; i <= 4; i++) this.rot('Tail' + i, 0, 0, (0.3 * side * hit) / i)
        this.rot('Fluke.L', 0, 0, 0.1 * hit)
        this.rot('Fluke.R', 0, 0, -0.1 * hit)
        break
      case 'tailTurn':
        this.rot('Hips', 0, 0.05 * side * hit, 0)
        break
    }
  }

  // --- frame -------------------------------------------------------------
  // The shared frame owns dt clamping, the whole-body yaw and ordering; the pet
  // injects its drag-carry/landing posture and touch impulses at the original
  // points.
  updatePresentation(dt) {
    super.updatePresentation(dt)
    this.updateCarry(dt)
    this.updateLanding(dt)
  }

  beforeGesture(dt) {
    this.updateTouch(dt)
  }

  updateCarry(dt) {
    if (!this.holder) return
    const carry = this.carry
    // The shared yaw already wrote holder.rotation.y from this.turn; carry only
    // adds the roll/pitch of the dragged window and the paddling limbs.
    const targetRoll = carry.active ? clamp(-carry.vx * 0.0022, -0.34, 0.34) : 0
    const targetPitch = carry.active ? clamp(carry.vy * 0.0016, -0.2, 0.2) : 0
    carry.roll = lerp(carry.roll, targetRoll, 1 - Math.exp(-dt * 8))
    carry.pitch = lerp(carry.pitch, targetPitch, 1 - Math.exp(-dt * 8))
    carry.vx *= Math.exp(-dt * 5)
    carry.vy *= Math.exp(-dt * 5)
    this.holder.rotation.z = carry.roll
    this.holder.rotation.x = carry.pitch

    // Hanging in the air is not a pose she holds still. Once the initial grab
    // has landed she starts paddling: legs alternate in a slow kick, arms come
    // out for balance. It is driven by time, not by the pointer, so she keeps
    // struggling even when the person holds the window still.
    if (carry.active) {
      carry.struggle += dt
      const kick = clamp((carry.struggle - 0.1) / 0.35, 0, 1)
      const flap = Math.sin(this.time * 8.2)
      const flap2 = Math.sin(this.time * 6.4 + 1.9)
      this.rot('Thigh.L', -0.2 * kick + 0.15 * flap * kick, 0, 0.08 * kick)
      this.rot('Shin.L', 0.36 * kick - 0.2 * flap * kick, 0, 0)
      this.rot('Foot.L', -0.14 * kick + 0.16 * flap2 * kick, 0, 0)
      this.rot('Thigh.R', -0.16 * kick - 0.15 * flap2 * kick, 0, -0.07 * kick)
      this.rot('Shin.R', 0.32 * kick + 0.2 * flap2 * kick, 0, 0)
      this.rot('Foot.R', -0.12 * kick - 0.14 * flap * kick, 0, 0)
      this.rot('UpperArm.L', -0.06 * kick, 0, -0.42 * kick + 0.1 * flap * kick)
      this.rot('Forearm.L', -0.34 * kick - 0.08 * flap * kick, 0, -0.12 * kick)
      this.rot('UpperArm.R', -0.06 * kick, 0, 0.42 * kick - 0.1 * flap2 * kick)
      this.rot('Forearm.R', -0.34 * kick + 0.08 * flap2 * kick, 0, 0.12 * kick)
      this.rot('Hips', 0, 0.025 * flap * kick, 0.03 * flap2 * kick)
      this.rot('Head', 0.02 * kick, 0.045 * flap2 * kick, 0.025 * flap * kick)
    } else {
      carry.struggle = 0
    }
  }

  updateLanding(dt) {
    if (!this.holder) return
    const land = this.landing
    land.t = Math.min(land.duration, land.t + dt)
    const p = land.t / land.duration
    if (p >= 1) {
      this.holder.scale.set(1, 1, 1)
      this.holder.position.y = this.pivotY
      return
    }
    const bounce = Math.sin(p * Math.PI) * (1 - p)
    this.holder.scale.set(1 + 0.07 * bounce, 1 - 0.1 * bounce, 1 + 0.05 * bounce)
    this.holder.position.y = this.pivotY - 0.035 * bounce
  }

  land() {
    this.landing.t = 0
  }

  // --- hit testing -------------------------------------------------------
  // Zones are named for what the viewer is touching, not for the mesh that was
  // hit: the ray lands on the body/skirt almost everywhere. Bone proximity wins
  // where two parts overlap, then a small table of height/width bands splits
  // the rest. `TAIL_TURN` is how far she turns to show the tail on request.
  classify(hit) {
    const point = hit.point
    const name = hit.object?.name || ''
    const at = (key) => this.bone(key)?.getWorldPosition(new THREE.Vector3())
    const head = at('Head')
    const hips = at('Hips')
    if (!head || !hips) return 'body'

    if (/tail/i.test(name)) return 'tail'
    for (const [key, radius] of [
      ['Curl', 0.085],
      ['CurlTip', 0.07],
    ]) {
      const bone = at(key)
      if (bone && bone.distanceTo(point) < radius) return 'curl'
    }
    for (const key of ['Fin.L', 'Fin.R', 'FinTip.L', 'FinTip.R']) {
      const bone = at(key)
      if (bone && bone.distanceTo(point) < 0.085) return 'fin'
    }
    for (const key of ['Hand.L', 'Hand.R']) {
      const hand = at(key)
      if (hand && hand.distanceTo(point) < 0.13) return 'hand'
    }

    // Head zones are measured in the head bone's own frame: the model is built
    // with a slight three-quarter turn, so world X would put the nose off-centre
    // and give one cheek a much larger area than the other.
    const headPos = head
    const toHead = new THREE.Quaternion()
    this.bone('Head').getWorldQuaternion(toHead).invert()
    const local = point.clone().sub(headPos).applyQuaternion(toHead)
    // Everything above the brow is the top of the head: this is where most
    // people pat, so it must never be read as a cheek.
    if (local.y > 0.055) return 'head'
    if (local.y > -0.085) {
      if (local.z < -0.06) return 'head' // back of the head, visible after a turn
      const across = Math.abs(local.x)
      if (across < 0.045) return 'face' // nose and mouth
      // The side locks hang in front of the cheeks. A touch that lands inside
      // the cheek box is still a cheek pinch; the rest of the hair is a pat.
      if (across < 0.12 && local.y < 0.02) return 'cheek'
      if (/hair/i.test(name)) return 'head'
      if (across < 0.24) return 'cheek'
      return 'head'
    }
    // Lower back: the whale tail lives behind her, so the hidden waist reads as
    // the tail and triggers the turn that exposes the real one.
    // The whale tail hangs behind her, where a front camera cannot reach it. The
    // centre of the skirt is the closest visible stand-in: touching it makes her
    // turn around and show the real tail.
    if (point.y > 0.62 && point.y < 0.90 && Math.abs(point.x) < 0.10) return 'tailTurn'
    if (point.y > 0.62 && point.y < 0.90) return 'skirt'
    if (point.y <= 0.62) return 'leg'
    return 'body'
  }
}
