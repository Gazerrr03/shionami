// In-window chat: the little "say something" bubble and the conversation panel.
//
// The pet has no brain of its own. This panel posts to the local pet server's
// `/api/chat`, which proxies the room's `/api/talk`, so the reply comes from the
// same companion (persona, tools and journal) that lives in the house. The
// renderer only owns presentation: streaming text, errors, and the callback the
// pet uses to speak the finished line.
const panel = document.getElementById('chat')
const log = document.getElementById('chat-log')
const form = document.getElementById('chat-form')
const input = document.getElementById('chat-input')
const sendButton = document.getElementById('chat-send')
const closeButton = document.getElementById('chat-close')
const affordance = document.getElementById('chat-affordance')

const LIMIT = 400
const MAX_MESSAGES = 40
const ERRORS = {
  room: '小屋好像没开。先在终端启动潮间，再回来跟我说。',
  busy: '她还在想上一句，等一会儿再说。',
  provider: '小屋的模型还没准备好，去小屋的设置里看一眼。',
  credentials: '小屋的模型还没配置好。',
  unconfigured: '小屋的模型还没配置好。',
  text: '这句有点长，短一点再说？',
}

let isOpen = false
let thinking = false
let visible = false
let side = 'right'
let point = null
let abort = null
let mateNode = null
let replyText = ''
let replyMood = 'soft'
let lastError = null
let told = false
let onReply = null
let onOpen = null
let onClose = null
let language = () => undefined
let composing = false

function scroll() {
  log.scrollTop = log.scrollHeight
}

function trim() {
  while (log.children.length > MAX_MESSAGES) log.firstElementChild?.remove()
}

function append(kind, text) {
  const row = document.createElement('div')
  row.className = 'msg ' + kind
  row.textContent = text
  log.appendChild(row)
  trim()
  scroll()
  return row
}

function appendSystem(text) {
  return append('system', text)
}

function showTyping() {
  hideTyping()
  const row = document.createElement('div')
  row.className = 'msg mate typing'
  row.setAttribute('aria-label', '在想')
  for (let i = 0; i < 3; i++) row.appendChild(document.createElement('span'))
  log.appendChild(row)
  scroll()
  return row
}

function hideTyping() {
  log.querySelector('.typing')?.remove()
}

function setEnabled(value) {
  input.disabled = !value
  sendButton.disabled = !value
  sendButton.textContent = value ? '发送' : '…'
}

function fail(code) {
  lastError = code || 'room'
  hideTyping()
  appendSystem(ERRORS[lastError] || ERRORS.room)
  scroll()
}

function place() {
  if (!visible || !point) return
  const rect = affordance.getBoundingClientRect()
  const half = (rect.width || 76) / 2
  const offset = 52
  const wanted = point.x + (side === 'right' ? offset : -offset)
  const x = Math.max(8 + half, Math.min(window.innerWidth - 8 - half, wanted))
  affordance.style.left = x + 'px'
  affordance.style.top = Math.max(14, point.y) + 'px'
}

export function init(options = {}) {
  onReply = options.onReply || null
  onOpen = options.onOpen || null
  onClose = options.onClose || null
  language = typeof options.language === 'function' ? options.language : () => undefined

  form.addEventListener('submit', (event) => {
    event.preventDefault()
    if (composing) return
    void send()
  })
  closeButton.addEventListener('click', () => closeChat())
  affordance.addEventListener('click', () => openChat())
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      event.preventDefault()
      closeChat()
      return
    }
    if (event.key !== 'Enter' || event.shiftKey) return
    // A Chinese IME uses Enter to pick a candidate; that must not send.
    if (event.isComposing || event.keyCode === 229) return
    event.preventDefault()
    void send()
  })
  input.addEventListener('compositionstart', () => (composing = true))
  input.addEventListener('compositionend', () => (composing = false))
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && isOpen) {
      event.preventDefault()
      closeChat()
    }
  })
}

