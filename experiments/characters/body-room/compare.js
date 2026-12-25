import {
  WebGLRenderer,
  Scene,
  Vector3,
  PerspectiveCamera,
  Mesh,
  PlaneGeometry,
  MeshBasicMaterial,
  CanvasTexture,
  MathUtils,
  DoubleSide,
} from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import {
  createElement,
  Columns2,
  PersonStanding,
  ScanEye,
  Moon,
  Hand,
  RotateCcw,
  Pause,
  Play,
  StepBack,
  StepForward,
  Repeat1,
} from 'lucide'
import { bindActor } from './actor.js'
import { emptyPose } from '../../../src/game/body-profile.ts'

const el = (id) => document.getElementById(id)
const icons = {
  split: Columns2,
  stand: PersonStanding,
  scan: ScanEye,
  moon: Moon,
  hand: Hand,
  reset: RotateCcw,
  prev: StepBack,
  next: StepForward,
  loop: Repeat1,
}
const icon = (i) => createElement(i, { 'aria-hidden': 'true' })
for (const node of document.querySelectorAll('[data-icon]')) node.replaceWith(icon(icons[node.dataset.icon]))

const clips = {
  rest: { moment: 1.64, start: 0.52, label: '重看换重心' },
  scan: { moment: 3.56, start: 2.18, label: '重看转身' },
  doze: { moment: 4.93, start: 3.72, label: '重看惊醒' },
  cheer: { moment: 0.63, start: 0.1, label: '重看握拳' },
}
const group = (id, value) => {
  for (const btn of el(id).querySelectorAll('[data-id]'))
    btn.setAttribute('aria-pressed', btn.dataset.id === value)
}
const buttons = (id, fn) => {
  for (const btn of el(id).querySelectorAll('[data-id]')) btn.onclick = () => fn(btn.dataset.id)
}

