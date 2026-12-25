// Lightweight presentation core.
//
// One GLB, one skeleton, one Face mesh, four baked clips plus a procedural
// presentation layer shared by the desk pet, the phone stage and the Mate
// Console motion preview. Everything here is presentation that more than one
// lightweight surface consumes:
//
//   * GLB mount, material/frustum setup and the shared binding contract
//     (shared/character-rig.js);
//   * AnimationMixer clip playback (idle base + one-shot gestures);
//   * expression/blink/gaze/speech composition and Face/outline writes;
//   * breathing, gaze follow, the secondary spring motion (curl/tail/fins/
//     locks), the optional shared skirt contact solver and preview reset;
//   * additive bone offsets (`rot`) and gesture playback (`startGesture`).
//
// Desk-pet-only interaction lives in shared/rig.js PetRig: pointer zones and
// hit classification, drag/carry and landing, and the touch impulse table.
// The phone stage adds only portrait framing and gaze intent; the console adds
// only scrub/preview timing. This class has no DOM/Electron/scene-gameplay
// dependency beyond the three.js scene/camera the host hands it.
import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { bindDeepSeekFace } from '/game/deepseek-face.js'
import { bindCharacterRig } from './character-rig.js'
import { composeFace, PRESETS, TARGETS, zeroFace } from './expressions.js'

const { clamp, lerp, smoothstep } = THREE.MathUtils

// The room's own skirt/leg contact solver, served straight from src/game with
// its types stripped. One implementation for both, so a fix in the room reaches
// every lightweight client. It is optional: a copy without src/game still
// runs on the baked animation, just without the cloth contact.
let walkingSkirt = null, garmentSupport = null
try {
  ;({ walkingSkirt, garmentSupport } = await import('/game/deepseek-skirt.js'))
} catch (error) {
  console.warn('[presentation] 裙摆接触解算未载入，退回烘焙动画：', error?.message ?? error)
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

export class PresentationRig {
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
    // Side chosen by the host gesture trigger (desk-pet touch or console side
    // toggle); the shared gesture actions read it.
    this.pokeSide = 1
    // Whole-body yaw used by the tail-turn motion preview and the desk pet's
    // show-the-tail interaction. The mechanism is presentation; each host owns
    // its trigger (a motion clip vs. a touch zone).
    this.turn = { angle: 0, target: 0, speed: 5, holdUntil: 0 }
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

    // Same shared binding contract the game AvatarRig uses: one bone map, the
    // Face/outline nodes and binding, and the named clip index. `clips` stays
    // the name -> AnimationClip Map the hosts already read; `clipRoles` is the
    // stable role -> clip index (idle/dance/kick/run).
    const { bones: boneMap, face, faceBinding, clips: clipRoles } = bindCharacterRig(gltf, bindDeepSeekFace)
    this.boneMap = boneMap
    this.bones = new Map(Object.entries(boneMap))
    this.support = garmentSupport?.(model, this.boneMap.Chest)
    this.skirtSolver = walkingSkirt ? walkingSkirt(this.boneMap) : null
    // Decorative outline meshes duplicate the primary ones; hover testing can
    // skip them without changing which body part is under the cursor.
    this.primaryMeshes = this.meshes.filter((mesh) => !/\|/.test(mesh.name))
    this.face = face
    this.faceBinding = faceBinding
    this.faceValues = zeroFace()
    this.clipRoles = clipRoles
    this.clips = new Map(gltf.animations.map((clip) => [clip.name, clip]))

    this.bbox = new THREE.Box3().setFromObject(model)
    this.size = this.bbox.getSize(new THREE.Vector3())
    this.center = this.bbox.getCenter(new THREE.Vector3())

    this.mixer = new THREE.AnimationMixer(model)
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

  // Resolve a stable role ('idle' | 'dance' | 'kick' | 'run') to its clip.
  // Callers that already have a GLB clip name can read this.clips directly.
  clip(name) {
    return this.clipRoles[name] || null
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
    if (this.holder) this.holder.rotation.y = 0
    for (const spring of Object.values(this.springs)) spring.value = spring.velocity = 0
    this.support?.(0)
    this.skirtSolver = walkingSkirt?.(this.boneMap)
  }

  startGesture(gesture) {
    this.gesture = { ...gesture, t: 0 }
    if (gesture.expression) this.setExpression(gesture.expression, { hold: gesture.seconds + 0.3 })
    if (gesture.clip) this.playOnce(gesture.clip, gesture)
    this.forceBlink(0.18)
  }

  stopGesture() {
    this.gesture = null
  }

  // --- frame -------------------------------------------------------------
  update(dt) {
    if (!this.loaded) return
    const step = Math.min(dt, 1 / 20)
    this.time += step

    this.mixer.update(step)

    this.offsets.clear()
    this.wink = null
    this.updateBlink(step)
    this.updateLook(step)
    this.updateBaseMotion(step)
    this.updatePresentation(step)
    this.beforeGesture(step)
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
  }

  // Presentation hooks shared by every lightweight surface. The base applies
  // the whole-body yaw; the desk pet extends it with drag-carry and landing
  // posture. The phone and console use the breathing/gaze + yaw pose only.
  updatePresentation(dt) {
    if (!this.gesture && this.time > this.turn.holdUntil) this.turn.target = 0
    if (!this.holder) return
    const rate = 1 - Math.exp(-dt * this.turn.speed)
    this.turn.angle = lerp(this.turn.angle, this.turn.target, rate)
    this.holder.rotation.y = this.turn.angle
  }

  // Runs after base/presentation posture and before the gesture is sampled,
  // matching the order the monolithic pet update used for touch offsets.
  beforeGesture(/* dt */) {}

  updateSecondary(dt) {
    const t = this.time

    // The ahoge lags behind head turns and picks up carry velocity (the desk
    // pet sets this.carry; absent on the phone/console).
    const carry = this.carry
    const curlTarget = clamp(-this.look.x * 0.25 + (carry ? carry.roll * 0.9 : 0) + Math.sin(t * 2.1) * 0.05, -0.5, 0.5)
    const curl = this.springs.curl.step(curlTarget, dt)
    this.rot('Curl', curl * 0.9, 0, -curl * 0.5)
    this.rot('CurlTip', curl * 0.6, 0, 0)

    // Whale tail: a slow travelling wave, kicked by movement.
    const tailBase = clamp((carry ? carry.roll * 1.4 : 0) + Math.sin(t * 1.15) * 0.16, -0.5, 0.5)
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
  // legs are being driven by the host (a gesture, a clip, or being carried).
  get legsDriven() {
    return Boolean(this.gesture || this.carry?.active || this.oneShot?.isRunning())
  }

  updateSkirt(dt) {
    if (!this.skirtSolver) return
    this.skirtSolver(dt, this.legsDriven ? 1 : 0, false)
  }
}
