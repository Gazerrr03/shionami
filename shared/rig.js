// The pet rig: one GLB, one skeleton, one face mesh, four baked clips plus a
// procedural layer. Everything is driven per frame after the AnimationMixer
// writes the base pose, so authored motion and the pet's own reactions can
// coexist.
import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { bindDeepSeekFace } from '/game/deepseek-face.js'
import { composeFace, PRESETS, TARGETS, zeroFace } from './expressions.js'

const { clamp, lerp, smoothstep } = THREE.MathUtils

// The room's own skirt/leg contact solver, served straight from src/game with
// its types stripped. One implementation for both, so a fix in the room reaches
// the pet. It is optional: a copy of the pet without src/game still runs on the
// baked animation, just without the cloth contact.
let walkingSkirt = null, garmentSupport = null
try {
  ;({ walkingSkirt, garmentSupport } = await import('/game/deepseek-skirt.js'))
} catch (error) {
  console.warn('[pet] 裙摆接触解算未载入，退回烘焙动画：', error?.message ?? error)
}

const CLIPS = {
  idle: 'DeepSeek | Listening',
  dance: 'DeepSeek | Charleston Side',
  kick: 'DeepSeek | Charleston Kick',
  run: 'DeepSeek | Run',
}

export class Spring {
  constructor(value = 0, stiffness = 120, damping = 14) {
    this.value = value
    this.velocity = 0
    this.stiffness = stiffness
    this.damping = damping
  }

  step(target, dt) {
    const step = Math.min(dt, 1 / 30)
    this.velocity += (target - this.value) * this.stiffness * step
    this.velocity *= Math.exp(-this.damping * step)
    this.value += this.velocity * step
    return this.value
  }
}

export class PetRig {
  constructor({ scene, camera }) {
    this.scene = scene
    this.camera = camera
    this.meshes = []
    this.bones = new Map()
    this.offsets = new Map()
    this.loaded = false
    this.time = 0
    this.faceBase = zeroFace()
    this.faceTarget = PRESETS.neutral
    this.expression = 'neutral'
    this.expressionUntil = 0
    this.look = { x: 0, y: 0 }
    this.lookTarget = { x: 0, y: 0 }
    // `voice` drives the mouth from the real audio envelope when a line is
    // spoken; without audio the fallback synthesises a mouth from the clock.
    this.speech = { active: false, open: 0, round: 0, phase: 0, until: 0, voice: false }
    this.blink = { next: 1.6 + Math.random() * 2.4, t: -1, value: 0, duration: 0.17 }
    this.gesture = null
    this.touchImpulse = null
    this.carry = { active: false, vx: 0, vy: 0, roll: 0, pitch: 0, struggle: 0 }
    this.turn = { angle: 0, target: 0, speed: 5, holdUntil: 0 }
    this.landing = { t: 99, duration: 0.55 }
    this.springs = {
      curl: new Spring(0, 150, 12),
      fin: new Spring(0, 90, 11),
      tail: new Spring(0, 70, 9),
      hair: new Spring(0, 90, 13),
      breath: new Spring(0, 20, 8),
    }
    this.onClipEnd = null
  }

  async load(url) {
    const loader = new GLTFLoader()
    const gltf = await loader.loadAsync(url)
    const model = gltf.scene
    model.traverse((child) => {
      if (!child.isMesh) return
      child.frustumCulled = false
      this.meshes.push(child)
      const material = child.material
      if (material) {
        // The GLB is unlit with painted line art. Keep it that way: any tone
        // mapping or lighting would wash out the face's ink.
        for (const item of Array.isArray(material) ? material : [material]) {
          item.toneMapped = false
          if (item.map) item.map.anisotropy = 4
        }
      }
    })

    const holder = new THREE.Group()
    holder.name = 'holder'
    const inner = new THREE.Group()
    inner.name = 'inner'
    inner.add(model)
    // Dragging should pivot around the chest, not the feet. Put the pivot at
    // chest height and compensate inside the holder.
    this.pivotY = 0.98
    holder.position.y = this.pivotY
    inner.position.y = -this.pivotY
    holder.add(inner)
    this.scene.add(holder)
    this.holder = holder
    this.inner = inner
    this.model = model

    model.traverse((child) => {
      if (child.isBone) this.bones.set(child.name, child)
    })
    this.boneMap = Object.fromEntries(this.bones)
    this.support = garmentSupport?.(model, this.boneMap.Chest)
    this.skirtSolver = walkingSkirt ? walkingSkirt(this.boneMap) : null
    // Decorative outline meshes duplicate the primary ones; hover testing can
    // skip them without changing which body part is under the cursor.
    this.primaryMeshes = this.meshes.filter((mesh) => !/\|/.test(mesh.name))
    this.face = model.getObjectByName('Face')
    if (!this.face?.morphTargetDictionary) throw new Error('没有找到表情网格 Face')
    const outline = model.getObjectByName('Head | Line') ?? model.getObjectByName('Head_|_Line')
    this.faceBinding = bindDeepSeekFace(this.face, outline)
    this.faceValues = zeroFace()

    this.bbox = new THREE.Box3().setFromObject(model)
    this.size = this.bbox.getSize(new THREE.Vector3())
    this.center = this.bbox.getCenter(new THREE.Vector3())

    this.mixer = new THREE.AnimationMixer(model)
    this.clips = new Map(gltf.animations.map((clip) => [clip.name, clip]))
    this.baseAction = null
    this.playBase('idle', 0)
    this.mixer.addEventListener('finished', (event) => {
      if (event.action === this.baseAction) return
      // A LoopOnce action clamps on its last frame and keeps writing the pose
      // until it is faded out. Without this the dance's final frame would
      // override the idle pose forever.
      event.action.fadeOut(0.35)
      this.onClipEnd?.(event.action)
      this.playBase('idle', 0.4)
    })

    this.loaded = true
    return this
  }

