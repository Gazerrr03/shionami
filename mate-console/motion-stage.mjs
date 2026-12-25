import { compileMotionGesture } from '/shared/motions.js'
import { samplePerformance } from '/game/performance.mjs'
import { layerFace } from '/game/deepseek-performance.js'

const $ = selector => document.querySelector(selector)
const STEP = 1 / 60

export function createStage({ onTick }) {
  let THREE, OrbitControls, PresentationRig
  let renderer, scene, camera, controls, rig, grid
  let rafId = 0
  let running = false
  let paused = false
  let lastNow = 0
  let ready = false
  let loading = null
  let surfaceMode = 'mobile'
  let pokeSide = 1
  let activeMotion = null
  let makeGesture = null
  let duration = 0
  let remainder = 0

  const overlay = $('#stageOverlay')
  const canvas = $('#motionCanvas')
  const viewport = $('#motionViewport')

  function setOverlay(text, visible = true) {
    if (!overlay) return
    overlay.textContent = text
    overlay.hidden = !visible
  }

  function applyCamera(mode) {
    const changed = surfaceMode !== mode
    surfaceMode = mode
    viewport.dataset.surface = mode
    for (const btn of document.querySelectorAll('[data-surface-view]')) {
      btn.setAttribute('aria-pressed', String(btn.dataset.surfaceView === mode))
    }
    if (!camera || !controls) return
    if (mode === 'mobile') {
      camera.fov = 34
      camera.position.set(0, 1.08, 2.28)
      controls.target.set(0, 0.96, 0)
      if (grid) grid.visible = false
    } else {
      camera.fov = 42
      camera.position.set(0.55, 1.28, 2.85)
      controls.target.set(0, 0.88, 0)
      if (grid) grid.visible = true
    }
    camera.updateProjectionMatrix()
    controls.update()
    if (changed && activeMotion && running) {
      const progress = duration ? rig.time / duration : 0
      const wasPaused = paused
      replay()
      if (wasPaused) scrubTo(progress)
    }
  }

  function resize() {
    if (!renderer || !camera || !viewport) return
    const width = Math.max(1, viewport.clientWidth)
    const height = Math.max(1, viewport.clientHeight)
    renderer.setSize(width, height, false)
    camera.aspect = width / height
    camera.updateProjectionMatrix()
  }

  async function ensureLoaded(modelUrl) {
    if (ready) return true
    if (loading) return loading
    loading = (async () => {
      try {
        setOverlay('正在加载 3D 引擎与角色模型…', true)
        const [threeMod, orbitMod, rigMod] = await Promise.all([
          import('/vendor/three/build/three.module.js'),
          import('/vendor/three/examples/jsm/controls/OrbitControls.js'),
          import('/shared/presentation-rig.js'),
        ])
        THREE = threeMod
        OrbitControls = orbitMod.OrbitControls
        PresentationRig = rigMod.PresentationRig

        renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true })
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
        renderer.outputColorSpace = THREE.SRGBColorSpace

        scene = new THREE.Scene()
        camera = new THREE.PerspectiveCamera(34, 1, 0.1, 40)

        const hemi = new THREE.HemisphereLight(0xf6fbfa, 0x263842, 1.05)
        scene.add(hemi)
        const dir = new THREE.DirectionalLight(0xffffff, 0.45)
        dir.position.set(1.5, 2.5, 2)
        scene.add(dir)

        grid = new THREE.GridHelper(4.4, 16, 0x3b867d, 0x243b42)
        grid.position.y = 0
        grid.visible = surfaceMode === 'vr'
        scene.add(grid)

        controls = new OrbitControls(camera, canvas)
        controls.enableDamping = true
        controls.dampingFactor = 0.08
        controls.minDistance = 1.1
        controls.maxDistance = 5.5
        controls.maxPolarAngle = Math.PI * 0.54

        rig = new PresentationRig({ scene, camera })
        await rig.load(modelUrl)
        applyCamera(surfaceMode)
        resize()
        new ResizeObserver(resize).observe(viewport)
        ready = true
        setOverlay('', false)
        return true
      } catch (err) {
        setOverlay('3D 舞台无法初始化（' + (err?.message || '需要 WebGL 支持') + '），仍可继续编辑与保存动作库。', true)
        loading = null
        return false
      }
    })()
    return loading
  }

  // Stepping through the same frames matters for turns, springs and skirt contacts.
  function advance(dt) {
    remainder += dt
    while (remainder + 1e-9 >= STEP) {
      rig.blink.next = Infinity // Keep unscripted blinks out of repeated samples.
      rig.update(STEP)
      remainder -= STEP
    }
    if (duration) onTick(Math.min(rig.time, duration), duration)
  }

  function frame(now) {
    if (!running) return
    rafId = requestAnimationFrame(frame)
    const dt = lastNow ? Math.min(0.1, (now - lastNow) / 1000) : STEP
    lastNow = now
    if (!paused) advance(dt)
    controls.update()
    renderer.render(scene, camera)
  }

  function startLoop() {
    if (running || !ready) return
    running = true
    replay()
    rafId = requestAnimationFrame(frame)
  }

  function pauseLoop() {
    running = false
    cancelAnimationFrame(rafId)
    rafId = 0
  }

  function replay() {
    if (!running) return
    rig.resetPreview()
    rig.pokeSide = pokeSide
    const gesture = makeGesture?.()
    if (gesture?.clip === 'idle') {
      // The listening loop is already the base action. Never fade it into itself.
      rig.baseAction.setEffectiveTimeScale(gesture.timeScale)
      delete gesture.clip
    }
    if (gesture) rig.startGesture(gesture)
    duration = gesture?.seconds || 0
    paused = false
    remainder = lastNow = 0
    $('#stagePause').textContent = '暂停'
    $('#stageScrub').disabled = !gesture
    onTick(0, duration)
    rig.update(0)
  }

  function playMotion(motion) {
    activeMotion = motion
    makeGesture = motion && (() => compileMotionGesture(motion, {
      scale: surfaceMode === 'mobile' ? motion.mobile.scale : 1,
    }))
    replay()
  }

  function scrubTo(fraction) {
    if (!running || !makeGesture) return
    const target = Math.round(Math.max(0, Math.min(1, fraction)) * duration / STEP) * STEP
    if (target < rig.time - 1e-9) replay()
    paused = true
    $('#stagePause').textContent = '继续'
    remainder = 0
    advance(Math.max(0, target - rig.time))
    renderer.render(scene, camera)
  }

  function previewExpressionPreset(name) {
    activeMotion = null
    makeGesture = () => ({ key: name, seconds: 4, expression: name })
    replay()
  }

  function previewExpressionSkill(skill) {
    activeMotion = null
    makeGesture = () => ({
      key: skill.id,
      seconds: skill.duration[1],
      apply(phase, actor) {
        // Sample inside the gesture so offsets reach the bones in this frame.
        const pose = samplePerformance(skill, phase, skill.strength[1])
        actor.faceTarget = layerFace({}, pose, true)
        if (pose.curl) actor.rot('Curl', -pose.curl * 0.45, 0, 0)
        if (pose.fins) {
          actor.rot('Fin.L', 0, 0, -pose.fins * 0.45)
          actor.rot('Fin.R', 0, 0, pose.fins * 0.45)
        }
        if (pose.locks) {
          actor.rot('Lock.L', 0, 0, pose.locks * 0.2)
          actor.rot('Lock.R', 0, 0, -pose.locks * 0.2)
        }
        actor.rot('Head', (pose.down || 0) * 0.12, 0, (pose.tilt || 0) * 0.16)
      },
    })
    replay()
  }

  return {
    ensureLoaded, startLoop, pauseLoop, applyCamera, replay, playMotion, scrubTo,
    previewExpressionPreset, previewExpressionSkill,
    togglePause() {
      paused = !paused
      $('#stagePause').textContent = paused ? '继续' : '暂停'
      return paused
    },
    toggleSide() {
      pokeSide = -pokeSide
      $('#stageSide').textContent = pokeSide > 0 ? '右侧触发' : '左侧触发'
      if (activeMotion) playMotion(activeMotion)
    },
    getSurfaceMode: () => surfaceMode,
  }
}