// Both takes keep their shoes planted. A soft floor shadow gives them a
// shared reference plane without replacing the avatar's unlit materials.
function shadow(scene) {
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const ctx = c.getContext('2d'),
    g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64)
  g.addColorStop(0, '#314b7755')
  g.addColorStop(0.47, '#314b7722')
  g.addColorStop(1, '#314b7700')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 128, 128)
  const mat = new MeshBasicMaterial({
    map: new CanvasTexture(c),
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
  })
  for (const x of [-0.084, 0.084, 0]) {
    const m = new Mesh(new PlaneGeometry(x ? 0.33 : 1.25, x ? 0.45 : 0.78), mat)
    m.rotation.x = -Math.PI / 2
    m.position.set(x, -0.001, 0.015)
    scene.add(m)
  }
}
async function main() {
  const glb = el('glb'),
    raw = atob(glb.textContent)
  glb.remove()
  const data = new Uint8Array(raw.length)
  for (let i = 0; i < data.length; i++) data[i] = raw.charCodeAt(i)
  const actor = bindActor(await new GLTFLoader().parseAsync(data.buffer, ''))
  const canvas = el('view')
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true })
  const scene = new Scene(),
    camera = new PerspectiveCamera(29, 1, 0.008, 80)
  scene.add(actor.root)
  actor.root.traverse((o) => {
    if (o.isSkinnedMesh) o.frustumCulled = false
  })
  shadow(scene)
  const pose = emptyPose()
  const slider = el('time')
  let layout = 'both',
    view = 'full',
    speed = 1,
    playing = true,
    shot,
    t = 0,
    last = 0,
    dirty = true
  let yaw = 0,
    pitch = 0.09,
    zoom = 1,
    w,
    h
  function resize() {
    const density = Math.min(2, window.devicePixelRatio)
    w = Math.max(2, 2 * Math.round((canvas.clientWidth * density) / 2))
    h = Math.max(1, Math.round(canvas.clientHeight * density))
    renderer.setSize(w, h, false)
    dirty = true
  }
  new ResizeObserver(resize).observe(canvas)
  function frame(legacy, x, width) {
    actor.sample({ clip: shot.id, time: t, pose, legacy })
    const aspect = width / h
    const hand = view === 'L' || view === 'R'
    const center = hand
      ? actor.position('Hand' + view).lerp(actor.position('Middle02' + view), 0.55)
      : new Vector3(0, view === 'arms' ? 1.105 : 0.838, 0.015)
    const size =
      (hand
        ? Math.max(0.29, 0.245 / aspect)
        : view === 'arms'
          ? Math.max(1.13, 0.925 / aspect)
          : Math.max(1.93, 1.09 / aspect)) / zoom
    camera.aspect = aspect
    camera.position
      .set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch))
      .multiplyScalar(size / (2 * Math.tan(MathUtils.degToRad(camera.fov * 0.5))))
      .add(center)
    camera.lookAt(center)
    camera.updateProjectionMatrix()
    renderer.setScissor(x, 0, width, h)
    renderer.setViewport(x, 0, width, h)
    renderer.render(scene, camera)
  }
  const playback = (run) => {
    playing = run
    last = performance.now()
    el('toggle').replaceChildren(icon(run ? Pause : Play))
    el('toggle').setAttribute('aria-label', run ? '暂停' : '播放')
    el('toggle').title = (run ? '暂停' : '播放') + '  空格'
    dirty = true
  }
  function tick(now) {
    if (playing || dirty) {
      if (playing && now > last) t = (t + Math.min((now - last) * 0.001, 0.1) * speed) % shot.duration
      if (layout === 'both') {
        frame(true, 0, w / 2)
        frame(false, w / 2, w / 2)
      } else frame(layout === 'old', 0, w)
      slider.value = Math.round(t * 1000)
      slider.style.setProperty('--done', (100 * t) / shot.duration + '%')
      el('clock').textContent = t.toFixed(2) + ' / ' + shot.duration.toFixed(2) + ' s'
      dirty = false
    }
    last = now
    requestAnimationFrame(tick)
  }
  function setCamera(id) {
    view = id
    yaw = id === 'R' ? -0.39 : id === 'L' ? 0.39 : id === 'arms' ? 0.25 : 0.12
    pitch = id === 'full' ? 0.115 : 0.051
    zoom = 1
    dirty = true
    group('camera', view)
  }
  function setLayout(id) {
    layout = id
    document.body.dataset.layout = id
    dirty = true
    group('layout', id)
  }
  function setSpeed(k) {
    speed = Number(k)
    group('speed', k)
  }
  function select(key) {
    if (!Object.hasOwn(clips, key)) key = 'rest'
    const changingHand = shot?.key === 'cheer' || key === 'cheer'
    shot = actor.clips.find((c) => c.key === key)
    const cue = clips[key]
    slider.max = Math.round(shot.duration * 1000)
    const ratio = cue.moment / shot.duration
    el('tick').style.left = 'calc(' + 100 * ratio + '% + ' + (7.5 - 15 * ratio) + 'px)'
    el('tick').title = '定格到 ' + cue.moment.toFixed(2) + ' s · K'
    el('cue').querySelector('span').textContent = cue.label
    if (changingHand) setCamera(key === 'cheer' ? 'L' : 'full')
    group('clips', key)
    t = 0
    playback(true)
  }
  function seek(time) {
    playback(false)
    t = MathUtils.clamp(time, 0, shot.duration)
  }
  buttons('layout', setLayout)
  buttons('camera', setCamera)
  buttons('speed', setSpeed)
  buttons('clips', (key) => {
    if (location.hash === '#' + key) select(key)
    else location.hash = key
  })
  window.onhashchange = () => select(location.hash.slice(1))
  slider.oninput = () => seek(+slider.value * 0.001)
  slider.onpointerdown = () => playback(false)
  el('toggle').onclick = () => playback(!playing)
  el('tick').onclick = () => seek(clips[shot.key].moment)
  el('back').onclick = () => seek(t - 1 / 60)
  el('forward').onclick = () => seek(t + 1 / 60)
  el('cue').onclick = () => {
    t = clips[shot.key].start
    playback(true)
  }
  el('front').onclick = () => {
    yaw = 0
    pitch = 0.018
    dirty = true
  }
  el('side').onclick = () => {
    yaw = yaw > 1.5 || (view === 'R' && yaw <= 0 && yaw > -1.5) ? -Math.PI / 2 : Math.PI / 2
    pitch = 0.04
    dirty = true
  }
  el('reset').onclick = canvas.ondblclick = () => setCamera(view)
  window.onkeydown = (e) => {
    if (e.ctrlKey || e.altKey || e.metaKey) return
    if (e.code === 'Space') playback(!playing)
    else if (e.key === 'ArrowLeft') seek(t - 1 / 60)
    else if (e.key === 'ArrowRight') seek(t + 1 / 60)
    else if (e.code === 'KeyK') seek(clips[shot.key].moment)
    else if (e.key === 'Home') seek(0)
    else if (e.key === '1' || e.key === '2' || e.key === '3') setLayout(['both', 'old', 'new'][+e.key - 1])
    else return
    e.preventDefault()
  }
  let drag
  canvas.onpointerdown = (e) => {
    canvas.setPointerCapture(e.pointerId)
    drag = { x: e.clientX, y: e.clientY, yaw, pitch }
  }
  canvas.onpointermove = (e) => {
    if (!drag || !canvas.hasPointerCapture(e.pointerId)) return
    yaw = drag.yaw - (e.clientX - drag.x) * 0.007
    pitch = MathUtils.clamp(drag.pitch + (e.clientY - drag.y) * 0.006, -0.95, 1.15)
    dirty = true
  }
  canvas.onlostpointercapture = () => (drag = null)
  canvas.onwheel = (e) => {
    e.preventDefault()
    zoom = MathUtils.clamp(zoom * Math.exp(-e.deltaY * 0.0016), 0.58, 2.9)
    dirty = true
  }
  document.onvisibilitychange = () => (last = performance.now())
  renderer.setScissorTest(true)
  resize()
  setLayout(layout)
  setCamera(view)
  setSpeed('1')
  select(location.hash.slice(1))
  el('status').textContent = ''
  requestAnimationFrame(tick)
}
main().catch((e) => {
  el('status').textContent = '载入失败 · ' + e.message
  console.error(e)
})