  clip(name) {
    return this.clips.get(CLIPS[name]) || null
  }

  playBase(name = 'idle', fade = 0.35) {
    const clip = this.clip(name)
    if (!clip) return
    const next = this.mixer.clipAction(clip)
    next.enabled = true
    next.setLoop(THREE.LoopRepeat, Infinity)
    if (this.baseAction === next) {
      next.fadeIn(fade || 0.001)
      return
    }
    next.reset().fadeIn(fade || 0.001).play()
    if (this.baseAction) this.baseAction.fadeOut(fade || 0.001)
    this.baseAction = next
  }

  playOnce(name, { fade = 0.25, timeScale = 1 } = {}) {
    const clip = this.clip(name)
    if (!clip) return 0
    if (this.oneShot) this.oneShot.fadeOut(0.15)
    const action = this.mixer.clipAction(clip)
    action.reset()
    action.setLoop(THREE.LoopOnce, 1)
    action.clampWhenFinished = true
    action.timeScale = timeScale
    action.fadeIn(fade).play()
    this.baseAction?.fadeOut(fade)
    this.oneShot = action
    this.mixer.update(0)
    return clip.duration / timeScale
  }

  // --- expressions -------------------------------------------------------
  setExpression(name, { hold = 0 } = {}) {
    const preset = PRESETS[name]
    if (!preset) return
    this.expression = name
    this.faceTarget = preset
    this.expressionUntil = hold > 0 ? this.time + hold : 0
  }

  forceBlink(duration = 0.17) {
    this.blink.t = 0
    this.blink.duration = duration
    this.blink.value = 0
  }

  setLook(x, y) {
    this.lookTarget.x = clamp(x, -1, 1)
    this.lookTarget.y = clamp(y, 0, 1)
  }

  speak(seconds, { voice = false } = {}) {
    this.speech.active = true
    this.speech.until = this.time + seconds
    this.speech.phase = 0
    this.speech.voice = voice
  }

  // Called by the audio layer with the current waveform envelope.
  lipSync(open, round) {
    if (!this.speech.voice) return
    this.speech.open = open
    this.speech.round = round
  }

  stopSpeech() {
    this.speech.active = false
    this.speech.open = 0
    this.speech.round = 0
  }

  // --- gestures ----------------------------------------------------------
  // The workbench can jump backwards or switch from a clip to a procedural
  // gesture. Start from the same pose, clocks and spring history each time.
  resetPreview() {
    this.mixer.stopAllAction()
    this.mixer.time = 0
    this.oneShot = this.baseAction = null
    this.playBase('idle', 0)
    this.baseAction.stopFading().setEffectiveTimeScale(1).setEffectiveWeight(1)
    this.time = 0
    this.gesture = this.wink = null
    this.sleeping = false
    this.setExpression('neutral')
    this.faceBase = zeroFace()
    Object.assign(this.blink, { next: Infinity, t: -1, value: 0 })
    Object.assign(this.turn, { angle: 0, target: 0, holdUntil: 0 })
    for (const spring of Object.values(this.springs)) spring.value = spring.velocity = 0
    this.support?.(0)
    this.skirtSolver = walkingSkirt?.(this.boneMap)
  }

