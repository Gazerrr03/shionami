import { downloadPhoto } from '../ui/photo.ts'
import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { connect } from '../app/interface.ts'
import { request } from '../app/conversation.ts'
import { loadCity } from '../../studio/engine/city.mjs'
import { eye } from '../../studio/engine/walk.mjs'
import { playerConsole } from './console.mjs'
import { atlas } from './atlas.mjs'
import { townQuality } from './quality.mjs'
import { townHeadset } from './headset.mjs'
import '../../studio/engine/city.css'
import './player.css'

function companion(info, signal) {
  if (info.selection.avatar.adapter !== 'deepseek' || !info.avatarRevision) return null
  const revision = info.avatarRevision
  return {
    revision,
    async load() {
      const response = await fetch(info.selection.avatar.url + '?v=' + encodeURIComponent(revision), { signal })
      if (!response.ok) throw Error('角色载入失败')
      const manager = new T.LoadingManager()
      manager.setURLModifier(url => {
        if (!url.startsWith('blob:')) throw Error('只加载模型内嵌贴图')
        return url
      })
      return new GLTFLoader(manager).setMeshoptDecoder(MeshoptDecoder).parseAsync(await response.arrayBuffer(), '')
    },
    release(root) {
      root.traverse(o => {
        o.geometry?.dispose()
        for (const mat of [o.material].flat()) {
          mat?.map?.dispose()
          mat?.dispose()
        }
      })
    },
  }
}

