import { Group, MathUtils, Mesh, Object3D, Vector3, Quaternion } from 'three'
import { Tea, sofa } from './tea.ts'
import type { Guitar } from './guitar'
import { Palm } from './palm.ts'
import { Gesture } from './gesture.ts'
import { HeadTilt } from './tilt.ts'
import type { Stars } from './stars'
import { Gait } from './gait.ts'
import { Motion } from './motion.ts'
import { Contact } from './contact.ts'
import { DeepSeekTouch } from './deepseek-touch.ts'
import { PartArbitration } from './part-arbitration.ts'
import { FinObserver } from './fin-observation.ts'
import { DeepSeek } from './deepseek.ts'
import { layerFace, mouthCueFromAccent, DeepSeekPerformance } from './deepseek-performance.ts'
import type { EventName, Mood } from './home'

const { damp, clamp } = MathUtils
const up = new Vector3(0, 1, 0),
  front = new Vector3(0, 0, 1)
const forearm = new Vector3(-0.031, -0.264, 0.062).normalize()
const shoulder = new Vector3(-0.044, -0.276, 0).normalize()
const reach = new Vector3(-0.031, -0.076, 0.264).normalize()
const closeReach = new Vector3(0.008, -0.239, 0.134).normalize()
const offer = new Vector3(0.023, -0.216, 0.167).normalize()
const sideAxis = new Vector3(1, 0, 0)
const elbow = new Quaternion(),
  wrist = new Quaternion(),
  goal = new Quaternion(),
  waveTarget = new Vector3()
const angle = (d: number) => Math.atan2(Math.sin(d), Math.cos(d))

const smoothLids = (sip: number) => MathUtils.smoothstep(sip, 0.91, 0.996)
const envelope = (age: number, duration: number) =>
  age < 0 || age > duration ? 0 : Math.min(1, age * 5, (duration - age) * 3.2)