  startGesture(gesture) {
    // A gesture that turns her body owns the turn only while it runs. Anything
    // that replaces it brings her back to face the viewer.
    this.turn.target = 0
    this.turn.holdUntil = 0
    this.gesture = { ...gesture, t: 0 }
    if (gesture.expression) this.setExpression(gesture.expression, { hold: gesture.seconds + 0.3 })
    if (gesture.clip) this.playOnce(gesture.clip, gesture)
    this.forceBlink(0.18)
  }

  stopGesture() {
    this.gesture = null
  }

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
  update(dt) {
    if (!this.loaded) return
    const step = Math.min(dt, 1 / 20)
    this.time += step

    this.mixer.update(step)

    if (!this.gesture && this.time > this.turn.holdUntil) this.turn.target = 0
    this.offsets.clear()
    this.wink = null
    this.updateBlink(step)
    this.updateLook(step)
    this.updateBaseMotion(step)
    this.updateCarry(step)
    this.updateLanding(step)
    this.updateTouch(step)
    if (this.gesture) {
      this.gesture.t += step
      const p = Math.min(1, this.gesture.t / this.gesture.seconds)
      this.gesture.apply?.(p, this, this.gesture)
      if (this.gesture.t >= this.gesture.seconds) this.gesture = null
    }
    this.updateSecondary(step)
    this.applyOffsets()
    this.updateSkirt(step)
    this.support?.(step)
    this.updateFace(step)
  }

  rot(name, x = 0, y = 0, z = 0) {
    if (!this.bone(name)) return
    const item = this.offsets.get(name) || { x: 0, y: 0, z: 0 }
    item.x += x
    item.y += y
    item.z += z
    this.offsets.set(name, item)
  }

  // GLTFLoader strips dots from node names ("Hand.R" becomes "HandR").
  // Accept either spelling so the choreography reads like the GLB.
  bone(name) {
    return this.bones.get(name) || this.bones.get(name.replace(/\./g, '')) || null
  }

  applyOffsets() {
    const euler = new THREE.Euler()
    const q = new THREE.Quaternion()
    for (const [name, offset] of this.offsets) {
      const bone = this.bone(name)
      if (!bone) continue
      euler.set(offset.x, offset.y, offset.z, 'XYZ')
      q.setFromEuler(euler)
      bone.quaternion.multiply(q)
    }
  }

  updateBlink(dt) {
    const blink = this.blink
    if (this.sleeping) {
      blink.value = lerp(blink.value, 0.9, 1 - Math.exp(-dt * 4))
      return
    }
    if (blink.t >= 0) {
      blink.t += dt
      const p = blink.t / blink.duration
      blink.value = p < 0.32 ? smoothstep(p / 0.32, 0, 1) : p < 0.46 ? 1 : 1 - smoothstep((p - 0.46) / 0.54, 0, 1)
      if (p >= 1) {
        blink.t = -1
        blink.value = 0
        blink.next = 2.1 + Math.random() * 3.6
      }
    } else {
      blink.next -= dt
      if (blink.next <= 0) {
        blink.t = 0
        blink.duration = 0.14 + Math.random() * 0.06
      }
    }
  }

  updateLook(dt) {
    const rate = 1 - Math.exp(-dt * 9)
    this.look.x = lerp(this.look.x, this.lookTarget.x, rate)
    this.look.y = lerp(this.look.y, this.lookTarget.y, rate)
  }

  updateBaseMotion(dt) {
    const t = this.time
    const breath = Math.sin(t * 1.35)
    const sway = Math.sin(t * 0.62)
    const bob = Math.sin(t * 1.35 + 0.4)

    // Breathing and a slow weight shift. Small enough to sit under the baked
    // Listening loop.
    this.rot('Chest', 0.012 * breath, 0, 0.006 * sway)
    this.rot('Spine', 0.006 * breath, 0.004 * sway, -0.004 * sway)
    this.rot('Hips', 0, 0.008 * sway, 0.01 * sway)
    this.rot('Neck', -0.008 * breath, 0, 0)
    this.rot('Head', 0.01 * bob, 0.02 * sway, 0.01 * sway)

    const gaze = this.look
    // Cursor gaze: irises lead, then the head, then a little chest. Positive
    // Y yaw turns toward +X (the viewer's right), matching LookSide.
    this.rot('Head', gaze.y * 0.16, gaze.x * 0.26, -gaze.x * 0.03)
    this.rot('Neck', gaze.y * 0.07, gaze.x * 0.1, 0)
    this.rot('Chest', 0, gaze.x * 0.035, 0)

    // While carried she keeps her eyes on the viewer.
    if (this.carry.active) {
      this.rot('Head', -0.06, 0, 0)
      this.rot('Neck', -0.04, 0, 0)
    }
  }

