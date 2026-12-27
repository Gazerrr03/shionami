import { snapshot } from '../ui/photo'
import { wear } from './wrist'
import { thought } from './thought'
import { liquidGlass, syncWristGlass } from '../ui/liquidGlass'
import { watchMenu, type Commands } from './panel'
import * as T from 'three'
import { teleport } from './teleport'
import { HandDrive } from './hand-drive'
import { HighFive } from './high-five'
import { stickYaw } from './turn'
import { reclined } from './xr-posture.mjs'
import { configureEyes } from './xr-resolution.mjs'
import { shade, Sticks } from './locomotion'
import { hands } from './hands'
import { readViewer } from './tracking'
import { Wave } from '../game/wave'
import { padOffset, type Hit } from '../game/deepseek-surface'
import type { Stage } from './stage'
import type { Player } from './player'
import type { Conversation } from '../app/conversation'
import { type EventName } from '../game/home'

const fingertip = new T.Vector3(),
  head = new T.Vector3(),
  left = new T.Vector3(),
  right = new T.Vector3()
const ray = new T.Raycaster()
const back = new T.Quaternion()

export function headset(world: Stage, player: Player, chat: Conversation, cmd: Commands) {
  const { renderer, rig, camera } = world
  const xr = renderer.xr
  const drive = new HandDrive(rig)
  const five = new HighFive()
  const sticks = new Sticks(matchMedia('(prefers-reduced-motion: reduce)').matches)
  const vignette = shade(camera)
  const glass = liquidGlass(world)
  syncWristGlass(xr, glass)
  let takePhoto = false
  const menu = watchMenu(player, chat, cmd, sticks, glass, () => void xr.getSession()?.end(), () => { takePhoto = true })
  const watch = wear(menu)
  const bubbles = thought(rig, player.body)
  const { panel } = menu
  rig.add(menu.dial, panel)
  camera.add(menu.caption)
  // A head-locked blink masks jumps between floors. It never moves the user's eyes.
  const curtain = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.MeshBasicMaterial({
      depthTest: false,
      depthWrite: false,
      transparent: true,
      opacity: 0,
      color: 0x111929,
    }),
  )
  curtain.position.z = -0.15
  curtain.visible = false
  curtain.renderOrder = 1000
  camera.add(curtain)
  let pending: (() => void) | undefined
  function blink(run: () => void) {
    pending = run
    curtain.visible = true
  }
  const jump = teleport(world, player, blink)
  const handMat = new T.MeshBasicMaterial({
    color: 0xc1f2ff,
    transparent: true,
    opacity: 0.71,
    depthWrite: false,
  })
  const fingers = hands(rig, world.night)
  const senses = player.body.senses
  let revision = -1
  let lastButton = new WeakMap<XRInputSource, boolean[]>()
  let greetings = new WeakMap<XRInputSource, Wave>()
  let align = true, active = false
  const enabled = () => active && xr.getSession()?.visibilityState === 'visible'
  let contact = false,
    cooldown = 0
  function pulse(input: XRInputSource, power = 0.16, duration = 22) {
    const motor = input.gamepad?.hapticActuators?.[0]
    if (motor?.pulse) void motor.pulse(power, duration).catch(() => {})
  }
  const wands = [0, 1].map((i) => {
    const pointer = xr.getController(i)
    const grip = xr.getControllerGrip(i)
    const marker = new T.Mesh(new T.SphereGeometry(0.005, 12, 8), handMat)
    const tip = new T.Mesh(new T.SphereGeometry(0.011, 12, 8), handMat)
    const beam = new T.Line(
      new T.BufferGeometry().setFromPoints([new T.Vector3(), new T.Vector3(0, 0, -1.7)]),
      new T.LineBasicMaterial({ color: 0xffdea9, transparent: true, opacity: 0.45 }),
    )
    pointer.add(beam, marker)
    grip.add(tip)
    let owner: XRInputSource | undefined,
      since = Infinity,
      holding = false
    let target = '',
      startRevision = -1,
      lastHover = ''
    pointer.addEventListener('connected', (e) => {
      owner = e.data
      tip.visible = !owner.hand
    })
    rig.add(pointer, grip)
    pointer.visible = grip.visible = marker.visible = beam.visible = false
    const aim = () => {
      pointer.updateWorldMatrix(true, false)
      ray.ray.origin.setFromMatrixPosition(pointer.matrixWorld)
      ray.ray.direction.set(0, 0, -1).transformDirection(pointer.matrixWorld)
      if (menu.open && owner?.handedness !== menu.side) return ray.intersectObject(panel, false)[0]
    }
    function button(hit?: T.Intersection) {
      return hit?.uv ? menu.press(hit.uv.x, hit.uv.y) : ''
    }
    const release = () => {
      if (holding) player.body.palm.release()
    }
    function cancel() {
      release()
      holding = false
      since = Infinity
      target = lastHover = ''
      marker.visible = beam.visible = false
    }
    pointer.addEventListener('selectstart', (e) => {
      cancel()
      if (!enabled() || !pointer.visible || jump.visible || curtain.visible || watch.blocks(e.data))
        return
      since = performance.now()
      const hit = aim()
      startRevision = menu.revision
      if (menu.open) target = button(hit)
      else if (!e.data.hand || !senses.active) holding = player.pressPalm(ray)
    })
    pointer.addEventListener('selectend', release)
    pointer.addEventListener('disconnected', () => {
      owner = undefined
      cancel()
      watch.clear()
    })
    pointer.addEventListener('select', (e) => {
      if (!enabled() || !pointer.visible || since === Infinity) return
      const held = performance.now() - since > 530
      since = Infinity
      if (holding) {
        release()
        holding = false
        return
      }
      if (jump.visible || curtain.visible || menu.revision !== startRevision || watch.blocks(e.data))
        return
      const hit = aim()
      if (menu.open) {
        if (target && target === button(hit)) {
          pulse(e.data, 0.27, 32)
          menu.confirm(target)
        }
        return
      }
      if (senses.active || (e.data.hand && (senses.reaction > 0 || player.body.touches?.active))) return
      if (held && player.point(ray)) return
      const name = player.aim(ray)
      if (name) cmd.fire(name)
    })
    function project() {
      if (!pointer.visible || !owner) {
        cancel()
        return ''
      }
      const hit = menu.open ? aim() : undefined
      const current = button(hit)
      marker.visible = beam.visible = !!hit && !watch.hover
      if (hit) {
        beam.scale.z = hit.distance / 1.7
        marker.position.z = -hit.distance
      }
      if (current && lastHover !== current) pulse(owner)
      lastHover = current
      return current
    }
    return { pointer, grip, cancel, project }
  })
  // A system panel can leave XR animation frames running, even with a
  // physical button held. Never treat its release as a new gesture.
  function pause() {
    chat.inMenu = false
    player.body.touches?.reset()
    senses.reset()
    senses.player.reset()
    active = contact = player.body.patted = false
    lastButton = new WeakMap()
    greetings = new WeakMap()
    watch.clear()
    bubbles.clear()
    glass.reset()
    drive.reset()
    five.reset()
    player.body.cancelHandOffer()
    sticks.suspend()
    jump.cancel()
    pending = undefined
    curtain.visible = menu.caption.visible = false
    curtain.material.opacity = 0
    vignette()
    for (const w of wands) w.cancel()
    fingers.finish()
    player.body.palm.stop()
    chat.closeMic()
    chat.cancel()
    chat.audio.stopMusic()
  }
  function neutral(input: XRInputSource) {
    const pad = input.gamepad
    return (
      !pad ||
      (!pad.buttons.some((b) => b.pressed) && Math.hypot(pad.axes[2] ?? 0, pad.axes[3] ?? 0) <= 0.2)
    )
  }
  function touch(vertex: T.Vector3, hit?: Hit, focused = false) {
    const palm = player.body.palm
    if (palm.touch(vertex, palm.side === 'L' ? left : right)) return 'hold'
    const surface = !player.body.costume && senses.surface
    const d = vertex.distanceToSquared(head)
    if (!focused && (surface ? d < .205 ** 2 && hit?.zone === 'crown' : d < .151 ** 2))
      return 'pat'
  }
  function frame(dt: number, frame: XRFrame, reduced: boolean) {
    const ref = xr.getReferenceSpace()
    const view = ref && frame.session.visibilityState === 'visible' ? frame.getViewerPose(ref) : null
    if (!ref || !view) {
      if (active || chat.live) pause()
      return
    }
    if (align && !view.emulatedPosition) {
      align = false
      if (reclined(view)) {
        // Rotate the eyes and both input sources together, then restore
        // the house's normal eye height. Preserve physical motion thereafter.
        const upright = ref.getOffsetReferenceSpace(view.transform)
        xr.setReferenceSpace(upright.getOffsetReferenceSpace(new XRRigidTransform({ y: -1.536 })))
        return
      }
    }
    if (!active) {
      for (const input of frame.session.inputSources) if (!neutral(input)) return
      active = true
    }
    if (curtain.visible) {
      const m = curtain.material
      m.opacity = T.MathUtils.clamp(m.opacity + dt * (pending ? 7.5 : -5.7), 0, 1)
      if (pending && m.opacity === 1) {
        const action = pending
        pending = undefined
        action()
      }
      curtain.visible = m.opacity > 0 || !!pending
    }
    const roll = player.xrPose(view.transform)
    rig.updateMatrixWorld(true)
    senses.begin()
    let xKey = false,
      bKey = false,
      aKey = false,
      yKey = false
    for (const input of frame.session.inputSources) {
      const pad = input.gamepad
      if (input.hand || !pad || input.handedness === 'none') continue
      const prev = lastButton.get(input) ?? []
      for (const index of [4, 5]) {
        const down = pad.buttons[index]?.pressed ?? false
        if (!prev[index] && down) {
          if (input.handedness === 'left') {
            if (index === 4) xKey = true
            else yKey = true
          } else if (index === 4) aKey = true
          else bKey = true
        }
        prev[index] = down
      }
      lastButton.set(input, prev)
    }
    const wasOpen = menu.open
    if (bKey) menu.back()
    if (aKey) void chat.mic()
    watch.update(dt, frame, ref, view.transform, xKey && !bKey && !curtain.visible)
    const changed = revision !== menu.revision
    if (changed) {
      revision = menu.revision
      jump.cancel()
      greetings = new WeakMap()
      for (const w of wands) w.cancel()
    }
    const ui = wasOpen || changed || watch.occupied
    chat.inMenu = menu.open || curtain.visible
    if (!ui && yKey && !curtain.visible) cmd.fire('come')
    player.body.position('Head', head).y += 0.112
    player.body.handCenter('L', left)
    player.body.handCenter('R', right)
    const { offer } = cmd.read()
    let touching: EventName | 'hold' | undefined
    const rotate = !ui && sticks.turn(frame.session.inputSources)
    const aiming = jump.visible || curtain.visible || ui
    drive.update(frame, ref, view, aiming || !rotate || !!offer || player.body.palm.connected)
    if (drive.engaged) greetings = new WeakMap()
    const allow = !aiming && !drive.engaged && !view.emulatedPosition && senses.enabled
    if (allow) {
      const tap = five.update(player.body, frame, ref, rig, player.eyes)
      if (tap) {
        cmd.fire('hand')
        pulse(tap, .42, 55)
        cooldown = 1.33
      }
    } else five.reset()
    if (!allow) player.body.touches?.reset()
    let side = drive.left.x,
      forward = drive.left.y
    let wave = false,
      turning = false,
      rightPad = false
    for (const input of frame.session.inputSources) {
      const wasTouching = !!touching
      const pad = input.gamepad
      let hand: { x: number; y: number; z: number } | undefined
      const sample = input.handedness === 'none' ? undefined : senses[input.handedness]
      if (allow && sample?.action && player.body.touchable)
        pulse(input, sample.action === 'pinch' ? .26 : .13, sample.action === 'pinch' ? 44 : 23)
      const surface = !player.body.costume ? senses.surface : undefined
      if (input.hand && frame.getJointPose) {
        let primary: Hit | undefined
        hand = fingers.track(input.hand, frame, ref, (p, joint, radius, offset) => {
          if (!allow) return false
          fingertip.copy(p).applyMatrix4(rig.matrixWorld)
          const near = joint === 9 ? primary : surface?.near(fingertip)
          const focused = !!primary && primary.zone !== 'crown' && primary.zone !== 'hand'
          const hit = touch(fingertip, near, focused)
          if (near) padOffset(near, fingertip, radius, offset).applyQuaternion(back.copy(rig.quaternion).invert())
          if (hit === 'hold' || !touching) touching = hit
          return !!hit || !!near
        }, (center, index, thumb) => {
          if (!allow || !sample) return false
          sample.input(center, index, thumb, rig.matrixWorld)
          if (index) primary = surface?.near(sample.index)
          return sample.near || senses.embracing
        })
      } else if (pad) {
        if (input.gripSpace && !aiming) {
          const grip = frame.getPose(input.gripSpace, ref)
          if (grip && !grip.emulatedPosition && allow) {
            hand = grip.transform.position
            sample?.input(fingertip.copy(hand), undefined, undefined, rig.matrixWorld, !!pad.buttons[1]?.pressed)
            fingertip.copy(hand).applyMatrix4(rig.matrixWorld)
            touching ??= touch(fingertip, surface?.near(fingertip))
          }
        }
        const [, , x = 0, y = 0] = pad.axes
        if (input.handedness === 'left') {
          side = x
          forward = -y
        }
        if (input.handedness === 'right' && rotate) {
          rightPad = !curtain.visible
          const pose =
            rightPad && (jump.visible || y < -0.67) ? frame.getPose(input.targetRaySpace, ref) : null
          const pointing = rightPad && jump.aim(x, y, pose ?? null, frame.predictedDisplayTime)
          const angle = rightPad && !pointing ? stickYaw(x, dt) : 0
          if (angle) {
            player.rotateAtEyes(angle)
            turning = true
          }
        }
      }
      if (hand && !aiming && !drive.engaged && !chat.busy && !player.body.listening && !offer) {
        let greet = greetings.get(input)
        if (!greet) greetings.set(input, (greet = new Wave()))
        if (greet.sample(frame.predictedDisplayTime, hand, view.transform.position)) wave = true
      }
      if (touching && !wasTouching && !contact) pulse(input, 0.22, 62)
    }
    if (!rightPad) {
      jump.cancel()
      const angle = stickYaw(drive.right.x, dt)
      if (angle) {
        player.rotateAtEyes(angle)
        turning = true
      }
    }
    const gain = sticks.gain(side, forward, aiming || jump.visible || curtain.visible)
    const moved = gain ? player.navigate(side * gain, forward * gain, dt) : 0
    rig.updateMatrixWorld(true)
    readViewer(senses.player, player.eyes, view, frame, ref, rig, dt)
    if (aiming || jump.visible || turning) senses.reset()
    vignette(sticks.mode === 'shade' && dt ? moved / dt : 0, dt)
    let hover = watch.hover
    for (const w of wands) hover = w.project() || hover
    cooldown -= dt
    if (touching && touching !== 'hold' && !contact && cooldown <= 0) {
      cmd.fire(touching)
      cooldown = 1.33
    } else if (
      wave &&
      !senses.active && !player.body.touches?.active &&
      !touching &&
      cooldown <= 0 &&
      player.eyes.distanceTo(player.body.root.position) < 4.2
    ) {
      cmd.fire('wave')
      cooldown = 0.35
    }
    player.body.patted = touching === 'pat'
    contact = !!touching
    fingers.finish(senses.showHands)
    menu.draw(hover, world.night.value > 0.5, watch.visible)
    const seconds = (frame.predictedDisplayTime ?? performance.now()) / 1000
    bubbles.update(view.transform, seconds, reduced, menu.caption.visible)
    glass.update(player.eyes, view.transform.orientation, seconds)
    if (takePhoto) {
      takePhoto = false
      const lens = new T.PerspectiveCamera().copy(camera, false)
      lens.position.copy(player.eyes)
      lens.quaternion.copy(view.transform.orientation).premultiply(rig.quaternion)
      snapshot(renderer, world.scene, rig, lens, '潮间')
    }
    if (!jump.visible && !curtain.visible && !offer && !ui) return roll
  }
  let prior = false
  xr.addEventListener('sessionend', () => {
    chat.setAdult(false)
    chat.audio.headset(false)
    pause()
    for (const { pointer, grip } of wands) pointer.visible = grip.visible = false
    camera.rotation.set(0, 0, 0)
    player.callMode(prior)
    world.resize()
  })
  async function enter() {
    if (!navigator.xr) {
      cmd.toast('请在 Quest 浏览器的 HTTPS 页面进入 VR')
      return
    }
    chat.audio.enable()
    try {
      align = true
      prior = player.phone
      const session = await navigator.xr.requestSession('immersive-vr', {
        requiredFeatures: ['local-floor'],
        optionalFeatures: ['hand-tracking', 'tracked-sources', 'bounded-floor', 'body-tracking'],
      })
      session.addEventListener('visibilitychange', () => {
        if (session.visibilityState !== 'visible') pause()
      })
      try {
        configureEyes(xr, world.screen.resolution)
        await xr.setSession(session)
        chat.audio.headset(true)
        player.callMode(false)
      } catch (e) {
        await session.end()
        throw e
      }
    } catch {
      cmd.toast('没有进入 VR。请检查头显对沉浸模式的授权。')
    }
  }
  return { enter, frame, blink }
}
