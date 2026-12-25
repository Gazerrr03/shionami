// The character behind the phone interface.
//
// This is the only file in the template that touches the Live2D rig. It reuses
// the shared presentation core (/shared/presentation-rig.js) read-only: same
// GLB, same expressions, same blink / gaze / breathing, so the desktop pet,
// the phone interface and the console preview can never drift apart. The
// phone adds only portrait framing and gaze intent; it does not load the
// desk-pet touch zones, drag/carry or landing state from /shared/rig.js.
//
// The framing is the phone-specific part: a portrait crop that keeps her whole
// figure, her centre line at a third of the width so the capsules have the
// right column to themselves. Everything is a fraction of her bounding box, so
// re-scaling or re-exporting the model keeps the composition.
import * as THREE from 'three'

/** Portrait crop. All values are fractions, not pixels. */
export const FRAME = {
  crop: 1.05,     // how much of her height shows, measured from the top of the head
  headGap: 0.03,  // gap between the top of the head and the top of the screen
  focusX: 0.33,   // where her centre line lands across the width
}

/** Where she looks. x: -1 left … 1 right, y: 0 up … 1 down. */
export const GAZE = {
  chat: { x: 0.55, y: 0.22 },
  user: { x: 0.02, y: 0.10 },
  type: { x: 0.34, y: 0.62 },
  away: { x: -0.62, y: 0.34 },
}

