// Bootstrap: stage, framing, interactions, idle life and the small test API.
import * as THREE from 'three'
import { PetRig } from '/shared/rig.js'
import { DEFAULTS, preferences } from './config.js'
import { GESTURES, LINES as GESTURES_LINES, startGesture } from './actions.js'
import { Voice } from './voice.js'
import * as ui from './ui.js'
import * as chat from './chat.js'
import { ZONE_LIST } from './zones.js'

const bridge = window.deepseekPet ?? null
const MODEL_URL = '/model/avatar.glb'
const { clamp } = THREE.MathUtils
const STORE_KEY = 'deepseek-pet'

const config = { ...DEFAULTS, autoIdle: true }

const canvas = document.getElementById('stage')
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
const camera = new THREE.PerspectiveCamera(18, 1, 0.1, 60)

// A soft contact shadow so she sits on the desktop instead of floating.
const shadowCanvas = document.createElement('canvas')
shadowCanvas.width = shadowCanvas.height = 128
const shadowCtx = shadowCanvas.getContext('2d')
const gradient = shadowCtx.createRadialGradient(64, 64, 4, 64, 64, 62)
gradient.addColorStop(0, 'rgba(10, 18, 36, 0.55)')
gradient.addColorStop(0.55, 'rgba(10, 18, 36, 0.18)')
gradient.addColorStop(1, 'rgba(10, 18, 36, 0)')
shadowCtx.fillStyle = gradient
shadowCtx.fillRect(0, 0, 128, 128)
const shadow = new THREE.Mesh(
  new THREE.PlaneGeometry(1, 1),
  new THREE.MeshBasicMaterial({
    map: new THREE.CanvasTexture(shadowCanvas),
    transparent: true,
    depthWrite: false,
    opacity: 0.55,
  }),
)
shadow.rotation.x = -Math.PI / 2
shadow.position.y = 0.004
scene.add(shadow)
// The contact patch belongs to the floor. While the window is being carried it
// must fade out, and it widens again as she lands.
const shadowBase = { x: 1, y: 1 }
let shadowOpacity = 1

let rig = null
let ready = false
const clock = new THREE.Clock()
const raycaster = new THREE.Raycaster()
const pointer = new THREE.Vector2()
const cursor = { x: 0, y: 0, seen: false }
let hoverSent = null
let hoverTimer = 0
let hoverPending = null
const HOVER_MS = 110
let lastInteraction = performance.now()
let idleClock = 0
let nextIdle = 9
let gazeHold = null
let lastLine = ''
let lastBubble = true
let press = null
let dragging = false
let combo = 0
let dropTimer = 0
let layout = null
let affordanceTimer = 0
let affordanceShown = false
const CHAT_DWELL_MS = 900
const voice = new Voice()

function resize() {
  const width = Math.max(1, window.innerWidth)
  const height = Math.max(1, window.innerHeight)
  renderer.setSize(width, height, false)
  camera.aspect = width / height
  camera.updateProjectionMatrix()
}

function frameCharacter() {
  if (!rig?.loaded) return
  // In the shell the window itself is resized, so the model always fills it.
  // In a browser tab `scale` becomes a zoom factor instead.
  const visible = (rig.size.y * 1.18) / (bridge ? 1 : config.scale || 1)
  const distance = visible / 2 / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))
  camera.position.set(0, rig.center.y + 0.03, distance)
  camera.lookAt(0, rig.center.y - 0.01, 0)
  camera.updateProjectionMatrix()
  shadow.position.y = 0.004
  shadowBase.x = rig.size.x * 0.62
  shadowBase.y = rig.size.x * 0.42
  shadow.scale.set(shadowBase.x, shadowBase.y, 1)
}

function toNdc(clientX, clientY) {
  const rect = canvas.getBoundingClientRect()
  return {
    x: ((clientX - rect.left) / rect.width) * 2 - 1,
    y: -((clientY - rect.top) / rect.height) * 2 + 1,
  }
}

function toScreen(vector) {
  const projected = vector.clone().project(camera)
  return {
    x: (projected.x * 0.5 + 0.5) * window.innerWidth,
    y: (-projected.y * 0.5 + 0.5) * window.innerHeight,
  }
}

// `fast` skips the decorative line meshes. Hover runs several times a second,
// and skinning every vertex of every mesh costs several milliseconds; a click
// is a one-off and keeps the full set so the outline is exact.
function pick(clientX, clientY, { fast = false } = {}) {
  if (!rig?.loaded) return null
  const ndc = toNdc(clientX, clientY)
  pointer.set(ndc.x, ndc.y)
  raycaster.setFromCamera(pointer, camera)
  const hits = raycaster.intersectObjects(fast ? rig.primaryMeshes : rig.meshes, false)
  if (!hits.length) return null
  return { hit: hits[0], zone: rig.classify(hits[0]) }
}

