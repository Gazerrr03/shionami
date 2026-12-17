// 潮间 · 手机端对话界面
//
// The interface only knows about messages, ideas and appearance. The character
// lives behind it in ./stage.js and is optional: if the rig cannot load, the
// room and the conversation still work.
import { createStage } from './stage.js'

const $ = (selector) => document.querySelector(selector)
const esc = (value) =>
  String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const wait = (ms) => new Promise((done) => setTimeout(done, ms))

/* ------------------------------------------------------------------ copy */

// Her name. The product renames her in one place; the header, the sheet and
// the placeholder all read from here.
const NAME = 'deepseek'

// The first screen: five short lines, the same beat as the reference comp
// (greeting → "nothing special" → "okay, a little special" → "we'll get along"
// → "what do you want to talk about").
const SEED = [
  '嗨，你回来啦。🌊',
  '第一句话，没什么特别的。',
  '好吧，其实有点特别。',
  '我总觉得我们会聊得来。',
  '想聊点什么？或者先坐着。',
]

// Icebreakers carry their provenance: a companion that only suggests things it
// actually knows about the two of you.
const IDEAS = [
  { k: '话题 1', t: '海边的晚霞现在是什么颜色？', from: '来自 🏡 位置', detail: '你在巽ヶ浜' },
  { k: '话题 2', t: '今天有点累，先不聊这些了。', from: '来自 🌙 时间', detail: '快十点半了' },
  { k: '话题 3', t: '上次你说在等一个结果，后来怎么样了？', from: '来自 💬 上次聊到', detail: '面试的回复' },
  { k: '话题 4', t: '放一首安静的，什么都不用说。', from: '来自 🎧 歌单', detail: '你常听的慢歌' },
  { k: '话题 5', t: '讲讲你为什么会住在这间屋子里。', from: '来自 📖 角色', detail: '她的故事' },
]

const WHISPERS = ['想聊什么都行，这里没有任务。', '安静待着也可以。', '她记得上次说到的那片海。']

// Demo replies. A host app replaces `window.mobile.reply`.
const REPLIES = [
  { when: /累|困|不想|不想说|安静|睡/i, say: '那就不聊。我在这儿，你缓一缓。' },
  { when: /海|浪|潮|窗|晚霞|天空/i, say: '潮水刚退，窗台上全是光。你不在这儿，可惜了一点点。' },
  { when: /你好|在吗|嗨|hi|hello/i, say: '在的。今天回来得比平时早一点。' },
  { when: /为什么|为什么住|屋子|你住/i, say: '因为这扇窗早上会亮一整个屋子。别的房子都没有。' },
  { when: /[?？]$/, say: '嗯……我想想。你先说你的那份。' },
]

/* ---------------------------------------------------------------- state */

const state = {
  messages: SEED.map((text) => ({ role: 'her', text })),
  busy: false,
  chosen: null,
  ideasOpen: true,
  sheet: null,
}

const ui = {
  get: () => {
    try {
      return JSON.parse(localStorage.getItem('shionami.mobile.ui') || '{}')
    } catch {
      return {}
    }
  },
  set: (patch) => {
    const next = { ...ui.get(), ...patch }
    try {
      localStorage.setItem('shionami.mobile.ui', JSON.stringify(next))
    } catch {}
    applyAppearance(next)
  },
}

/* --------------------------------------------------------- appearance */

const APPEARANCE = {
  frame: 'left',      // left | center — where she stands
  opacity: 100,       // 55…100, bubble fill
  size: 16,           // 14…18, message type size
  blur: 18,           // 0…30, glass blur
  room: 'painted',    // painted | plain
  chrome: 1,          // simulated status bar + home indicator
}

