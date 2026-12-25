import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { MeshoptDecoder } from 'meshoptimizer/decoder'
import { buildSpace, daylight, water } from './space.mjs'
import { eye } from './walk.mjs'
import { space, restore } from './viewpoint.mjs'

const clamp = T.MathUtils.clamp

function el(parent, tag, text, cls) {
  const e = document.createElement(tag)
  if (text != null) e.textContent = text
  if (cls) e.className = cls
  parent.append(e)
  return e
}

function release(root) {
  const used = new Set()
  root.traverse(object => {
    if (object.isInstancedMesh) used.add(object)
    if (object.isLight) object.shadow?.dispose()
    if (object.skeleton) used.add(object.skeleton)
    if (!object.geometry) return
    used.add(object.geometry)
    for (const mat of [object.material].flat()) {
      if (!mat) continue
      for (const prop of Object.values(mat)) if (prop?.isTexture) used.add(prop)
      used.add(mat)
    }
  })
  for (const item of used) {
    item.image?.close?.()
    item.dispose()
  }
}

function createStage(host, signal, shadows = true) {
  const frameWrap = el(host, 'div', null, 'vpFrameWrap')
  const frameBox = el(frameWrap, 'div', null, 'vpFrame desktop')
  const canvas = el(frameBox, 'canvas', null, 'screen')
  canvas.tabIndex = 0
  // preserveDrawingBuffer ensures freeze-frame & Before/After screenshots never capture blank buffers.
  const context = canvas.getContext('webgl2', { alpha: false, antialias: true, preserveDrawingBuffer: true })
  if (!context) throw Error('当前浏览器未提供 WebGL 2，请使用开启硬件加速的浏览器。')
  const renderer = new T.WebGLRenderer({ canvas, context, antialias: true, preserveDrawingBuffer: true })
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75))
  renderer.localClippingEnabled = true
  renderer.shadowMap.enabled = shadows
  renderer.shadowMap.type = T.PCFShadowMap
  renderer.shadowMap.autoUpdate = false
  const scene = new T.Scene()
  const camera = new T.PerspectiveCamera(42, 1, 0.08, 2800)
  const overlayLayer = el(frameBox, 'div', null, 'vpOverlay')

  const render = () => renderer.render(scene, camera)
  const onResizeCallbacks = new Set()
  function size() {
    const { clientWidth: w, clientHeight: h } = frameBox
    if (!w || !h) return
    renderer.setSize(w, h, false)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
    for (const cb of onResizeCallbacks) cb(w, h)
    render()
  }
  const resize = new ResizeObserver(size)
  resize.observe(frameWrap)
  resize.observe(frameBox)
  size()

  let handle
  function animate(fn) {
    let last = performance.now()
    function next(now) {
      if (signal.aborted) return
      const dt = clamp((now - last) / 1000, 0, .075)
      last = now
      if (!document.hidden && fn(dt)) render()
      handle = requestAnimationFrame(next)
    }
    handle = requestAnimationFrame(next)
  }
  signal.addEventListener('abort', () => {
    resize.disconnect()
    cancelAnimationFrame(handle)
    release(scene)
    renderer.dispose()
    renderer.forceContextLoss()
  }, { once: true })

  return { frameWrap, frameBox, canvas, overlayLayer, scene, camera, renderer, render, animate, size, onResizeCallbacks }
}

async function loadGlb(file, signal) {
  const request = await fetch('/media/' + file.revision, { signal })
  if (!request.ok) throw Error('模型已更新，请重新打开。')
  const manager = new T.LoadingManager()
  manager.setURLModifier(url => {
    if (!url.startsWith('blob:')) throw Error('只加载模型内嵌贴图')
    return url
  })
  const result = await new GLTFLoader(manager).setMeshoptDecoder(MeshoptDecoder).parseAsync(await request.arrayBuffer(), '')
  if (signal.aborted) { release(result.scene); signal.throwIfAborted() }
  return result
}

