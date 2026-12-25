import {
  WebGLRenderer,
  Scene,
  Vector3,
  PerspectiveCamera,
  Mesh,
  PlaneGeometry,
  MeshBasicMaterial,
  CanvasTexture,
  DoubleSide,
  BufferAttribute,
  MathUtils,
} from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { createElement, SunDim, Ruler, RotateCcw } from 'lucide'
import { bindActor } from './actor.js'
import { takeStand } from './standing.js'
const el = (id) => document.getElementById(id)
const posNames = { A: '双臂垂落', B: '单腿承重', C: '双手交叠', D: '上版 · 2.40 秒' }
const vec = (...n) => new Vector3(...n)
const radians = Math.PI / 180
function floor(scene) {
  const stamp = document.createElement('canvas')
  stamp.width = stamp.height = 128
  const ctx = stamp.getContext('2d'),
    g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64)
  g.addColorStop(0, '#31467085')
  g.addColorStop(0.42, '#435e882d')
  g.addColorStop(1, '#48698b00')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 128, 128)
  const mat = new MeshBasicMaterial({
    map: new CanvasTexture(stamp),
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
  })
  function pad(w, h) {
    const m = new Mesh(new PlaneGeometry(w, h), mat)
    m.rotation.x = -Math.PI / 2
    scene.add(m)
    return m
  }
  const feet = [pad(0.3, 0.46), pad(0.3, 0.46)]
  pad(1.52, 0.83).position.set(0, -0.002, 0.01)
  return (a) => {
    for (const [i, s] of ['L', 'R'].entries()) {
      const p = a.position('Foot' + s).lerp(a.position('Toe' + s), 0.43)
      feet[i].position.set(p.x, -0.001, p.z)
    }
  }
}