function headAnchor(lift = 0.24) {
  if (!rig?.loaded) return null
  const head = rig.bones.get('Head')
  if (!head) return null
  const point = head.getWorldPosition(new THREE.Vector3())
  point.y += lift
  return toScreen(point)
}

// The chat bubble sits on the side of her head that still has desktop left.
// The shell knows the real display work area; the browser preview falls back to
// the tab's own screen, which is enough for tuning.
function fallbackLayout() {
  const area = window.screen || {}
  return {
    bounds: {
      x: Number.isFinite(window.screenX) ? window.screenX : 0,
      y: Number.isFinite(window.screenY) ? window.screenY : 0,
      width: window.innerWidth,
      height: window.innerHeight,
    },
    workArea: {
      x: Number.isFinite(area.availLeft) ? area.availLeft : 0,
      y: Number.isFinite(area.availTop) ? area.availTop : 0,
      width: Number.isFinite(area.availWidth) ? area.availWidth : window.innerWidth,
      height: Number.isFinite(area.availHeight) ? area.availHeight : window.innerHeight,
    },
  }
}

function sideFor(point) {
  const current = layout || fallbackLayout()
  const area = current.workArea
  const bounds = current.bounds
  const x = bounds.x + (point?.x || 0)
  return x < area.x + area.width / 2 ? 'right' : 'left'
}

function adoptLayout(value = null) {
  layout = value?.bounds ? value : fallbackLayout()
  chat.setLayout(layout)
  repositionAffordance()
}

function repositionAffordance() {
  if (!affordanceShown) return
  const head = headAnchor(0.2)
  if (head) chat.showAffordance(head, sideFor(head))
}

function scheduleAffordance() {
  if (config.passThrough) return
  if (affordanceShown || affordanceTimer || !ready) return
  affordanceTimer = setTimeout(() => {
    affordanceTimer = 0
    if (!ready || press || dragging || ui.isMenuOpen() || chat.isChatOpen()) return
    const head = headAnchor(0.2)
    if (!head) return
    chat.showAffordance(head, sideFor(head))
    affordanceShown = true
    // The window must accept the click even though the bubble is not part of
    // her skinned silhouette.
    setHover(true)
  }, CHAT_DWELL_MS)
}

function hideAffordance() {
  clearTimeout(affordanceTimer)
  affordanceTimer = 0
  if (!affordanceShown) return
  affordanceShown = false
  chat.hideAffordance()
}

function setHover(value) {
  if (config.passThrough) value = false
  if (value === hoverSent) return
  hoverSent = value
  bridge?.hover(value)
}

function updateCursor(clientX, clientY) {
  cursor.x = clientX
  cursor.y = clientY
  cursor.seen = true
  const ndc = toNdc(clientX, clientY)
  let lookX = clamp(ndc.x * 1.2, -1, 1)
  let lookY = clamp(0.55 - ndc.y * 0.95, 0, 1)
  if (gazeHold && performance.now() < gazeHold.until) {
    lookX = gazeHold.x
    lookY = gazeHold.y
  } else if (gazeHold) {
    gazeHold = null
  }
  if (config.follow) rig?.setLook(lookX, lookY)

  // The gaze above is free, so it runs on every move. Hit testing re-skins the
  // mesh and costs milliseconds, so it is throttled; a trailing call makes sure
  // the ring still shows the zone the cursor finally landed on.
  const now = performance.now()
  if (now - hoverTimer < HOVER_MS) {
    if (!hoverPending) {
      hoverPending = setTimeout(() => {
        hoverPending = null
        refreshHover()
      }, HOVER_MS - (now - hoverTimer))
    }
    return
  }
  hoverTimer = now
  refreshHover()
}

function refreshHover() {
  if (!ready) return
  const found = pick(cursor.x, cursor.y, { fast: true })
  const overBubble = chat.overAffordance(cursor.x, cursor.y)
  setHover(!!found || ui.isMenuOpen() || chat.isChatOpen() || overBubble)
  // While a press is down the ring belongs to the charge meter: moving the
  // cursor must not repaint the label or pull the meter off the pressed point.
  if (press && !dragging) return
  if (chat.isChatOpen()) {
    ui.setHover(null)
    hideAffordance()
    return
  }
  if (found) {
    ui.setHover({ x: cursor.x, y: cursor.y, zone: found.zone, label: ZONE_LABEL[found.zone] || '' })
    canvas.style.cursor = dragging ? 'grabbing' : 'pointer'
    if (!overBubble) scheduleAffordance()
  } else {
    ui.setHover(null)
    canvas.style.cursor = dragging ? 'grabbing' : 'default'
    if (!overBubble) hideAffordance()
  }
}

