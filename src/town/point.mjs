import * as T from 'three'

// Commit only a press and release on the same physical item. Losing a ray,
// opening the watch or changing hands cancels it, even mid-pinch.
export function clickLatch() {
  let owner, pressed, start
  return (input, down, key) => {
    if (!input || input !== owner) {
      owner = input
      pressed = down
      start = null
      return false
    }
    const click = !down && pressed && !!key && key === start
    if (!down) start = null
    else if (!pressed) start = key
    else if (key !== start) start = null
    pressed = down
    return click
  }
}

function actionLabel() {
  const sheet = document.createElement('canvas')
  sheet.width = 512
  sheet.height = 216
  const ctx = sheet.getContext('2d')
  const map = new T.CanvasTexture(sheet)
  map.colorSpace = T.SRGBColorSpace
  const mesh = new T.Mesh(new T.PlaneGeometry(1,1),
    new T.MeshBasicMaterial({ transparent:true, map, depthWrite:false, toneMapped:false }))
  mesh.name = 'Town action'
  mesh.renderOrder = 90
  let previous
  function draw(label, active) {
    if (previous === label+active) return
    previous = label+active
    ctx.clearRect(0,0,512,216)
    ctx.fillStyle = active ? '#185b67' : '#10232dee'
    ctx.strokeStyle = active ? '#a4f9ef' : '#ffffff'
    ctx.lineWidth = active ? 11 : 7
    ctx.beginPath()
    ctx.roundRect(12,12,488,192,96)
    ctx.fill()
    ctx.stroke()
    ctx.lineWidth = 11
    ctx.lineCap = ctx.lineJoin = 'round'
    ctx.beginPath()
    if (label === '坐下') {
      ctx.roundRect(88,54,84,48,12)
      ctx.roundRect(76,112,108,22,8)
      ctx.moveTo(90,134); ctx.lineTo(90,161)
      ctx.moveTo(170,134); ctx.lineTo(170,161)
    } else if (label === '起身') {
      ctx.moveTo(130,161); ctx.lineTo(130,52)
      ctx.moveTo(85,99); ctx.lineTo(130,52); ctx.lineTo(175,99)
    } else {
      ctx.arc(120,95,42,0,Math.PI*2)
      ctx.moveTo(150,125); ctx.lineTo(184,159)
    }
    ctx.stroke()
    ctx.font = '600 88px system-ui, sans-serif'
    ctx.fillStyle = 'white'
    ctx.textBaseline = 'middle'
    ctx.fillText(label,222,111)
    map.needsUpdate = true
  }
  return { mesh, draw }
}