async function main() {
  for (const node of document.querySelectorAll('[data-icon]'))
    node.replaceWith(
      createElement({ shade: SunDim, measure: Ruler, reset: RotateCcw }[node.dataset.icon], {
        'aria-hidden': 'true',
      }),
    )
  const metrics = JSON.parse(el('data').textContent)
  const glb = el('glb'),
    raw = atob(glb.textContent),
    bytes = new Uint8Array(raw.length)
  glb.remove()
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i)
  const a = bindActor(await new GLTFLoader().parseAsync(bytes.buffer, ''))
  const canvas = el('view'),
    stage = el('stage'),
    dots = el('markers'),
    ctx = dots.getContext('2d')
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true })
  const scene = new Scene(),
    camera = new PerspectiveCamera(27, 1, 0.007, 80)
  scene.add(a.root)
  a.root.traverse((o) => {
    if (o.isSkinnedMesh) o.frustumCulled = false
  })
  const ground = floor(scene),
    frames = {},
    colours = {}
  const geo = a.root.getObjectByName('Body').geometry,
    original = geo.attributes.color
  for (const k of Object.keys(posNames)) {
    frames[k] = takeStand(a, k)
    const tint = new BufferAttribute(new Float32Array(original.count * 3), 3)
    for (let i = 0; i < original.count; i++) tint.setXYZ(i, original.getX(i), original.getY(i), original.getZ(i))
    const light = metrics[k].shade
    for (let i = 0; i < light.length; i += 2) {
      const index = light[i],
        exposure = 1 - light[i + 1] / 255
      tint.setXYZ(
        index,
        original.getX(index) * exposure,
        original.getY(index) * exposure,
        original.getZ(index) * exposure,
      )
    }
    colours[k] = tint
  }
  let key = /^#[ABC]$/.test(location.hash) ? location.hash.slice(1) : 'A'
  let layout = 'one',
    crop = 'body',
    yaw = 0,
    pitch = 0.07,
    zoom = 1,
    pan = 0,
    measure = false,
    shade = true
  const keys = () => (layout === 'three' ? ['A', 'B', 'C'] : layout === 'two' ? ['D', key] : [key])
  function records(k) {
    const fields =
      crop === 'L' || crop === 'R'
        ? [
            ['skirt' + crop, '手与裙面'],
            ['wrist' + crop, '手与袖口'],
            ['frill' + crop, '袖口与裙面'],
          ]
        : [
            ['skirtL', '左手与裙面'],
            ['skirtR', '右手与裙面'],
          ]
    if (k === 'C') fields.push(['overlap', '双手之间'])
    return fields.map(([name, label]) => ({ ...metrics[k].details[name], label }))
  }
  function choose(id, value) {
    for (const b of el(id).children) b.setAttribute('aria-pressed', String(b.dataset.id === value))
  }
  function sync() {
    choose('poses', layout === 'three' ? '' : key)
    choose('layout', layout)
    choose('crop', crop)
    choose('angles', String(Math.round(yaw / radians)))
    el('gaps').setAttribute('aria-pressed', String(measure))
    el('shade').setAttribute('aria-pressed', String(shade))
    el('labels').innerHTML =
      layout === 'one'
        ? ''
        : keys()
            .map((k) => `<div><span>${k === 'D' ? '上版 · 2.40 秒' : `<b>${k}</b>${posNames[k]}`}</span></div>`)
            .join('')
    el('readings').hidden = !measure
    el('readings').innerHTML = measure
      ? keys()
          .map(
            (k) =>
              `<section>${records(k)
                .map(
                  ({ label, gap }, j) =>
                    `<span><em>${j + 1}</em> ${label} <b>${gap === 0 ? '相交' : gap.toFixed(1) + ' mm'}</b></span>`,
                )
                .join('')}</section>`,
          )
          .join('')
      : ''
    request()
  }
  function markers(k, x, w, h, dpr) {
    ctx.save()
    ctx.beginPath()
    ctx.rect(x, 0, w, h)
    ctx.clip()
    records(k).forEach(({ from, to }, i) => {
      const map = (xyz) => {
        const p = vec(...xyz).project(camera)
        return [x + ((p.x + 1) * w) / 2, ((1 - p.y) * h) / 2]
      }
      const [sx, sy] = map(from),
        [tx, ty] = map(to)
      const dir = sx < x + w / 2 ? -1 : 1
      const endX = MathUtils.clamp(tx + dir * 27 * dpr, x + 12 * dpr, x + w - 12 * dpr)
      const endY = MathUtils.clamp(ty + (i % 2 === 0 ? 22 : -21) * dpr, 12 * dpr, h - 12 * dpr)
      if (tx < x || tx > x + w || ty < 0 || ty > h) return
      ctx.strokeStyle = 'white'
      ctx.lineWidth = 3 * dpr
      ctx.beginPath()
      ctx.moveTo(sx, sy)
      ctx.lineTo(tx, ty)
      ctx.lineTo(endX, endY)
      ctx.stroke()
      ctx.strokeStyle = '#196798'
      ctx.lineWidth = 1.3 * dpr
      ctx.stroke()
      for (const [cx, cy, r] of [
        [sx, sy, 3.4],
        [tx, ty, 3.4],
        [endX, endY, 9.5],
      ]) {
        ctx.beginPath()
        ctx.arc(cx, cy, r * dpr, 0, Math.PI * 2)
        ctx.fillStyle = '#2268a0'
        ctx.fill()
        ctx.strokeStyle = 'white'
        ctx.stroke()
      }
      ctx.fillStyle = 'white'
      ctx.font = `600 ${11 * dpr}px system-ui`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(String(i + 1), endX, endY)
    })
    ctx.restore()
  }
  let pending = false
  function request() {
    if (!pending) {
      pending = true
      requestAnimationFrame(render)
    }
  }
  function render() {
    pending = false
    const dpr = Math.min(devicePixelRatio, 2),
      w = Math.max(1, Math.round(stage.clientWidth * dpr)),
      h = Math.max(1, Math.round(stage.clientHeight * dpr))
    if (canvas.width !== w || canvas.height !== h) {
      renderer.setSize(w, h, false)
      dots.width = w
      dots.height = h
    }
    ctx.clearRect(0, 0, w, h)
    renderer.setScissorTest(true)
    const shown = keys()
    for (const [i, k] of shown.entries()) {
      const x = Math.floor((i * w) / shown.length),
        width = Math.floor(((i + 1) * w) / shown.length) - x,
        aspect = width / h
      a.mix(frames[k], frames[k], 0)
      geo.setAttribute('color', shade ? colours[k] : original)
      ground(a)
      const close = crop === 'L' || crop === 'R'
      // Leave room for the off-centre skirt and the fluke on narrow split screens.
      // Use one framing for every actor so differences in balance stay visible.
      const narrow = 1 - MathUtils.smoothstep(aspect, 0.43, 0.78)
      const center = close
        ? a.position('Hand' + crop).lerp(a.position('Middle02' + crop), 0.54)
        : crop === 'arms'
          ? vec(0.025, 0.932, 0.04)
          : vec(0.037 * narrow, 0.847, 0.01 - 0.118 * narrow * Math.sin(yaw) ** 2)
      const height =
        (close
          ? Math.max(0.32, 0.3 / aspect)
          : crop === 'arms'
            ? Math.max(0.879, 0.8 / aspect)
            : Math.max(1.91, (0.952 + 0.26 * Math.abs(Math.sin(yaw))) / aspect)) / zoom
      center.y += pan
      if (crop === 'arms' && zoom === 1) center.y += 0.145 * MathUtils.smoothstep(height, 1.12, 1.39)
      const horizontal = Math.cos(pitch)
      camera.aspect = aspect
      camera.position
        .copy(center)
        .addScaledVector(
          vec(Math.sin(yaw) * horizontal, Math.sin(pitch), Math.cos(yaw) * horizontal),
          height / (2 * Math.tan(camera.fov * radians * 0.5)),
        )
      camera.lookAt(center)
      camera.updateProjectionMatrix()
      renderer.setViewport(x, 0, width, h)
      renderer.setScissor(x, 0, width, h)
      renderer.render(scene, camera)
      if (measure) markers(k, x, width, h, dpr)
    }
    renderer.setScissorTest(false)
  }
  function group(id, fn) {
    for (const b of el(id).children)
      b.onclick = () => {
        fn(b.dataset.id)
        sync()
      }
  }
  function pose(k) {
    key = k
    if (layout === 'three') layout = 'one'
    history.replaceState(null, '', '#' + key)
  }
  function angle(degrees) {
    yaw = Number(degrees) * radians
    pitch = crop === 'body' ? 0.07 : 0.1
  }
  function shot(id) {
    crop = id
    zoom = 1
    pan = 0
  }
  function reset() {
    shot('body')
    angle(0)
    sync()
  }
  group('poses', pose)
  group('layout', (id) => (layout = id))
  group('angles', angle)
  group('crop', (id) => {
    shot(id)
    if (id === 'L' || id === 'R') angle((id === 'L' ? 1 : -1) * (key === 'C' || layout === 'three' ? 32 : 65))
    else angle(0)
  })
  el('reset').onclick = reset
  el('shade').onclick = () => {
    shade = !shade
    sync()
  }
  el('gaps').onclick = () => {
    measure = !measure
    sync()
  }
  window.addEventListener('hashchange', () => {
    if (/^#[ABC]$/.test(location.hash)) {
      key = location.hash.slice(1)
      layout = 'one'
      sync()
    }
  })
  window.addEventListener('keydown', (e) => {
    if (e.metaKey || e.altKey || e.ctrlKey) return
    const k = e.key.toUpperCase()
    if (/^[ABC]$/.test(k)) {
      pose(k)
      sync()
    }
    if (k === '0') reset()
  })
  const pointers = new Map()
  const span = () => {
    const [u, v] = [...pointers.values()]
    return Math.hypot(u.clientX - v.clientX, u.clientY - v.clientY)
  }
  function scale(factor) {
    zoom = MathUtils.clamp(zoom * factor, 0.65, 4.2)
    request()
  }
  canvas.onpointerdown = (e) => {
    canvas.setPointerCapture(e.pointerId)
    pointers.set(e.pointerId, e)
  }
  canvas.onlostpointercapture = (e) => pointers.delete(e.pointerId)
  canvas.onpointermove = (e) => {
    const last = pointers.get(e.pointerId)
    if (!last) return
    const before = pointers.size === 2 ? span() : 0
    pointers.set(e.pointerId, e)
    if (before > 0) {
      scale(span() / before)
      return
    }
    if (e.shiftKey)
      pan = MathUtils.clamp(pan + ((e.clientY - last.clientY) * 1.55) / (stage.clientHeight * zoom), -0.85, 0.85)
    else {
      yaw += 0.011 * (e.clientX - last.clientX)
      pitch = MathUtils.clamp(pitch + 0.007 * (e.clientY - last.clientY), -0.52, 0.92)
      choose('angles', '')
    }
    request()
  }
  canvas.ondblclick = reset
  canvas.onwheel = (e) => {
    e.preventDefault()
    scale(Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.045 : 0.0018)))
  }
  new ResizeObserver(request).observe(stage)
  el('status').hidden = true
  sync()
}
main().catch((error) => {
  el('status').textContent = '载入失败，请确认浏览器已启用 WebGL 2。'
  console.error(error)
})
