import * as T from 'three'
import { glassControls } from './controls.mjs'
import { liquidGlass } from '../../src/ui/liquidGlass.ts'
import { lensCaption } from '../../src/ui/caption.ts'
import { replyBubbles } from '../../src/ui/replyBubbles.ts'
import { watchFace } from '../../src/world/watchFace.ts'

const canvas = document.querySelector('canvas')
const form = document.querySelector('form')
const fields = form.elements
const renderer = new T.WebGLRenderer({ canvas, antialias: true })
renderer.setPixelRatio(Math.min(2, devicePixelRatio))
const scene = new T.Scene(), rig = new T.Group(), night = { value: 0 }
const camera = new T.PerspectiveCamera(2 * Math.atan(.5) * 180 / Math.PI, 1, .035, 30)
scene.add(rig)
rig.add(camera)
const glass = liquidGlass({ renderer, scene, rig, camera, night })
const caption = lensCaption(glass), watch = watchFace(glass), cloud = replyBubbles()
camera.add(caption.mesh)
rig.add(watch.panel, cloud.mesh)

// The background needs real depth for the cropped glass camera.
const room = new T.Mesh(new T.PlaneGeometry(1, 1), new T.MeshBasicMaterial())
room.position.z = -3
scene.add(room)
const reduced = matchMedia('(prefers-reduced-motion: reduce)')
const textures = rooms.map(url => {
  const map = new T.TextureLoader().load(url, refresh)
  map.colorSpace = T.SRGBColorSpace
  return map
})
const positions = new Map()
const menus = {
  home: ['潮间', '地点', '一起做', '设置'],
  settings: ['设置', '关闭字幕', '移动方式', '切换昼夜', '改戴右手', '固定投影', '改说日语', '身体互动', '退出 VR'],
}
let hover = 1, frame = 0, page
function refresh() {
  glass.reset()
  if (!frame) frame = requestAnimationFrame(render)
}
function render(ms) {
  frame = 0
  const light = fields.light.value === 'night'
  night.value = Number(light)
  room.material.map = textures[night.value]
  const key = fields.page.value
  const [title, ...labels] = menus[key]
  if (page !== key) {
    watch.layout(key === 'home', labels)
    page = key
  }
  watch.panel.visible = fields.wrist.checked
  watch.draw(title, hover, light, false, false)
  caption.draw(fields.captions.checked ? fields.line.value.trim() : '', fields.speaker.value, 'deepseek')
  const aspect = camera.aspect
  // At depth 1 the viewport is one metre high. The sheet stays at a
  // constant pixel density even when the caption has just one word.
  function place(mesh, x, y, width, z) {
    const pos = positions.get(mesh) ?? { x, y }
    const { width: w, height: h } = mesh.material.map.image
    const right = width / (2 * aspect), top = width * h / (2 * w)
    const left = mesh === caption.mesh ? right * (2 * caption.extent.x / w - 1) : right
    const bottom = mesh === caption.mesh ? top * (2 * caption.extent.y / h - 1) : top
    const sx = T.MathUtils.clamp(pos.x, left + .02, .98 - right)
    const sy = T.MathUtils.clamp(pos.y, top + .02, .98 - bottom)
    mesh.position.set((sx - .5) * aspect * z, (.5 - sy) * z, -z)
    mesh.scale.set(width * z, width * z * h / w, 1)
  }
  const width = Math.min(.55 * aspect, .71)
  place(caption.mesh, .96 - width / (2 * aspect), .099 + width * 416 / 2048, width, 1.6)
  watch.panel.rotation.set(-.13, .19, .035)
  place(watch.panel, .27, .73, Math.min(.46 * aspect, .66), .68)
  cloud.mesh.visible = fields.waiting.checked
  if (cloud.mesh.visible) {
    cloud.mesh.position.set(-.153 * aspect, Math.min(.375, .24 * Math.max(1, aspect)), -1)
    cloud.mesh.scale.setScalar(Math.min(.146 * aspect, .195))
    cloud.animate(1 + ms / 1000, reduced.matches)
    if (!reduced.matches) frame = requestAnimationFrame(render)
  }
  glass.update(camera.position, camera.quaternion, ms / 1000)
  renderer.render(scene, camera)
}
new ResizeObserver(() => {
  const { clientWidth: w, clientHeight: h } = canvas
  renderer.setSize(w, h, false)
  camera.aspect = w / h
  camera.updateProjectionMatrix()
  room.scale.setScalar(3 * Math.max(1, camera.aspect))
  refresh()
}).observe(canvas)
const examples = [
  '风铃响了。', fields.line.defaultValue,
  '夜里风小了，潮水退下去的时候，沙滩上会留下许多小水洼。上次我们看见月亮掉在里面，你还记得吗？',
  '風が止んだら、一緒に海を見に行こう。',
]
document.querySelectorAll('.examples button').forEach((button, i) => {
  button.onclick = () => {
    fields.line.value = examples[i]
    fields.captions.checked = true
    refresh()
  }
})
form.oninput = e => {
  if (e.target === fields.line || e.target.name === 'speaker') fields.captions.checked = true
  if (e.target.name === 'page') fields.wrist.checked = true
  refresh()
}
form.onsubmit = e => e.preventDefault()
document.querySelector('#scene').onclick = () => {
  fields.light.value = 'day'
  fields.speaker.value = 'mate'
  fields.captions.checked = fields.wrist.checked = true
  fields.waiting.checked = false
  fields.page.value = 'home'
  fields.line.value = fields.line.defaultValue
  positions.clear()
  hover = 1
  refresh()
}
reduced.onchange = refresh

const ray = new T.Raycaster(), cursor = new T.Vector2()
let drag
canvas.onpointermove = canvas.onpointerdown = event => {
  const rect = canvas.getBoundingClientRect()
  const x = (event.clientX - rect.x) / rect.width, y = (event.clientY - rect.y) / rect.height
  if (drag) {
    positions.set(drag.mesh, { x: x + drag.dx, y: y + drag.dy })
    refresh()
    return
  }
  ray.setFromCamera(cursor.set(x * 2 - 1, 1 - y * 2), camera)
  const hit = [caption.mesh, watch.panel].filter(m => m.visible)
    .map(m => ray.intersectObject(m)[0]).find(hit => {
      if (!hit || hit.object !== caption.mesh) return !!hit
      const { width, height } = caption.mesh.material.map.image
      const dx = (1 - hit.uv.x) * width, dy = (1 - hit.uv.y) * height
      return dx > 18 && dx < caption.extent.x - 18 && dy > 18 && dy < caption.extent.y - 18
    })
  canvas.style.cursor = hit ? 'grab' : 'default'
  const next = hit?.object === watch.panel ? watch.hit(hit.uv.x, hit.uv.y) : -1
  if (hover !== next) {
    hover = next
    refresh()
  }
  if (event.type === 'pointerdown' && hit) {
    const mesh = hit.object, p = mesh.position.clone().project(camera)
    drag = { mesh, dx: .5 + .5 * p.x - x, dy: .5 - .5 * p.y - y }
    canvas.style.cursor = 'grabbing'
    canvas.setPointerCapture(event.pointerId)
  }
}
canvas.onlostpointercapture = () => { drag = undefined; canvas.style.cursor = 'grab' }

glassControls(glass, () => {
  if (!frame) frame = requestAnimationFrame(render)
})
