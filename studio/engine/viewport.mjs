import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { MeshoptDecoder } from 'meshoptimizer/decoder'
import { composeDeepSeekFace } from '../../src/game/deepseek-face.ts'
import { buildSpace, daylight, water } from './space.mjs'
import { loadCity } from './city.mjs'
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

  let draw = () => renderer.render(scene, camera)
  const render = () => draw()
  const setDraw = fn => { draw = fn }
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
  function animate(fn, after) {
    let last = performance.now()
    function next(now) {
      if (signal.aborted) return
      const dt = clamp((now - last) / 1000, 0, .075)
      last = now
      if (!document.hidden && fn(dt)) { render(); after?.() }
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

  return { frameWrap, frameBox, canvas, overlayLayer, scene, camera, renderer, render, setDraw, animate, size, onResizeCallbacks }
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

// Evaluate an articulation track value at elapsed time t (seconds).
export function evalArticulationTrack(track, t, duration) {
  const dur = Math.max(0.1, Number(duration || 2))
  const delay = (Number(track.delayMs) || 0) / 1000
  const rawU = (t - delay) / dur
  if (rawU <= 0 || rawU >= 1) return 0
  const [e0, e1, e2, e3] = Array.isArray(track.envelope) && track.envelope.length === 4 ? track.envelope : [0, 0.2, 0.75, 1]
  let env = 0
  const smooth = x => { const c = clamp(x, 0, 1); return c * c * (3 - 2 * c) }
  if (rawU <= e0 || rawU >= e3) env = 0
  else if (rawU < e1) env = e1 > e0 ? smooth((rawU - e0) / (e1 - e0)) : 1
  else if (rawU <= e2) env = 1
  else env = e3 > e2 ? smooth((e3 - rawU) / (e3 - e2)) : 0
  const base = Number(track.value) || 0
  const wave = track.wave ? (Number(track.wave.amp) || 0) * Math.sin(rawU * Math.PI * 2 * (Number(track.wave.cycles) || 1)) : 0
  return (base + wave) * env
}

// Sculpted Face V5.1 core expressions aligned with src/game/body.ts (happy/delight)
// and studio/quest3/deepseek/face/v4-poses.json (A2_pout, A3_surprise, B4_big_laugh).
// Never squash open smiles into half-closed "slit eyes":
//   - smile (Tier 1): clear open eyes, gentle brow lift/warmth, closed pressed-lip arc
//   - happy (Tier 2): brightened wide eyes (Lid.Wide), lifted brows, open laughing mouth + teeth
//   - laugh (Tier 3): clean full closed happy-crescent eyes (Blink 1.0) + wide laugh
// Each entry pairs { pose, cue, posture } so brows, eyes, mouth, cheeks, head & fins act together.
const FACE_PRESETS = Object.freeze({
  neutral: {
    pose: {
      'Lip.Smile.L': 0.08, 'Lip.Smile.R': 0.06,
      'Brow.Warm.L': 0.06, 'Brow.Warm.R': 0.06,
    },
    cue: {},
    posture: { nod: 0, tilt: 0, look: 0, fins: 0, curl: 0 },
  },
  smile: {
    pose: {
      'Lip.Smile.L': 0.62, 'Lip.Smile.R': 0.56,
      'Brow.Lift.L': 0.14, 'Brow.Lift.R': 0.12,
      'Brow.Warm.L': 0.34, 'Brow.Warm.R': 0.34,
      'Cheek.Raise.L': 0.14, 'Cheek.Raise.R': 0.14,
      'Blush': 0.14,
    },
    cue: { press: 0.34, roll: 0.12, show: 0.08 },
    posture: { nod: 2, tilt: 3, look: 0, fins: 4, curl: 3 },
  },
  happy: {
    pose: {
      'Lid.Wide.L': 0.28, 'Lid.Wide.R': 0.28,
      'Brow.Lift.L': 0.44, 'Brow.Lift.R': 0.42,
      'Brow.Warm.L': 0.45, 'Brow.Warm.R': 0.45,
      'Lip.Smile.L': 0.72, 'Lip.Smile.R': 0.68,
      'Lip.Open.Laugh': 0.54, 'Jaw.Open': 0.24,
      'Cheek.Raise.L': 0.34, 'Cheek.Raise.R': 0.32,
      'Blush': 0.28,
    },
    cue: { burst: 0.65, width: 0.65, show: 0.32, tongue: 0.16 },
    posture: { nod: -3, tilt: 4, look: 0, fins: 11, curl: 9 },
  },
  laugh: {
    pose: {
      'Blink.L': 1.0, 'Blink.R': 1.0,
      'Brow.Warm.L': 0.88, 'Brow.Warm.R': 0.88,
      'Brow.Lift.L': 0.12, 'Brow.Lift.R': 0.12,
      'Lip.Open.Laugh': 0.88, 'Jaw.Open': 0.62,
      'Cheek.Raise.L': 0.65, 'Cheek.Raise.R': 0.65,
      'Blush': 0.58,
    },
    cue: { burst: 0.90, width: 0.72, show: 0.36, tongue: 0.24 },
    posture: { nod: -5, tilt: -3, look: 0, fins: 14, curl: 12 },
  },
  surprise: {
    pose: {
      'Lid.Wide.L': 0.82, 'Lid.Wide.R': 0.82,
      'Brow.Lift.L': 0.88, 'Brow.Lift.R': 0.86,
      'Lip.Open.Small': 0.50, 'Lip.Round': 0.36,
      'Blush': 0.10,
    },
    cue: { wonder: 0.55 },
    posture: { nod: -4, tilt: 2, look: 0, fins: 12, curl: 14 },
  },
  pout: {
    pose: {
      'Brow.Furrow.L': 0.64, 'Brow.Furrow.R': 0.60,
      'Lid.Firm.L': 0.52, 'Lid.Firm.R': 0.52,
      'Lip.Pout': 0.86,
      'Cheek.Puff.L': 0.48, 'Cheek.Puff.R': 0.42,
      'LookSide': -0.22, 'Blush': 0.28,
    },
    cue: {},
    posture: { nod: 3, tilt: -5, look: 7, fins: -8, curl: -6 },
  },
  shy: {
    pose: {
      'Blush': 0.72,
      'Lid.Soft.L': 0.34, 'Lid.Soft.R': 0.34,
      'Brow.Worry.L': 0.40, 'Brow.Worry.R': 0.38,
      'Lip.Smile.L': 0.30, 'Lip.Smile.R': 0.26,
      'LookDown': 0.28, 'LookSide': 0.16, 'Iris.Soft': 0.32,
    },
    cue: { press: 0.28, roll: 0.10 },
    posture: { nod: 7, tilt: 6, look: -5, fins: -9, curl: -5 },
  },
})

function evalEnvelopeFactor(u, envelope) {
  if (u <= 0 || u >= 1) return 0
  const [e0, e1, e2, e3] = Array.isArray(envelope) && envelope.length === 4 ? envelope : [0, 0.2, 0.75, 1]
  const smooth = x => { const c = clamp(x, 0, 1); return c * c * (3 - 2 * c) }
  if (u <= e0 || u >= e3) return 0
  if (u < e1) return e1 > e0 ? smooth((u - e0) / (e1 - e0)) : 1
  if (u <= e2) return 1
  return e3 > e2 ? smooth((e3 - u) / (e3 - e2)) : 0
}

// Unified Character Playground 3D Stage.
// Always starts on the real idle clip ("DeepSeek | Listening") so arms rest naturally down.
// Supports baked clips, public/motions.json procedural tracks, articulation drafts,
// 9 Face presets, and animated 12-skill micro-expressions from src/game/expressions.json.
export async function articulationPreview(host, file, signal, { onTick } = {}) {
  const asset = await loadGlb(file, signal)
  asset.scene.traverse(child => {
    if (!child.isMesh) return
    child.frustumCulled = false
    for (const mat of [child.material].flat()) {
      if (mat) { mat.toneMapped = false; if (mat.map) mat.map.anisotropy = 4 }
    }
  })

  const { canvas, scene, camera, animate, render } = createStage(host, signal, false)
  const isDark = () => document.documentElement.dataset.theme === 'dark'
  scene.background = new T.Color(isDark() ? 0x161b20 : 0xeef3f4)
  let grid = new T.GridHelper(6, 12, isDark() ? 0x45505c : 0xb8c3c6, isDark() ? 0x2a3138 : 0xd3dcde)
  scene.add(grid, asset.scene, new T.HemisphereLight(0xfffefa, 0x8d99a6, 2.05))
  const sun = new T.DirectionalLight(0xfff9ea, 1.85)
  sun.position.set(2.5, 4.5, 3.8)
  scene.add(sun)

  const orbit = new OrbitControls(camera, canvas)
  orbit.enableDamping = false

  // Resolve Face & outline morph target meshes (compatible with "Head | Line" and "Head_|_Line").
  const faceMesh = asset.scene.getObjectByName('Face') ?? null
  const lineMesh = asset.scene.getObjectByName('Head | Line') ?? asset.scene.getObjectByName('Head_|_Line') ?? null
  const setMorph = (name, value) => {
    const v = clamp(value, 0, 1)
    for (const m of [faceMesh, lineMesh]) {
      const idx = m?.morphTargetDictionary?.[name]
      if (idx != null && m.morphTargetInfluences) m.morphTargetInfluences[idx] = v
    }
  }
  const resetMorphs = () => {
    for (const m of [faceMesh, lineMesh]) {
      if (m?.morphTargetInfluences) m.morphTargetInfluences.fill(0)
    }
  }

  // Collect bones with dot/non-dot lookup compatibility (GLTFLoader strips dots in node names).
  const bones = {}
  const rest = {}
  const tmpWorldQ = new T.Quaternion()
  asset.scene.updateMatrixWorld(true)
  asset.scene.traverse(obj => {
    if (!obj.isBone) return
    bones[obj.name] = obj
    bones[obj.name.replace(/\./g, '')] = obj
    obj.getWorldQuaternion(tmpWorldQ)
    rest[obj.name] = {
      rotation: obj.quaternion.clone(),
      position: obj.position.clone(),
      inverseAxes: tmpWorldQ.clone().invert(),
    }
  })

  const bone = name => bones[name] ?? bones[name?.replace(/\./g, '')] ?? null
  const AXIS_X = new T.Vector3(1, 0, 0)
  const AXIS_Y = new T.Vector3(0, 1, 0)
  const AXIS_Z = new T.Vector3(0, 0, 1)
  const tmpAxis = new T.Vector3()
  const tmpQ = new T.Quaternion()
  const tmpEuler = new T.Euler()

  function resetPose() {
    for (const [name, b] of Object.entries(bones)) {
      const r = rest[b.name]
      if (!r || name !== b.name) continue
      b.quaternion.copy(r.rotation)
      b.position.copy(r.position)
    }
  }

  function rotBone(name, worldAxis, deg) {
    if (!deg) return
    const b = bone(name)
    if (!b) return
    const r = rest[b.name]
    if (!r) return
    tmpAxis.copy(worldAxis).applyQuaternion(r.inverseAxes).normalize()
    tmpQ.setFromAxisAngle(tmpAxis, T.MathUtils.degToRad(deg))
    b.quaternion.multiply(tmpQ).normalize()
  }

  // AnimationMixer: default ALWAYS runs idle ("DeepSeek | Listening") so arms rest naturally down!
  // Lock horizontal XZ root translation on Hips so locomotion clips (Run/Dance) play strictly in-place.
  const hipsBone = bone('Hips')
  const hipsRestXZ = hipsBone && rest[hipsBone.name]
    ? { x: rest[hipsBone.name].position.x, z: rest[hipsBone.name].position.z }
    : null
  const lockRootXZ = () => {
    if (!hipsBone || !hipsRestXZ) return
    hipsBone.position.x = hipsRestXZ.x
    hipsBone.position.z = hipsRestXZ.z
  }

  const mixer = new T.AnimationMixer(asset.scene)
  const clipActions = new Map(asset.animations.map(c => [c.name, mixer.clipAction(c)]))
  const idleClip = asset.animations.find(c => /listening/i.test(c.name)) ?? asset.animations[0] ?? null
  const idleAction = idleClip ? clipActions.get(idleClip.name) : null
  let activeClipAction = idleAction
  let useIdleBase = Boolean(idleAction)
  if (idleAction) {
    idleAction.reset().setLoop(T.LoopRepeat, Infinity).play()
    mixer.update(0) // Sample frame 0 immediately so arms are lowered on first paint.
    lockRootXZ()
  }

  const meshes = []
  asset.scene.traverse(obj => { if (obj.isMesh) meshes.push(obj) })

  function setCameraPreset(preset = 'full') {
    asset.scene.updateMatrixWorld(true)
    const box = new T.Box3()
    for (const mesh of meshes) if (mesh.visible) box.expandByObject(mesh, true)
    if (box.isEmpty()) return
    grid.position.y = box.min.y
    const c = box.getCenter(new T.Vector3())
    const h = box.getSize(new T.Vector3()).y
    if (preset === 'face') {
      orbit.target.set(c.x, box.min.y + h * 0.84, c.z + h * 0.02)
      camera.position.set(c.x + h * 0.06, box.min.y + h * 0.86, c.z + h * 0.48)
    } else if (preset === 'tail') {
      orbit.target.set(c.x, box.min.y + h * 0.34, c.z - h * 0.14)
      camera.position.set(c.x + h * 0.82, box.min.y + h * 0.56, c.z - h * 0.92)
    } else if (preset === 'back') {
      orbit.target.set(c.x, box.min.y + h * 0.48, c.z)
      camera.position.set(c.x + h * 0.16, box.min.y + h * 0.62, c.z - h * 1.48)
    } else if (preset === 'upper') {
      orbit.target.set(c.x, box.min.y + h * 0.72, c.z)
      camera.position.set(c.x + h * 0.22, box.min.y + h * 0.80, c.z + h * 0.90)
    } else {
      orbit.target.set(c.x, box.min.y + h * 0.50, c.z)
      camera.position.set(c.x + h * 0.32, box.min.y + h * 0.60, c.z + h * 1.52)
    }
    orbit.minDistance = Math.max(0.18, h * 0.16)
    orbit.maxDistance = h * 5
    orbit.update()
    render()
  }

  // Active playback state
  let motion = null          // procedural motion / articulation motion
  let motionTime = 0
  let motionPlaying = false
  let loop = true
  let speed = 1

  let exprPreset = 'neutral'
  let exprSkill = null       // optional micro-expression object
  let exprTime = 0
  let exprDuration = 1.6
  let liveClock = 0
  let blinkNext = 2.4
  let blinkT = -1
  const smoothFace = {}      // damped morph pose for organic expression transitions
  const smoothCue = {}       // damped MouthCue (press/roll/burst/width/show/tongue)
  const smoothPosture = { nod: 0, tilt: 0, look: 0, fins: 0, curl: 0 }

  function switchToClip(clipName, { loopOnce = false, timeScale = 1 } = {}) {
    const next = clipName ? clipActions.get(clipName) : idleAction
    if (!next) return
    if (next !== activeClipAction) {
      activeClipAction?.fadeOut(0.22)
      next.reset()
      next.setEffectiveTimeScale(timeScale)
      next.setLoop(loopOnce ? T.LoopOnce : T.LoopRepeat, loopOnce ? 1 : Infinity)
      next.clampWhenFinished = false
      next.fadeIn(0.22).play()
      activeClipAction = next
    } else if (loopOnce) {
      next.reset().setEffectiveTimeScale(timeScale).setLoop(T.LoopOnce, 1).play()
    }
  }

  mixer.addEventListener('finished', e => {
    if (e.action !== idleAction && idleAction) {
      e.action.fadeOut(0.28)
      idleAction.reset().setLoop(T.LoopRepeat, Infinity).fadeIn(0.28).play()
      activeClipAction = idleAction
    }
  })

  function sampleExpressionPose(dt) {
    liveClock += dt
    resetMorphs()
    const presetEntry = FACE_PRESETS[exprPreset] ?? FACE_PRESETS.neutral
    const target = { ...(presetEntry.pose ?? {}) }
    const targetCue = { ...(presetEntry.cue ?? {}) }
    const targetPosture = presetEntry.posture ?? { nod: 0, tilt: 0, look: 0, fins: 0, curl: 0 }

    // Subtle organic gaze micro-drift so open eyes stay alive
    if (!('LookSide' in target)) target.LookSide = Math.sin(liveClock * 0.45) * 0.045
    if (!('LookDown' in target)) target.LookDown = Math.max(0, Math.sin(liveClock * 0.31 + 1.2) * 0.025)

    // Smooth exponential damping across morph pose, mouth cue, and head/fin posture
    const alpha = 1 - Math.exp(-dt * 9.5)
    const keys = new Set([...Object.keys(smoothFace), ...Object.keys(target)])
    const base = {}
    for (const k of keys) {
      const next = (smoothFace[k] ?? 0) + ((target[k] ?? 0) - (smoothFace[k] ?? 0)) * alpha
      smoothFace[k] = Math.abs(next) < 0.001 && !(k in target) ? 0 : next
      if (smoothFace[k] !== 0) base[k] = smoothFace[k]
    }
    const cueKeys = new Set([...Object.keys(smoothCue), ...Object.keys(targetCue)])
    const cue = {}
    for (const k of cueKeys) {
      const next = (smoothCue[k] ?? 0) + ((targetCue[k] ?? 0) - (smoothCue[k] ?? 0)) * alpha
      smoothCue[k] = Math.abs(next) < 0.001 && !(k in targetCue) ? 0 : next
      if (smoothCue[k] !== 0) cue[k] = smoothCue[k]
    }
    const pAlpha = 1 - Math.exp(-dt * 6.5)
    for (const k of ['nod', 'tilt', 'look', 'fins', 'curl']) {
      smoothPosture[k] += ((targetPosture[k] ?? 0) - smoothPosture[k]) * pAlpha
    }
    let boneOverlay = { ...smoothPosture }

    if (exprSkill?.beats?.length) {
      exprTime += dt * speed
      const dur = exprDuration
      const t = exprTime % dur
      const u = clamp(t / dur, 0, 1)
      const beats = exprSkill.beats
      const interp = key => {
        if (u <= beats[0][0]) {
          const w = beats[0][0] > 0 ? clamp(u / beats[0][0], 0, 1) : 1
          return (beats[0][1][key] ?? 0) * w
        }
        const last = beats[beats.length - 1]
        if (u >= last[0]) {
          const rel = Math.max(0.08, exprSkill.release ?? 0.14)
          const w = clamp(1 - (u - last[0]) / rel, 0, 1)
          return (last[1][key] ?? 0) * w
        }
        for (let i = 0; i < beats.length - 1; i++) {
          const [t0, p0] = beats[i], [t1, p1] = beats[i + 1]
          if (u >= t0 && u <= t1) {
            const k = t1 > t0 ? (u - t0) / (t1 - t0) : 1
            const s = k * k * (3 - 2 * k)
            return T.MathUtils.lerp(p0[key] ?? 0, p1[key] ?? 0, s)
          }
        }
        return 0
      }

      const eyes = interp('eyes')
      const warm = interp('warm')
      const smile = interp('smile')
      const blush = interp('blush')
      const down = interp('down')
      const brow = interp('brow')
      const avert = interp('avert')
      if (eyes < 0) {
        base['Lid.Soft.L'] = Math.max(base['Lid.Soft.L'] ?? 0, -eyes)
        base['Lid.Soft.R'] = Math.max(base['Lid.Soft.R'] ?? 0, -eyes)
      } else if (eyes > 0) {
        base['Lid.Wide.L'] = Math.max(base['Lid.Wide.L'] ?? 0, eyes)
        base['Lid.Wide.R'] = Math.max(base['Lid.Wide.R'] ?? 0, eyes)
      }
      if (warm > 0) {
        base['Brow.Warm.L'] = Math.max(base['Brow.Warm.L'] ?? 0, warm)
        base['Brow.Warm.R'] = Math.max(base['Brow.Warm.R'] ?? 0, warm)
      }
      if (brow > 0) {
        base['Brow.Lift.L'] = Math.max(base['Brow.Lift.L'] ?? 0, brow)
        base['Brow.Lift.R'] = Math.max(base['Brow.Lift.R'] ?? 0, brow)
      } else if (brow < 0) {
        base['Brow.Inner.L'] = Math.max(base['Brow.Inner.L'] ?? 0, -brow)
        base['Brow.Inner.R'] = Math.max(base['Brow.Inner.R'] ?? 0, -brow)
      }
      if (smile > 0) {
        base['Lip.Smile.L'] = Math.max(base['Lip.Smile.L'] ?? 0, smile)
        base['Lip.Smile.R'] = Math.max(base['Lip.Smile.R'] ?? 0, smile)
      } else if (smile < 0) {
        base['Lip.Tense'] = Math.max(base['Lip.Tense'] ?? 0, -smile)
      }
      if (blush > 0) base['Blush'] = Math.max(base['Blush'] ?? 0, blush)
      if (down > 0) base['LookDown'] = Math.max(base['LookDown'] ?? 0, down)
      if (avert) base['LookSide'] = clamp((base['LookSide'] ?? 0) + avert, -1, 1)

      boneOverlay = {
        tilt: interp('tilt') * 12,
        curl: interp('curl') * 16,
        fins: interp('fins') * 14,
      }
    }

    // Subtle natural blink overlay
    blinkNext -= dt
    if (blinkNext <= 0 && blinkT < 0) {
      blinkT = 0
      blinkNext = 2.8 + Math.random() * 2.4
    }
    let blinkVal = 0
    if (blinkT >= 0) {
      blinkT += dt
      const dur = 0.16
      if (blinkT >= dur) blinkT = -1
      else blinkVal = Math.sin((blinkT / dur) * Math.PI)
    }
    if (blinkVal > 0.01) {
      base['Blink.L'] = Math.max(base['Blink.L'] ?? 0, blinkVal)
      base['Blink.R'] = Math.max(base['Blink.R'] ?? 0, blinkVal)
    }

    // Compose through the game's canonical Face V5.1 solver with MouthCue so
    // Teeth.Drop, Tongue.RestLow, lip press/roll, blink budget & brow normalization stay coupled.
    const composed = composeDeepSeekFace(base, undefined, cue)
    for (const [k, v] of Object.entries(composed)) setMorph(k, v)
    return boneOverlay
  }

  function applyProceduralMotion(t, baseFrame, exprBones) {
    if (!useIdleBase) resetPose()
    else if (baseFrame) {
      for (const [name, q] of Object.entries(baseFrame)) {
        const b = bone(name)
        if (b) b.quaternion.copy(q)
      }
    }
    const values = {}

    if (motion && Array.isArray(motion.tracks)) {
      const dur = Math.max(0.1, Number(motion.seconds) || 2)
      const isArticulation = motion.kind === 'articulation' || motion.tracks.some(tr => 'channel' in tr)

      for (const tr of motion.tracks) {
        if (isArticulation) {
          const v = evalArticulationTrack(tr, t, dur)
          values[`${tr.group}.${tr.channel}`] = Math.round(v * 100) / 100
          if (!v) continue
          switch (tr.channel) {
            case 'tailYaw': {
              // Phase-delayed travelling S-wave along Tail1..Tail4 so tail wag flows organically
              const weights = [0.18, 0.24, 0.28, 0.30]
              const delay = (Number(tr.delayMs) || 0) / 1000
              const rawU = clamp((t - delay) / dur, 0, 1)
              const env = evalEnvelopeFactor(rawU, tr.envelope)
              for (let i = 1; i <= 4; i++) {
                let segVal = v * weights[i - 1]
                if (tr.wave) {
                  const phase = rawU * Math.PI * 2 * (Number(tr.wave.cycles) || 1) - (i - 1) * 0.55
                  const waveVal = (Number(tr.wave.amp) || 0) * Math.sin(phase)
                  segVal = ((Number(tr.value) || 0) + waveVal) * env * weights[i - 1]
                }
                rotBone('Tail' + i, AXIS_Y, -segVal)
              }
              break
            }
            case 'tailLift': for (let i = 1; i <= 4; i++) rotBone('Tail' + i, AXIS_X, v * [0.22, 0.25, 0.27, 0.26][i - 1]); break
            case 'tailRoll': for (let i = 1; i <= 4; i++) rotBone('Tail' + i, AXIS_Z, v / 4); break
            case 'segment1': rotBone('Tail1', AXIS_X, v); break
            case 'segment2': rotBone('Tail2', AXIS_X, v); break
            case 'segment3': rotBone('Tail3', AXIS_X, v); break
            case 'segment4': rotBone('Tail4', AXIS_X, v); break
            case 'lean': rotBone('Spine', AXIS_X, v * 0.42); rotBone('Chest', AXIS_X, v * 0.58); break
            case 'turn': rotBone('Spine', AXIS_Y, v * 0.42); rotBone('Chest', AXIS_Y, v * 0.58); break
            case 'sway': rotBone('Spine', AXIS_Z, -v * 0.42); rotBone('Chest', AXIS_Z, -v * 0.58); break
            case 'chest': rotBone('Chest', AXIS_X, -v); break
            case 'look': rotBone('Neck', AXIS_Y, v * 0.4); rotBone('Head', AXIS_Y, v * 0.6); break
            case 'nod': rotBone('Neck', AXIS_X, v * 0.4); rotBone('Head', AXIS_X, v * 0.6); break
            case 'tilt': rotBone('Neck', AXIS_Z, -v * 0.4); rotBone('Head', AXIS_Z, -v * 0.6); break
            case 'fin': rotBone('Fin.L', AXIS_Z, v); rotBone('Fin.R', AXIS_Z, -v); break
            case 'tip': rotBone('FinTip.L', AXIS_Z, v); rotBone('FinTip.R', AXIS_Z, -v); break
            case 'sweep': rotBone('Fin.L', AXIS_Y, v); rotBone('Fin.R', AXIS_Y, -v); break
            case 'curlBounce': rotBone('Curl', AXIS_X, -v); break
            case 'open': rotBone('UpperArm.L', AXIS_Z, v); rotBone('UpperArm.R', AXIS_Z, -v); break
            case 'swing': rotBone('UpperArm.L', AXIS_X, -v); rotBone('UpperArm.R', AXIS_X, -v); break
            case 'lift': rotBone('Shoulder.L', AXIS_Z, v); rotBone('Shoulder.R', AXIS_Z, -v); break
            case 'bend': rotBone('Forearm.L', AXIS_X, -v * 0.6); rotBone('Forearm.R', AXIS_X, -v * 0.6); break
          }
        } else {
          // Legacy public/motions.json track format: { bone, rx, ry, rz, envelope, wave } in radians!
          const u = clamp(t / dur, 0, 1)
          const env = evalEnvelopeFactor(u, tr.envelope)
          if (!env) continue
          let rx = (Number(tr.rx) || 0) * env
          let ry = (Number(tr.ry) || 0) * env
          let rz = (Number(tr.rz) || 0) * env
          if (tr.wave && tr.wave.axis) {
            const wEnv = evalEnvelopeFactor(u, tr.wave.window ?? [0, 0.2, 0.8, 1])
            const wVal = (Number(tr.wave.amp) || 0) * Math.sin(u * Math.PI * 2 * (Number(tr.wave.cycles) || 1)) * wEnv
            if (tr.wave.axis === 'rx') rx += wVal
            else if (tr.wave.axis === 'ry') ry += wVal
            else if (tr.wave.axis === 'rz') rz += wVal
          }
          const b = bone(tr.bone)
          if (b) {
            tmpEuler.set(rx, ry, rz)
            tmpQ.setFromEuler(tmpEuler)
            b.quaternion.multiply(tmpQ).normalize()
          }
        }
      }
    }

    if (exprBones) {
      if (exprBones.nod) { rotBone('Neck', AXIS_X, exprBones.nod * 0.4); rotBone('Head', AXIS_X, exprBones.nod * 0.6) }
      if (exprBones.look) { rotBone('Neck', AXIS_Y, exprBones.look * 0.4); rotBone('Head', AXIS_Y, exprBones.look * 0.6) }
      if (exprBones.tilt) { rotBone('Neck', AXIS_Z, -exprBones.tilt * 0.4); rotBone('Head', AXIS_Z, -exprBones.tilt * 0.6) }
      if (exprBones.curl) rotBone('Curl', AXIS_X, -exprBones.curl)
      if (exprBones.fins) { rotBone('Fin.L', AXIS_Z, exprBones.fins); rotBone('Fin.R', AXIS_Z, -exprBones.fins) }
    }

    asset.scene.updateMatrixWorld(true)
    onTick?.({ time: motionTime, duration: Math.max(0.1, Number(motion?.seconds) || 2), playing: motionPlaying, values })
  }

  let baseFrame = null
  const captureBaseFrame = () => {
    const snap = {}
    for (const [name, b] of Object.entries(bones)) {
      if (name === b.name) snap[name] = b.quaternion.clone()
    }
    return snap
  }
  baseFrame = captureBaseFrame()

  setCameraPreset('full')
  orbit.addEventListener('change', render)
  signal.addEventListener('abort', () => {
    orbit.dispose()
    mixer.stopAllAction()
    mixer.uncacheRoot(asset.scene)
  }, { once: true })

  animate(dt => {
    if (useIdleBase) {
      mixer.update(dt * speed)
      lockRootXZ()
      baseFrame = captureBaseFrame()
    }
    if (motionPlaying && motion) {
      const dur = Math.max(0.1, Number(motion.seconds) || 2)
      motionTime += dt * speed
      if (motionTime >= dur) {
        if (loop) motionTime %= dur
        else { motionTime = dur; motionPlaying = false }
      }
    }
    const exprBones = sampleExpressionPose(dt)
    applyProceduralMotion(motionTime, useIdleBase ? baseFrame : null, exprBones)
    return true
  })

  return {
    setMotion(next, { autoPlay = true } = {}) {
      motion = next ?? null
      motionTime = 0
      motionPlaying = Boolean(motion && autoPlay)
      if (next?.kind === 'clip' && next.clip) {
        switchToClip(next.clip, { loopOnce: !next.loop, timeScale: next.timeScale || 1 })
        motion = null
        motionPlaying = false
      } else if (next === null && idleAction && activeClipAction !== idleAction) {
        switchToClip(idleClip.name, { loopOnce: false })
      }
      render()
    },
    playClip(clipName, opts = {}) {
      motion = null
      motionPlaying = false
      useIdleBase = true
      switchToClip(clipName, opts)
      render()
    },
    setExpression({ preset = 'neutral', skill = null } = {}) {
      exprPreset = preset || 'neutral'
      exprSkill = skill ?? null
      exprTime = 0
      if (skill?.duration) {
        exprDuration = Array.isArray(skill.duration)
          ? (skill.duration[0] + skill.duration[1]) / 2
          : Number(skill.duration) || 1.6
      } else {
        exprDuration = 1.6
      }
      render()
    },
    play() { if (motion) { if (motionTime >= (motion.seconds || 2)) motionTime = 0; motionPlaying = true } },
    pause() { motionPlaying = false },
    togglePlay() {
      if (motionPlaying) motionPlaying = false
      else if (motion) { if (motionTime >= (motion.seconds || 2)) motionTime = 0; motionPlaying = true }
      return motionPlaying
    },
    seek(nextT) {
      const dur = Math.max(0.1, Number(motion?.seconds) || 2)
      motionTime = clamp(Number(nextT) || 0, 0, dur)
    },
    reset() {
      motion = null
      motionTime = 0
      motionPlaying = false
      exprPreset = 'neutral'
      exprSkill = null
      useIdleBase = Boolean(idleAction)
      if (idleAction) switchToClip(idleClip.name, { loopOnce: false })
      else resetPose()
      render()
    },
    setLoop(v) { loop = Boolean(v) },
    setSpeed(v) { speed = clamp(Number(v) || 1, 0.25, 2.5) },
    setIdleBase(v) {
      useIdleBase = Boolean(v)
      if (!useIdleBase) resetPose()
      render()
    },
    setCameraPreset,
    syncTheme(theme) {
      const dark = theme === 'dark'
      scene.background = new T.Color(dark ? 0x161b20 : 0xeef3f4)
      const y = grid.position.y
      scene.remove(grid)
      grid.geometry.dispose()
      grid.material.dispose()
      grid = new T.GridHelper(6, 12, dark ? 0x45505c : 0xb8c3c6, dark ? 0x2a3138 : 0xd3dcde)
      grid.position.y = y
      scene.add(grid)
      render()
    },
    get state() { return { time: motionTime, playing: motionPlaying, loop, speed, useIdleBase, exprPreset, exprSkill: exprSkill?.id ?? null } },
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
  const city = file.path === 'worlds/kazemachi.json' ? await loadCity(host, signal) : null
  signal.throwIfAborted()
  const sp = city?.walk ?? space(file)
  const { views, move, ground, locate, landings } = sp
  const asset = isWalk ? null : await loadGlb(model, signal)

  const st = createStage(host, signal, true)
  const { frameBox, canvas, overlayLayer, scene, camera, renderer, render, animate, size, onResizeCallbacks } = st

  let groups = null, terrain = sp.terrain ?? null, district = null
  if (city) {
    camera.far = 6000
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.25))
    district = city.attach(st, {
      companion: model && { revision: model.revision, load: () => loadGlb(model, signal), release },
      face(point, offset = 0) {
        const dx = point.x - feet[0], dz = point.z - feet[2]
        yaw = Math.atan2(-dz, dx) - offset
        pitch = Math.atan2(point.y + 1.02 - camY, Math.hypot(dx, dz))
        syncGameCamera()
        dirty = true
      },
      jump: view => applyMode('game', view),
      scene: (point, distance) => { applyMode('scene'); framePoint(point, distance) },
    })
    groups = district.groups
  } else if (isWalk) {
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
    minDistance: 2, maxDistance: city ? 2650 : 680, maxPolarAngle: Math.PI * 0.488,
    screenSpacePanning: false, zoomToCursor: true, rotateSpeed: 0.72, panSpeed: 0.95,
  })
  orbit.addEventListener('change', () => { if (mode === 'scene') dirty = true })
  signal.addEventListener('abort', () => orbit.dispose(), { once: true })

  function fitScene(topDown = false) {
    const ext = city ? Math.min(2320, Math.max(953, 1670 / camera.aspect)) : terrain ? Math.max(terrain.width, terrain.depth) : 34
    const center = city ? new T.Vector3(-69, 13, -154) : terrain ? new T.Vector3(0, 4, 6) : new T.Vector3(0, 2.8, 3)
    orbit.target.copy(center)
    if (topDown) {
      camera.position.set(center.x, center.y + ext * 1.12, center.z + 0.01)
    } else {
      camera.position.set(center.x - ext * (city ? .235 : .56), center.y + ext * (city ? .846 : .58), center.z + ext * (city ? .786 : .72))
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
    if (nextMode === 'scene' && district?.riding) landingView = district.disembark()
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
  let contoursVisible = !city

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
    const hit = district ? district.pick(raycaster, terrainOnly, sectionLimit) :
      raycaster.intersectObjects(pickMeshes(terrainOnly), false).find(item => item.point.y <= sectionLimit)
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
      hudBadge.textContent = district?.riding ? district.riding + ' · 海拔 ' + Math.round(feet[1]) + ' m' : city && frameBox.closest('.townTheater') ? locate(feet) : `Game · ${locate(feet)} · (${feet[0].toFixed(1)}, ${feet[2].toFixed(1)}) · 海拔 ${feet[1].toFixed(2)} m${slope} · FOV ${gameFov}°`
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
    const auto = district?.follow(dt, mode === 'game', pressed.has('ShiftLeft') || pressed.has('ShiftRight'))
    if (auto) {
      feet = auto.feet
      if (auto.cabin) camY = feet[1] + eye
      yaw = auto.yaw ?? yaw + (auto.turn ?? 0)
      pitch = auto.pitch ?? pitch
      if (!auto.stationary) dirty = true
    }
    if (mode === 'game') {
      if (pressed.size) {
        yaw += dt * 1.85 * (Number(pressed.has('ArrowLeft')) - Number(pressed.has('ArrowRight')))
        pitch = clamp(pitch + dt * 1.2 * (Number(pressed.has('ArrowUp')) - Number(pressed.has('ArrowDown'))), -1.36, 1.36)
        if (!auto?.cabin) {
          const fast = pressed.has('ShiftLeft') || pressed.has('ShiftRight')
          const pace = district?.together ? (fast ? 3.2 : 1.68) : (fast ? 6.5 : 3.2)
          advance(dt * pace, pressed)
        }
        dirty = true
      }
      if (Math.abs(feet[1] + eye - camY) > .001) {
        camY += (feet[1] + eye - camY) * (1 - Math.exp(-dt * 15))
        dirty = true
      }
      if (dirty) syncGameCamera()
    }
    const redraw = district?.update(dt, dirty, mode === 'game', feet, orbit.target)
    if (dirty) {
      dirty = false
      updateHud()
      return true
    }
    return !!redraw
  }, district?.afterRender)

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