export async function play() {
  const info = await connect()
  const health = await request('health')
  if (health.headers.get('X-Shionami-Map') !== 'kazemachi') {
    throw Error('这台电脑尚未装好地图，或游戏服务需要重新启动。')
  }
  const life = new AbortController(), { signal } = life
  const frameWrap = document.createElement('main')
  frameWrap.className = 'townPlayer'
  document.body.replaceChildren(frameWrap)
  const assets = '/api/town/'
  const mode = new URLSearchParams(location.search).get('vista')
  const headsetBrowser = /OculusBrowser|Quest|PicoBrowser|Android.+Mobile VR/i.test(navigator.userAgent)
  const compact = mode === '1' || (mode !== '0' && headsetBrowser)
  const quality = townQuality(new URLSearchParams(location.search),headsetBrowser)
  const pcvr = mode === '1' && quality.name === 'pc'
  const revision = compact && (await fetch(assets + 'now.json', {signal}).then(r=>r.json())).vista
  if (pcvr && !revision) throw Error('缺少当前版本的 VR 缓存。请关闭旧服务，运行 windows/启动PCVR.cmd 重建。')
  let city
  if (revision) {
    try {
      const {navigation} = await import('./vista/cells.mjs')
      city = await loadCity(frameWrap, signal, assets, get=>navigation(get,revision))
    } catch (error) {
      signal.throwIfAborted()
      if (pcvr) throw Error('VR 导航缓存载入失败，请检查地图版本和网络连接。', {cause:error})
      console.warn('VR 碰撞缓存不可用，读取原导航',error)
    }
  }
  const packed = !!city
  city ??= await loadCity(frameWrap, signal, assets)
  const canvas = document.createElement('canvas')
  canvas.tabIndex = 0
  canvas.className = 'streetView'
  canvas.setAttribute('aria-label', '風待町。拖动看四周，WASD 行走，Tab 打开腕表，回车聊天。')
  const overlayLayer = document.createElement('div')
  overlayLayer.className = 'playerLayer'
  frameWrap.append(canvas, overlayLayer)

  // The Quest projection layer supplies a new external texture each frame.
  // Keep it out of the multisample-to-texture path during XR layer rebinds.
  const renderer = new T.WebGLRenderer({ canvas, antialias: !(packed && headsetBrowser), powerPreference: 'high-performance' })
  renderer.setPixelRatio(Math.min(devicePixelRatio, quality.original ? 2 : revision ? 1 : 1.25))
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFShadowMap
  renderer.shadowMap.autoUpdate = false
  renderer.shadowMap.needsUpdate = true
  const scene = new T.Scene(), camera = new T.PerspectiveCamera(69, 1, .06, 6000)
  let draw = () => renderer.render(scene, camera)
  canvas.dataset.quality = quality.name
  const st = { player: true, quality, scene, renderer, camera, canvas, overlayLayer, frameWrap, size, setDraw(fn) { draw = fn } }
  if (packed) {
    const progress = document.createElement('div')
    progress.className = 'cityLoading'
    progress.textContent = '風待町　·　正在装配立体街景和树冠'
    frameWrap.append(progress)
    try {
      const { createVista } = await import('./vista/player.mjs')
      st.vista = await createVista(st,city,signal,revision)
    } catch (error) {
      signal.throwIfAborted()
      if (pcvr) throw Error('PC VR 场景未能创建，请检查显卡加速、可用内存和地图缓存。', {cause:error})
      console.warn('VR 缓存载入失败，改用常规渲染',error)
      city = await loadCity(frameWrap,signal,assets)
    } finally { progress.remove() }
  }
  const walk = city.walk, keys = new Set()
  let feet, yaw, pitch, camY, dirty = true, pointer
  const { xr } = renderer
  const focus = new T.Vector3()
  function size() {
    if (xr.isPresenting) return
    const w = Math.max(1, frameWrap.clientWidth), h = Math.max(1, frameWrap.clientHeight)
    renderer.setSize(w, h, false)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
    dirty = true
  }
  size()
  window.addEventListener('resize', size, { signal })
  function jump(view) {
    if (!view) return
    feet = [...view.position]
    camY = feet[1] + eye
    if (view.target) {
      const dx = view.target[0] - feet[0], dz = view.target[2] - feet[2]
      yaw = Math.atan2(-dz, dx)
      pitch = Math.atan2(view.target[1] - camY, Math.hypot(dx,dz))
    }
    yaw = view.yaw ?? yaw
    pitch = view.pitch ?? pitch
    camera.fov = view.fov ?? 69
    camera.updateProjectionMatrix()
    dirty = true
  }
  const entry = new URLSearchParams(location.search).get('view') || city.world.playerHome?.entry
  jump(walk.views.find(v => v.id === entry) ?? walk.views[0])
  const district = city.attach(st, {
    companion: companion(info, signal), jump,
    face(point, offset = 0) {
      if (xr.isPresenting) return
      const dx = point.x - feet[0], dz = point.z - feet[2]
      yaw = Math.atan2(-dz, dx) - offset
      pitch = Math.atan2(point.y + 1.02 - camY, Math.hypot(dx, dz))
      dirty = true
    },
  })

  function turn(x, y) {
    yaw += x
    pitch = T.MathUtils.clamp(pitch + y, -1.36, 1.36)
    dirty = true
  }
  function translate(dx, dz) {
    feet = walk.move(feet, dx, dz)
    dirty = true
  }
  function move(forward, right, metres, angle = yaw) {
    if (!forward && !right) return
    const scale = metres / Math.max(1, Math.hypot(forward, right))
    const c = Math.cos(angle), s = Math.sin(angle)
    translate((forward*c + right*s)*scale, (right*c - forward*s)*scale)
  }
  function clear() { keys.clear(); pointer = undefined }
  const player = {
    st, city, district, signal, info, clear, move, translate,
    get feet() { return feet },
    recenter() { headset.recenter() },
    stand() { headset.stand() },
    get yaw() { return yaw },
    get area() { return district.riding || walk.locate(feet) },
    get chat() { return district.partner?.chat },
    get talk() { return this.chat?.conversation },
    capture() {
      if (xr.isPresenting) return headset.capture()
      draw()
      canvas.toBlob(blob => downloadPhoto(blob, '風待町'), 'image/jpeg', .96)
    },
  }
  player.atlas = atlas(player, info.speech)
  signal.addEventListener('abort', () => player.table?.dispose(), { once:true })
  const headset = townHeadset(player)
  const hud = playerConsole(player, headset)
  const motions = ['KeyW','KeyS','KeyA','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','ShiftLeft','ShiftRight']
  window.addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing || xr.isPresenting ||
      e.target.matches('input,textarea,select,[contenteditable]')) return
    if (e.code === 'Tab' && !e.repeat && !hud.open) { e.preventDefault(); hud.toggle(); return }
    if (document.querySelector('dialog[open]')) return
    if (motions.includes(e.code)) { e.preventDefault(); keys.add(e.code) }
  }, { signal })
  window.addEventListener('keyup', e => keys.delete(e.code), { signal })
  window.addEventListener('blur', clear, { signal })
  window.addEventListener('focusin', e => { if (e.target !== canvas) clear() }, { signal })
  canvas.addEventListener('pointerdown', e => {
    if (pointer || e.button) return
    canvas.focus()
    canvas.setPointerCapture(e.pointerId)
    pointer = { id: e.pointerId, x: e.clientX, y: e.clientY }
  }, { signal })
  canvas.addEventListener('pointermove', e => {
    if (pointer?.id !== e.pointerId) return
    turn((pointer.x-e.clientX)*.004, (pointer.y-e.clientY)*.004)
    pointer.x = e.clientX
    pointer.y = e.clientY
  }, { signal })
  canvas.addEventListener('lostpointercapture', e => {
    if (pointer?.id === e.pointerId) pointer = undefined
  }, { signal })
  const axis = (a,b) => Number(keys.has(a)) - Number(keys.has(b))
  let last
  renderer.setAnimationLoop((ms, frame) => {
    // A Quest can keep multiple browser windows visible while another app
    // owns XR. Do not run an unobserved 3D preview at headset refresh rate.
    if (headsetBrowser && !frame && !dirty && !keys.size && ms-last < (document.hasFocus() ? 33 : 100)) return
    const dt = last == null ? 0 : T.MathUtils.clamp((ms - last)/1000, 0, .085)
    last = ms
    if (document.hidden && !frame) return
    const fast = keys.has('ShiftLeft') || keys.has('ShiftRight')
    const auto = district.follow(dt, true, fast)
    if (auto) {
      feet = auto.feet
      if (auto.cabin) camY = feet[1] + eye
      yaw = auto.yaw ?? yaw + (auto.turn ?? 0)
      pitch = auto.pitch ?? pitch
      dirty = true
    }
    if (frame) {
      if (!headset.update(frame, dt, auto)) return
      dirty = true
    } else if (keys.size) {
      turn(dt*1.85*axis('ArrowLeft','ArrowRight'), dt*1.2*axis('ArrowUp','ArrowDown'))
      const speed = district.together ? (fast ? 3.2 : 1.68) : (fast ? 6.5 : 3.2)
      if (!auto?.cabin) move(axis('KeyW','KeyS'), axis('KeyD','KeyA'), dt*speed)
    }
    if (!frame) {
      camY += (feet[1] + eye - camY) * (1 - Math.exp(-dt*15))
      dirty ||= Math.abs(feet[1] + eye - camY) > .001
      camera.position.set(feet[0], camY, feet[2])
      camera.rotation.set(pitch, yaw - Math.PI/2, 0, 'YXZ')
    }
    if (dirty) {
      camera.updateMatrixWorld()
      canvas.dataset.feet = feet.map(x => x.toFixed(3)).join(',')
    }
    const changed = dirty
    dirty = false
    const redraw = district.update(dt, changed, true, feet, focus)
    if (changed) player.atlas.follow()
    if (frame) headset.draw(ms, dt)
    else {
      hud.update(ms)
      if (changed || redraw) {
        st.vista?.draw(ms,camera,feet,dt)
        draw()
      }
    }
    district.afterRender()
  })
  window.addEventListener('pagehide', e => {
    clear()
    if (e.persisted) return
    renderer.setAnimationLoop(null)
    life.abort()
    renderer.dispose()
  }, { once: false })
  canvas.focus()
}