export function townPointer(p, rig, changeSeat) {
  const { scene, camera } = p.st, { ui } = p.district
  const cast = new T.Raycaster(), q = new T.Quaternion()
  const { mesh, draw } = actionLabel()
  const line = new T.Line(new T.BufferGeometry().setFromPoints([new T.Vector3(),new T.Vector3()]),
    new T.LineBasicMaterial({ color:0xffffff, opacity:.84, transparent:true, depthWrite:false }))
  line.frustumCulled = false
  const dot = new T.Mesh(new T.SphereGeometry(.009,10,8), new T.MeshBasicMaterial({ color:0xe3fffa }))
  line.name = 'Town ray'
  line.renderOrder = 91
  dot.renderOrder = 92
  const group = new T.Group()
  group.add(line,dot,mesh)
  group.visible = false
  scene.add(group)
  const tip = new T.Vector3(), anchor = new T.Vector3(), front = new T.Vector3()
  const click = clickLatch()
  let active, source, down, next = 0, seated, readUntil = 0, text = ''
  function clear() {
    group.visible = false
    active = source = seated = undefined
    next = readUntil = 0
    click(null,false)
  }
  function trace(input,frame,ref) {
    const pose = frame.getPose(input.targetRaySpace,ref)
    if (!pose) return
    let held
    if (input.hand) {
      const at = key => {
        const joint = input.hand.get(key)
        return joint && frame.getJointPose(joint,ref)?.transform.position
      }
      const a = at('thumb-tip'), b = at('index-finger-tip')
      if (!a || !b) return
      held = tip.copy(a).distanceTo(b) < (source === input && down ? .034 : .022)
    } else held = !!input.gamepad?.buttons[0]?.pressed
    const { position, orientation } = pose.transform
    cast.ray.origin.copy(position)
    cast.ray.direction.set(0,0,-1).applyQuaternion(q.copy(orientation))
    cast.ray.applyMatrix4(rig.matrixWorld)
    cast.far = 3.1
    return held
  }
  function pick() { return p.district.pick(cast, false, Infinity) }
  function probe(input, frame, ref, force) {
    const held = trace(input,frame,ref)
    if (held == null) return
    const same = input === source
    const over = (seated || (same && active)) && cast.intersectObject(mesh,false)[0]
    // Limit real geometry queries on mobile. Always re-check at both edges.
    let hit, action
    if (seated) {
      action = { key: seated, label:'起身', changeSeat:true, run:ui.endTrip }
      if (!over) return
    } else if (force || (same && down !== held)) {
      hit = pick()
      if (over && (!hit || hit.distance >= over.distance - .01)) {
        // Re-test the original surface as well. A door may have closed, the
        // player may have moved, or the chip may now be in front of a wall.
        front.copy(cast.ray.direction)
        cast.ray.direction.subVectors(anchor,cast.ray.origin).normalize()
        const check = ui.pointed(p.feet,pick())
        cast.ray.direction.copy(front)
        if (check?.key === active.key) action = check
      }
      if (!action) action = ui.pointed(p.feet,hit)
    } else if (same) action = active
    if (!action) return
    if (hit && (!same || active?.key !== action.key)) {
      anchor.copy(hit.point)
      mesh.position.copy(anchor)
      mesh.position.y += .19
      mesh.position.addScaledVector(cast.ray.direction,-.08)
    }
    source = input
    active = action
    down = held
    const hot = !!over || down
    const size = T.MathUtils.clamp(camera.position.distanceTo(mesh.position)*.145,.18,.38) * (hot ? 1.13 : 1)
    mesh.scale.set(size,size*216/512,1)
    draw(action.label,hot)
    group.visible = mesh.visible = line.visible = dot.visible = true
    const beam = line.geometry.attributes.position
    const origin = cast.ray.origin
    beam.setXYZ(0,origin.x,origin.y,origin.z)
    const length = over?.distance ?? hit?.distance ?? origin.distanceTo(anchor)
    cast.ray.at(Math.max(.01,length-.006),dot.position)
    beam.setXYZ(1,dot.position.x,dot.position.y,dot.position.z)
    beam.needsUpdate = true
    if (click(input,down,action.key)) {
      const message = action.changeSeat ? changeSeat(action.run) : action.run()
      clear()
      if (message) {
        text = message
        readUntil = performance.now() + 8200
      }
    }
    return true
  }
  function update(frame,ref,blocked) {
    if (blocked) return clear()
    const now = frame.predictedDisplayTime ?? performance.now()
    const check = now >= next
    if (check) next = now + 60
    if (seated !== ui.seated) {
      clear()
      seated = ui.seated
      if (seated) {
        camera.getWorldDirection(front)
        front.y = 0
        if (front.lengthSq() < .001) front.set(0,0,-1)
        mesh.position.copy(camera.position).addScaledVector(front.normalize(),.89)
        mesh.position.y -= .42
      }
    }
    if (!seated && !active && (!check || !ui.canPoint(p.feet))) return
    mesh.quaternion.copy(camera.quaternion)
    mesh.updateMatrixWorld(true)
    const inputs = frame.session.inputSources
    if (source && Array.from(inputs).includes(source) && probe(source,frame,ref,check)) return
    if (seated || check) {
      // The hand that first found the item owns the gesture until it leaves.
      for (const input of inputs) {
        if (input === source || input.targetRayMode !== 'tracked-pointer') continue
        if (probe(input,frame,ref,true)) return
      }
    }
    click(null,false)
    active = source = undefined
    group.visible = !!seated
    line.visible = dot.visible = false
    if (seated) {
      mesh.scale.set(.2,.0844,1)
      draw('起身',false)
    }
  }
  return { update, clear, get reading() { return performance.now() < readUntil ? text : '' } }
}