// Two directions, kept apart so a broadcast cannot bounce back through the
// shell: `adoptConfig` takes state from the shell, `applyConfig` asks for a
// change. The shell owns the whitelist, the file and the broadcast; in the
// browser preview there is no shell, so the same whitelist persists locally.
function adoptConfig(patch) {
  const applied = preferences(patch)
  if (!Object.keys(applied).length) return
  Object.assign(config, applied)
  if (!config.follow) rig?.setLook(0, 0)
  if ('scale' in applied) {
    frameCharacter()
    repositionAffordance()
  }
  if (config.passThrough) {
    hideAffordance()
    chat.closeChat()
    setHover(false)
  }
}

function applyConfig(patch) {
  const applied = preferences(patch)
  if (!Object.keys(applied).length) return
  adoptConfig(applied)
  if (bridge) bridge.saveConfig(applied)
  else localStorage.setItem(STORE_KEY, JSON.stringify(preferences(config)))
}

function say(line, seconds, { bubble = true, speak = true } = {}) {
  if (!line) return
  lastLine = line
  lastBubble = bubble
  const hold = Math.max(1200, seconds)
  // Chat turns are already on screen in the chat panel; they still speak, but
  // must not also raise the one-line speech bubble over her head.
  if (bubble) ui.showBubble(line, hold)
  if (!speak) return
  // The mouth follows the real waveform when audio is available; the rig falls
  // back to a synthetic envelope otherwise. Onomatopoeia stays silent.
  const speakable = !/^\s*(Zzz|zZz)/.test(line)
  if (speakable && voice?.speak(line)) {
    rig?.stopSpeech()
  } else {
    rig?.speak(hold / 1000)
  }
}

// A repeat of the same short gesture must not restart its timeline; that is
// what made rapid clicks look frozen at the first frame. Repeats now refresh
// the line and hearts, and a third one in a row gets a complaint.
function doGesture(name, { quiet = false, force = false, anchor = null, zone = null } = {}) {
  if (!rig?.loaded) return false
  if (rig.sleeping && name !== 'wake' && name !== 'sleep') name = 'wake'
  const spec = GESTURES[name]
  if (!spec) return false
  const running = rig.gesture?.key === name
  const now = performance.now()
  if (running && !force && spec.seconds <= 2.6) {
    combo += 1
    if (!quiet && !spec.silent) {
      const line = combo >= 3 ? GESTURES_LINES.pick(GESTURES_LINES.combo, lastLine) : spec.line?.(lastLine)
      if (line) say(line, Math.max(1200, spec.seconds * 700))
      if (combo === 3) rig.setExpression('pout', { hold: 1.4 })
    }
    ui.heartsAt(combo >= 3 ? 1 : 2, anchor || headAnchor(), zone)
    lastInteraction = now
    return true
  }
  combo = 1
  const gesture = startGesture(rig, name)
  if (!gesture) return false
  if (!quiet && !gesture.silent) {
    const line = gesture.line?.(lastLine)
    if (line) say(line, Math.min(3200, Math.max(1200, gesture.seconds * 900)))
  }
  ui.heartsAt(gesture.hearts ?? 0, anchor || headAnchor(), zone)
  lastInteraction = now
  return true
}

// The chat reply is still her: the voice is the pet's own binding and the face
// follows the mood the agent attached to the line.
const MOOD_FACE = {
  care: 'smile',
  soft: 'smile',
  bright: 'happy',
  think: 'attention',
  shy: 'shy',
  sad: 'sad',
  surprise: 'surprise',
  pout: 'pout',
}

function speakChat(text, mood) {
  if (!rig?.loaded || !text) return
  if (rig.sleeping) rig.sleeping = false
  rig.setExpression(MOOD_FACE[mood] || 'smile', { hold: 6 })
  const seconds = Math.min(12000, Math.max(2400, text.length * 150))
  say(text, seconds, { bubble: false })
  lastInteraction = performance.now()
}

chat.init({
  language: () => (config.voiceLanguage === 'zh' || config.voiceLanguage === 'ja' ? config.voiceLanguage : undefined),
  onReply: speakChat,
  onOpen() {
    ui.hideBubble()
    hideAffordance()
    ui.setHover(null)
    setHover(true)
    if (rig?.sleeping) doGesture('wake', { quiet: true })
    lastInteraction = performance.now()
    bridge?.focus?.()
  },
  onClose() {
    refreshHover()
  },
})

