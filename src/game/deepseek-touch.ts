import { MathUtils, Quaternion, Vector3, type Object3D, type Ray } from 'three'
import type { Contact, Hand } from './contact.ts'
import type { FacePose } from './deepseek-face.ts'
import type { HairCue } from './deepseek-hair.ts'
import type { DeepSeek } from './deepseek.ts'
import { ClothFold, DeepSeekSurface, contactOnly, grabbable, type Hit, type Zone } from './deepseek-surface.ts'

type Action = 'touch' | 'stroke' | 'pinch'
type Scene = Exclude<Zone, 'hand' | 'crown' | 'chest' | 'hip'>
type Beat = { label: string; seconds: number; pitch: number; turn: number; lean: number; fin: number }
const { clamp, smoothstep, lerp } = MathUtils

// One authoring table. Times in seconds, angles in radians. The two existing
// interactions (pat and offered palm) remain with Director and Palm.
export const responses: Record<Scene, Beat> = {
  cheek: { label: '脸颊', seconds: 1.34, pitch: 0.092, turn: -0.15, lean: -0.023, fin: -0.38 },
  fin: { label: '耳鳍', seconds: 1.18, pitch: 0.071, turn: 0.16, lean: -0.022, fin: -0.55 },
  curl: { label: '呆毛', seconds: 1.21, pitch: -0.14, turn: 0.07, lean: -0.039, fin: 0.63 },
  shoulder: { label: '肩膀', seconds: 1.16, pitch: 0.21, turn: 0.23, lean: 0.022, fin: 0.32 },
  sleeve: { label: '衣袖', seconds: 1.23, pitch: 0.28, turn: 0.21, lean: 0.028, fin: 0.27 },
  apron: { label: '腰腹围裙', seconds: 1.35, pitch: 0.34, turn: 0.08, lean: -0.045, fin: -0.27 },
  skirt: { label: '裙摆', seconds: 1.58, pitch: 0.32, turn: 0.19, lean: 0.026, fin: 0.24 },
  leg: { label: '小腿与鞋', seconds: 1.31, pitch: 0.35, turn: 0.13, lean: -0.025, fin: 0.27 },
  tail: { label: '鲸尾', seconds: 1.58, pitch: 0.14, turn: 0.46, lean: 0.024, fin: 0.55 },
}
const name = { touch: '轻触', stroke: '轻抚', pinch: '捏合' }
const x = new Vector3(1, 0, 0),
  y = new Vector3(0, 1, 0),
  z = new Vector3(0, 0, 1)
const v = new Vector3(),
  aim = new Vector3(),
  q = new Quaternion(),
  parent = new Quaternion()
const beat = (age: number, a: number, b: number, c: number, d: number) =>
  smoothstep(age, a, b) * (1 - smoothstep(age, c, d))

// Aim the original limb in actor space without changing any bone lengths.
function swing(actor: DeepSeek, bone: Object3D, axis: Vector3, angle: number) {
  bone.parent!.getWorldQuaternion(parent).invert().multiply(actor.quaternion)
  bone.quaternion.premultiply(q.setFromAxisAngle(v.copy(axis).applyQuaternion(parent), angle))
}
function bend(actor: DeepSeek, bone: Object3D, to: Vector3, weight: number) {
  bone.parent!.getWorldQuaternion(parent).invert().multiply(actor.quaternion)
  const from = v.copy(y).applyQuaternion(bone.quaternion)
  q.setFromUnitVectors(from, to.normalize().applyQuaternion(parent))
  bone.quaternion.slerp(q.multiply(bone.quaternion), weight)
}

// Side bends bring the opposite fingertips inward. Use a tapered envelope
// around the actual skirt in hip space; a hand above or in front is free.
function clearSkirt(actor: DeepSeek, side: string, sign: number, weight: number) {
  const bones = actor.bones,
    hip = bones.Hips
  let angle = 0
  for (const part of ['Middle03', 'Index03', 'Pinky03', 'Thumb03', 'Hand']) {
    hip.worldToLocal(bones[part + side].getWorldPosition(v))
    if (v.y >= 0 || Math.abs(v.z) > 0.253) continue
    const width = (0.229 - 0.291 * v.y) * Math.sqrt(Math.max(0, 1 - (v.z / 0.302) ** 2))
    angle = Math.max(angle, ((width - sign * v.x) / (0.304 - v.y)) * smoothstep(-v.y, 0, 0.07))
  }
  if (angle > 0) swing(actor, bones['UpperArm' + side], z, sign * Math.min(0.132, angle) * weight)
}