function applyAppearance(config = ui.get()) {
  const root = document.documentElement
  const merged = { ...APPEARANCE, ...config }
  root.dataset.frame = merged.frame
  root.dataset.room = merged.room
  root.style.setProperty('--bubble-opacity', merged.opacity / 100)
  root.style.setProperty('--fs', merged.size + 'px')
  root.style.setProperty('--blur', merged.blur + 'px')
  document.body.dataset.chrome = merged.chrome ? '1' : '0'
  document.querySelectorAll('.seg button[data-k]').forEach((button) => {
    const key = button.dataset.k
    button.classList.toggle('on', String(merged[key]) === button.dataset.v)
  })
  document.querySelectorAll('input[type="range"][data-k]').forEach((input) => {
    if (document.activeElement !== input) input.value = merged[input.dataset.k]
    const out = input.parentElement.querySelector('output')
    if (out) out.textContent = merged[input.dataset.k]
  })
  document.querySelectorAll('.switch[data-k]').forEach((button) => {
    const on = !!merged[button.dataset.k]
    button.classList.toggle('on', on)
    button.setAttribute('aria-checked', String(on))
  })
  syncFrame()
}

// "Her position" moves the character, not just the margins, and the thread
// follows her new chin.
function syncFrame() {
  stage?.place?.(document.documentElement.dataset.frame === 'center' ? 0.5 : 0.33)
  requestAnimationFrame(placeThread)
}

/* ------------------------------------------------------------- status */

function clock() {
  const now = new Date()
  const time = String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0')
  $('#clock').textContent = time
  return time
}

async function battery() {
  if (!navigator.getBattery) return
  try {
    const info = await navigator.getBattery()
    const paint = () => {
      const pct = Math.round(info.level * 100)
      $('#batt').style.width = pct + '%'
      $('#pct').textContent = String(pct)
    }
    paint()
    info.addEventListener('levelchange', paint)
  } catch {}
}

/* ------------------------------------------------------------ whispers */

let whisperTimer = 0
let whisperIndex = 0
function whispers() {
  const spans = document.querySelectorAll('#whisper span')
  const show = (index) => {
    const current = spans[index % spans.length]
    const previous = spans[(index + 1) % spans.length]
    current.textContent = WHISPERS[index % WHISPERS.length]
    current.classList.add('on')
    previous.classList.remove('on')
  }
  show(0)
  clearInterval(whisperTimer)
  whisperTimer = setInterval(() => show(++whisperIndex), 6400)
}

/* -------------------------------------------------------------- thread */

const thread = $('#thread')
const lines = $('#lines')

function nearBottom() {
  return thread.scrollHeight - thread.scrollTop - thread.clientHeight < 120
}
function toBottom(smooth = false) {
  thread.scrollTo({ top: thread.scrollHeight, behavior: smooth ? 'smooth' : 'auto' })
}

function bubbleElement(message, { animate = true } = {}) {
  const node = document.createElement('div')
  node.className = 'bubble' + (message.role === 'me' ? ' me' : '') + (animate ? '' : ' old')
  if (message.typing) {
    node.innerHTML = '<span class="typing"><i></i><i></i><i></i></span>'
  } else {
    node.textContent = message.text
  }
  lines.appendChild(node)
  return node
}

function push(message, options) {
  state.messages.push(message)
  return bubbleElement(message, options)
}

function seedThread() {
  lines.innerHTML = ''
  state.messages.forEach((message, index) => {
    const node = bubbleElement(message, { animate: false })
    // The first paint should feel like she is speaking the lines, not like a
    // list that appeared at once.
    node.style.animation = 'rise .46s cubic-bezier(.22,1.2,.36,1) both'
    node.style.animationDelay = 90 * index + 'ms'
  })
}

/* --------------------------------------------------------------- ideas */

const cards = $('#cards')
const pips = $('#pips')