// One table feeds the label, the tap and the hold: `zones.js`.
const ZONE_GESTURE = Object.fromEntries(ZONE_LIST.map(({ zone, tap }) => [zone, tap]))
const HOLD_GESTURE = Object.fromEntries(ZONE_LIST.map(({ zone, hold }) => [zone, hold]))
const ZONE_LABEL = Object.fromEntries(ZONE_LIST.map(({ zone, label }) => [zone, label]))

function react(zone, side = 1, anchor = null) {
  if (rig.sleeping) return doGesture('wake', { anchor })
  rig.pokeSide = side
  lastInteraction = performance.now()
  return doGesture(ZONE_GESTURE[zone] || 'poke', { anchor, zone })
}

function hold(zone, side = 1, anchor = null) {
  rig.pokeSide = side
  lastInteraction = performance.now()
  return doGesture(HOLD_GESTURE[zone] || ZONE_GESTURE[zone] || 'poke', { force: true, anchor, zone })
}

function lookAround() {
  gazeHold = { x: (Math.random() * 2 - 1) * 0.75, y: 0.25 + Math.random() * 0.35, until: performance.now() + 1600 }
}

function idleTick(dt) {
  if (!config.autoIdle || !ready || chat.isChatOpen()) return
  idleClock += dt
  if (idleClock < nextIdle) return
  idleClock = 0
  nextIdle = 7 + Math.random() * 9
  const idleFor = (performance.now() - lastInteraction) / 1000
  if (idleFor > 75 && !rig.sleeping) {
    doGesture('sleep', { quiet: true })
    say('Zzz…', 3200)
    return
  }
  if (rig.sleeping) return
  const roll = Math.random()
  if (roll < 0.26) lookAround()
  else if (roll < 0.42) doGesture('poke', { quiet: true })
  else if (roll < 0.56 && idleFor > 24) doGesture('stretch')
  else if (roll < 0.68) doGesture('wink')
  else if (roll < 0.80 && idleFor > 30) doGesture('tailTurn')
  else if (roll < 0.92 && idleFor > 14) doGesture('kick')
}

function loop() {
  const dt = Math.min(clock.getDelta(), 0.05)
  if (!ready) return
  const mouth = voice.update(dt)
  if (rig.speech.voice && (mouth.speaking || mouth.open > 0.01)) rig.lipSync(mouth.open, mouth.round)
  rig.update(dt)
  updateShadow(dt)
  updateHold()
  idleTick(dt)
  renderer.render(scene, camera)
}

function updateShadow(dt) {
  const target = rig?.carry.active ? 0 : 1
  const rate = rig?.carry.active ? 26 : 10
  shadowOpacity += (target - shadowOpacity) * (1 - Math.exp(-dt * rate))
  if (Math.abs(target - shadowOpacity) < 0.002) shadowOpacity = target
  shadow.material.opacity = 0.5 * shadowOpacity
  shadow.visible = shadowOpacity > 0.02
  const grow = 0.84 + 0.16 * shadowOpacity
  shadow.scale.set(shadowBase.x * grow, shadowBase.y * grow, 1)
}

// ---- pointer interaction -------------------------------------------------
// One press can end as a tap, a hold or a drag. The decision is made on
// release, but the page acknowledges the touch immediately: the ring shrinks,
// a ripple leaves the contact point and the rig flinches, so nothing waits on
// the 620 ms clock to feel responsive.
const HOLD_MS = 620
const DRAG_PX = 12

function updateHold() {
  if (!press || dragging) return
  const held = performance.now() - press.at
  if (held < 120) return
  if (held >= HOLD_MS) {
    if (!press.ready) {
      press.ready = true
      rig.setExpression('attention', { hold: 2 })
      ui.setPress({ x: press.x, y: press.y, zone: press.zone, progress: 1, readyLabel: '松开就好' })
    }
    return
  }
  ui.setPress({ x: press.x, y: press.y, zone: press.zone, progress: held / HOLD_MS })
}