export function openChat() {
  if (isOpen) return
  isOpen = true
  lastError = null
  visible = false
  affordance.hidden = true
  panel.hidden = false
  panel.classList.add('open')
  if (!told) {
    told = true
    appendSystem('这里说的话会记进小屋的记忆。')
  }
  onOpen?.()
  requestAnimationFrame(() => input.focus())
}

export function closeChat() {
  if (!isOpen) return
  isOpen = false
  abort?.abort()
  abort = null
  thinking = false
  hideTyping()
  setEnabled(true)
  panel.hidden = true
  panel.classList.remove('open')
  input.value = ''
  onClose?.()
}

export function toggleChat() {
  if (isOpen) closeChat()
  else openChat()
}

async function send() {
  if (!isOpen || thinking) return
  const text = input.value.trim().slice(0, LIMIT)
  if (!text) return
  input.value = ''
  append('user', text)
  thinking = true
  setEnabled(false)
  const typing = showTyping()
  replyText = ''
  replyMood = 'soft'
  mateNode = null
  lastError = null
  const request = new AbortController()
  abort = request
  let failure = null

  const handle = (event) => {
    if (request.signal.aborted) return
    if (event?.error) {
      failure = event.error
      return
    }
    if (!event?.line) return
    const chunk = typeof event.line.text === 'string' ? event.line.text : ''
    if (!chunk) return
    if (!mateNode) {
      typing.remove()
      mateNode = append('mate', '')
    }
    replyText += chunk
    mateNode.textContent = replyText
    if (event.line.mood) replyMood = event.line.mood
    scroll()
  }

  try {
    const response = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, language: language() }),
      signal: request.signal,
    })
    if (!response.ok) {
      const info = await response.json().catch(() => ({}))
      throw Object.assign(new Error('chat'), { chatCode: info.error || 'room' })
    }
    const reader = response.body.getReader()
    const decoder = new TextDecoder()
    let buffer = ''
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      let line
      while ((line = buffer.indexOf('\n')) >= 0) {
        const record = buffer.slice(0, line).trim()
        buffer = buffer.slice(line + 1)
        if (record) handle(JSON.parse(record))
      }
    }
    buffer += decoder.decode()
    if (buffer.trim()) handle(JSON.parse(buffer))
  } catch (error) {
    if (error?.name === 'AbortError') return
    failure = error?.chatCode || 'room'
  } finally {
    if (request !== abort) return
    abort = null
    thinking = false
    hideTyping()
    setEnabled(true)
    if (failure) {
      fail(failure)
    } else if (replyText) {
      if (mateNode) mateNode.textContent = replyText
      onReply?.(replyText, replyMood)
    } else {
      appendSystem('她没出声，可能在想别的事。')
    }
    input.focus()
  }
}

export function setLayout(value) {
  if (value) place()
}

export function showAffordance(head, nextSide) {
  if (!head) return
  point = { x: head.x, y: head.y }
  side = nextSide === 'left' ? 'left' : 'right'
  visible = true
  affordance.dataset.side = side
  affordance.hidden = false
  place()
  requestAnimationFrame(() => {
    affordance.classList.add('on')
    place()
  })
}

export function hideAffordance() {
  visible = false
  point = null
  affordance.classList.remove('on')
  affordance.hidden = true
}

export function overAffordance(x, y) {
  if (!visible || affordance.hidden) return false
  const rect = affordance.getBoundingClientRect()
  return x >= rect.left - 4 && x <= rect.right + 4 && y >= rect.top - 4 && y <= rect.bottom + 4
}

export function isAffordanceVisible() {
  return visible && !affordance.hidden
}

export function isChatOpen() {
  return isOpen
}

export function state() {
  return {
    open: isOpen,
    thinking,
    visible: isAffordanceVisible(),
    side,
    messages: log.childElementCount,
    reply: replyText,
    error: lastError,
  }
}