function renderIdeas() {
  cards.innerHTML = IDEAS.map(
    (idea, index) => `
    <button class="card" data-i="${index}" style="animation:rise .5s cubic-bezier(.22,1.2,.36,1) both;animation-delay:${index * 70}ms">
      <span class="k">${esc(idea.k)}</span>
      <span class="t">${esc(idea.t)}</span>
      <span class="from"><b>${esc(idea.from)}</b>${esc(idea.detail)}</span>
    </button>`,
  ).join('')
  pips.innerHTML = IDEAS.map(() => '<i></i>').join('')
  // Open on the first card. Flip to 1 to reproduce the reference comp, which
  // is captured mid-swipe with the second idea centred.
  requestAnimationFrame(() => {
    markIdea(0)
    scrollToIdea(0)
  })
}

function paddingLeft() {
  return parseFloat(getComputedStyle(cards).paddingLeft) || 0
}

// Where a card sits inside the strip, measured from the strip's left edge. The
// card that is "now" is the one whose left edge equals the thread gutter, and
// that is also the scroll position the carousel snaps to.
function cardOffset(card) {
  return card.getBoundingClientRect().left - cards.getBoundingClientRect().left - paddingLeft()
}

function scrollToIdea(index, behavior = 'smooth') {
  const card = cards.children[index]
  if (!card) return
  cards.scrollTo({ left: cards.scrollLeft + cardOffset(card), behavior })
}

function markIdea(index) {
  const items = [...cards.children]
  if (!items.length) return
  const clamped = Math.max(0, Math.min(items.length - 1, index))
  items.forEach((card, i) => {
    card.classList.toggle('now', i === clamped)
    card.classList.toggle('past', i < clamped)
  })
  pips.querySelectorAll('i').forEach((pip, i) => pip.classList.toggle('on', i === clamped))
}

// Scroll position is the single source of truth for which card is "now".
let ideaFrame = 0
cards.addEventListener('scroll', () => {
  if (ideaFrame) return
  ideaFrame = requestAnimationFrame(() => {
    ideaFrame = 0
    const items = [...cards.children]
    if (!items.length) return
    let best = 0
    let distance = Infinity
    items.forEach((card, i) => {
      const offset = Math.abs(cardOffset(card))
      if (offset < distance) {
        distance = offset
        best = i
      }
    })
    markIdea(best)
  })
})

cards.addEventListener('click', (event) => {
  const card = event.target.closest('.card')
  if (!card) return
  const idea = IDEAS[Number(card.dataset.i)]
  if (!idea) return
  state.chosen = Number(card.dataset.i)
  markIdea(state.chosen)
  stage?.gaze('chat', 3)
  send(idea.t)
})

function setIdeas(open) {
  state.ideasOpen = open
  const section = $('#ideas')
  section.style.display = open ? '' : 'none'
}

/* ------------------------------------------------------------ composer */

const field = $('.field')
const input = $('#say')

function grow() {
  input.style.height = 'auto'
  input.style.height = Math.min(input.scrollHeight, 118) + 'px'
  field.classList.toggle('filled', !!input.value.trim())
  $('#act').setAttribute('aria-label', input.value.trim() ? '发送' : '语音通话')
}

input.addEventListener('input', () => {
  grow()
  stage?.gaze('type', 2.2)
})
input.addEventListener('focus', () => stage?.gaze('type', 2.2))
input.addEventListener('keydown', (event) => {
  if (event.key !== 'Enter' || event.isComposing || event.keyCode === 229) return
  if (event.shiftKey) return
  event.preventDefault()
  send()
})

// The field holds the phone icon until there is something to send, then turns
// into the send arrow. Both live on the same button.
$('#act').addEventListener('click', () => {
  if (input.value.trim()) send()
  else toast('语音通话还没有接上')
})

function send(text = input.value) {
  const value = String(text || '').trim()
  if (!value) return
  // Sending while she is mid-sentence should not be swallowed: finish her line
  // at once, then take the new message.
  if (state.busy) {
    skipTyping = true
    queued.push(value)
    input.value = ''
    grow()
    return
  }
  if (state.ideasOpen) setIdeas(false)
  input.value = ''
  grow()
  const wasNearBottom = nearBottom() || state.messages.length <= SEED.length
  push({ role: 'me', text: value })
  stage?.gaze('chat', 3.5)
  if (wasNearBottom) toBottom(true)
  respond(value)
}