canvas.addEventListener('pointerdown', (event) => {
  if (event.button !== 0) return
  if (ui.isMenuOpen()) return
  hideAffordance()
  const found = pick(event.clientX, event.clientY)
  if (!found) return
  const anchor = toScreen(found.hit.point)
  press = {
    zone: found.zone,
    side: Math.sign(found.hit.point.x) || 1,
    x: event.clientX,
    y: event.clientY,
    anchor,
    screenX: event.screenX,
    screenY: event.screenY,
    at: performance.now(),
    pointerId: event.pointerId,
    ready: false,
  }
  dragging = false
  lastInteraction = performance.now()
  canvas.setPointerCapture?.(event.pointerId)
  ui.pressStart({ x: event.clientX, y: event.clientY, zone: found.zone })
  if (!rig.sleeping) rig.touch(found.zone, press.side)
  if (rig.sleeping) {
    doGesture('wake', { anchor })
    press = null
    ui.pressEnd()
  }
})

window.addEventListener('pointermove', (event) => {
  updateCursor(event.clientX, event.clientY)
  if (!press) return
  const dx = event.screenX - press.screenX
  const dy = event.screenY - press.screenY
  if (!dragging && Math.hypot(event.clientX - press.x, event.clientY - press.y) > DRAG_PX) {
    dragging = true
    clearTimeout(dropTimer)
    dropTimer = 0
    hideAffordance()
    canvas.classList.add('dragging')
    ui.pressEnd()
    ui.setHover(null)
    rig.sleeping = false
    rig.carry.active = true
    // Stay startled for as long as she is in the air; the landing sets the
    // next expression instead of a 6-second timer expiring mid-drag.
    rig.setExpression('surprise', { hold: 0 })
    bridge?.dragStart()
    say('哇——放我下来', 1600)
    ui.heartsAt(1, press.anchor)
  }
  if (dragging) {
    // Re-anchoring on every move lets the shell drop the drag after a pause
    // without leaving her stuck; the next move simply picks it up again.
    bridge?.dragStart()
    if (!bridge) {
      rig.carry.vx = dx * 5
      rig.carry.vy = dy * 5
    }
    press.screenX = event.screenX
    press.screenY = event.screenY
  }
})

function endPress({ cancel = false } = {}) {
  ui.pressEnd()
  if (!press) {
    if (cancel) ui.setHover(null)
    else refreshHover()
    return
  }
  const held = performance.now() - press.at
  const zone = press.zone
  const side = press.side
  const anchor = press.anchor
  const wasDrag = dragging
  press = null
  if (wasDrag) {
    dragging = false
    canvas.classList.remove('dragging')
    rig.carry.active = false
    rig.carry.vx = 0
    rig.carry.vy = 0
    rig.land()
    bridge?.dragEnd()
    // A short startled beat on the ground, then the shy recovery line. The
    // squash itself starts immediately, so the two read as one landing.
    rig.setExpression('surprise', { hold: 0.5 })
    clearTimeout(dropTimer)
    dropTimer = setTimeout(() => {
      dropTimer = 0
      if (!rig || rig.carry.active || press) return
      doGesture('drop', { anchor })
    }, 200)
    lastInteraction = performance.now()
    refreshHover()
    return
  }
  if (cancel) {
    ui.setHover(null)
    return
  }
  if (held >= HOLD_MS) {
    hold(zone, side, anchor)
    // Releasing a completed hold is a bigger commitment than a tap.
    ui.touchAt(anchor, { zone, strong: true })
  }
  // Taps fire immediately: a delayed dispatch would drop every other tap when
  // someone pets her quickly, which feels worse than the double-click overlap.
  // A double click simply replaces the running tap with the dance.
  else {
    react(zone, side, anchor)
    ui.touchAt(anchor, { zone })
    if (combo >= 2) ui.comboAt(anchor, combo)
  }
  lastInteraction = performance.now()
  // The cursor is usually still on the part that was just touched. Restoring
  // the ring keeps the next tap predictable instead of blanking the feedback.
  refreshHover()
}

window.addEventListener('pointerup', () => endPress())
window.addEventListener('pointercancel', () => endPress({ cancel: true }))
// The OS can take the pointer away (mission control, another app grabbing it,
// a window move that swallows pointerup). Never leave her stuck in the air, and
// never fire a reaction just because focus moved.
window.addEventListener('blur', () => {
  endPress({ cancel: true })
  hideAffordance()
})

canvas.addEventListener('pointerleave', (event) => {
  if (press) return
  ui.pressEnd()
  ui.setHover(null)
  // Stepping from the canvas onto the bubble is still "on her".
  if (!chat.overAffordance(event.clientX, event.clientY)) hideAffordance()
})

canvas.addEventListener('dblclick', (event) => {
  const found = pick(event.clientX, event.clientY)
  if (!found) return
  doGesture('dance', { force: true, anchor: toScreen(found.hit.point), zone: found.zone })
})

canvas.addEventListener('contextmenu', (event) => {
  event.preventDefault()
  hideAffordance()
  if (!pick(event.clientX, event.clientY)) return
  openPetMenu(event.clientX, event.clientY)
})