type Pointer = { hit: Hit; age: number; depth: number; point: Vector3; held: boolean }
type Reaction = {
  zone: Scene
  action: Action
  side: number
  age: number
  seconds: number
  shy: boolean
  repeat: boolean
  away: boolean
  source?: Hand | Pointer
  origin: Vector3
}

export class DeepSeekTouch {
  readonly surface: DeepSeekSurface
  readonly fold = new ClothFold()
  private actor: DeepSeek
  private senses: Contact
  private pointer?: Pointer
  private time = 0
  private lastPinch = -20
  private lastLine = -20
  private line?: string
  private current?: Reaction
  private pull = new Vector3()
  private space = 0
  private intensity = 1
  get active() {
    return !!this.current
  }
  get held() {
    return !!this.pointer?.held
  }
  get label() {
    const r = this.current
    // A visible reaction can finish after the hand has moved elsewhere.
    // The XR inspector should describe what this hand is touching now.
    if (r && this.senses.player.source !== 'desktop') {
      const h = r.source
      if (!h || 'point' in h || !h.present || h.hit?.zone !== r.zone || (r.action === 'pinch' && !h.grabbing))
        return ''
    }
    return r
      ? responses[r.zone].label + ' · ' + name[r.action] + (r.shy ? (r.repeat ? ' · 抗议' : ' · 害羞') : '')
      : ''
  }
  get turning() {
    const r = this.current
    return r?.zone === 'shoulder' && r.away && r.age > 0.28
  }
  constructor(actor: DeepSeek, senses: Contact) {
    this.actor = actor
    this.senses = senses
    this.surface = senses.surface = new DeepSeekSurface(actor)
  }
  reset() {
    this.pointer = this.current = this.line = undefined
    this.lastPinch = this.lastLine = -20
    this.space = 0
    this.fold.reset()
  }
  takeLine() {
    const text = this.line
    this.line = undefined
    return text
  }
  press(hit: Hit, ray: Ray) {
    if (!grabbable(hit.zone) || !this.senses.enabled) return
    this.pointer = {
      hit,
      age: 0,
      depth: ray.origin.distanceTo(hit.point),
      point: hit.point.clone(),
      held: false,
    }
  }
  drag(ray: Ray) {
    const p = this.pointer
    if (!p?.held) return false
    ray.at(p.depth, p.point)
    if (p.point.distanceTo(p.hit.point) > 0.135) this.release(false)
    return true
  }
  release(tap: boolean) {
    const p = this.pointer
    this.pointer = undefined
    if (!p) return false
    if (tap && !p.held) this.trigger(p.hit, 'touch')
    return true
  }
  trigger(hit: Hit, action: Action, source?: Hand | Pointer) {
    const { zone, side } = hit
    if (zone === 'crown' || zone === 'hand' || contactOnly(zone) || !this.senses.enabled) return
    const prior = this.current
    const pinch = action === 'pinch'
    if (pinch && !grabbable(zone)) return
    if (
      prior &&
      ((prior.age < 0.18 && !pinch) ||
        (prior.shy && prior.age < 2.1) ||
        (prior.action === 'pinch' && prior.age < 0.76) ||
        (prior.zone === zone && prior.action === action && prior.age < 0.71))
    )
      return
    const shy = zone === 'apron' && pinch
    const repeat = shy && this.time - this.lastPinch < 7
    if (shy) this.lastPinch = this.time
    if (zone === 'apron' && (!source || 'point' in source)) this.senses.apron(action, side)
    const head = this.actor.bones.Head
    const toward = v.subVectors(this.senses.player.head, head.getWorldPosition(aim)).normalize()
    const away = toward.dot(aim.setFromMatrixColumn(head.matrixWorld, 2).normalize()) < 0.76
    const origin = source
      ? 'point' in source
        ? source.point
        : source.pointing
          ? source.index
          : source.palm
      : hit.point
    this.current = {
      zone,
      action,
      side,
      age: 0,
      away,
      shy,
      repeat,
      source,
      origin: origin.clone(),
      seconds: shy ? 2.28 : zone === 'shoulder' && away ? 2.05 : responses[zone].seconds,
    }
    if (pinch) this.fold.grab(hit)
  }
  step(dt: number, available: boolean, reduced: boolean) {
    this.time += dt
    this.intensity = reduced ? 0.24 : 1
    if (!available || !this.senses.enabled || this.senses.embracing || dt > 0.25) {
      this.pointer = this.current = this.line = undefined
      this.fold.update(dt)
      return
    }
    const p = this.pointer
    if (p && !p.held && (p.age += dt) >= 0.29) {
      p.held = true
      this.trigger(p.hit, 'pinch', p)
    }
    for (const hand of [this.senses.left, this.senses.right]) {
      if (hand.present && hand.hit && hand.action) this.trigger(hand.hit, hand.action, hand)
    }
    const r = this.current
    let pull: Vector3 | undefined
    if (r) {
      r.age += dt
      if (r.age >= r.seconds) this.current = undefined
      // Leave the first beat for the startle. Never queue stale lines for later.
      if (r.shy && r.age >= 0.42 && r.age - dt < 0.42 && this.time - this.lastLine > 2.35) {
        this.line = r.repeat ? '喂！本鲸鱼是流线型的，不许再捏了。' : '那、那是围裙的褶子。我才没胖。'
        this.lastLine = this.time
      }
      const owner = r.source
      if (r.action === 'pinch' && owner && r.age < 1.24) {
        const hand =
          'point' in owner
            ? owner === this.pointer
              ? owner.point
              : undefined
            : owner.present && owner.grabbing
              ? owner.pointing
                ? owner.index
                : owner.palm
              : undefined
        if (hand && hand.distanceTo(r.origin) < 0.14)
          pull = this.pull.subVectors(hand, r.origin).applyQuaternion(q.copy(this.actor.quaternion).invert())
        else r.source = undefined
      }
    }
    this.fold.update(dt, reduced ? undefined : pull)
    this.space = MathUtils.damp(this.space, pull ? 1 : 0, pull ? 16 : 7, dt)
  }
  // Eyes lead the head. The hands arrive later still. Return to the authored
  // listening clip between gestures, without touching the visitor's camera.
  pose(head: Object3D, chest: Object3D, spine: Object3D) {
    const r = this.current
    if (!r) return
    const b = responses[r.zone],
      t = r.age,
      s = r.side
    const w = this.weight(r)
    const look = beat(t, 0.04, 0.27, r.seconds * 0.4, r.seconds * 0.91) * this.intensity
    const shrug = r.zone === 'shoulder' && !r.away
    const peek = r.shy ? beat(t, 0.31, 0.73, r.repeat ? 0.74 : 1.12, 1.68) * this.intensity : 0
    const check = r.shy ? beat(t, 0.045, 0.26, 0.38, 0.76) * this.intensity : look
    const back = r.away && r.zone === 'shoulder'
    const turn = back ? 0.53 : shrug ? 0.14 : b.turn
    head.rotation.y = lerp(head.rotation.y, turn * s, check * (back ? 1 - smoothstep(t, 0.31, 0.69) : 1))
    head.rotation.x = lerp(head.rotation.x, shrug ? 0.135 : b.pitch, check)
    // On the second approach she looks up and shakes her head once.
    // Start with the same flinch so the direction change has a lead-in.
    const shake = Math.sin((t - 0.46) * 12.6) * beat(t, 0.43, 0.58, 0.89, 1.19)
    head.rotation.y = lerp(head.rotation.y, -s * (r.repeat ? 0.16 * shake : 0.28), peek)
    head.rotation.x += peek * (r.repeat ? -0.081 : 0.13)
    head.rotation.z += s * (r.shy ? -0.097 * w : r.zone === 'cheek' ? 0.119 * w : -0.042 * w)
    chest.rotation.x += r.shy ? -0.105 * w + 0.047 * peek : b.lean * w
    chest.rotation.y += s * (r.shy ? 0.12 * w : turn * 0.24 * look)
    spine.rotation.z += s * (r.zone === 'leg' ? 0.056 : 0.024) * w
  }
  private weight(r: Reaction) {
    const { age: t, seconds: d } = r
    return this.intensity * (r.action === 'stroke' ? 0.74 : 1) * beat(t, 0, 0.129, d * 0.27, d * 0.89)
  }
  hair(base: HairCue): HairCue {
    const r = this.current
    if (!r) return base
    const w = this.weight(r),
      kick = beat(r.age, 0, 0.115, 0.142, 0.46) * this.intensity
    return {
      ...base,
      fins: lerp(base.fins ?? 0, r.repeat ? 0.9 : r.shy ? -0.84 : responses[r.zone].fin, w),
      curl: clamp(
        (base.curl ?? 0) +
          kick * (r.zone === 'curl' ? 1.32 : 0.75) +
          (r.repeat ? 0.38 : r.shy ? -0.71 : -0.32) * w,
        -1,
        1.25,
      ),
      tilt: clamp((base.tilt ?? 0) + r.side * w * (r.zone === 'fin' ? -1 : 0.32), -1, 1),
    }
  }
  face(pose: FacePose) {
    const r = this.current
    if (!r) return pose
    const t = r.age,
      w = this.weight(r),
      s = r.side
    const fast = beat(t, 0, 0.077, 0.101, 0.224) * this.intensity
    const shy = r.shy
    const check = beat(t, 0, 0.08, shy ? 0.31 : 0.27, shy ? 0.62 : 0.69) * this.intensity
    const linger = beat(t, 0.15, 0.49, 0.92, r.seconds) * this.intensity
    const avert = shy && !r.repeat ? beat(t, 0.32, 0.58, 1.02, 1.48) * this.intensity : 0
    pose.LookSide = lerp(pose.LookSide ?? 0, s * (r.zone === 'shoulder' ? 0.8 : 0.45), check)
    pose.LookSide = lerp(pose.LookSide, -s * 0.74, avert)
    if (r.repeat) pose.LookSide = lerp(pose.LookSide, 0, beat(t, 0.35, 0.58, 1.21, 1.6) * this.intensity)
    pose.LookDown = Math.max(
      pose.LookDown ?? 0,
      check * (r.zone === 'curl' ? 0 : shy ? 0.92 : 0.56),
      avert * 0.48,
    )
    if (shy || r.zone === 'cheek')
      pose.Blush = Math.max(pose.Blush ?? 0, linger * (r.repeat ? 0.38 : shy ? 0.88 : 0.48))
    // DeepSeek's pressed-lip target also raises the corners. Reserve that
    // awkward smile for the first beat.
    if (r.repeat) pose['Lip.Tense'] = fast * 0.35
    else if (shy) pose['Lip.Tense'] = Math.max(w * 0.66, linger * 0.52)
    for (const side of ['L', 'R'] as const) {
      const near = (side === 'L') === s > 0
      const blink = shy ? 0.89 : r.zone === 'cheek' || r.zone === 'fin' ? (near ? 0.98 : 0.32) : 0.38
      pose[`Blink.${side}`] = Math.max(pose[`Blink.${side}`] ?? 0, fast * blink)
      pose[`Brow.Lift.${side}`] =
        (pose[`Brow.Lift.${side}`] ?? 0) + fast * 0.6 + (near && r.repeat ? 0.56 : 0) * linger
      pose[`Brow.Inner.${side}`] = (pose[`Brow.Inner.${side}`] ?? 0) + (shy && !r.repeat ? 0.79 : 0.18) * w
      pose[`Lid.Soft.${side}`] = (pose[`Lid.Soft.${side}`] ?? 0) + linger * (shy && !r.repeat ? 0.56 : 0.19)
      if (r.repeat) pose[`Lid.Wide.${side}`] = linger * 0.63
      if (shy) pose[`Lip.Smile.${side}`] = (pose[`Lip.Smile.${side}`] ?? 0) * (1 - w)
    }
    return pose
  }
  settle() {
    const r = this.current
    if (!r) return
    const actor = this.actor,
      b = actor.bones,
      s = r.side,
      t = r.age,
      w = this.weight(r)
    const id = s > 0 ? 'L' : 'R'
    if (r.zone === 'shoulder' || r.zone === 'sleeve') {
      const shrug = beat(t, 0, 0.124, 0.166, 0.58) * this.intensity
      swing(actor, b['Shoulder' + id], z, s * 0.105 * shrug)
      swing(actor, b['UpperArm' + id], x, -0.1 * w)
    }
    if (r.zone === 'fin' && b['Fin' + id]) swing(actor, b['Fin' + id], z, -s * 0.19 * w)
    if (r.zone === 'tail' || r.shy) {
      for (let i = 2; i <= 4; i++) {
        const a = t - 0.071 * (i - 2)
        const swish = beat(a, 0, 0.19, 0.52, 1.29) * Math.sin(a * 6.8)
        swing(actor, b['Tail' + i], y, s * (r.zone === 'tail' ? 0.14 : 0.093) * swish * this.intensity)
      }
    }
    if (r.shy) {
      // Opposite arm comes up outside the skirt. While the visitor is still
      // holding the cloth, leave space for their fingers in the middle.
      const free = s > 0 ? 'R' : 'L'
      const lift = beat(t, 0.1, 0.58, 1.36, 2.13) * this.intensity
      const cover = beat(t, 0.29, 0.81, 1.18, 1.91) * this.intensity * (1 - 0.52 * this.space)
      bend(actor, b['UpperArm' + free], aim.set(-s * 0.26, -1, 0.53), lift)
      bend(actor, b['Forearm' + free], aim.set(s * (0.03 + 0.7 * cover), -0.54 + 0.28 * cover, 0.92), lift)
      bend(actor, b['Hand' + free], aim.set(0.97 * s, -0.42, -0.053), cover)
    }
    const protect = beat(t, 0, 0.13, r.seconds - 0.22, r.seconds)
    clearSkirt(actor, 'L', 1, protect)
    clearSkirt(actor, 'R', -1, protect)
  }
}