let skipTyping = false
const queued = []
let conversation = 0

async function respond(question) {
  const current = conversation
  state.busy = true
  skipTyping = false
  const message = { role: 'her', text: '', typing: true }
  const typing = push(message)
  if (nearBottom()) toBottom(true)
  stage?.gaze('chat', 4)
  await wait(460)
  if (current !== conversation) return

  const text = await compose(question)
  if (current !== conversation) return
  typing.innerHTML = ''
  stage?.speak(Math.min(2.8, Math.max(0.9, text.length / 11)))

  // Type it out: her mouth is already moving, and text that lands all at once
  // makes the moment feel like a form submission.
  for (let i = 1; i <= text.length; i++) {
    if (skipTyping) break
    typing.textContent = text.slice(0, i)
    if (i % 3 === 0 && nearBottom()) toBottom()
    await wait(16)
    if (current !== conversation) return
  }
  message.text = text
  message.typing = false
  typing.textContent = text
  if (nearBottom()) toBottom(true)
  state.busy = false
  if (queued.length) send(queued.shift())
}

// The seam a host app replaces with the real model:
//   window.mobile.reply = async (text, history) => '...'
async function compose(text) {
  const custom = window.mobile?.reply
  if (typeof custom === 'function') {
    try {
      return String(await custom(text, state.messages.slice(0, -1)))
    } catch (error) {
      return '我这边没接上，等我一下。'
    }
  }
  const hit = REPLIES.find((reply) => reply.when.test(text))
  if (hit) return hit.say
  const clipped = text.length > 16 ? text.slice(0, 16) + '…' : text
  return ['嗯，我听着。', '你说的「' + clipped + '」，我记下了。', '我想起窗台上那块玻璃了，一会儿说给你听。'][
    (text.length + state.messages.length) % 3
  ]
}

/* --------------------------------------------------------------- stage */

let stage = null
const stageReady = createStage({
  canvas: $('#figure'),
  onReady: () => {
    $('#stage').dataset.ready = '1'
    placeThread()
  },
  onError: () => {
    $('#stage').dataset.ready = '0'
  },
})
  .then((created) => {
    stage = created
    if (created.ready) $('#stage').dataset.ready = '1'
    syncFrame()
    placeThread()
    // The layout above was measured with the dynamic-island-safe fallback
    // gutter. Once her real chin is known the thread grows, and on a short
    // phone that growth would leave the view scrolled into the middle of the
    // first screen. If nobody has said anything yet, start at the top.
    if (state.messages.length === SEED.length) thread.scrollTo({ top: 0 })
    return created
  })
  .catch((error) => {
    console.warn('[app] stage failed:', error)
    return null
  })

// Start the conversation just under her chin, never across her face. If the
// stage is late or unavailable the CSS fallback (--thread-start) holds.
function placeThread() {
  const chin = stage?.chin?.()
  const top = thread.getBoundingClientRect().top
  if (!chin || !top) return
  const padding = Math.max(8, Math.round(chin.y + 12 - top))
  const limit = Math.round(thread.clientHeight * 0.42)
  document.documentElement.style.setProperty('--thread-start', Math.min(padding, limit) + 'px')
}
new ResizeObserver(() => requestAnimationFrame(placeThread)).observe($('#device'))

/* ------------------------------------------------------- sheets & menu */

const scrim = $('#scrim')
const sheet = $('#sheet')
const panel = $('#panel')
const menu = $('#menu')

function openLayer(node) {
  closeLayers()
  scrim.hidden = false
  node.hidden = false
  requestAnimationFrame(() => {
    scrim.classList.add('on')
    node.classList.add('on')
  })
  state.sheet = node.id
}