// ---- context menu --------------------------------------------------------
const EXPRESSIONS = [
  ['开心', 'happy', '嘿嘿～'],
  ['害羞', 'shy', '别、别看我…'],
  ['惊讶', 'surprise', '欸？'],
  ['难过', 'sad', '唔…'],
  ['困了', 'sleepy', '好困…'],
]

function scaleLabel() {
  if (config.scale <= 0.9) return '小'
  if (config.scale >= 1.2) return '大'
  return '中'
}

function cycleScale() {
  const next = config.scale <= 0.9 ? 1 : config.scale >= 1.2 ? 0.85 : 1.25
  applyConfig({ scale: next })
}

function openPetMenu(x, y) {
  hideAffordance()
  ui.openMenu(
    [
      {
        title: '聊天',
        items: [{ label: '打字聊两句…', action: () => chat.openChat() }],
      },
      {
        title: '表情',
        items: EXPRESSIONS.map(([label, key, line]) => ({
          label,
          action: () => {
            rig.setExpression(key, { hold: 5 })
            say(line, 1800)
            ui.heartsAt(key === 'shy' ? 3 : key === 'happy' ? 2 : 0, headAnchor())
            lastInteraction = performance.now()
          },
        })),
      },
      {
        title: '动作',
        items: [
          ['摸摸头', 'pat'],
          ['顺头发', 'hair'],
          ['碰呆毛', 'curl'],
          ['转个身看尾巴', 'tailTurn'],
          ['拍一下鲸尾', 'tail'],
          ['击掌', 'hand'],
          ['跳个舞', 'dance'],
          ['跑两步', 'run'],
          ['伸懒腰', 'stretch'],
          ['睡一会儿', 'sleep'],
        ].map(([label, key]) => ({ label, action: () => doGesture(key) })),
      },
      {
        title: '设置',
        items: [
          {
            label: '设置…',
            action: () => (bridge ? bridge.openSettings?.() : say('设置窗口只在桌宠窗口里可用；预览页改 localStorage。', 3200)),
          },
          {
            label: '声音',
            checked: config.voice !== false,
            action: () => {
              applyConfig({ voice: !config.voice })
              voice.setEnabled(config.voice)
              if (!config.voice) voice.stop()
            },
          },
          {
            label: '视线跟随',
            checked: config.follow,
            action: () => {
              applyConfig({ follow: !config.follow })
            },
          },
          {
            label: '鼠标穿透',
            checked: config.passThrough,
            action: () => {
              applyConfig({ passThrough: !config.passThrough })
            },
          },
          {
            label: '窗口置顶',
            checked: config.alwaysOnTop,
            action: () => {
              applyConfig({ alwaysOnTop: !config.alwaysOnTop })
            },
          },
          { label: '大小', value: scaleLabel(), action: cycleScale },
        ],
      },
      {
        items: [
          {
            label: '关于澪',
            action: () => say('澪 · 用项目里的 deepseek-v5-1.glb 驱动的 Live2D 风格桌宠。', 4200),
          },
          {
            label: '退出桌宠',
            action: () => (bridge ? bridge.quit() : (window.close(), say('浏览器预览里请直接关掉标签页。', 2600))),
          },
        ],
      },
    ],
    x,
    y,
  )
}

// ---- bridge commands from the tray / main process ------------------------
bridge?.onCommand((command) => {
  if (!command) return
  if (command.type === 'gesture') doGesture(command.name)
  else if (command.type === 'drag') {
    rig.carry.vx = (command.dx || 0) * 4
    rig.carry.vy = (command.dy || 0) * 4
  } else if (command.type === 'expression') {
    rig.setExpression(command.name, { hold: 6 })
    lastInteraction = performance.now()
  } else if (command.type === 'cursor') updateCursor(command.x, command.y)
  else if (command.type === 'config') {
    adoptConfig(command.config || {})
    if ('voice' in (command.config || {})) voice.setEnabled(config.voice)
    // The engine follows the language, so refresh the diagnostic info the menu
    // and the self-check read.
    if ('voiceLanguage' in (command.config || {})) {
      bridge?.voiceInfo?.().then((info) => (voice.info = info)).catch(() => {})
    }
  }
  else if (command.type === 'wake') {
    if (rig.sleeping) doGesture('wake')
  } else if (command.type === 'chat') chat.openChat()
})

