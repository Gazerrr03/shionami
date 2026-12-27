import { snapshot } from '../ui/photo.ts'
import * as T from 'three'
import { Wave } from '../game/wave.ts'
import { readViewer } from '../world/tracking.ts'
import { watchFace } from '../world/watchFace.ts'
import { wear } from '../world/wrist.ts'
import { liquidGlass, syncWristGlass } from '../ui/liquidGlass.ts'
import { watchNote } from '../ui/watchNote.ts'
import { lensCaption } from '../ui/caption.ts'
import { miniature } from './miniature.mjs'
import { HandDrive } from '../world/hand-drive.ts'
import { frameStats } from './frame-stats.mjs'
import { HighFive, trackedPalm } from '../world/high-five.ts'
import { stickYaw } from '../world/turn.ts'
import { configureEyes } from '../world/xr-resolution.mjs'
import { walkingFloor, townOrigin, streetHeading } from './standing.mjs'
import { trackedInput } from './tracked-input.mjs'
import { townPointer } from './point.mjs'
import { watchModel, preference } from './menu.mjs'

function wristMenu(p, glass) {
  const face = watchFace(glass)
  let revision = 0, key = '', state
  const { panel, dial } = face
  const model = watchModel(p, true, () => { key = ''; refresh() }, close)
  const note = watchNote()
  function refresh() {
    if (!panel.visible) return
    const next = model.read()
    // A clock tick cannot invalidate a press on the same home button.
    const stamp = JSON.stringify([next.page && next.title, next.page, next.detail, next.choices.map(o => o.label)])
    if (key === stamp) { state = next; return }
    if (!key || next.page !== '画面检测' || next.page !== state?.page) revision++
    key = stamp
    state = next
    const record = state.page === '收藏'
    const preview = note(state.detail, record, undefined, state.page === '画面检测')
    face.layout(!state.page, state.choices.map(o => o.label), preview)
  }
  function close() {
    if (panel.visible && model.page === '地图') p.atlas.close()
    panel.visible = false
    revision++
  }
  function back() {
    if (panel.visible && model.page) model.go('')
    else if (panel.visible) close()
    else p.talk?.interrupt()
  }
  return {
    panel, dial, refresh, close, back,
    get open() { return panel.visible },
    get side() { return preference('right') ? 'right' : 'left' },
    get pinned() { return preference('pinned') },
    toggle() {
      if (panel.visible) close()
      else { panel.visible = true; model.go('') }
    },
    press(u,v) {
      refresh()
      const i = face.hit(u,v)
      return i === -1 ? '' : revision + '/' + i
    },
    confirm(id) {
      refresh()
      if (!panel.visible || !id.startsWith(revision + '/')) return
      const i = Number(id.split('/')[1])
      if (i === -2) back()
      else if (i === -3) p.atlas.active ? p.atlas.dictate() : p.chat?.listen()
      else state.choices[i]?.run()
    },
    draw(hover, night, visible) {
      const live = p.atlas.active ? p.atlas.listening : !!p.talk?.live
      const fps = p.st.canvas.dataset.xrFps
      const title = panel.visible && state.page === '设置' && fps
        ? state.title + ' · ' + fps + ' FPS' : state?.title
      if (panel.visible) face.draw(title, Number(hover.split('/')[1] ?? -1), night, live, false)
      face.time(visible, live, false, night, p.district.ui.sky + (p.district.together ? ' · 同行' : ''))
    },
  }
}