function closeLayers() {
  for (const node of [sheet, panel]) {
    node.classList.remove('on')
    setTimeout(() => {
      if (!node.classList.contains('on')) node.hidden = true
    }, 340)
  }
  menu.hidden = true
  scrim.classList.remove('on')
  setTimeout(() => {
    if (!sheet.classList.contains('on') && !panel.classList.contains('on')) scrim.hidden = true
  }, 260)
  state.sheet = null
}

$('#who').addEventListener('click', () => {
  openSheet()
  openLayer(sheet)
})
$('#sheet-x').addEventListener('click', closeLayers)
$('#gear').addEventListener('click', () => openLayer(panel))
$('#panel-x').addEventListener('click', closeLayers)
scrim.addEventListener('click', closeLayers)
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') closeLayers()
})

$('#plus').addEventListener('click', () => {
  const wasOpen = !menu.hidden
  closeLayers()
  if (!wasOpen) menu.hidden = false
})

menu.addEventListener('click', (event) => {
  const button = event.target.closest('[data-act]')
  if (!button) return
  menu.hidden = true
  const act = button.dataset.act
  if (act === 'photo') toast('照片入口还没有接上')
  if (act === 'quiet') {
    setIdeas(false)
    stage?.gaze('user', 4)
    toast('那就安静一会儿')
  }
  if (act === 'again') again()
  if (act === 'clear') reset()
})

/* --------------------------------------------------------------- sheet */

function openSheet() {
  $('#sheet-body').innerHTML = `
    <div class="me-card">
      <span class="face" aria-hidden="true"></span>
      <div>
        <h3>${esc(NAME)}</h3>
        <p>潮间 · 和你住在一起</p>
      </div>
    </div>
    <div class="rows">
      <button class="row-item"><span>她记得的事</span><span>3 件</span></button>
      <button class="row-item"><span>声音</span><span>本机合成</span></button>
      <button class="row-item"><span>关于这个界面</span><span>模板 v1</span></button>
    </div>
    <p style="margin:18px 2px 0;font-size:12.5px;line-height:1.6;color:var(--ink-3)">
      她住在海边的一间屋子里。这里的消息、话题和建议都来自模板的示例数据，
      换成本机模型只需要接上 <code>window.mobile.reply</code>。
    </p>`
}

/* -------------------------------------------------------------- panel */

const CONTROLS = [
  {
    k: 'frame',
    label: '人物位置',
    type: 'seg',
    options: [['left', '靠左'], ['center', '居中']],
    hint: '靠左时右侧留给消息',
  },
  { k: 'opacity', label: '气泡不透明度', type: 'range', min: 55, max: 100, step: 1, unit: '%' },
  { k: 'size', label: '字号', type: 'range', min: 14, max: 18, step: 1, unit: 'px' },
  { k: 'blur', label: '玻璃模糊', type: 'range', min: 0, max: 30, step: 1, unit: 'px' },
  {
    k: 'room',
    label: '房间背景',
    type: 'seg',
    options: [['painted', '有窗'], ['plain', '留白']],
    hint: '只影响界面预览',
  },
  { k: 'chrome', label: '模拟系统栏', type: 'toggle', hint: '接进真机外壳后关掉' },
]

function buildPanel() {
  $('#panel-body').innerHTML = CONTROLS.map((control) => {
    const label = `<span class="label"><span>${control.label}</span><small>${control.hint || ''}</small></span>`
    if (control.type === 'seg') {
      return `<div class="field-row">${label}<div class="seg">${control.options
        .map(([value, text]) => `<button data-k="${control.k}" data-v="${value}">${text}</button>`)
        .join('')}</div></div>`
    }
    if (control.type === 'range') {
      return `<div class="field-row">${label}<input type="range" data-k="${control.k}" min="${control.min}" max="${control.max}" step="${control.step}"><output>${APPEARANCE[control.k]}${control.unit}</output></div>`
    }
    return `<div class="field-row" style="display:flex;align-items:center;justify-content:space-between;gap:12px">
      ${label}<button class="switch" data-k="${control.k}" role="switch" aria-checked="false"><i></i></button></div>`
  }).join('')
}