// Standalone 3D Model viewer (for Avatar / Building GLBs)
export async function modelView(host, file, signal) {
  const asset = await loadGlb(file, signal)
  const { canvas, scene, camera, animate, render } = createStage(host, signal, false)
  const isDark = () => document.documentElement.dataset.theme === 'dark'
  scene.background = new T.Color(isDark() ? 0x1a1f24 : 0xeaefee)
  let grid = new T.GridHelper(12, 24, isDark() ? 0x45505c : 0xb8c3c6, isDark() ? 0x2a3138 : 0xd3dcde)
  scene.add(grid, asset.scene, new T.HemisphereLight(0xfffefa, 0x8d99a6, 2.05))
  const sun = new T.DirectionalLight(0xfff9ea, 1.85)
  sun.position.set(3, 5, 4)
  scene.add(sun)

  const orbit = new OrbitControls(camera, canvas)
  orbit.enableDamping = false
  const mixer = new T.AnimationMixer(asset.scene)
  const actions = asset.animations.map(clip => mixer.clipAction(clip))
  const meshes = []
  asset.scene.traverse(obj => { if (obj.isMesh) meshes.push(obj) })
  const hips = asset.scene.getObjectByName('Hips')
  const last = hips?.getWorldPosition(new T.Vector3())
  const delta = new T.Vector3()

  function frame() {
    asset.scene.updateMatrixWorld(true)
    const box = new T.Box3()
    for (const mesh of meshes) if (mesh.visible) box.expandByObject(mesh, true)
    if (box.isEmpty()) return
    grid.position.y = box.min.y
    const centre = box.getCenter(new T.Vector3())
    const extent = box.getSize(new T.Vector3())
    const d = Math.max(extent.y, extent.x / camera.aspect, extent.z / camera.aspect) * 1.15 / (2 * Math.tan(camera.fov * Math.PI / 360))
    orbit.target.copy(centre)
    camera.position.copy(centre).addScaledVector(new T.Vector3(.28, extent.y < extent.x ? .72 : .18, 1).normalize(), d + extent.z * .3)
    orbit.minDistance = Math.max(.12, d * .08)
    orbit.maxDistance = d * 4
    orbit.update()
    render()
  }
  frame()
  orbit.addEventListener('change', render)
  signal.addEventListener('abort', () => { orbit.dispose(); mixer.stopAllAction(); mixer.uncacheRoot(asset.scene) }, { once: true })

  let action
  animate(dt => {
    if (!action || action.paused) return false
    mixer.update(dt)
    if (hips) {
      hips.getWorldPosition(delta).sub(last)
      last.add(delta)
      delta.y = 0
      camera.position.add(delta)
      orbit.target.add(delta)
    }
    return true
  })

  const nodeOf = mesh => {
    let owner = mesh, node
    while (owner && node == null) {
      node = asset.parser.associations.get(owner)?.nodes
      owner = owner.parent
    }
    return node
  }

  return {
    frame,
    focus(index) {
      for (const mesh of meshes) {
        const node = nodeOf(mesh)
        mesh.visible = index == null || node === index
      }
      frame()
    },
    setVisibility(hiddenSet) {
      for (const mesh of meshes) {
        const node = nodeOf(mesh)
        mesh.visible = !hiddenSet?.has(node)
      }
      render()
    },
    play(index) {
      mixer.stopAllAction()
      action = actions[index]
      action?.reset().play()
      render()
    },
    pause() { if (action) action.paused = !action.paused; return action?.paused },
    syncTheme(theme) {
      const dark = theme === 'dark'
      scene.background = new T.Color(dark ? 0x1a1f24 : 0xeaefee)
      const y = grid.position.y
      scene.remove(grid)
      grid.geometry.dispose()
      grid.material.dispose()
      grid = new T.GridHelper(12, 24, dark ? 0x45505c : 0xb8c3c6, dark ? 0x2a3138 : 0xd3dcde)
      grid.position.y = y
      scene.add(grid)
      render()
    },
  }
}

function buildDrapedLine(points, color = 0xffb44c, yLift = 0.22) {
  const pts = points.map(([x, y, z]) => new T.Vector3(x, y + yLift, z))
  if (pts.length < 2) return new T.Group()
  const curve = new T.CatmullRomCurve3(pts, false, 'catmullrom', 0.15)
  const geo = new T.TubeGeometry(curve, Math.max(8, pts.length * 3), 0.28, 8, false)
  const mesh = new T.Mesh(geo, new T.MeshBasicMaterial({ color }))
  return mesh
}

function buildDrapedBox(bounds, terrain, fallbackY = 0, color = 0xffb44c) {
  const [x0, z0, x1, z1] = bounds
  const steps = 16
  const pts = []
  const sampleY = (x, z) => (terrain ? (terrain.heightAt(x, z) ?? fallbackY) : fallbackY) + 0.25
  for (let i = 0; i <= steps; i++) { const x = x0 + (x1 - x0) * i / steps; pts.push(new T.Vector3(x, sampleY(x, z0), z0)) }
  for (let i = 1; i <= steps; i++) { const z = z0 + (z1 - z0) * i / steps; pts.push(new T.Vector3(x1, sampleY(x1, z), z)) }
  for (let i = steps - 1; i >= 0; i--) { const x = x0 + (x1 - x0) * i / steps; pts.push(new T.Vector3(x, sampleY(x, z1), z1)) }
  for (let i = steps - 1; i >= 0; i--) { const z = z0 + (z1 - z0) * i / steps; pts.push(new T.Vector3(x0, sampleY(x0, z), z)) }

  const group = new T.Group()
  const curve = new T.CatmullRomCurve3(pts, false, 'centripetal', 0.05)
  const border = new T.Mesh(
    new T.TubeGeometry(curve, Math.max(24, pts.length), 0.24, 6, false),
    new T.MeshBasicMaterial({ color })
  )
  group.add(border)
  return group
}

