import * as T from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { digits } from '../../../src/game/body-profile.ts'

const el = (id) => document.getElementById(id)
const v = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z)
const clamp = T.MathUtils.clamp
const sideName = (s) => (s === 'L' ? '左' : '右')
const armPins = ['Hand', 'Foot', 'Shoulder', 'Forearm', 'Shin']
const titles = ['腕', '踝', '肩', '肘', '膝']
const spine = [
  ['Head', '头部', 'head'],
  ['Chest', '胸部', 'torso'],
  ['Hips', '骨盆', 'torso'],
]

export function makeStage(actor, state, actions) {
  const box = el('stage'),
    canvas = el('model'),
    ink = el('overlay'),
    ctx = ink.getContext('2d')
  const scene = new T.Scene(),
    renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true })
  const camera = new T.PerspectiveCamera(30, 1, 0.007, 80)
  const controls = new OrbitControls(camera, canvas)
  controls.minDistance = 0.075
  controls.maxDistance = 12
  controls.zoomSpeed = 0.82
  controls.maxPolarAngle = Math.PI - 0.04
  camera.position.set(0, 1.11, 3.75)
  controls.target.set(0, 0.845, 0)
  scene.add(actor.root)
  actor.root.traverse((o) => {
    if (o.isSkinnedMesh) o.frustumCulled = false
  })
  const plane = new T.Group()
  scene.add(plane)
  const grid = new T.GridHelper(8, 40, 0x94aecd, 0x94aecd)
  grid.material.transparent = true
  grid.material.opacity = 0.135
  grid.material.depthWrite = false
  grid.material.onBeforeCompile = (s) => {
    s.vertexShader =
      'varying vec3 vGrid;\n' +
      s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvGrid=position;')
    s.fragmentShader =
      'varying vec3 vGrid;\n' +
      s.fragmentShader.replace(
        '#include <opaque_fragment>',
        'diffuseColor.a*=1.-smoothstep(.85,3.9,length(vGrid.xz));\n#include <opaque_fragment>',
      )
  }
  plane.add(grid)
  const map = document.createElement('canvas')
  map.width = map.height = 192
  const c = map.getContext('2d'),
    g = c.createRadialGradient(96, 96, 0, 96, 96, 96)
  for (const [at, opacity] of [
    [0, 0.72],
    [0.28, 0.46],
    [0.63, 0.13],
    [1, 0],
  ])
    g.addColorStop(at, 'rgba(30,53,91,' + opacity + ')')
  c.fillStyle = g
  c.fillRect(0, 0, 192, 192)
  const texture = new T.CanvasTexture(map)
  texture.colorSpace = T.SRGBColorSpace
  function shadow(width, length, opacity) {
    const obj = new T.Mesh(
      new T.PlaneGeometry(width, length),
      new T.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false, opacity }),
    )
    obj.rotation.x = -Math.PI / 2
    plane.add(obj)
    return obj
  }
  const wide = shadow(1.47, 0.83, 0.33),
    feet = ['L', 'R'].map(() => shadow(0.27, 0.48, 0.67))
  const ring = new T.Mesh(
    new T.RingGeometry(0.681, 0.684, 120),
    new T.MeshBasicMaterial({
      color: 0x799bbf,
      transparent: true,
      opacity: 0.32,
      side: T.DoubleSide,
      depthWrite: false,
    }),
  )
  ring.rotation.x = -Math.PI / 2
  plane.add(ring)
  let W = 1,
    H = 1,
    drag = null,
    focus = 'all',
    follow = null,
    prev = null,
    tween = null
  const pins = []
  const group = () => state.group
  const hand = () => digits.includes(group()) || group() === 'hand'
  function resize() {
    W = box.clientWidth
    H = box.clientHeight
    if (!W || !H) return
    const d = Math.min(2, devicePixelRatio)
    ink.width = W * d
    ink.height = H * d
    ctx.setTransform(d, 0, 0, d, 0, 0)
    renderer.setPixelRatio(d)
    renderer.setSize(W, H, false)
    camera.aspect = W / H
    camera.updateProjectionMatrix()
    actions.dirty()
  }
  new ResizeObserver(resize).observe(box)
  function project(p) {
    const q = p.clone().project(camera)
    return {
      x: ((q.x + 1) * W) / 2,
      y: ((1 - q.y) * H) / 2,
      visible: q.z >= -1 && q.z <= 1 && Math.abs(q.x) <= 1 && Math.abs(q.y) <= 1,
    }
  }
  function screen(e) {
    const rect = box.getBoundingClientRect()
    return new T.Vector2((2 * (e.clientX - rect.left)) / W - 1, 1 - (2 * (e.clientY - rect.top)) / H)
  }
  function onPlane(e, plane) {
    const ray = new T.Raycaster()
    ray.setFromCamera(screen(e), camera)
    return ray.ray.intersectPlane(plane, v())
  }
  function marker(name, label, part, s, handle = false, small = false) {
    const o = document.createElement('button')
    o.className = 'marker' + (handle ? ' handle' : '') + (small ? ' small' : '')
    o.setAttribute('aria-label', label + (handle ? ' · 拖动定位' : ''))
    el('markers').appendChild(o)
    const down = (e) => {
      if (e.button !== 0 || drag) return
      e.preventDefault()
      e.stopPropagation()
      if (!handle) {
        actions.select(part, s, true)
        return
      }
      const pose = actor.position(name)
      const p = state.pose.targets[name] ? v(...state.pose.targets[name]) : pose
      const plane = new T.Plane().setFromNormalAndCoplanarPoint(camera.getWorldDirection(v()), p)
      const anchor = onPlane(e, plane)
      if (!anchor) return
      drag = { id: e.pointerId, plane, offset: p.sub(anchor), x: e.clientX, y: e.clientY, started: false }
      o.setPointerCapture(e.pointerId)
      actions.select(part, s, false)
    }
    o.onpointerdown = down
    o.onpointermove = (e) => {
      if (!drag || drag.id !== e.pointerId || !o.hasPointerCapture(e.pointerId)) return
      const p = onPlane(e, drag.plane)
      if (!p) return
      if (!drag.started) {
        if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 3) return
        actions.begin()
        drag.started = true
        tween = null
      }
      actions.target(name, p.add(drag.offset).toArray())
    }
    o.onlostpointercapture =
      o.onpointercancel =
      o.onpointerup =
        (e) => {
          if (!drag || drag.id !== e.pointerId) return
          if (drag.started) actions.end()
          drag = null
        }
    o.onclick = (e) => {
      if (e.detail === 0) actions.select(part, s, true)
    }
    o.ondblclick = () => {
      if (handle) actions.release(name)
    }
    pins.push({ o, name, part, s, handle, small })
  }
  for (const [k, title, part] of spine) marker(k, title, part)
  for (const s of ['L', 'R']) {
    armPins.forEach((k, i) => marker(k + s, sideName(s) + titles[i], i === 1 || i === 4 ? 'leg' : 'arm', s, i < 2))
    marker('Fin' + s, sideName(s) + '耳鳍', 'ear', s)
    marker('Fluke' + s, sideName(s) + '尾鳍', 'fluke', s)
    for (const [n, d] of digits.entries())
      marker(d + '01' + s, sideName(s) + ['拇指', '食指', '中指', '无名指', '小指'][n], d, s, false, true)
  }
  marker('Tail4', '尾干末端', 'tail', null, true)
  function frame(kind, view, instant = false) {
    focus = kind
    const s = state.side,
      k = group()
    let p = v(0, 0.855, 0),
      size = 2.08,
      dir = v(0.02, 0.044, 1),
      track = null
    if (kind === 'half') {
      track = 'Chest'
      p = actor.position(track).add(v(0, 0.06, 0))
      size = 1.13
    }
    if (kind === 'part') {
      track = hand()
        ? 'Hand' + s
        : {
            arm: 'Forearm' + s,
            head: 'Head',
            torso: 'Chest',
            leg: 'Shin' + s,
            tail: 'Tail3',
            ear: 'Fin' + s,
            fluke: 'Tail4',
          }[k]
      p = actor.position(track)
      size = hand()
        ? 0.31
        : { arm: 0.84, head: 0.59, torso: 0.96, leg: 1.24, tail: 0.98, ear: 0.43, fluke: 0.52 }[k]
      if (hand()) {
        p.lerp(actor.position('Middle02' + s), 0.6)
        dir.set(s === 'L' ? 0.72 : -0.72, 0.13, 1)
      }
      if (k === 'tail' || k === 'fluke') dir.set(0.35, -0.08, -1)
      if (k === 'ear') dir.set(s === 'L' ? 1 : -1, 0.13, 0.55)
      if (k === 'leg') dir.set(s === 'L' ? 0.7 : -0.7, -0.01, 1)
      if (k === 'head') p.y += 0.09
      if (k === 'arm') dir.set(s === 'L' ? 0.46 : -0.46, 0, 1)
    }
    if (view === 'rearQuarter') dir.set(1.04, 0.077, -0.86)
    if (view === 'threeQuarter') dir.set(0.94, 0.061, 1)
    if (kind === 'all' && ['jump', 'stretch'].includes(actor.clips[state.clip]?.key)) {
      size = 2.28
      p.y = 0.955
    }
    if (view === 'front') dir.set(0, 0.025, 1)
    if (view === 'back') dir.set(0, 0.025, -1)
    if (view === 'side') dir.set(state.side === 'L' ? 1 : -1, 0.02, 0)
    const height = size * Math.max(1, (kind === 'all' ? 0.56 : 1) / camera.aspect)
    const to = p.clone().addScaledVector(dir.normalize(), height / (2 * Math.tan((camera.fov * Math.PI) / 360)))
    const origin = controls.target.clone(),
      from = camera.position.clone(),
      dist = from.distanceTo(origin)
    const turn = new T.Quaternion().setFromUnitVectors(from.clone().sub(origin).normalize(), dir)
    tween = {
      start: performance.now(),
      p,
      origin,
      dist,
      delta: to.distanceTo(p) - dist,
      dir: from.sub(origin).normalize(),
      turn,
    }
    follow = track
    prev = track ? actor.position(track) : null
    if (instant) {
      controls.target.copy(p)
      camera.position.copy(to)
      tween = null
    }
    for (const b of el('cam').children) b.setAttribute('aria-pressed', String(b.dataset.focus === kind))
    controls.update()
    actions.dirty()
  }
  function cameraState() {
    return {
      position: camera.position.toArray(),
      target: controls.target.toArray(),
      fov: camera.fov,
      tone: box.dataset.tone || 'mist',
      focus,
    }
  }
  function restore(cam) {
    tween = follow = prev = null
    focus = cam.focus
    camera.position.fromArray(cam.position)
    controls.target.fromArray(cam.target)
    camera.fov = cam.fov
    camera.updateProjectionMatrix()
    box.dataset.tone = cam.tone
    for (const b of el('cam').children) b.setAttribute('aria-pressed', String(b.dataset.focus === focus))
    controls.update()
    actions.dirty()
  }
  function lens(f) {
    camera.fov = f
    camera.updateProjectionMatrix()
    actions.dirty()
  }
  function positionCamera() {
    if (tween) {
      const a = tween,
        t = clamp((performance.now() - a.start) / 360, 0, 1),
        u = t * t * (3 - 2 * t)
      controls.target.lerpVectors(a.origin, a.p, u)
      const dir = a.dir.clone().applyQuaternion(new T.Quaternion().slerp(a.turn, u))
      camera.position.copy(controls.target).addScaledVector(dir, a.dist + a.delta * u)
      if (t >= 1) tween = null
    }
    if (follow) {
      const next = actor.position(follow)
      const delta = next.clone().sub(prev)
      if (!tween && !drag) {
        controls.target.add(delta)
        camera.position.add(delta)
      }
      if (tween) tween.p.add(delta)
      prev = next
    }
    controls.update()
    camera.updateMatrixWorld(true)
    const tail = el('tailView')
    const label = camera.position.z < controls.target.z ? '回正面' : '看尾巴'
    if (tail.getAttribute('aria-label') !== label) {
      tail.setAttribute('aria-label', label)
      tail.querySelector('span').textContent = label
    }
  }
  function line(a, b, color, weight = 1, dash = []) {
    if (!a.visible && !b.visible) return
    ctx.beginPath()
    ctx.setLineDash(dash)
    ctx.moveTo(a.x, a.y)
    ctx.lineTo(b.x, b.y)
    ctx.strokeStyle = color
    ctx.lineWidth = weight
    ctx.stroke()
    ctx.setLineDash([])
  }
  function dot(a, r, fill, edge = '#fff') {
    if (!a.visible) return
    ctx.beginPath()
    ctx.arc(a.x, a.y, r, 0, Math.PI * 2)
    ctx.fillStyle = fill
    ctx.fill()
    ctx.lineWidth = 1.2
    ctx.strokeStyle = edge
    ctx.stroke()
  }
  const markPos = []
  let hovered
  function overlays() {
    const p = (id) => project(actor.position(id))
    const visible = !state.comparing && !state.clean && !state.replay
    ctx.clearRect(0, 0, W, H)
    const part = group(),
      s = state.side,
      only = focus === 'part'
    if (state.skeleton && visible) {
      for (const b of Object.values(actor.bones)) {
        if (!b.parent?.isBone || b.parent.name === 'Root') continue
        if (/^(Skirt|Hem|Wake|Hair|Lock|Wisp|Curl|Bang)/.test(b.name)) continue
        const a = p(b.name),
          z = p(b.parent.name)
        const thin = /Thumb|Index|Middle|Ring|Pinky|Twist/.test(b.name)
        line(a, z, '#05315899', thin ? 2.2 : 3.7)
        line(a, z, '#88e2fa', thin ? 1 : 1.8)
        dot(a, thin ? 1.75 : 3, '#144675')
      }
    }
    const sparse = state.contacts || state.skeleton
    for (const { o, name, part: k, s: side, handle, small } of pins) {
      let show = state.pins && visible
      if (small) show &&= hand() && only && side === s
      else if (k === 'tail' || k === 'fluke') show &&= part === 'tail' || part === 'fluke'
      else if (k === 'ear') show &&= part === 'ear' || part === 'head'
      else if (only) show &&= (hand() ? k === 'arm' && handle : k === part) && (!side || s === side)
      else if (!handle) show &&= !sparse && (k === part || k === 'torso')
      if ((state.contacts && !handle) || (state.contacts && only && hand())) show = false
      if (!show) {
        o.hidden = true
        continue
      }
      const res = actor.rig.result.get(name),
        point = p(name)
      let loc = point
      const far = res && res.error > 0.002
      if (far) {
        loc = project(res.requested)
        loc.x = clamp(loc.x, 15, W - 15)
        loc.y = clamp(loc.y, 15, H - 15)
        loc.visible = true
        line(point, loc, '#b55217', 2, [4, 4])
        dot(point, 5, '#de7029')
      }
      o.hidden = !loc.visible
      o.style.left = loc.x + 'px'
      o.style.top = loc.y + 'px'
      o.classList.toggle(
        'selected',
        ((part === k && (!side || s === side)) || (hand() && k === 'arm' && s === side)) && (handle || small),
      )
      o.classList.toggle('fixed', Boolean(res))
      o.classList.toggle('far', Boolean(far))
    }
    markPos.length = 0
    if (visible && state.contacts) {
      for (const m of actor.marks) {
        if (only) {
          if (hand() && (m.area !== 'hand' || !m.id.endsWith(s))) continue
          if ((part === 'tail' || part === 'fluke') && m.area !== 'tail') continue
          if (part === 'leg' && (!['leg', 'foot'].includes(m.area) || !m.id.endsWith(s))) continue
          if (part === 'arm' && (!['arm', 'hand'].includes(m.area) || !m.id.endsWith(s))) continue
        }
        const q = project(m.current)
        if (!q.visible) continue
        const hot = hovered === m
        markPos.push({ q, m })
        dot(q, hot ? 6 : only ? 4 : 3, m.current.y < -0.005 ? '#da5a37' : '#008b79')
      }
      const item = markPos.find(({ m }) => m === hovered)
      if (item) {
        const { q, m } = item
        const info = m.label + '  ·  ' + (m.current.y * 100).toFixed(1) + ' cm'
        ctx.font = '12px system-ui'
        const w = ctx.measureText(info).width + 18
        const x = clamp(q.x + 12, 5, W - w - 5),
          y = clamp(q.y - 25, 5, H - 35)
        ctx.beginPath()
        ctx.roundRect(x, y, w, 26, 6)
        ctx.fillStyle = '#142c48ed'
        ctx.fill()
        ctx.fillStyle = '#fff'
        ctx.fillText(info, x + 9, y + 17)
      }
    }
  }
  canvas.onpointermove = (e) => {
    if (!state.contacts) return
    const r = box.getBoundingClientRect()
    let d = 15,
      chosen
    for (const { q, m } of markPos) {
      const distance = Math.hypot(e.clientX - r.left - q.x, e.clientY - r.top - q.y)
      if (distance < d) {
        d = distance
        chosen = m
      }
    }
    if (chosen !== hovered) {
      hovered = chosen
      actions.dirty()
    }
  }
  canvas.onpointerleave = () => {
    hovered = null
    actions.dirty()
  }
  canvas.ondblclick = () => frame('all')
  // The same WebGL renderer and authored poses supply the small previews.
  // Render offscreen and restore both the main camera and the actor before
  // the next frame. No network requests or extra WebGL contexts.
  const width = 240,
    height = 188
  let target
  const previews = new Map()
  function preview(action) {
    if (previews.has(action.id)) return previews.get(action.id)
    if (!target) {
      target = new T.WebGLRenderTarget(width, height, { samples: Math.min(4, renderer.capabilities.maxSamples) })
      target.texture.colorSpace = T.SRGBColorSpace
    }
    const c = new T.OrthographicCamera(-1.2, 1.2, 0.94, -0.94, 0.01, 9)
    const snapshot = actor.capture()
    const floor = plane.visible
    const previous = renderer.getRenderTarget()
    const pixels = new Uint8Array(width * height * 4)
    try {
      actor.sample({
        clip: action.id,
        time: action.duration * action.poster,
        tailMotion: 1,
        pose: { values: {}, targets: {} },
      })
      const mid = actor.position('Hips')
      const close =
        [0, 3, 4, 5, 6].includes(action.group) && !['stretch', 'flourish', 'tail', 'rest'].includes(action.key)
      mid.y = close ? 1.178 : ({ jump: 1.09, stretch: 0.94, squat: 0.705 }[action.key] ?? 0.835)
      c.zoom = close ? 1.65 : 1
      c.updateProjectionMatrix()
      c.position.copy(mid).add(v(Math.sin(action.view) * 3, 0.16, Math.cos(action.view) * 3))
      c.lookAt(mid)
      plane.visible = false
      renderer.setRenderTarget(target)
      renderer.render(scene, c)
      renderer.readRenderTargetPixels(target, 0, 0, width, height, pixels)
    } finally {
      renderer.setRenderTarget(previous)
      plane.visible = floor
      actor.mix(snapshot, snapshot, 0)
      if (!state.replay) actor.sample(state, state.comparing)
    }
    const pic = document.createElement('canvas')
    pic.width = width
    pic.height = height
    const pen = pic.getContext('2d')
    const image = pen.createImageData(width, height)
    for (let i = 0; i < height; i++) {
      const a = (height - 1 - i) * width * 4
      image.data.set(pixels.subarray(a, a + width * 4), i * width * 4)
    }
    pen.putImageData(image, 0, 0)
    previews.set(action.id, pic.toDataURL())
    return previews.get(action.id)
  }
  function render() {
    positionCamera()
    const hip = actor.position('Hips')
    plane.visible = el('floor').checked
    ring.position.x = wide.position.x = hip.x
    ring.position.z = wide.position.z = hip.z
    for (const [i, s] of ['L', 'R'].entries()) {
      const foot = actor.position('Foot' + s)
      feet[i].position.set(foot.x, 0.0004, foot.z + 0.05)
      feet[i].material.opacity = clamp(0.67 - 3.45 * Math.max(0, foot.y - 0.09), 0.02, 0.67)
    }
    renderer.render(scene, camera)
    overlays()
    if (tween) actions.dirty()
  }
  controls.addEventListener('change', actions.dirty)
  controls.addEventListener('start', () => {
    tween = null
  })
  resize()
  frame('all', null, true)
  return {
    frame,
    fitTall() {
      const dist = camera.position.distanceTo(controls.target)
      const minDist = 2.26 / (2 * Math.tan((camera.fov * Math.PI) / 360))
      if (dist < minDist) {
        const offset = camera.position.clone().sub(controls.target).normalize()
        controls.target.y = Math.max(controls.target.y, 0.949)
        camera.position.copy(controls.target).addScaledVector(offset, minDist)
        controls.update()
      }
    },
    preview,
    render,
    cameraState,
    restore,
    lens,
    get focus() {
      return focus
    },
    thumbnail() {
      render()
      const shot = document.createElement('canvas')
      shot.width = 134
      shot.height = 148
      const w = shot.width,
        h = shot.height
      const g = shot.getContext('2d')
      g.fillStyle = '#e6eef7'
      g.fillRect(0, 0, w, h)
      const scale = Math.min(canvas.width / w, canvas.height / h)
      g.drawImage(
        canvas,
        (canvas.width - w * scale) / 2,
        (canvas.height - h * scale) / 2,
        w * scale,
        h * scale,
        0,
        0,
        w,
        h,
      )
      return shot.toDataURL('image/jpeg', 0.83)
    },
  }
}