$('#panel-body').addEventListener('click', (event) => {
  const seg = event.target.closest('.seg button')
  if (seg) {
    ui.set({ [seg.dataset.k]: seg.dataset.v })
    return
  }
  const toggle = event.target.closest('.switch')
  if (toggle) {
    const config = { ...APPEARANCE, ...ui.get() }
    ui.set({ [toggle.dataset.k]: config[toggle.dataset.k] ? 0 : 1 })
  }
})

$('#panel-body').addEventListener('input', (event) => {
  const input = event.target.closest('input[type="range"]')
  if (!input) return
  const value = Number(input.value)
  const unit = input.parentElement.querySelector('output')
  if (unit) unit.textContent = value + (input.dataset.k === 'opacity' ? '%' : 'px')
  ui.set({ [input.dataset.k]: value })
  if (input.dataset.k === 'blur') applyAppearance()
})

/* -------------------------------------------------------------- toast */

let toastTimer = 0
function toast(text) {
  const node = $('#toast')
  node.textContent = text
  node.classList.add('on')
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => node.classList.remove('on'), 2000)
}

/* --------------------------------------------------------- reset/regen */

function again() {
  if (state.busy) return
  let index = -1
  state.messages.forEach((message, i) => {
    if (message.role === 'her' && i >= SEED.length) index = i
  })
  if (index < 0) {
    toast('还没有可以重说的')
    return
  }
  const question = [...state.messages.slice(0, index)].reverse().find((message) => message.role === 'me')
  state.messages.splice(index)
  lines.removeChild(lines.lastElementChild)
  respond(question?.text || '')
}

function reset() {
  conversation++
  queued.length = 0
  skipTyping = false
  stage?.stopSpeech()
  state.messages = SEED.map((text) => ({ role: 'her', text }))
  state.busy = false
  state.chosen = null
  seedThread()
  setIdeas(true)
  renderIdeas()
  input.value = ''
  grow()
  thread.scrollTo({ top: 0 })
  stage?.gaze('user', 3)
}

/* --------------------------------------------------------------- boot */

seedThread()
renderIdeas()
buildPanel()
applyAppearance()
clock()
setInterval(clock, 15000)
battery()
whispers()
grow()
toBottom()

// On a real phone the on-screen keyboard shrinks the visual viewport without
// changing the layout viewport. Track it so the composer stays above the
// keyboard instead of underneath it.
if (window.visualViewport) {
  const syncViewport = () => {
    document.documentElement.style.setProperty('--app-height', window.visualViewport.height + 'px')
  }
  window.visualViewport.addEventListener('resize', syncViewport)
  syncViewport()
}

input.addEventListener('focus', () => {
  if (nearBottom()) setTimeout(() => toBottom(true), 260)
})

/* ------------------------------------------------- automation surface */

window.mobile = {
  name: NAME,
  ready: stageReady,
  get stage() {
    return stage
  },
  get reply() {
    return this._reply
  },
  set reply(fn) {
    this._reply = fn
  },
  state() {
    return {
      messages: state.messages.map((message) => ({ role: message.role, text: message.text })),
      busy: state.busy,
      ideas: { open: state.ideasOpen, count: IDEAS.length, chosen: state.chosen },
      sheet: state.sheet,
      stage: stage?.state?.() ?? null,
      threadStart: getComputedStyle(document.documentElement).getPropertyValue('--thread-start').trim(),
    }
  },
  send,
  idea(index) {
    const idea = IDEAS[index]
    if (idea) send(idea.t)
  },
  open: {
    who() {
      openSheet()
      openLayer(sheet)
    },
    panel() {
      openLayer(panel)
    },
    menu() {
      menu.hidden = false
    },
  },
  close: closeLayers,
  reset,
  appearance: (patch) => ui.set(patch),
  toast,
}