export function townHeadset(p) {
  const { renderer, camera, scene, canvas } = p.st
  const { xr } = renderer
  const rig = new T.Group(), eyes = new T.PerspectiveCamera(90,1,.05,6000)
  const night = { value: 0 }
  const glass = liquidGlass({ renderer, scene, camera: eyes, rig, night })
  syncWristGlass(xr, glass)
  const menu = wristMenu(p, glass), watch = wear(menu), caption = lensCaption(glass)
  const marker = new T.Mesh(new T.SphereGeometry(.0055,12,8),
    new T.MeshBasicMaterial({ color: 0xffda99, depthTest: false, transparent: true }))
  marker.visible = rig.visible = false
  marker.renderOrder = 115
  rig.add(eyes, marker, menu.panel, menu.dial)
  eyes.add(caption.mesh)
  scene.add(rig)
  const updateInput = trackedInput(xr,rig)
  const drive = new HandDrive(rig), five = new HighFive()
  const touchPoint = new T.Vector3(), offeredPalm = new T.Vector3()
  function clearInput() {
    drive.reset()
    five.reset()
    p.district.partner?.body?.cancelHandOffer()
    p.district.partner?.body?.palm.stop()
  }
  const point = townPointer(p,rig,changeSeat), base = walkingFloor()
  // Match the desktop seat's forward direction under a short blink. Only
  // the rig yaw changes. Keep the user's real pitch, roll and hand poses.
  const veil = new T.Mesh(new T.PlaneGeometry(2,2),
    new T.MeshBasicMaterial({ color:0x101923, transparent:true, opacity:0, depthTest:false, depthWrite:false }))
  veil.position.z = -.15
  veil.renderOrder = 1000
  veil.visible = false
  eyes.add(veil)
  let pending
  function changeSeat(run) {
    if (veil.visible) return
    pending = run
    veil.visible = true
  }
  function stand() {
    if (p.district.ui.seated) changeSeat(p.district.ui.endTrip)
  }
  function cancelBlink() {
    pending = undefined
    veil.visible = false
    veil.material.opacity = 0
  }
  const ray = new T.Raycaster(), head = new T.Vector3(), forward = new T.Vector3()
  const last = new T.Vector3(), delta = new T.Vector3(), hand = new T.Quaternion()
  const pressed = new WeakMap()
  let greetings = new WeakMap()
  // Measure callbacks actually rendered by this player. No timer runs while
  // the system menu covers the app. Never conflate refresh rate with FPS.
  const stats = frameStats()
  function clearRate() {
    clearInput()
    greetings = new WeakMap()
    stats.reset()
    delete canvas.dataset.xrFps
  }
  let feedback = '', feedbackUntil = 0
  function speak() {
    if (p.atlas.active) return p.atlas.dictate()
    if (p.chat) return p.chat.listen()
    feedback = p.district.partner?.enabled ? '正在连接同行伙伴，请稍后再按 A' : '请先打开腕表，在同行中邀请伙伴'
    feedbackUntil = performance.now() + 3000
  }
  let view, first, hover = '', selected = '', takePhoto = false
  let floor, origin, heading, facing, manual = false
  function recenter() {
    clearInput()
    manual = true
    first = true
  }
  async function start() {
    p.clear()
    p.talk?.audio.enable()
    const fieldOfView = camera.fov
    const session = await navigator.xr.requestSession('immersive-vr', {
      requiredFeatures: ['local-floor'], optionalFeatures: ['hand-tracking', 'tracked-sources', 'bounded-floor'],
    })
    delete canvas.dataset.xrReport
    p.st.xrReport = undefined
    first = true
    floor = origin = undefined
    manual = false
    heading = Math.PI/2
    facing = p.yaw
    point.clear()
    rig.visible = true
    xr.enabled = true
    xr.setReferenceSpaceType('local-floor')
    session.addEventListener('end', () => {
      clearRate()
      cancelBlink()
      point.clear()
      floor?.removeEventListener('reset',recenter)
      if (p.table?.board.parent === rig) rig.remove(p.table.board)
      rig.visible = xr.enabled = false
      glass.reset()
      watch.clear()
      p.talk?.audio.headset(false)
      p.talk?.closeMic()
      selected = hover = ''
      camera.fov = fieldOfView
      if (p.talk) p.talk.inMenu = false
      queueMicrotask(() => { p.st.size(); canvas.focus() })
    }, { once: true })
    session.addEventListener('visibilitychange', () => {
      if (session.visibilityState !== 'visible') {
        clearRate()
        cancelBlink()
        point.clear()
        watch.clear()
        p.talk?.closeMic()
        first = true
      }
    })
    try {
      configureEyes(xr, p.st.quality.resolution)
      await xr.setSession(session)
      p.talk?.audio.headset(true)
    } catch (e) { await session.end(); throw e }
  }
  function update(frame, dt, auto) {
    const ref = xr.getReferenceSpace()
    if (!ref || frame.session.visibilityState !== 'visible') return false
    if (!floor) {
      floor = ref
      floor.addEventListener('reset',recenter)
    }
    if (!origin || manual) {
      const raw = frame.getViewerPose(floor)
      if (!raw) return false
      origin = townOrigin(floor,raw,manual)
      manual = false
      first = true
      if (origin.space !== ref) {
        // Three already acquired this frame's eye matrices with the old
        // reference space. Switch all tracked poses together next frame.
        xr.setReferenceSpace(origin.space)
        watch.clear()
        glass.reset()
        return false
      }
    }
    const pose = frame.getViewerPose(ref)
    if (!pose) { clearInput(); return false }
    view = pose.transform
    head.copy(view.position)
    eyes.position.copy(head)
    eyes.quaternion.copy(view.orientation)
    forward.set(0,0,-1).applyQuaternion(eyes.quaternion)
    heading = streetHeading(forward,heading)
    if (veil.visible) {
      const m = veil.material
      m.opacity = T.MathUtils.clamp(m.opacity + dt*(pending ? 9 : -6),0,1)
      if (pending && m.opacity === 1) {
        const run = pending
        pending = undefined
        run()
        facing = p.yaw
        first = true
      }
      veil.visible = m.opacity > 0
    }
    const resetFloor = first
    if (first) {
      last.copy(head)
      rig.rotation.y = facing - heading
      first = false
    }
    let x = false, right = 0, ahead = 0, turn = 0, incline = 0, pointer, trigger = false
    for (const input of frame.session.inputSources) {
      const pad = input.gamepad
      if (!pad || input.hand) continue
      const prev = pressed.get(input) ?? []
      const down = i => pad.buttons[i]?.pressed === true
      const tap = i => down(i) && !prev[i]
      if (input.handedness === 'left') {
        x = tap(4)
        ahead = -(pad.axes[3] ?? 0)
        right = pad.axes[2] ?? 0
      } else if (input.handedness === 'right') {
        if (tap(4)) speak()
        if (tap(5)) {
          if (!menu.open && p.district.ui.seated) stand()
          else menu.back()
        }
        turn = pad.axes[2] ?? 0
        incline = pad.axes[3] ?? 0
      }
      if (input.handedness !== menu.side) {
        pointer = input
        trigger = down(0)
      }
      prev[4] = down(4)
      prev[5] = down(5)
      pressed.set(input, prev)
    }
    const wasOccupied = watch.occupied
    watch.update(dt,frame,ref,view,x && !veil.visible)
    const body = p.district.partner?.body
    const blocked = wasOccupied || watch.occupied || veil.visible || (auto?.cabin && !p.district.ui.seated)
    drive.update(frame,ref,pose,blocked || body?.palm.connected)
    if (drive.left.pinched) {
      right = drive.left.x
      ahead = drive.left.y
    }
    if (drive.right.pinched) turn = drive.right.x
    if (p.talk) p.talk.inMenu = menu.open
    if (!veil.visible && !watch.occupied && (!auto?.cabin || p.district.ui.seated)) {
      rig.rotation.y += stickYaw(turn,dt)
      if (!auto?.cabin && Math.hypot(ahead,right) > .22) {
        p.district.ui.takeOver()
        p.move(ahead,right,dt*1.68,heading + rig.rotation.y)
      }
    }
    facing = heading + rig.rotation.y
    // All physical and stick displacement passes through the town walk solver.
    delta.subVectors(head,last).applyQuaternion(rig.quaternion)
    if (!veil.visible && !auto?.cabin && delta.lengthSq() < 1) p.translate(delta.x, delta.z)
    last.copy(head)
    rig.position.set(head.x,0,head.z).applyQuaternion(rig.quaternion).negate()
    rig.position.x += p.feet[0]
    rig.position.z += p.feet[2]
    rig.position.y = base(p.feet[1],dt,resetFloor || (auto?.cabin && !auto.stationary)) + origin.lift
    updateInput()
    rig.updateMatrixWorld(true)
    // Shared culling, interaction and audio need the head pose in world metres.
    eyes.getWorldPosition(camera.position)
    eyes.getWorldQuaternion(camera.quaternion)
    const viewer = p.district.partner?.viewer
    if (viewer) readViewer(viewer, camera.position, pose, frame, ref, rig, dt)
    const canTouch = !blocked && !drive.engaged && !pose.emulatedPosition && p.talk &&
      body?.senses.enabled && !body.gait.moving && body.root.position.distanceTo(camera.position) < 2.9 &&
      (body.palm.ready || body.acceptsHighFive('L') || body.acceptsHighFive('R')) &&
      body.gait.clearLine(body.root.position.toArray(),p.feet)
    if (canTouch && body.palm.ready) {
      body.handCenter(body.palm.side,offeredPalm)
      for (const input of frame.session.inputSources) {
        const pose = trackedPalm(input,frame,ref)
        if (pose && !pose.emulatedPosition)
          body.palm.touch(touchPoint.copy(pose.transform.position).applyMatrix4(rig.matrixWorld),offeredPalm)
      }
    }
    if (canTouch && !body.palm.offered) {
      const tap = five.update(body,frame,ref,rig,camera.position)
      if (tap) {
        void p.talk.interact('hand')
        tap.gamepad?.hapticActuators?.[0]?.pulse?.(.42,55)?.catch(() => {})
      }
    } else five.reset()
    // Reuse the house's three-sweep gesture in head-relative metres.
    // Do not mistake aiming at the watch or a controller recenter for a wave.
    if (viewer && viewer.source !== 'lost' && !blocked && !drive.engaged && !canTouch && !p.talk?.busy && !trigger) {
      for (const input of frame.session.inputSources) {
        const space = input.hand?.get('wrist') ?? input.gripSpace
        const handPose = space && frame.getPose(space,ref)
        if (!handPose || handPose.emulatedPosition) continue
        if (!greetings.has(input)) greetings.set(input, new Wave())
        if (greetings.get(input).sample(frame.predictedDisplayTime, handPose.transform.position, head)) {
          p.district.partner.returnWave()
          break
        }
      }
    } else if (viewer) greetings = new WeakMap()
    camera.fov = 120
    camera.aspect = 1.3
    camera.updateProjectionMatrix()
    marker.visible = false
    const wasOpen = menu.open
    hover = watch.hover
    const poseRay = menu.open && pointer && frame.getPose(pointer.targetRaySpace, ref)
    if (poseRay) {
      const t = poseRay.transform
      ray.ray.origin.copy(t.position)
      ray.ray.direction.set(0,0,-1).applyQuaternion(hand.copy(t.orientation))
      ray.ray.applyMatrix4(rig.matrixWorld)
      const hit = ray.intersectObject(menu.panel,false)[0]
      if (hit?.uv) {
        marker.position.copy(hit.point)
        rig.worldToLocal(marker.position)
        marker.visible = true
        hover = menu.press(hit.uv.x,hit.uv.y)
      }
    }
    if (trigger && selected === '') selected = hover || '-'
    if (!trigger || !pointer || !menu.open) {
      if (poseRay && !trigger && selected && selected === hover) menu.confirm(selected)
      selected = ''
    }
    point.update(frame,ref,drive.engaged || veil.visible || watch.occupied || wasOpen || (auto?.cabin && !p.district.ui.seated))
    // Anchor the relief in tracking space once. Turning your head changes
    // the compass heading without dragging the whole board along with you.
    if (menu.open && p.atlas.active) {
      const table = p.table ??= miniature(p)
      const board = table.board
      if (board.parent !== rig) {
        rig.add(board)
        board.scale.setScalar(.62)
        forward.y = 0
        if (forward.lengthSq() < .001) forward.set(0,0,-1)
        board.position.copy(head).addScaledVector(forward.normalize(),1.45)
        board.position.y += .16
        board.rotation.y = Math.atan2(-forward.x,-forward.z)
      }
      if (Math.abs(ahead) > .22) table.resize(Math.exp(ahead*dt*1.4))
      if (Math.hypot(turn,incline) > .22) table.drag(turn*dt*.65,incline*dt*.45,false)
      table.update()
    } else if (p.table?.board.parent === rig) rig.remove(p.table.board)
    night.value = ['暮色','夜航'].includes(p.district.ui.sky) ? 1 : 0
    menu.draw(hover, !!night.value, watch.visible)
    const line = p.chat?.subtitle
    const message = point.reading || (performance.now() < feedbackUntil && feedback) || p.chat?.microphone
    if (message) caption.draw(message,'','')
    else caption.draw(preference('captions',true) ? line?.text ?? '' : '', line?.who ?? '', line?.name ?? '')
    return true
  }
  function draw(ms,dt) {
    p.st.vista?.draw(ms,eyes,p.feet,dt,true)
    glass.update(camera.position, view.orientation, ms/1000)
    if (takePhoto) {
      takePhoto = false
      snapshot(renderer,scene,rig,camera,'風待町')
    }
    renderer.render(scene,eyes)
    const report = stats.tick(ms, xr.getSession()?.frameRate)
    if (report) {
      const cameras = xr.getCamera().cameras
      const viewport = cameras[0]?.viewport
      report.mode = p.st.vista ? canvas.dataset.vistaMode : cameras.length === 2 ? 'stereo' : 'mono'
      report.size = viewport ? viewport.z + '×' + viewport.w : '未知'
      p.st.xrReport = report
      canvas.dataset.xrFps = String(report.fps)
      canvas.dataset.xrReport = JSON.stringify(report)
    }
  }
  return { start, update, draw, recenter, stand, capture() { takePhoto = true } }
}