// Immediate, local body language continues even if speech or the network stops.
export class Body {
  costume?: import('../world/wardrobe').Costume
  private bones: Record<string, Object3D> = {}
  readonly gait: Gait
  readonly palm = new Palm()
  readonly senses = new Contact()
  touches?: DeepSeekTouch
  setTouchEnabled(enabled: boolean) {
    this.senses.enabled = enabled
    this.senses.reset()
    this.touches?.reset()
    if (!enabled) {
      this.motion.stop()
      this.cancelHandOffer()
      this.palm.stop()
      this.patted = false
    }
  }
  get touchable() {
    return this.senses.enabled && this.senses.player.source !== 'lost' && !this.costume && !this.holding &&
      !this.patted && !this.senses.embracing && this.motion.free && this.gait.weight < .08 &&
      this.greeting < .03 && this.showing < .03 && this.palm.reach < .03
  }
  readonly motion = new Motion(this)
  readonly gesture = new Gesture()
  private readonly parts = new PartArbitration()
  readonly fins = new FinObserver()
  readonly performance = new DeepSeekPerformance(this.fins)
  private tilt = new HeadTilt()
  sky?: Stars
  private metAt = -20
  tea?: Tea
  guitar?: Guitar
  get seated() {
    return !!(this.tea || this.guitar)
  }
  private clock = 0
  private gaze = 0
  private nodAngle = 0
  private heardAt = -10
  private interest = new Vector3()
  private noticedAt = -10
  private focus: 'pointed' | 'carried' | 'mentioned' = 'pointed'
  songTime = 0
  private signalAt = -10
  private signal?: EventName
  private nextBlink = 1.45
  private nextLook = 0.6
  private lookX = 0
  private lookY = 0
  private spring = 0
  private velocity = 0
  private happy = 0
  private empathy = 0
  private delight = 0
  private question = 0
  private energy = 0
  private roll = 0
  private mouth = 0
  private vowel = 0.28
  rounding = 0.28
  private shore = 0
  private resting = 0
  private lookBackUntil = 0
  private pivot = 0
  private greeting = 0
  private contact = 0
  private atWater = 0
  footfall = false
  patted = false
  showing = 0
  compact = false
  view?: 'rail' | 'shore' | 'glance'
  mood: Mood = 'soft'
  holding = false
  listening = false
  speaking = false
  waiting = false
  amplitude = 0
  readonly root: Group
  constructor(root: Group) {
    this.root = root
    this.gait = new Gait(root)
    this.bindAvatar()
    this.bones.Head.scale.set(1.133, 1.064, 1.058)
    if (!(root instanceof DeepSeek)) this.bones.Chest.scale.x = 0.905
  }
  bindAvatar() {
    this.touches?.reset()
    if (this.root instanceof DeepSeek) {
      this.gait.bindRig(this.root.bodyRig)
      this.senses.reset()
      this.touches = new DeepSeekTouch(this.root, this.senses)
    }
    this.bones = {}
    this.root.traverse((o) => { this.bones[o.name] ??= o })
  }
  notice(spot: Vector3, focus: 'pointed' | 'carried' | 'mentioned') {
    this.interest.copy(spot)
    this.focus = focus
    this.noticedAt = this.clock
    this.lookBackUntil = this.clock + 2.2
  }
  stopLooking() {
    this.noticedAt = -10
  }
  // A cut between rooms ends the physical interaction at the previous
  // location. Within a room, arms still settle naturally after a release.
  relocate() {
    this.touches?.reset()
    this.motion.stop(true)
    this.senses.reset()
    this.performance.reset()
    this.parts.reset()
    this.mouth = 0
    this.vowel = .28
    if (this.root instanceof DeepSeek) this.root.hair.reset()
    this.guitar = undefined
    this.stopLooking()
    this.gait.stop('relocate')
    this.palm.stop()
    this.palm.reach = this.palm.curl = 0
    this.gesture.reset()
    this.sky = this.view = this.signal = undefined
    this.patted = this.footfall = false
    this.greeting = this.showing = this.contact = this.resting = this.shore = 0
    this.signalAt = this.metAt = this.heardAt = -10
    this.lookBackUntil = 0
    this.tilt.update(0)
  }
  acknowledge() {
    if (this.clock - this.heardAt > 2.1 && !this.speaking && !this.patted) this.heardAt = this.clock
  }
  cancelHandOffer() {
    if (this.signal === 'five') this.signal = undefined
    if (this.motion.invitingHand) this.motion.stop()
  }
  acceptsHighFive(side: 'L' | 'R') {
    if (!this.senses.enabled || this.senses.player.source === 'lost' || this.guitar || this.holding ||
        this.palm.offered || this.gait.moving || this.gait.weight > .08 || this.senses.embracing) return false
    if (this.motion.active) return this.motion.acceptsTap(side)
    // The authored invitation lifts only her right arm (rig L). A wave,
    // a hand offered for holding, and the fading pose are not invitations.
    const age = this.clock - this.signalAt
    return side === 'L' && this.signal === 'five' && age >= .38 && age < 4.5 && this.greeting > .8
  }
  react(signal: EventName) {
    if ((signal === 'five' || signal === 'palm') && !this.senses.enabled) return false
    if (signal === 'hand') {
      if (!this.acceptsHighFive('L') && !this.acceptsHighFive('R')) return false
      this.motion.tapHand()
    }
    this.stopLooking()
    this.gesture.release()
    if (signal === 'palm') this.palm.invite()
    else this.palm.stop()
    this.signal = signal
    this.atWater = 0
    this.signalAt = this.clock
    this.lookBackUntil = this.clock + 3.24
    return true
  }
  position(name: string, out: Vector3) {
    const live = this.root instanceof DeepSeek ? this.root.bones[
      name === 'ShoeR' ? 'FootL' : name === 'ShoeL' ? 'FootR' : name
    ] : undefined
    return (this.costume?.point(name) ?? live ?? this.bones[name]).getWorldPosition(out)
  }
  handCenter(side: string, out: Vector3) {
    const name = 'Hand' + side
    const joint = this.costume?.point(name)
    if (joint) return joint.localToWorld(out.set(side === 'R' ? 0.068 : -0.068, 0, 0))
    if (this.root instanceof DeepSeek)
      return this.root.bones[side === 'R' ? 'HandL' : 'HandR'].localToWorld(out.set(0, .054, 0))
    return this.bones[name].localToWorld(out.set(0, -0.067, 0))
  }
  private shape(name: string, key: string, value: number) {
    const mesh = this.bones[name] as Mesh
    mesh.morphTargetInfluences![mesh.morphTargetDictionary![key]] = MathUtils.clamp(value, 0, 1)
  }
  update(dt: number, eyes: Vector3, still = false, headRoll?: number, floor = eyes.y - 1.537) {
    this.clock += dt
    const b = this.bones,
      t = this.clock,
      age = t - this.signalAt
    const gait = this.gait
    const senses = this.senses
    senses.player.desktop(eyes, this.root.position)
    const skeleton = this.root instanceof DeepSeek ? this.root.bones : b
    skeleton.Spine.localToWorld(senses.center.set(0, 0.032, 0.006))
    skeleton.Hips.getWorldQuaternion(senses.rotation)
    senses.update(
      dt,
      !this.seated && !this.sky && !this.costume && !gait.stroll && senses.player.source !== 'lost' &&
        !this.holding && !this.palm.offered && (!gait.moving || this.motion.active),
    )
    gait.step(dt, [eyes.x, floor, eyes.z], this.motion.clearance, this.motion.backing)
    this.motion.update(dt, eyes)
    const reaction = this.touches
    reaction?.step(dt, this.touchable, still)
    const walking = gait.weight
    const signal = (name: EventName, d = 1.76) => (this.signal === name ? envelope(age, d) : 0)
    this.contact = damp(this.contact, this.patted ? 1 : 0, 10, dt)
    this.greeting = damp(this.greeting, signal('five', 4.84) * (1 - walking), 8, dt)
    this.showing = damp(this.showing, signal('pick', 4.58) * (1 - walking), 6, dt)
    const pat = Math.max(this.contact, signal('pat', 1.55)),
      wave = signal('wave', 2.08) * (1 - walking),
      touch = signal('hand')
    const dx = eyes.x - this.root.position.x,
      dz = eyes.z - this.root.position.z
    const dist = Math.max(0.21, Math.hypot(dx, dz))
    const since = t - this.noticedAt
    const aside = this.focus === 'mentioned'
    const glanceAt = gait.moving ? 0 : envelope(since, aside ? 1.39 : 2.02)
    const attention =
      glanceAt > 0 ||
      this.holding ||
      this.listening ||
      this.speaking ||
      this.waiting ||
      this.patted ||
      this.greeting > 0.05 ||
      this.palm.offered
    if (attention) this.lookBackUntil = t + 2.38
    const seated = this.seated,
      drop = seated ? sofa.drop : 0
    if (this.signal === 'five' && (gait.moving || this.motion.active || senses.player.source === 'lost'))
      this.signal = undefined
    if (this.palm.offered && (dist > 2.2 || gait.moving)) this.palm.stop()
    this.palm.update(dt, b.Chest, this.compact, eyes.y - this.root.position.y + drop)
    if (this.palm.met) this.metAt = t
    const meeting = still ? 0 : envelope(t - this.metAt, 1.15)
    // Shift onto one foot before tapping the wet sand with the other. Time
    // from arrival, not from the request: the walk can be of any length.
    const tapping =
      this.signal === 'tide' &&
      !seated &&
      !still &&
      !attention &&
      !gait.moving &&
      this.root.position.z > 17.1
    this.footfall = tapping && this.atWater < 1.45 && this.atWater + dt >= 1.45
    if (tapping) this.atWater += dt
    const step = tapping
      ? MathUtils.smoothstep(this.atWater, 0.63, 1.1) *
        (1 - MathUtils.smoothstep(this.atWater, 1.1, 1.46))
      : 0
    const shift = tapping
      ? MathUtils.smoothstep(this.atWater, 0.39, 0.81) *
        (1 - MathUtils.smoothstep(this.atWater, 1.45, 2.05))
      : 0
    this.tea?.update(dt, attention || age < 2.3, still)
    this.guitar?.update(still, dt)
    const sip = this.tea?.sip ?? 0
    const stargazing = this.sky?.looking && !this.listening && !this.patted
    const shared = this.view && (this.lookBackUntil < t || stargazing) && !gait.moving && !reaction?.active
    const glance = shared && this.view === 'glance'
    const sea = shared && !glance
    this.shore = damp(this.shore, sea ? 1 : 0, 4, dt)
    const toward = Math.atan2(dx, dz)
    // The eyes acquire the object first. Let the shoulders catch up only
    // when it is across the room, then turn back to the visitor.
    const tx = this.interest.x - this.root.position.x,
      tz = this.interest.z - this.root.position.z
    const relative = glanceAt ? angle(Math.atan2(tx, tz) - toward) : 0
    // A passing mention only needs a sidelong glance. Keep her face
    // visible while she talks, even when the guitar is behind her.
    const offset = aside ? clamp(relative, -0.61, 0.61) : relative
    const rotate =
      this.focus === 'carried' || still
        ? 0
        : offset * (aside ? 0.31 : 1) * envelope(since - 0.175, aside ? 1.05 : 1.7)
    const desired = sea ? (this.view === 'rail' ? 0.011 : stargazing ? -0.528 : -0.41) : toward + rotate
    const delta = angle(desired - this.root.rotation.y)
    // While at rest she can let a visitor pass out of sight. Calling her,
    // talking, looking at a prop or tapping from behind restores attention.
    const idle = !!reaction && !this.costume && !still && !attention && !sea && !glance &&
      !seated && !this.motion.active && !gait.moving && !gait.stroll && this.lookBackUntil < t
    const settle = reaction?.active && !reaction.turning
    const nearby = dist < 4.75 && Math.abs(eyes.y - this.root.position.y - 1.5) < 1.16
    const turn =
      !settle && (!idle || reaction?.turning) &&
      !seated &&
      !gait.moving &&
      !gait.onSteps &&
      (sea || nearby || gait.stroll?.waiting) &&
      Math.abs(delta) > (sea ? 0.003 : 0.135)
    if (turn) this.root.rotation.y += clamp(delta, -1.95 * dt, 1.95 * dt)
    this.pivot = damp(this.pivot, turn && Math.abs(delta) > 0.25 ? 1 : 0, 12, dt)
    this.resting = damp(
      this.resting,
      sea && this.view === 'rail' && Math.abs(delta) < 0.52 ? 1 : 0,
      5,
      dt,
    )
    const rest = this.resting
    const free =
      !reaction?.active &&
      !still &&
      !seated &&
      !sea &&
      !this.patted &&
      !this.palm.offered &&
      !this.motion.active &&
      !stargazing &&
      !this.listening &&
      walking < 0.05 &&
      this.greeting < 0.01 &&
      this.showing < 0.01 &&
      age > 1.1
    this.gesture.update(dt, free)
    const together =
      free &&
      !attention &&
      !this.view &&
      !this.sky &&
      !this.gesture.amount &&
      !this.songTime &&
      age > 2.3 &&
      dist > 0.64 &&
      dist < 2.52 &&
      nearby &&
      Math.abs(delta) < 0.18
    const answer = this.tilt.update(dt, together ? headRoll : undefined)
    const lookDown =
      0.3 * sip +
      0.69 * meeting +
      this.showing * Math.max(0, Math.sin(Math.min(1, age / 2.53) * Math.PI)) +
      (this.signal === 'tide' && !attention ? signal('tide', 5.2) * (0.4 + 0.57 * (1 - walking)) : 0)
    const playing = !attention && !glanceAt && this.guitar ? this.guitar.gaze : 0
    const peek =
      !reaction?.active && !playing && !attention && !answer && !still && !gait.moving && Math.sin(0.8 * t + 0.6) > 0.961
    const wander = idle && !answer && !reaction?.active
      ? MathUtils.smoothstep(Math.sin(.87*t-.96)+.31*Math.sin(1.34*t),.53,1.13) : 0
    const track = idle && !reaction?.turning ? 1-MathUtils.smoothstep(Math.abs(delta), .81, 1.56) : 1
    const headAngle = glanceAt
      ? angle(delta - rotate + offset * glanceAt)
      : MathUtils.lerp(delta * track * (1-wander), this.guitar?.glance ?? delta, playing)
        + wander * (.32 * Math.cos(.37*t) - .09)
    this.gaze = damp(
      this.gaze,
      ((nearby || glanceAt) && !gait.moving ? clamp(headAngle, -0.674, 0.674) : 0) +
        (glance ? -0.65 : peek ? -0.213 : 0) -
        0.238 * this.shore,
      8,
      dt,
    )
    let pitch = gait.moving
      ? 0.124
      : !nearby || sea
        ? 0.047
        : clamp(Math.atan2(this.root.position.y + 1.519 - drop - eyes.y, dist), -0.389, 0.54)
    if (this.sky && stargazing) {
      const { streak, lift } = this.sky
      pitch -= lift * (0.384 + streak.w * (streak.y - 0.285))
      this.gaze += lift * streak.w * (0.528 - streak.x) * dt * 6
    }
    if (glanceAt) {
      const down = this.root.position.y + 1.519 - drop - this.interest.y
      const look = clamp(Math.atan2(down, Math.hypot(tx, tz)), -0.435, aside ? 0.34 : 0.645)
      pitch += (look - pitch) * glanceAt
    }
    pitch = MathUtils.lerp(pitch, 0.535, playing)
    if (idle) pitch = MathUtils.lerp(.08 + .11*wander, pitch, track * (1 - wander))
    const breath = still ? 0 : Math.sin(t * 1.83)
    const talk = this.speaking ? 1 : 0
    const lean = this.listening ? 0.08 : this.holding ? 0.038 : 0
    const groove =
      this.songTime > 0 && !attention && !walking && !still
        ? Math.sin(((this.songTime - 0.261) * Math.PI * 82) / 60)
        : 0
    const sway = still
      ? 0
      : 0.026 * Math.sin(0.966 * t) + 0.011 * breath + 0.025 * (this.guitar?.sway ?? groove)
    this.happy = damp(
      this.happy,
      Math.max(
        pat,
        wave,
        Math.abs(answer) * 5,
        0.73 * this.palm.curl,
        this.mood === 'smile' || this.mood === 'bright' ? 1 : 0.22,
      ),
      5,
      dt,
    )
    this.empathy = damp(this.empathy, this.mood === 'care' ? 1 : 0, 6, dt)
    this.delight = damp(this.delight, this.mood === 'bright' ? 1 : 0, 6, dt)
    this.question = damp(this.question, this.waiting || this.mood === 'think' ? 1 : 0, 7, dt)
    this.energy = damp(
      this.energy,
      Math.max(talk, signal('tea'), signal('music'), signal('chime')),
      6,
      dt,
    )
    this.roll = damp(
      this.roll,
      pat * 0.178 + lean * 0.93 + this.empathy * 0.081 + wave * 0.109 + sway + answer,
      5,
      dt,
    )
    // Follow the visitor's hesitation. Ease back up more slowly than the dip.
    const beat = t - this.heardAt
    const dip =
      still || beat >= 0.73
        ? 0
        : 0.136 * (MathUtils.smoothstep(beat, 0, 0.245) - MathUtils.smoothstep(beat, 0.245, 0.73))
    const nod = still
      ? 0
      : 0.033 * groove * groove +
        this.energy * 0.028 * Math.sin(t * 5.25) +
        0.014 * breath +
        dip * (1 - sip)
    this.nodAngle = damp(
      this.nodAngle,
      pitch * 0.77 * (1 - sip) +
        sip * 0.106 +
        pat * 0.283 +
        nod +
        (this.waiting ? 0.066 : 0) +
        lookDown * 0.284,
      8,
      dt,
    )
    // Move the chin forward to meet the cup, without lifting the gaze.
    const chin = 0.372 * sip
    b.Neck.rotation.x = this.nodAngle * 0.19 + chin
    b.Head.rotation.set(this.nodAngle - chin, this.gaze * 0.82 * (1 - sip) - lookDown * 0.149, this.roll)
    // Pelvis-chest counter-rotation and lateral weight transfer during walks.
    const walkTwist = seated ? 0 : gait.sway * 0.072
    const idleShift = still ? 0 : 0.015 * Math.sin(t * 0.708)
    b.Spine.rotation.set(
      // While playing, keep the instrument resting on the skirt. Answer
      // with the neck and eyes instead of leaning the torso into the lap.
      damp(b.Spine.rotation.x, this.guitar ? 0 : lean + pat * 0.065 + 0.11 * rest + walking * 0.04, 5, dt),
      sway * 0.477 - walkTwist * 0.62,
      -sway * 0.32 - gait.sway * 0.022,
    )
    b.Chest.position.y = 0.178 + 0.0046 * breath
    b.Chest.rotation.set(-0.014 * breath, this.gaze * 0.151 - walkTwist * 0.85, sway * 0.399 + gait.sway * 0.032)
    b.Hips.position.x = idleShift + gait.sway * 0.022 - 0.046 * shift
    b.Hips.position.y = 0.876 + gait.lift - drop
    b.Hips.rotation.y = seated ? 0 : 0.051 + this.gaze * 0.098 + walkTwist
    this.motion.upper(b.Head, b.Chest, b.Hips, eyes)
    const feedback = reaction && senses.kind !== 'wrap' ? 0 : senses.reaction
    if (feedback && !this.motion.fit.touching) {
      const pinch = senses.kind === 'pinch'
      const wrap = senses.kind === 'wrap'
      b.Chest.rotation.x += feedback * (pinch ? -0.125 : wrap ? 0.073 : -0.034)
      b.Chest.rotation.y += feedback * senses.side * (pinch ? 0.14 : 0.057)
      b.Head.rotation.x += feedback * (wrap ? 0.086 : 0.17)
      b.Head.rotation.z -= feedback * (pinch ? 0.112 : 0.054) * (senses.side || 1)
    }
    reaction?.pose(b.Head, b.Chest, b.Spine)
    b.Skirt.rotation.z = sway * 0.57 + gait.sway * 0.045
    this.shape('Skirt', 'sit', seated ? 1 : 0)
    if (seated) {
      // Leave the bag on the next cushion. Keep its clasp and souvenir in
      // the same place while DeepSeek shifts her weight and lifts the cup.
      b.Bag.position.set(0.42 - b.Hips.position.x, 0.124, 0.269)
      b.Bag.rotation.set(-0.12, -0.25, 0.12)
    } else {
      b.Bag.position.set(0.146, 0.099, 0.105)
      b.Bag.rotation.set(-0.012 + 0.028 * breath + 0.126 * gait.sway, 0, 0)
    }
    let leftTrack = 0, rightTrack = 0
    for (const s of [-1, 1]) {
      const side = s > 0 ? 'R' : 'L'
      const hi = s < 0 ? wave : 0
      const fold = s < 0 ? this.energy : touch
      // Keep a slight relaxed asymmetry when idle and bend the forward-swinging
      // elbow organically instead of swinging straight locked rods.
      const idleBias = still ? 0 : s < 0 ? 0.035 : -0.012
      // Opposite-phase arm swing so left arm counters left leg (never pacing same-side).
      const armSwing = -s * gait.sway * 0.34
      const elbowLag = Math.max(0, -armSwing) * 0.42
      const upper = b['Upper' + side],
        lower = b['Lower' + side],
        palm = b['Hand' + side]
      upper.rotation.set(
        -0.025 - s * sway - 0.14 * fold + armSwing - 0.28 * hi,
        0.065 * s + walkTwist * 0.35,
        s * (0.128 + 0.012 * breath + hi * 0.66 + fold * 0.042),
      )
      lower.rotation.set(
        -0.125 - idleBias - fold * (0.51 + 0.19 * Math.sin(t * 3.4)) - 0.14 * walking - elbowLag,
        -0.062 * s,
        s * (-0.048 + fold * 0.032),
      )
      palm.rotation.set(-0.10 - 0.04 * idleBias, -0.08 * s, -s * fold * 0.136)
      this.gesture.pose(s, this.compact, upper, lower, palm)
      this.tea?.pose(s, upper, lower, palm)
      if (s > 0 && stargazing && this.sky?.point) {
        const w = this.sky.point
        upper.rotation.x = MathUtils.lerp(upper.rotation.x, -1.667, w)
        upper.rotation.z += 0.217 * w
        lower.rotation.x = MathUtils.lerp(lower.rotation.x, -0.262, w)
        palm.rotation.set(-0.321 * w, 0.748 * w, -0.186 * w)
      }
      if (rest > 0.001) {
        // The top of the hand rail is 1.047 m above the balcony floor.
        upper.rotation.x += (-0.676 + 0.018 * breath - 0.002 * s - upper.rotation.x) * rest
        lower.rotation.x += (-0.769 - lower.rotation.x) * rest
        palm.rotation.set(-0.128 + 0.321 * rest, 1.665 * s * rest, -0.06 * s * rest)
      }
      if (hi > 0) {
        // Lead with the upper arm, lag the forearm and wrist for natural follow-through
        // while keeping shoulder elevation modest so the sleeve seam stays clean.
        const wLead = Math.sin(age * 6.8)
        const wMid = Math.sin(age * 6.8 - 0.55)
        const wTip = Math.sin(age * 6.8 - 1.05)
        waveTarget.set(0.052 + 0.038 * wMid, 0.238 + 0.012 * wLead, 0.082).normalize()
        if (this.compact) {
          upper.quaternion.slerp(goal.setFromUnitVectors(shoulder, closeReach), hi)
          waveTarget.set(0.052 + 0.018 * wMid, 0.218, 0.131).normalize()
        }
        elbow.setFromUnitVectors(forearm, waveTarget)
        goal.copy(upper.quaternion).invert().multiply(elbow)
        lower.quaternion.slerp(goal, hi)
        wrist.setFromAxisAngle(front, 0.21 * wTip)
        wrist.multiply(goal.setFromAxisAngle(up, Math.PI / 2 + 0.28))
        wrist.multiply(goal.setFromAxisAngle(front, Math.PI))
        goal.copy(elbow).invert().multiply(wrist)
        palm.quaternion.slerp(goal, hi)
      }
      if (s < 0 && this.greeting > 0.001) {
        const w = this.greeting
        goal.setFromUnitVectors(shoulder, this.compact ? closeReach : reach)
        upper.quaternion.slerp(goal, w)
        // Offer a palm at eye level, adjusting for a seated player.
        const height = clamp(eyes.y - this.root.position.y - 1.382 + drop, -0.156, 0.173)
        if (this.compact) waveTarget.set(0.068, 0.184, 0.183).normalize()
        else waveTarget.set(0.013, height, 0.253).normalize()
        elbow.setFromUnitVectors(forearm, waveTarget)
        lower.quaternion.slerp(goal.invert().multiply(elbow), w)
        wrist.setFromAxisAngle(up, Math.PI / 2 + 0.28).multiply(goal.setFromAxisAngle(front, Math.PI))
        palm.quaternion.slerp(elbow.invert().multiply(wrist), w)
      }
      if (s < 0 && this.showing > 0.001) {
        const w = this.showing
        goal.setFromUnitVectors(shoulder, this.compact ? closeReach : offer)
        upper.quaternion.slerp(goal, w)
        if (this.compact) waveTarget.set(0.112, 0.247, 0.104).normalize()
        else waveTarget.set(0.031, 0.162, 0.212).normalize()
        elbow.setFromUnitVectors(forearm, waveTarget)
        lower.quaternion.slerp(goal.invert().multiply(elbow), w)
        wrist
          .setFromAxisAngle(sideAxis, -Math.PI / 2)
          .multiply(goal.setFromAxisAngle(up, -Math.PI / 2 - 0.28))
        palm.quaternion.slerp(elbow.invert().multiply(wrist), w)
      }
      const opening = Math.max(hi, rest, s < 0 ? this.greeting : 0)
      const cupped = seated
        ? 0
        : 0.364 + 0.061 * breath + 0.146 * fold + (s < 0 ? this.showing * 0.47 : 0)
      const open = cupped * (1 - opening)
      const reaching = side === this.palm.side
      if (reaching) this.palm.pose(upper, lower, palm)
      const track = this.motion.pose(s, upper, lower, palm)
      if (s < 0) leftTrack = Math.max(track, reaching ? this.palm.reach : 0)
      else rightTrack = Math.max(track, reaching ? this.palm.reach : 0)
      const pressure = this.guitar?.pose(s, upper, lower, palm) ?? 0
      this.shape('Hand' + side, 'play', this.guitar ? 1 - pressure : 0)
      this.shape('Hand' + side, 'pressure', pressure)
      const forward = waveTarget.copy(lower.position).applyQuaternion(upper.quaternion).z
      this.shape('Upper' + side, 'lift', MathUtils.smoothstep(forward, 0.034, 0.196))
      this.shape('Hand' + side, 'tea', this.tea ? (1 - opening) * (s < 0 ? 1 - this.palm.reach : 1) : 0)
      this.shape(
        'Hand' + side,
        'cup',
        reaching ? MathUtils.lerp(open, 0.084 + 0.677 * this.palm.curl, this.palm.reach) : open,
      )
      if (seated) {
        b['Thigh' + side].rotation.set(-1.337, -s * 0.062, 0.043 * s)
        b['Calf' + side].rotation.set(1.31, 0, 0)
        b['Shoe' + side].rotation.set(0.027, 0.064 * s, 0)
        continue
      }
      b['Thigh' + side].rotation.y = b['Shoe' + side].rotation.y = 0
      const [hip, knee, ankle, roll] = gait.leg(s)
      b['Thigh' + side].rotation.z = -b.Hips.position.x * 1.06 + s * 0.022
      const foot = Math.max(0, Math.sin(t * 10.45) * s) * this.pivot
      const splash = s > 0 ? step : 0
      const stance = gait.onRoute ? 0 : 0.019 * s * (1 - walking)
      b['Thigh' + side].rotation.x = stance + hip - 0.277 * foot - 0.565 * splash
      b['Calf' + side].rotation.x = knee + 0.562 * foot + 0.689 * splash
      b['Shoe' + side].rotation.x = ankle - 0.285 * foot + 0.11 * splash
      b['Shoe' + side].rotation.z = roll
    }
    // A damped spring lets the locks lag a head turn by a few frames.
    this.velocity += (89 * (this.roll + 0.58 * this.gaze - this.spring) - 11 * this.velocity) * dt
    this.spring += this.velocity * dt
    for (const s of [-1, 1]) {
      const hair = b[s > 0 ? 'TressR' : 'TressL']
      hair.rotation.z = (this.spring - this.roll) * 0.55 + s * 0.026 * breath
      hair.rotation.x = -b.Head.rotation.x * 0.618 + 0.016 * breath
    }
    // Legacy controls and the new skinned rig share a single performance clock.
    const accent = this.performance.step(dt, still || !!this.costume)
    const canLook = !glanceAt && pat < .1 && !stargazing && !meeting && !this.palm.offered &&
      !this.palm.connected && this.showing < .01 && !lookDown && !playing && !touch
    const legacyLook = canLook && !(this.root instanceof DeepSeek)
    const emphasis = (accent.eyes ?? 0)
    const brow = (accent.brow ?? 0)
    b.Fringe.rotation.x = -0.022 * pat - 0.014 * breath - .045 * (accent.curl ?? 0)
    if (t > this.nextBlink + 0.233) this.nextBlink = t + 2.116 + Math.random() * 3.15
    const automatic = clamp(1 - Math.abs(t - this.nextBlink - 0.097) * 9.88, 0, 1)
    const closure = Math.max(pat, smoothLids(sip))
    const blink = Math.max(closure, automatic)
    if (t > this.nextLook) {
      this.nextLook = t + 0.491 + Math.random() * 1.57
      this.lookX = (Math.random() - 0.5) * 0.0017
      this.lookY = (Math.random() - 0.5) * 0.00131
    }
    for (const side of ['L', 'R']) {
      const wink = side === 'R' ? signal('hand', 0.59) : 0
      const closed = Math.max(blink, wink, 0.095 * this.happy + 0.044 * this.empathy, -.38 * emphasis)
      const lift =
        Math.max(pat, wink, 0.137 * this.happy + 0.19 * this.delight, 0.72 * closed * this.happy) *
        (1 - sip)
      for (const part of ['Lids', 'Iris', 'Liner']) {
        this.shape(part + side, 'blink', closed)
        this.shape(part + side, 'cheer', lift)
      }
      this.shape('Brow' + side, 'concern', this.empathy * 0.85 + this.question * 0.314 + Math.max(0, -brow))
      this.shape(
        'Brow' + side,
        'lift',
        this.delight * 0.71 + this.question * (side === 'R' ? 0.81 : 0.09) + this.happy * 0.11 + Math.max(0, brow),
      )
      const iris = b['Iris' + side]
      const eyesOnly = (relative - offset) * glanceAt
      const focus = nearby
        ? clamp(Math.sin(headAngle + eyesOnly - this.gaze * 0.82) * 0.004, -0.0021, 0.0021)
        : 0
      iris.position.x = damp(
        iris.position.x,
        (this.lookX + focus + (peek ? -0.002 : 0) + (legacyLook ? .0018 * (accent.avert ?? 0) : 0)) * (1 - closed),
        20,
        dt,
      )
      iris.position.y = damp(
        iris.position.y,
        (this.lookY - (legacyLook ? .0014 * (accent.down ?? 0) : 0) +
          dip * 0.006 +
          this.question * 0.0011 -
          0.0018 * (lookDown + playing) -
          glanceAt * pitch * 0.004) *
          (1 - closed),
        16,
        dt,
      )
      iris.position.z = -iris.position.x * (side === 'L' ? -0.34 : 0.34)
    }
    const amplitude = Number.isFinite(this.amplitude) ? clamp(this.amplitude, 0, 1) : 0
    const rounding = Number.isFinite(this.rounding) ? clamp(this.rounding, .045, .9) : .28
    this.mouth = damp(this.mouth, amplitude, 32, dt)
    const vowel = (this.vowel = damp(this.vowel, rounding, 18, dt))
    this.shape('Voice', 'aa', this.mouth * (1 - vowel))
    this.shape('Voice', 'oh', this.mouth * vowel)
    const smile = this.happy + (1 - this.happy) * (accent.smile ?? 0)
    this.shape('Voice', 'smile', smile * (1 - 0.52 * this.mouth))
    this.shape('Voice', 'sad', this.empathy * 0.71)
    if (this.root instanceof DeepSeek && !this.costume) {
      if (still) this.root.hair.reset()
      const legs = Math.max(walking, this.pivot, shift, Number(seated))
      const both = Math.max(legs, rest, this.gesture.amount)
      const hair = this.parts.hair(accent, pat, this.performance.releasing)
      const hasFinBones = Boolean(this.root.bones.FinL || this.root.bones.FinR)
      this.fins.step(still ? 0 : dt, accent, hair, pat, hasFinBones, walking > 0.08)
      this.root.animate(
        still ? 0 : dt,
        Math.max(both, wave, this.greeting, this.showing, leftTrack, this.energy),
        Math.max(both, touch, rightTrack, stargazing && this.sky ? this.sky.point : 0),
        legs, seated, pat, reaction?.hair(hair) ?? hair, this.view === 'rail' || this.view === 'shore',
      )
      this.motion.settle(this.root, dt)
      reaction?.settle()
      const flinch=senses.kind==='pinch'?feedback:0
      const lift = .12 * this.happy + .47 * this.delight + .48*flinch
      const inner = this.empathy * .81 + this.question * .39
      const tint = this.performance.tint(this.root.emotion, this.motion.adult && !still && !reaction?.active)
      const pose = layerFace({
        'Blink.L': Math.max(closure, this.motion.eyesClosed, signal('hand', .59),flinch*.75),
        'Blink.R': Math.max(closure, this.motion.eyesClosed, flinch*.46),
        'Brow.Inner.L': inner, 'Brow.Inner.R': inner,
        'Brow.Lift.L': lift + this.question * .5, 'Brow.Lift.R': lift,
        'Lid.Soft.L': this.empathy * .32, 'Lid.Soft.R': this.empathy * .32,
        'Lid.Wide.L': this.delight * .36, 'Lid.Wide.R': this.delight * .36,
        'Lip.Smile.L': this.happy+feedback*.37, 'Lip.Smile.R': this.happy+feedback*.31,
        LookSide: b.IrisR.position.x * 185, LookDown: Math.max(0, -b.IrisR.position.y * 300),
        Blush: Math.max(tint.z, pat * .83 + this.happy * .16 + this.motion.warmth + feedback*.32),
      }, accent, canLook && !reaction?.active)
      const gentle = this.happy * (1 - this.delight)
      const baseCue = {
        press: 0.48 * gentle,
        roll: 0.16 * gentle,
        burst: this.delight,
        width: 0.87 * this.delight,
        show: 0.38 * this.delight + 0.14 * gentle,
        tongue: 0.24 * this.delight,
      }
      this.root.face.write(this.parts.face(
        dt, reaction?.face(pose) ?? pose, automatic,
        { active: this.speaking || amplitude > .002, open: this.mouth, round: vowel },
        mouthCueFromAccent(accent, baseCue),
      ))
    } else this.parts.reset()
    this.costume?.update(dt)
  }
}