// Unified Unity-style Scene + Game Map Viewport Controller
export async function createMapViewport(host, { file, model, signal, start, onHover, onDraftComment, onSelectPin, onStateChange }) {
  const isWalk = file.kind === 'walk'
  const data = file.value
  const sp = space(file)
  const { views, move, ground, locate, landings } = sp
  const asset = isWalk ? null : await loadGlb(model, signal)

  const st = createStage(host, signal, true)
  const { frameBox, canvas, overlayLayer, scene, camera, renderer, render, animate, size, onResizeCallbacks } = st

  let groups = null, terrain = sp.terrain ?? null
  if (isWalk) {
    const built = buildSpace(scene, data)
    groups = built.groups
    terrain = built.terrain ?? terrain
  } else {
    daylight(scene, new T.Vector3(0, 2.5, 2), 18)
    const sea = water(scene, -2.28)
    groups = {
      terrain: new T.Group(), contours: new T.Group(), roads: new T.Group(),
      parcels: new T.Group(), shell: new T.Group(), covers: new T.Group(), furniture: new T.Group(),
    }
    groups.terrain.add(sea)
    asset.scene.traverse(o => {
      if (o.isMesh) {
        o.receiveShadow = o.castShadow = true
        o.userData = { layer: 'shell', label: o.name || '建筑网格' }
      }
    })
    groups.shell.add(asset.scene)
    for (const g of Object.values(groups)) scene.add(g)
  }
  renderer.shadowMap.needsUpdate = true

  // 3D annotation & comment groups
  const comment3DGroup = new T.Group()
  const activeSketchGroup = new T.Group()
  scene.add(comment3DGroup, activeSketchGroup)

  // HUD elements inside frameBox (Unity-style clickable Orientation Gizmo + Liquid Glass pills)
  const crosshair = el(overlayLayer, 'div', null, 'vpCrosshair')
  const gizmo = el(overlayLayer, 'div', null, 'vpGizmo')
  const north = el(gizmo, 'button', null, 'vpCompass')
  north.type = 'button'
  north.title = '点击回正到正北视角'
  el(north, 'span', 'N')
  const gizmoPills = el(gizmo, 'div', null, 'vpGizmoPills')
  for (const [dir, label] of [['top', '顶'], ['south', '南'], ['east', '东'], ['iso', '斜']]) {
    const b = el(gizmoPills, 'button', label)
    b.type = 'button'
    b.title = `切换到${label}视图`
    b.onclick = e => { e.stopPropagation(); snapView(dir) }
  }
  north.onclick = e => { e.stopPropagation(); snapView('north') }

  const hudBadge = el(overlayLayer, 'div', null, 'vpHudBadge')
  const sketchBanner = el(overlayLayer, 'div', null, 'vpToolHint')
  sketchBanner.hidden = true
  const pinsContainer = el(overlayLayer, 'div', null, 'vpPins')

  // State
  let mode = start && start !== 'overview' && start !== 'scene' ? 'game' : 'scene'
  let tool = 'navigate' // 'navigate' | 'pin' | 'polyline' | 'box'
  let aspectMode = 'desktop' // 'desktop' | 'mobile' | 'vr'
  let gameFov = 69
  let sectionLimit = Infinity
  let dirty = true

  // First-person pose
  const initialView = views.find(v => v.id === start) ?? views[0] ?? { id: 'origin', label: '起点', position: [0, 2, 0], target: [0, 2, -5] }
  let feet = [...initialView.position]
  let camY = feet[1] + eye
  const initDx = initialView.target[0] - feet[0], initDz = initialView.target[2] - feet[2]
  let yaw = Math.atan2(-initDz, initDx)
  let pitch = Math.atan2(initialView.target[1] - camY, Math.hypot(initDx, initDz))
  if (start?.includes(',')) {
    const pose = restore(start, ground)
    if (pose) {
      feet = pose.feet; camY = feet[1] + eye; yaw = pose.yaw; pitch = pose.pitch
      if (pose.fov) gameFov = pose.fov
      mode = 'game'
    }
  }

  // OrbitControls for Scene mode
  const orbit = new OrbitControls(camera, canvas)
  Object.assign(orbit, {
    minDistance: 2, maxDistance: 680, maxPolarAngle: Math.PI * 0.488,
    screenSpacePanning: false, zoomToCursor: true, rotateSpeed: 0.72, panSpeed: 0.95,
  })
  orbit.addEventListener('change', () => { if (mode === 'scene') dirty = true })
  signal.addEventListener('abort', () => orbit.dispose(), { once: true })

  function fitScene(topDown = false) {
    const ext = terrain ? Math.max(terrain.width, terrain.depth) : 34
    const center = terrain ? new T.Vector3(0, 4, 6) : new T.Vector3(0, 2.8, 3)
    orbit.target.copy(center)
    if (topDown) {
      camera.position.set(center.x, center.y + ext * 1.12, center.z + 0.01)
    } else {
      camera.position.set(center.x - ext * 0.56, center.y + ext * 0.58, center.z + ext * 0.72)
    }
    orbit.update()
    dirty = true
  }

  function snapView(dir) {
    if (mode !== 'scene') return
    const dist = Math.max(24, camera.position.distanceTo(orbit.target))
    const t = orbit.target.clone()
    if (dir === 'top') camera.position.set(t.x, t.y + dist, t.z + 0.01)
    else if (dir === 'north') camera.position.set(t.x, t.y + dist * 0.42, t.z + dist * 0.91)
    else if (dir === 'south') camera.position.set(t.x, t.y + dist * 0.42, t.z - dist * 0.91)
    else if (dir === 'east') camera.position.set(t.x - dist * 0.91, t.y + dist * 0.42, t.z)
    else fitScene(false)
    orbit.update()
    dirty = true
  }

  function framePoint(point, distance = 42) {
    if (!point || mode !== 'scene') return
    const dir = camera.position.clone().sub(orbit.target).normalize()
    if (dir.lengthSq() < 0.01) dir.set(-0.5, 0.6, 0.7).normalize()
    orbit.target.set(point[0], point[1], point[2])
    camera.position.copy(orbit.target).addScaledVector(dir, distance)
    orbit.update()
    dirty = true
  }

  let savedSceneCam = null
  function applyMode(nextMode, landingView = null) {
    if (mode === 'scene' && nextMode === 'game') {
      savedSceneCam = { pos: camera.position.clone(), target: orbit.target.clone() }
    }
    mode = nextMode
    setTool('navigate')
    if (landingView) {
      feet = [...landingView.position]
      camY = feet[1] + eye
      if (landingView.target) {
        const dx = landingView.target[0] - feet[0], dz = landingView.target[2] - feet[2]
        yaw = Math.atan2(-dz, dx)
        pitch = Math.atan2(landingView.target[1] - camY, Math.hypot(dx, dz))
      }
      if (typeof landingView.yaw === 'number') yaw = landingView.yaw
      if (typeof landingView.pitch === 'number') pitch = landingView.pitch
      if (typeof landingView.fov === 'number') gameFov = landingView.fov
    }
    gizmoPills.hidden = mode !== 'scene'
    orbit.enabled = mode === 'scene'
    frameBox.className = 'vpFrame ' + (mode === 'game' ? aspectMode : 'desktop')
    crosshair.hidden = mode !== 'game'
    size()
    if (mode === 'scene') {
      camera.fov = 40
      camera.near = 0.2
      camera.updateProjectionMatrix()
      if (savedSceneCam) {
        camera.position.copy(savedSceneCam.pos)
        orbit.target.copy(savedSceneCam.target)
        orbit.update()
      } else fitScene(false)
    } else {
      camera.fov = gameFov
      camera.near = 0.05
      camera.updateProjectionMatrix()
      syncGameCamera()
    }
    dirty = true
    notifyState()
  }

  function syncGameCamera() {
    camera.position.set(feet[0], camY, feet[2])
    camera.rotation.set(pitch, yaw - Math.PI / 2, 0, 'YXZ')
    camera.updateMatrixWorld()
  }

  function setAspect(nextAspect) {
    aspectMode = nextAspect
    if (nextAspect === 'mobile') gameFov = 58
    else if (nextAspect === 'vr') gameFov = 90
    else gameFov = 69
    if (mode === 'game') {
      frameBox.className = 'vpFrame ' + aspectMode
      camera.fov = gameFov
      size()
      dirty = true
    }
    notifyState()
  }

  function setFov(nextFov) {
    gameFov = clamp(Number(nextFov) || 69, 40, 110)
    if (mode === 'game') {
      camera.fov = gameFov
      camera.updateProjectionMatrix()
      dirty = true
    }
    notifyState()
  }

  function setSection(val) {
    if (val === 'none' || val == null) {
      sectionLimit = Infinity
      if (groups.covers) groups.covers.visible = groups.shell.visible
      renderer.clippingPlanes = []
    } else if (val === 'open') {
      sectionLimit = Infinity
      if (groups.covers) groups.covers.visible = false
      renderer.clippingPlanes = []
    } else {
      sectionLimit = Number(val)
      renderer.clippingPlanes = Number.isFinite(sectionLimit) ? [new T.Plane(new T.Vector3(0, -1, 0), sectionLimit)] : []
    }
    renderer.shadowMap.enabled = !Number.isFinite(sectionLimit)
    renderer.shadowMap.needsUpdate = true
    dirty = true
  }

  function setLayerVisible(layerId, visible) {
    if (layerId === 'terrain') {
      groups.terrain.visible = visible
      if (groups.contours) groups.contours.visible = visible && contoursVisible
    } else if (layerId === 'contours') {
      contoursVisible = visible
      if (groups.contours) groups.contours.visible = visible && groups.terrain.visible
    } else if (layerId === 'buildings') {
      groups.shell.visible = visible
      if (groups.covers) groups.covers.visible = visible
    } else if (layerId === 'interiors') {
      groups.furniture.visible = visible
      if (groups.detail) groups.detail.visible = visible
    } else if (groups[layerId]) {
      groups[layerId].visible = visible
    }
    renderer.shadowMap.needsUpdate = true
    dirty = true
  }
  let contoursVisible = true

  // Raycasting against visible spatial geometry
  const raycaster = new T.Raycaster()
  const pointer = new T.Vector2()
  function pickMeshes(terrainOnly = false) {
    const targets = terrainOnly ? [groups.terrain] : [groups.terrain, groups.roads, groups.parcels, groups.shell, groups.covers, groups.furniture]
    return targets.filter(g => g && g.visible).flatMap(g => {
      const list = []
      g.traverse(o => { if (o.isMesh && o.visible && o.name !== 'WaterSurface') list.push(o) })
      return list
    })
  }

  function raycastPixel(px, py, terrainOnly = false) {
    const w = frameBox.clientWidth, h = frameBox.clientHeight
    if (!w || !h) return null
    pointer.set(2 * px / w - 1, 1 - 2 * py / h)
    camera.updateMatrixWorld()
    raycaster.setFromCamera(pointer, camera)
    const hits = raycaster.intersectObjects(pickMeshes(terrainOnly), false)
    const hit = hits.find(item => item.point.y <= sectionLimit)
    if (!hit) return null
    const { x, y, z } = hit.point
    const slopePct = terrain ? terrain.slopePctAt(x, z) : null
    const loc = terrain ? terrain.zoneName(x, z) : locate([x, y, z])
    return {
      point: [+x.toFixed(2), +y.toFixed(2), +z.toFixed(2)],
      distance: +hit.distance.toFixed(2),
      elevation: +y.toFixed(2),
      slopePct,
      location: loc,
      targetLayer: hit.object.userData?.layer ?? 'terrain',
      targetObject: hit.object.userData?.objectId || hit.object.userData?.label || hit.object.name || null,
    }
  }

  function raycastCenter() {
    return raycastPixel(frameBox.clientWidth / 2, frameBox.clientHeight / 2, false)
  }

  // Tool switching (Scene spatial sketch tools)
  let drawing = null // { kind: 'polyline'|'box', points: [], start: null, current: null }
  function clearActiveSketch() {
    drawing = null
    while (activeSketchGroup.children.length) {
      const ch = activeSketchGroup.children.pop()
      ch.traverse(o => { o.geometry?.dispose(); o.material?.dispose() })
    }
    dirty = true
  }

  function setTool(nextTool) {
    clearActiveSketch()
    tool = mode === 'scene' ? nextTool : 'navigate'
    gizmoPills.hidden = mode !== 'scene'
    orbit.enabled = mode === 'scene' && tool === 'navigate'
    canvas.style.cursor = tool === 'navigate' ? 'grab' : 'crosshair'
    const hints = {
      navigate: '',
      pin: '点击三维场地上的任意位置或构件留批注（Esc 取消）',
      polyline: '按住鼠标在地表拖出一条走向线，松开填写批注（Esc 取消）',
      box: '按住鼠标在地表拉框圈出一片区域，松开填写批注（Esc 取消）',
    }
    sketchBanner.textContent = hints[tool] || ''
    sketchBanner.hidden = !hints[tool]
    notifyState()
  }

  function currentCameraSpec() {
    if (mode === 'game') {
      const dir = camera.getWorldDirection(new T.Vector3())
      const target = camera.position.clone().addScaledVector(dir, 10)
      return {
        position: [feet[0], camY, feet[2]].map(n => +n.toFixed(3)),
        target: target.toArray().map(n => +n.toFixed(3)),
        yaw: +yaw.toFixed(5),
        pitch: +pitch.toFixed(5),
        fov: gameFov,
        aspectMode,
      }
    }
    const dir = orbit.target.clone().sub(camera.position)
    const horiz = Math.hypot(dir.x, dir.z)
    return {
      position: camera.position.toArray().map(n => +n.toFixed(3)),
      target: orbit.target.toArray().map(n => +n.toFixed(3)),
      yaw: +Math.atan2(-dir.z, dir.x).toFixed(5),
      pitch: +Math.atan2(dir.y, horiz).toFixed(5),
      fov: camera.fov,
      aspectMode: 'desktop',
    }
  }

  function capturePng() {
    render()
    return canvas.toDataURL('image/png')
  }

  // Same-camera re-capture for Before/After comparison!
  function captureAtComment(comment) {
    const prevMode = mode
    const prevPos = camera.position.clone()
    const prevRot = camera.rotation.clone()
    const prevFov = camera.fov
    const prevTarget = orbit.target.clone()

    const c = comment.camera
    camera.fov = c.fov || (comment.viewMode === 'game' ? 69 : 40)
    camera.updateProjectionMatrix()
    if (comment.viewMode === 'game') {
      camera.position.set(...c.position)
      camera.rotation.set(c.pitch, c.yaw - Math.PI / 2, 0, 'YXZ')
    } else {
      camera.position.set(...c.position)
      if (c.target) camera.lookAt(...c.target)
    }
    camera.updateMatrixWorld()
    render()
    const dataUrl = canvas.toDataURL('image/png')

    // Restore
    camera.fov = prevFov
    camera.position.copy(prevPos)
    camera.rotation.copy(prevRot)
    orbit.target.copy(prevTarget)
    camera.updateProjectionMatrix()
    if (prevMode === 'scene') orbit.update()
    render()
    return dataUrl
  }

  function teleportToComment(comment) {
    const c = comment.camera
    if (comment.viewMode === 'game') {
      aspectMode = c.aspectMode || 'desktop'
      gameFov = c.fov || 69
      const fY = c.position[1] - eye
      const gY = ground(c.position[0], c.position[2], fY) ?? fY
      applyMode('game', {
        position: [c.position[0], gY, c.position[2]],
        yaw: c.yaw,
        pitch: c.pitch,
        fov: gameFov,
      })
    } else {
      if (mode !== 'scene') applyMode('scene')
      camera.position.set(...c.position)
      if (c.target) orbit.target.set(...c.target)
      orbit.update()
      dirty = true
    }
  }

  // Trigger POV freeze & comment from Game mode (or current Scene view)
  function triggerPovComment() {
    const hit = raycastCenter()
    const cam = currentCameraSpec()
    const fallbackAnchor = (() => {
      const dir = camera.getWorldDirection(new T.Vector3())
      const p = camera.position.clone().addScaledVector(dir, 12)
      return [+p.x.toFixed(2), +p.y.toFixed(2), +p.z.toFixed(2)]
    })()
    const beforePng = capturePng()
    onDraftComment?.({
      kind: mode === 'game' ? 'pov' : 'point',
      viewMode: mode,
      camera: cam,
      spatial: {
        anchor: hit ? hit.point : fallbackAnchor,
        elevation: hit ? hit.elevation : +(feet[1]).toFixed(2),
        slopePct: hit ? hit.slopePct : (terrain ? terrain.slopePctAt(feet[0], feet[2]) : null),
        location: mode === 'game' ? locate(feet) : (hit?.location ?? '场景'),
        targetLayer: hit?.targetLayer ?? 'terrain',
        targetObject: hit?.targetObject ?? null,
      },
      beforePng,
    })
  }

  // Render 3D pins, polylines and boxes for saved comments
  let currentComments = [], selectedCommentId = null, pinElements = []
  function setComments(list, activeId = null) {
    currentComments = list ?? []
    selectedCommentId = activeId
    while (comment3DGroup.children.length) {
      const ch = comment3DGroup.children.pop()
      ch.traverse(o => { o.geometry?.dispose(); o.material?.dispose() })
    }
    pinsContainer.replaceChildren()
    pinElements = []

    for (const item of currentComments) {
      const isSelected = item.id === selectedCommentId
      const col = item.status === 'resolved' ? 0x4caf84 : item.status === 'pending-verify' ? 0x4da6ff : (isSelected ? 0xff6f47 : 0xffb44c)
      if (item.kind === 'polyline' && item.spatial?.polyline?.length >= 2) {
        comment3DGroup.add(buildDrapedLine(item.spatial.polyline, col, isSelected ? 0.3 : 0.2))
      } else if (item.kind === 'box' && item.spatial?.box?.length === 4) {
        comment3DGroup.add(buildDrapedBox(item.spatial.box, terrain, item.spatial.elevation || 0, col))
      }
      const badge = el(pinsContainer, 'button', `#${item.number}`, `vpPin status-${item.status}` + (isSelected ? ' active' : ''))
      badge.title = `#${item.number} (${item.kind}) · 双击回到此机位\n${item.text}`
      badge.onclick = e => {
        e.stopPropagation()
        onSelectPin?.(item)
      }
      badge.ondblclick = e => {
        e.stopPropagation()
        teleportToComment(item)
        onSelectPin?.(item)
      }
      pinElements.push({ item, badge })
    }
    dirty = true
  }

  function updatePinPositions() {
    const w = frameBox.clientWidth, h = frameBox.clientHeight
    camera.updateMatrixWorld()
    for (const { item, badge } of pinElements) {
      const a = item.spatial?.anchor
      if (!a) { badge.hidden = true; continue }
      const v = new T.Vector3(a[0], a[1] + 1.25, a[2]).project(camera)
      if (v.z > 1 || v.z < -1) { badge.hidden = true; continue }
      const x = (v.x + 1) * w / 2
      const y = (1 - v.y) * h / 2
      if (x < -24 || x > w + 24 || y < -24 || y > h + 24) { badge.hidden = true; continue }
      badge.hidden = false
      badge.style.left = x + 'px'
      badge.style.top = y + 'px'
    }
  }
  onResizeCallbacks.add(() => { dirty = true })

  // Pointer & keyboard interaction
  const pressed = new Set()
  let gameDrag = null
  const on = (target, ev, fn) => target.addEventListener(ev, fn, { signal })

  function pixelOf(e) {
    const r = frameBox.getBoundingClientRect()
    return [e.clientX - r.left, e.clientY - r.top]
  }

  on(canvas, 'pointerdown', e => {
    if (e.button !== 0) return
    const [px, py] = pixelOf(e)
    if (mode === 'game') {
      canvas.focus()
      canvas.setPointerCapture(e.pointerId)
      gameDrag = [e.clientX, e.clientY, e.pointerId]
      return
    }
    // Scene mode tools
    if (tool === 'pin') {
      const hit = raycastPixel(px, py, false)
      if (!hit) return
      const beforePng = capturePng()
      const cam = currentCameraSpec()
      setTool('navigate')
      onDraftComment?.({
        kind: 'point',
        viewMode: 'scene',
        camera: cam,
        spatial: {
          anchor: hit.point,
          elevation: hit.elevation,
          slopePct: hit.slopePct,
          location: hit.location,
          targetLayer: hit.targetLayer,
          targetObject: hit.targetObject,
        },
        beforePng,
      })
      return
    }
    if (tool === 'polyline' || tool === 'box') {
      const hit = raycastPixel(px, py, true) ?? raycastPixel(px, py, false)
      if (!hit) return
      canvas.setPointerCapture(e.pointerId)
      drawing = { kind: tool, points: [hit.point], start: hit.point, current: hit.point, pointerId: e.pointerId }
    }
  })

  on(canvas, 'pointermove', e => {
    const [px, py] = pixelOf(e)
    if (mode === 'game') {
      if (gameDrag?.[2] === e.pointerId) {
        yaw -= (e.clientX - gameDrag[0]) * 0.0048
        pitch = clamp(pitch - (e.clientY - gameDrag[1]) * 0.0048, -1.36, 1.36)
        gameDrag = [e.clientX, e.clientY, e.pointerId]
        dirty = true
      }
      return
    }
    if (drawing && drawing.pointerId === e.pointerId) {
      const hit = raycastPixel(px, py, true) ?? raycastPixel(px, py, false)
      if (!hit) return
      while (activeSketchGroup.children.length) {
        const ch = activeSketchGroup.children.pop()
        ch.traverse(o => { o.geometry?.dispose(); o.material?.dispose() })
      }
      if (drawing.kind === 'polyline') {
        const last = drawing.points.at(-1)
        if (Math.hypot(hit.point[0] - last[0], hit.point[2] - last[2]) >= 2.2) {
          drawing.points.push(hit.point)
        }
        const previewPts = [...drawing.points, hit.point]
        activeSketchGroup.add(buildDrapedLine(previewPts, 0xff6f47, 0.28))
        const stats = terrain ? terrain.samplePolyline(previewPts)?.stats : null
        if (stats) sketchBanner.textContent = `画线中 · 长度 ${stats.lengthM} m · 高差 ${stats.netClimbM} m · 平均坡度 ${stats.avgSlopePct}%（最大 ${stats.maxSlopePct}%）`
      } else if (drawing.kind === 'box') {
        drawing.current = hit.point
        const bounds = [
          Math.min(drawing.start[0], hit.point[0]), Math.min(drawing.start[2], hit.point[2]),
          Math.max(drawing.start[0], hit.point[0]), Math.max(drawing.start[2], hit.point[2]),
        ]
        if (bounds[2] - bounds[0] > 0.5 && bounds[3] - bounds[1] > 0.5) {
          activeSketchGroup.add(buildDrapedBox(bounds, terrain, hit.point[1], 0xff6f47))
          const stats = terrain ? terrain.sampleBox(...bounds)?.stats : null
          if (stats) sketchBanner.textContent = `框选中 · ${stats.widthM} × ${stats.depthM} m（${stats.areaM2} m²）· 海拔 ${stats.minElevM}～${stats.maxElevM} m · 均坡 ${stats.avgSlopePct}%`
        }
      }
      dirty = true
      return
    }
    if (!e.buttons) {
      const hit = raycastPixel(px, py, false)
      onHover?.(hit)
    }
  })

  on(canvas, 'pointerup', e => {
    if (gameDrag?.[2] === e.pointerId) { gameDrag = null; return }
    if (!drawing || drawing.pointerId !== e.pointerId) return
    const finished = drawing
    drawing = null
    if (finished.kind === 'polyline') {
      if (finished.points.length < 2) { clearActiveSketch(); return }
      const sampled = terrain ? terrain.samplePolyline(finished.points) : { points: finished.points, stats: { pointCount: finished.points.length } }
      const mid = sampled.points[Math.floor(sampled.points.length / 2)]
      const beforePng = capturePng()
      const cam = currentCameraSpec()
      setTool('navigate')
      onDraftComment?.({
        kind: 'polyline',
        viewMode: 'scene',
        camera: cam,
        spatial: {
          anchor: mid,
          elevation: mid[1],
          slopePct: sampled.stats?.avgSlopePct ?? null,
          location: terrain ? terrain.zoneName(mid[0], mid[2]) : '路径选线',
          targetLayer: 'roads',
          polyline: sampled.points,
          polylineStats: sampled.stats,
        },
        beforePng,
      })
    } else if (finished.kind === 'box' && finished.current) {
      const [x0, , z0] = finished.start, [x1, , z1] = finished.current
      if (Math.hypot(x1 - x0, z1 - z0) < 2) { clearActiveSketch(); return }
      const sampled = terrain
        ? terrain.sampleBox(x0, z0, x1, z1)
        : { bounds: [Math.min(x0, x1), Math.min(z0, z1), Math.max(x0, x1), Math.max(z0, z1)], stats: {} }
      const cx = +((x0 + x1) / 2).toFixed(2), cz = +((z0 + z1) / 2).toFixed(2)
      const cy = terrain ? +(terrain.heightAt(cx, cz) ?? finished.current[1]).toFixed(2) : finished.current[1]
      const beforePng = capturePng()
      const cam = currentCameraSpec()
      setTool('navigate')
      onDraftComment?.({
        kind: 'box',
        viewMode: 'scene',
        camera: cam,
        spatial: {
          anchor: [cx, cy, cz],
          elevation: cy,
          slopePct: sampled.stats?.avgSlopePct ?? null,
          location: terrain ? terrain.zoneName(cx, cz) : '框选片区',
          targetLayer: 'terrain',
          box: sampled.bounds,
          boxStats: sampled.stats,
        },
        beforePng,
      })
    }
  })

  // Double-click in Scene mode drops directly into First-Person Game mode at that point!
  on(canvas, 'dblclick', e => {
    if (mode !== 'scene' || tool !== 'navigate') return
    const [px, py] = pixelOf(e)
    const hit = raycastPixel(px, py, false)
    if (!hit) return
    const options = landings(hit.point[0], hit.point[2], sectionLimit)
    if (!options.length) {
      sketchBanner.textContent = '此处水面或陡崖无法站立，请双击陆地缓坡或路面'
      sketchBanner.hidden = false
      setTimeout(() => { if (tool === 'navigate') sketchBanner.hidden = true }, 2200)
      return
    }
    const heading = orbit.target.clone().sub(camera.position).setY(0).normalize()
    const [lx, ly, lz] = options[0].feet
    applyMode('game', {
      position: [lx, ly, lz],
      target: [lx + heading.x * 5, ly + eye - 0.1, lz + heading.z * 5],
    })
  })

  const moveKeys = ['KeyW', 'KeyS', 'KeyA', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftLeft', 'ShiftRight']
  on(window, 'keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.target.matches('input,textarea,select,[contenteditable]')) return
    if (e.code === 'Escape') {
      if (tool !== 'navigate') { setTool('navigate'); e.preventDefault() }
      return
    }
    if (e.code === 'KeyG' && !e.repeat) {
      e.preventDefault()
      applyMode(mode === 'scene' ? 'game' : 'scene')
      return
    }
    if (e.code === 'KeyF' && !e.repeat && mode === 'scene') {
      e.preventDefault()
      const activePin = currentComments.find(c => c.id === selectedCommentId)
      if (activePin?.spatial?.anchor) framePoint(activePin.spatial.anchor, 38)
      else fitScene(false)
      return
    }
    if (e.code === 'KeyC' && !e.repeat) {
      e.preventDefault()
      triggerPovComment()
      return
    }
    if (mode === 'game' && moveKeys.includes(e.code)) {
      e.preventDefault()
      pressed.add(e.code)
    }
  })
  on(window, 'keyup', e => pressed.delete(e.code))
  on(window, 'blur', () => pressed.clear())

  function advance(dist, held) {
    const fwd = Number(held.has('KeyW')) - Number(held.has('KeyS'))
    const side = Number(held.has('KeyD')) - Number(held.has('KeyA'))
    if (!fwd && !side) return
    const d = dist / Math.max(1, Math.hypot(fwd, side))
    feet = move(feet, d * (Math.cos(yaw) * fwd + Math.sin(yaw) * side), d * (-Math.sin(yaw) * fwd + Math.cos(yaw) * side))
  }

  function updateHud() {
    if (mode === 'scene') {
      const az = orbit.getAzimuthalAngle()
      north.style.setProperty('--az', az + 'rad')
      hudBadge.textContent = `Scene 城规视角 · 双击地面落入第一人称 · G 切换模式`
    } else {
      north.style.setProperty('--az', (Math.PI / 2 - yaw) + 'rad')
      const slope = terrain ? ` · 坡度 ${terrain.slopePctAt(feet[0], feet[2])}%` : ''
      hudBadge.textContent = `Game · ${locate(feet)} · (${feet[0].toFixed(1)}, ${feet[2].toFixed(1)}) · 海拔 ${feet[1].toFixed(2)} m${slope} · FOV ${gameFov}°`
    }
    updatePinPositions()
  }

  function notifyState() {
    onStateChange?.({ mode, tool, aspectMode, fov: gameFov, views, currentFeet: feet })
  }

  // Initialize starting mode
  if (mode === 'scene') {
    fitScene(false)
    applyMode('scene')
  } else {
    applyMode('game')
  }

  animate(dt => {
    if (mode === 'game') {
      if (pressed.size) {
        yaw += dt * 1.85 * (Number(pressed.has('ArrowLeft')) - Number(pressed.has('ArrowRight')))
        pitch = clamp(pitch + dt * 1.2 * (Number(pressed.has('ArrowUp')) - Number(pressed.has('ArrowDown'))), -1.36, 1.36)
        advance(dt * (pressed.has('ShiftLeft') || pressed.has('ShiftRight') ? 6.5 : 3.2), pressed)
        dirty = true
      }
      if (Math.abs(feet[1] + eye - camY) > .001) {
        camY += (feet[1] + eye - camY) * (1 - Math.exp(-dt * 15))
        dirty = true
      }
      if (dirty) syncGameCamera()
    }
    if (!dirty) return false
    dirty = false
    updateHud()
    return true
  })

  return {
    get state() { return { mode, tool, aspectMode, fov: gameFov, views } },
    setMode: applyMode,
    setTool,
    setAspect,
    setFov,
    setSection,
    setLayerVisible,
    fitScene,
    snapView,
    framePoint,
    jumpToView(viewId) {
      const v = views.find(item => item.id === viewId)
      if (v) applyMode('game', v)
    },
    triggerPovComment,
    setComments,
    teleportToComment,
    captureAtComment,
    capturePng,
    currentViewpointLink() {
      if (mode === 'game') {
        const suffix = [...feet, yaw, pitch].map(n => n.toFixed(4)).join(',')
        return `#${file.path}@${suffix}`
      }
      return `#${file.path}@overview`
    },
  }
}