export async function createStage({ canvas, url = '/model/avatar.glb', onReady, onError } = {}) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    alpha: true,
    antialias: true,
    premultipliedAlpha: true,
    powerPreference: 'default',
  })
  renderer.setClearColor(0x000000, 0)
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.toneMapping = THREE.NoToneMapping

  const scene = new THREE.Scene()
  // 18° matches the desk pet and the game's stage lens: narrow enough to read
  // as a 2D drawing, deep enough to keep her shoulders from flattening.
  const camera = new THREE.PerspectiveCamera(18, 1, 0.1, 60)
  const clock = new THREE.Clock()

  // The presentation rig is a shared, read-only dependency. If another session
  // is in the middle of changing it, the interface still has to come up: the
  // room and the conversation simply run without her.
  let PresentationRig = null
  try {
    ;({ PresentationRig } = await import('/shared/presentation-rig.js'))
  } catch (error) {
    console.warn('[stage] rig unavailable, showing the room only:', error.message)
    onError?.(error)
    return inertStage(renderer)
  }

  let rig = null
  let ready = false
  const size = new THREE.Vector3()
  const center = new THREE.Vector3()

  function resize() {
    const width = Math.max(1, canvas.clientWidth || window.innerWidth)
    const height = Math.max(1, canvas.clientHeight || window.innerHeight)
    renderer.setSize(width, height, false)
    camera.aspect = width / height
    camera.updateProjectionMatrix()
    frame()
  }

  // Place the camera so her head sits at `headGap` and the bottom edge cuts at
  // `crop` of her body; then slide the lens sideways to land her at `focusX`.
  function frame() {
    if (!rig?.loaded) return
    const visible = (size.y * FRAME.crop) / (1 - FRAME.headGap)
    const distance = visible / 2 / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))
    const headTop = center.y + size.y / 2
    const aimY = headTop + FRAME.headGap * visible - visible / 2
    const halfWidth = visible * camera.aspect / 2
    const aimX = center.x + (0.5 - FRAME.focusX) * 2 * halfWidth
    camera.position.set(aimX, aimY, distance)
    camera.lookAt(aimX, aimY, 0)
    camera.updateProjectionMatrix()
  }

  async function load() {
    rig = new PresentationRig({ scene, camera })
    await rig.load(url)
    size.copy(rig.size)
    center.copy(rig.center)
    resize()
    ready = true
    rig.setExpression('neutral')
    rig.setLook(GAZE.chat.x, GAZE.chat.y)
    renderer.setAnimationLoop(loop)
    onReady?.()
    return api
  }

  // Gaze has two layers: an intent set by the interface, and a slow idle drift
  // that keeps her from staring like a portrait. The intent wins while it is
  // fresh; after that the drift takes over.
  const gaze = { target: { ...GAZE.chat }, until: 0, idle: true, nextIdle: 6 }
  let idleClock = 0
  let idleGaze = { ...GAZE.chat }

  function setGaze(name, seconds = 0) {
    const point = typeof name === 'string' ? GAZE[name] : name
    if (!point) return
    if (seconds > 0) {
      gaze.target = point
      gaze.until = performance.now() + seconds * 1000
    } else {
      idleGaze = point
    }
  }

  function loop() {
    if (!ready) return
    const dt = Math.min(clock.getDelta(), 0.05)
    const now = performance.now()

    // Idle: every few seconds she looks at the person, then back at the chat.
    idleClock += dt
    if (gaze.idle && idleClock > gaze.nextIdle) {
      idleClock = 0
      gaze.nextIdle = 7 + Math.random() * 9
      idleGaze = Math.random() < 0.55 ? GAZE.user : Math.random() < 0.7 ? GAZE.chat : GAZE.away
    }

    const held = now < gaze.until
    const want = held ? gaze.target : idleGaze
    rig.setLook(want.x, want.y)
    rig.update(dt)
    renderer.render(scene, camera)
  }

  // Screen position (in CSS pixels of the canvas) of her head, used by the
  // interface to start the conversation below her chin instead of over it.
  const headPoint = new THREE.Vector3()
  function project(point) {
    const projected = point.clone().project(camera)
    return {
      x: (projected.x * 0.5 + 0.5) * canvas.clientWidth,
      y: (-projected.y * 0.5 + 0.5) * canvas.clientHeight,
    }
  }
  function chin() {
    const bone = rig?.bone('Head')
    if (!bone) return null
    bone.getWorldPosition(headPoint)
    const at = project(headPoint)
    // The Head bone sits at the jaw. Step down a touch so the first capsule
    // clears her chin instead of touching it.
    const pxPerUnit = canvas.clientHeight / visibleHeight()
    return { x: at.x, y: at.y + size.y * FRAME.crop * 0.05 * pxPerUnit }
  }
  function visibleHeight() {
    return (size.y * FRAME.crop) / (1 - FRAME.headGap)
  }

  window.addEventListener('resize', resize)
  new ResizeObserver(resize).observe(canvas)

  const api = {
    get rig() { return rig },
    get ready() { return ready },
    frame,
    // Move her across the frame without touching the crop: 0 is the left edge,
    // 1 the right. The appearance panel uses 0.33 (chat on the right) and 0.5
    // (she stands behind a full-width conversation).
    place(focusX) {
      FRAME.focusX = Math.min(0.7, Math.max(0.1, focusX))
      frame()
      return FRAME.focusX
    },
    chin,
    gaze: setGaze,
    idleGaze(on = true) { gaze.idle = on },
    expression(name, hold = 3) { rig?.setExpression(name, { hold }) },
    speak(seconds = 1.6) { rig?.speak(seconds) },
    stopSpeech() { rig?.stopSpeech() },
    look(x, y) { rig?.setLook(x, y) },
    state() {
      return {
        ready,
        frame: { ...FRAME },
        size: { width: canvas.clientWidth, height: canvas.clientHeight },
        figure: { x: canvas.clientWidth * FRAME.focusX, size: size.y, center: center.y },
        head: rig?.bone('Head') ? project(rig.bone('Head').getWorldPosition(new THREE.Vector3())) : null,
        chin: chin(),
        gaze: rig ? { ...rig.look } : null,
        expression: rig?.expression ?? null,
        blink: rig?.blink.value ?? 0,
        meshes: rig?.meshes.length ?? 0,
      }
    },
  }
  await load()
  return api
}

// Without a rig the interface must still be a usable template: report the
// absence once and hand back the same API with no-ops.
function inertStage(renderer) {
  const noop = () => {}
  return {
    ready: false,
    rig: null,
    frame: noop,
    chin: () => null,
    gaze: noop,
    idleGaze: noop,
    expression: noop,
    speak: noop,
    stopSpeech: noop,
    look: noop,
    state: () => ({ ready: false, reason: 'rig-unavailable' }),
    renderer,
  }
}