// ---- boot ---------------------------------------------------------------
async function boot() {
  resize()
  window.addEventListener('resize', resize)
  // Layout decides which side of her head the chat bubble uses. A browser tab
  // falls back to its own screen; the shell pushes the real display bounds.
  adoptLayout(null)
  Promise.resolve(bridge?.layout?.()).then(adoptLayout).catch(() => {})
  bridge?.onLayout?.((value) => adoptLayout(value))
  const saved = bridge ? await bridge.readConfig().catch(() => ({})) : readLocalConfig()
  adoptConfig(saved || {})
  rig = new PetRig({ scene, camera })
  try {
    await rig.load(MODEL_URL)
  } catch (error) {
    document.body.insertAdjacentHTML(
      'beforeend',
      '<div style="position:fixed;inset:auto 10px 10px;padding:10px;border-radius:10px;background:#fff;color:#a11;font:12px/1.5 monospace">模型加载失败：' +
        String(error?.message || error) +
        '</div>',
    )
    ui.setLoading(false)
    console.error(error)
    return
  }
  frameCharacter()
  ready = true
  window.pet.ready = true
  renderer.setAnimationLoop(loop)
  ui.setLoading(false)
  ui.showHint(8000)
  // The shell already opened the window at the saved size and stacking mode.
  // Only re-assert the states that change OS behaviour for the page itself.
  if (!bridge) frameCharacter()
  voice.onEnd = () => rig?.stopSpeech()
  // The bubble stays up for as long as the line actually takes to say.
  voice.onStart = ({ duration }) => {
    rig.speak(duration, { voice: true })
    if (lastLine && lastBubble) ui.showBubble(lastLine, Math.max(1200, duration * 1000 + 400))
  }
  voice.setEnabled(config.voice !== false)
  if (bridge) bridge.voiceInfo?.().then((info) => (voice.info = info)).catch(() => {})
  // Greet once, then let the idle loop take over.
  setTimeout(() => {
    if (!rig) return
    rig.setExpression('smile', { hold: 3 })
    say('你回来啦。', 2200)
    ui.heartsAt(2, headAnchor())
  }, 900)
  window.pet.readyAt = performance.now()
}

function readLocalConfig() {
  try {
    return JSON.parse(localStorage.getItem(STORE_KEY) || '{}')
  } catch {
    return {}
  }
}