  updateCarry(dt) {
    if (!this.holder) return
    const carry = this.carry
    // The whole body turns about the vertical axis, so the whale tail can be
    // shown and touched from behind.
    const rate = 1 - Math.exp(-dt * this.turn.speed)
    this.turn.angle = lerp(this.turn.angle, this.turn.target, rate)
    this.holder.rotation.y = this.turn.angle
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

  updateSecondary(dt) {
    const t = this.time
    const carry = this.carry
    const energy = carry.active ? 2.4 : 1

    // The ahoge lags behind head turns and picks up carry velocity.
    const curlTarget = clamp(-this.look.x * 0.25 + carry.roll * 0.9 + Math.sin(t * 2.1) * 0.05, -0.5, 0.5)
    const curl = this.springs.curl.step(curlTarget * energy, dt)
    this.rot('Curl', curl * 0.9, 0, -curl * 0.5)
    this.rot('CurlTip', curl * 0.6, 0, 0)

    // Whale tail: a slow travelling wave, kicked by movement.
    const tailBase = clamp(carry.roll * 1.4 + Math.sin(t * 1.15) * 0.16, -0.5, 0.5)
    const tail = this.springs.tail.step(tailBase, dt)
    const wave = Math.sin(t * 1.9 + 0.3) * 0.045
    for (let i = 1; i <= 4; i++) {
      this.rot('Tail' + i, 0, 0, (tail * 0.36 + wave) / (0.7 + i * 0.35))
    }
    this.rot('Fluke.L', 0, 0, tail * 0.25)
    this.rot('Fluke.R', 0, 0, -tail * 0.25)

    // Ear fins and front locks answer the head with a delay.
    const finTarget = clamp(-this.look.x * 0.3 + Math.sin(t * 1.5) * 0.05, -0.4, 0.4)
    const fin = this.springs.fin.step(finTarget, dt)
    this.rot('Fin.L', 0, 0, fin * 0.6)
    this.rot('Fin.R', 0, 0, -fin * 0.6)

    const hair = this.springs.hair.step(-this.look.x * 0.1, dt)
    this.rot('Lock.L', 0, 0, hair * 0.3)
    this.rot('Lock.R', 0, 0, -hair * 0.3)
    this.rot('HairTip', 0, 0, hair * 0.25)
  }

  updateFace(dt) {
    if (!this.face) return
    if (this.expressionUntil && this.time > this.expressionUntil) {
      this.expressionUntil = 0
      this.expression = 'neutral'
      this.faceTarget = PRESETS.neutral
    }
    // Ease the base preset, then compose overlays on top.
    for (const name of TARGETS) {
      const target = this.faceTarget[name] || 0
      this.faceBase[name] = lerp(this.faceBase[name], target, 1 - Math.exp(-dt * 10))
    }

    if (this.speech.active) {
      if (this.speech.voice) {
        // The audio layer writes `open`/`round` every frame from the waveform.
        if (this.time > this.speech.until) this.speech.active = false
      } else {
        this.speech.phase += dt * 11
        const envelope = Math.min(1, this.speech.phase / 1.5)
        this.speech.open = (0.5 + 0.5 * Math.sin(this.speech.phase)) * 0.45 * envelope
        this.speech.round = 0.2
        if (this.time > this.speech.until) this.speech.active = false
      }
    }
    if (!this.speech.active) {
      this.speech.open = 0
      this.speech.round = 0
    }

    const values = composeFace(this.faceBase, {
      blink: this.blink.value,
      look: { x: this.look.x * 0.7, y: 0.05 + this.look.y * 0.35 },
      speech: { active: this.speech.active, open: this.speech.open, round: this.speech.round },
    })
    if (this.wink) {
      const { side, amount } = this.wink
      values[side === 'L' ? 'Blink.L' : 'Blink.R'] = amount
    }
    this.faceBinding.write(values)
    this.faceValues = values
  }

  // The solver preserves the authored idle: it is only asked to work while the
  // legs are being driven by the pet (a gesture, a clip, or being carried).
  get legsDriven() {
    return Boolean(this.gesture || this.carry.active || this.oneShot?.isRunning())
  }

  updateSkirt(dt) {
    if (!this.skirtSolver) return
    this.skirtSolver(dt, this.legsDriven ? 1 : 0, false)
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