// ---- test / preview API --------------------------------------------------
window.pet = {
  ready: false,
  config,
  get rig() {
    return rig
  },
  do: doGesture,
  react,
  // The hot-zone table is the source of truth for the ring, the tap and the
  // hold. These two readers let the self-check assert that every advertised
  // zone resolves to a real gesture.
  zones() {
    return ZONE_LIST.map(({ zone, label, tap, hold, color, repeat }) => ({
      zone,
      label,
      tap,
      hold,
      color,
      repeat: !!repeat,
    }))
  },
  gestures() {
    return Object.keys(GESTURES)
  },
  // Test/preview hooks: the shell pushes layout in the real app; the harness
  // sets it directly so the left/right bubble rule can be exercised.
  layout(value) {
    if (value === undefined) return layout ? { ...layout, side: sideFor(headAnchor(0.2) || { x: 0, y: 0 }) } : null
    adoptLayout(value)
    return layout
  },
  openChat: chat.openChat,
  closeChat: chat.closeChat,
  chatState: chat.state,
  expression(name, hold = 5) {
    rig.setExpression(name, { hold })
    return rig.expression
  },
  state() {
    return {
      ready,
      expression: rig?.expression,
      gesture: rig?.gesture ? { key: rig.gesture.key, seconds: rig.gesture.seconds, t: rig.gesture.t } : null,
      combo,
      turn: rig ? +rig.turn.angle.toFixed(3) : 0,
      pointer: ui.pointerState(),
      fx: ui.fxState(),
      chat: chat.state(),
      affordance: chat.isAffordanceVisible(),
      sleeping: !!rig?.sleeping,
      carrying: !!rig?.carry.active,
      carry: rig ? { struggle: +rig.carry.struggle.toFixed(2), roll: +rig.carry.roll.toFixed(3) } : null,
      shadow: {
        visible: !!shadow.visible,
        opacity: +(shadow.material.opacity ?? 0).toFixed(3),
      },
      face: rig ? { ...rig.faceValues } : null,
      blink: rig?.blink.value ?? 0,
      look: rig ? { ...rig.look } : null,
      bubble: document.getElementById('bubble').classList.contains('show'),
    }
  },
  project(boneName, offset = [0, 0, 0]) {
    const bone = rig?.bone(boneName)
    if (!bone) return null
    const point = bone.getWorldPosition(new THREE.Vector3())
    point.x += offset[0]
    point.y += offset[1]
    point.z += offset[2]
    return toScreen(point)
  },
  // Screen point for a zone, used by the tests and the preview harness. Head
  // zones are expressed in the head's own frame so they follow the baked
  // three-quarter turn instead of guessing world offsets.
  zonePoint(zone) {
    const head = rig?.bone('Head')
    if (!head) return null
    const headAt = (x, y, z) => {
      const quat = head.getWorldQuaternion(new THREE.Quaternion())
      return head
        .getWorldPosition(new THREE.Vector3())
        .add(new THREE.Vector3(x, y, z).applyQuaternion(quat))
    }
    const boneAt = (name, dx = 0, dy = 0, dz = 0) => {
      const bone = rig?.bone(name)
      if (!bone) return null
      const point = bone.getWorldPosition(new THREE.Vector3())
      point.x += dx
      point.y += dy
      point.z += dz
      return point
    }
    const points = {
      head: headAt(0, 0.13, 0.02),
      face: headAt(0, 0.004, 0.1),
      cheek: headAt(0.085, -0.012, 0.06),
      curl: boneAt('Curl'),
      fin: boneAt('Fin.L'),
      hand: boneAt('Hand.R'),
      skirt: boneAt('Hem.Front', 0.04, 0.02, 0),
      leg: boneAt('Shin.L'),
      tail: boneAt('Tail3'),
      tailTurn: boneAt('Hem.Front', 0.0, 0.06, 0),
      body: boneAt('Chest', 0, -0.1, 0.1),
    }
    const point = points[zone]
    return point ? toScreen(point) : null
  },
  hitAt(x, y) {
    return pick(x, y)?.zone ?? null
  },
  hitAtSet(x, y, meshes) {
    const ndc = toNdc(x, y)
    pointer.set(ndc.x, ndc.y)
    raycaster.setFromCamera(pointer, camera)
    const hits = raycaster.intersectObjects(meshes, false)
    return hits.length ? rig.classify(hits[0]) : null
  },
  // Find a screen point that really classifies as `zone`. The anchor is tried
  // first, then a small spiral around it: a full-screen scan costs seconds
  // because every probe re-skins the mesh for the ray test.
  zoneProbe(zone, radius = 90, step = 8) {
    const anchor = this.zonePoint(zone)
    if (!anchor) return null
    const check = (x, y) => (pick(x, y)?.zone === zone ? { x, y } : null)
    const direct = check(anchor.x, anchor.y)
    if (direct) return direct
    for (let r = step; r <= radius; r += step) {
      for (let a = 0; a < Math.PI * 2; a += Math.PI / 8) {
        const found = check(anchor.x + Math.cos(a) * r, anchor.y + Math.sin(a) * r)
        if (found) return found
      }
    }
    return null
  },
  pickAt(x, y) {
    const found = pick(x, y)
    if (!found) return null
    return { zone: found.zone, name: found.hit.object?.name || '', point: found.hit.point.toArray() }
  },
  faceDir() {
    const head = rig?.bone('Head')
    if (!head) return null
    const vector = new THREE.Vector3(0, 0, 1).applyQuaternion(head.getWorldQuaternion(new THREE.Quaternion()))
    return { x: vector.x, y: vector.y, z: vector.z }
  },
  bone(name) {
    const bone = rig?.bone(name)
    if (!bone) return null
    const point = bone.getWorldPosition(new THREE.Vector3())
    return { x: point.x, y: point.y, z: point.z }
  },
  idle(on = true) {
    config.autoIdle = on
  },
  menu(x, y) {
    openPetMenu(x ?? window.innerWidth * 0.6, y ?? window.innerHeight * 0.4)
  },
  say(line, seconds = 2600) {
    say(line, seconds)
    return true
  },
  voiceState() {
    return {
      provider: voice.playing ? voice.provider : voice.info?.provider ?? null,
      voice: voice.info?.voice ?? null,
      enabled: voice.enabled,
      available: voice.available,
      playing: voice.playing,
      open: voice.open,
      round: voice.round,
    }
  },
  // Hold her turned for a while, used by the self-check to reach the tail.
  turnTo(angle, seconds = 3) {
    rig.turn.target = angle
    rig.turn.holdUntil = rig.time + seconds
    return true
  },
  stopVoice() {
    voice.stop()
    return true
  },
  modelInfo() {
    return rig
      ? {
          size: rig.size.toArray(),
          center: rig.center.toArray(),
          bones: rig.bones.size,
          clips: [...rig.clips.keys()],
          targets: Object.keys(rig.face.morphTargetDictionary),
        }
      : null
  },
}

boot()
