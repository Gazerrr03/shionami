// DOM overlay: speech bubble, floating hearts, context menu, first-run hint,
// and the pointer feedback that tells you a hot zone is under the cursor.
import { ZONES } from './zones.js'

const bubble = document.getElementById('bubble')
const bubbleText = bubble.querySelector('span')
const hearts = document.getElementById('hearts')
const hint = document.getElementById('hint')
const menu = document.getElementById('menu')
const loading = document.getElementById('loading')
const pointer = document.getElementById('pointer')
const pointerLabel = pointer.querySelector('i')
const pointerTag = pointer.querySelector('b')
const fx = document.getElementById('fx')

let bubbleTimer = 0
let menuOpen = false
let hoverZone = null
let hoverPoint = null
let hoverSince = 0
let labelled = false
let dwellTimer = 0

// The name of the part appears only after the cursor has rested on it; the ring
// itself is instant. This is measured from entering the zone, not from the last
// pointer event, so nudging the mouse no longer keeps the label hidden forever.
const DWELL_MS = 320
const FALLBACK_RGB = '77, 107, 254'
const zoneRgb = (zone) => ZONES[zone]?.color || FALLBACK_RGB

export function setLoading(active) {
  loading.classList.toggle('gone', !active)
}

export function showBubble(text, seconds = 2200) {
  if (!text) return
  bubbleText.textContent = text
  bubble.classList.add('show')
  clearTimeout(bubbleTimer)
  bubbleTimer = setTimeout(() => bubble.classList.remove('show'), seconds)
}

export function hideBubble() {
  clearTimeout(bubbleTimer)
  bubble.classList.remove('show')
}

export function heartsAt(count = 3, anchor = null, zone = null) {
  if (!count) return
  const base = anchor || { x: window.innerWidth / 2, y: window.innerHeight * 0.24 }
  for (let i = 0; i < count; i++) {
    const heart = document.createElement('span')
    heart.className = 'heart' + (i % 3 === 2 ? ' blue' : '')
    heart.textContent = i % 3 === 2 ? '✦' : '♥'
    if (zone) heart.style.setProperty('--heart-color', `rgb(${zoneRgb(zone)})`)
    heart.style.left = base.x + (Math.random() - 0.5) * 54 + 'px'
    heart.style.top = base.y + (Math.random() - 0.5) * 26 + 'px'
    heart.style.setProperty('--dx', (Math.random() - 0.5) * 46 + 'px')
    heart.style.setProperty('--rot', (Math.random() - 0.5) * 40 + 'deg')
    heart.style.animationDelay = i * 70 + 'ms'
    hearts.appendChild(heart)
    setTimeout(() => heart.remove(), 2200 + i * 70)
  }
}

export function showHint(seconds = 7000) {
  hint.classList.add('show')
  setTimeout(() => hint.classList.remove('show'), seconds)
}

export function closeMenu() {
  menu.hidden = true
  menuOpen = false
  menu.replaceChildren()
  document.removeEventListener('pointerdown', onOutside, true)
}

function onOutside(event) {
  if (!menu.hidden && !menu.contains(event.target)) closeMenu()
}

export function isMenuOpen() {
  return menuOpen
}

// sections: [{ title, items: [{ label, value, checked, action }] }]
export function openMenu(sections, x, y) {
  closeMenu()
  for (const section of sections) {
    if (section.title) {
      const title = document.createElement('div')
      title.className = 'title'
      title.textContent = section.title
      menu.appendChild(title)
    }
    for (const item of section.items) {
      const button = document.createElement('button')
      button.type = 'button'
      button.setAttribute('role', 'menuitem')
      if (item.checked !== undefined) button.setAttribute('aria-checked', String(!!item.checked))
      const label = document.createElement('span')
      label.textContent = item.label
      button.appendChild(label)
      if (item.value) {
        const value = document.createElement('span')
        value.className = 'value'
        value.textContent = item.value
        button.appendChild(value)
      }
      if (item.disabled) {
        button.disabled = true
        button.style.opacity = '0.4'
      }
      button.addEventListener('click', (event) => {
        event.stopPropagation()
        closeMenu()
        item.action?.()
      })
      menu.appendChild(button)
    }
    if (section !== sections[sections.length - 1]) {
      const separator = document.createElement('div')
      separator.className = 'sep'
      menu.appendChild(separator)
    }
  }
  menu.hidden = false
  menuOpen = true
  const rect = menu.getBoundingClientRect()
  const left = Math.min(x, window.innerWidth - rect.width - 6)
  const top = Math.min(y, window.innerHeight - rect.height - 6)
  menu.style.left = Math.max(6, left) + 'px'
  menu.style.top = Math.max(6, top) + 'px'
  setTimeout(() => document.addEventListener('pointerdown', onOutside, true), 0)
}

window.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && menuOpen) closeMenu()
})

// ---- pointer feedback -----------------------------------------------------
// Four beats, all on the same ring:
//   hover  ring pops in, tints for the zone, names it after a short dwell;
//   press  ring shrinks on pointerdown so the touch is acknowledged at once;
//   hold   the rim fills clockwise into a charge meter and pulses when armed;
//   release a contact ripple and zone-coloured hearts at the exact point.
// Holding is now the only thing that needs explaining, so the label carries a
// small `按住` tag next to the zone name.

function place(point) {
  pointer.style.transform = `translate(${point.x}px, ${point.y}px) translate(-50%, -50%)`
}

function setTag(text) {
  pointerTag.textContent = text
  pointer.classList.toggle('tagged', !!text)
}

function showLabel(point) {
  labelled = true
  pointerLabel.textContent = point.label || ''
  setTag(point.label ? '按住' : '')
  pointer.classList.add('labeled')
}

function hideLabel() {
  pointerLabel.textContent = ''
  setTag('')
  pointer.classList.remove('labeled')
}

function armDwell() {
  clearTimeout(dwellTimer)
  const remaining = Math.max(0, DWELL_MS - (performance.now() - hoverSince))
  dwellTimer = setTimeout(() => {
    dwellTimer = 0
    if (hoverPoint && pointer.classList.contains('on')) showLabel(hoverPoint)
  }, remaining)
}

export function setHover(point) {
  if (!point) {
    clearHover()
    return
  }
  const now = performance.now()
  hoverPoint = point
  if (point.zone !== hoverZone) {
    hoverZone = point.zone
    hoverSince = now
    labelled = false
    pointer.dataset.zone = point.zone
    pointer.style.setProperty('--zone-rgb', zoneRgb(point.zone))
    pointer.classList.remove('ready', 'press')
    hideLabel()
    // A one-shot pop marks the crossing into a zone; without it the ring just
    // exists, and moving across neighbouring parts feels flat.
    pointer.classList.remove('zone-in')
    void pointer.offsetWidth
    pointer.classList.add('zone-in')
    armDwell()
  }
  pointer.classList.add('on')
  place(point)
  if (!labelled && now - hoverSince >= DWELL_MS) showLabel(point)
}

export function clearHover() {
  pointer.classList.remove('on', 'charge', 'ready', 'press', 'labeled', 'zone-in')
  pointer.style.removeProperty('--charge')
  hideLabel()
  clearTimeout(dwellTimer)
  dwellTimer = 0
  hoverZone = null
  hoverPoint = null
  labelled = false
}

export function pressStart(point) {
  pointer.classList.add('on', 'press')
  pointer.classList.remove('ready', 'labeled', 'zone-in')
  pointer.dataset.zone = point.zone
  pointer.style.setProperty('--zone-rgb', zoneRgb(point.zone))
  pointer.style.removeProperty('--charge')
  // A label that is still waiting out its dwell must not pop up mid-press.
  clearTimeout(dwellTimer)
  dwellTimer = 0
  labelled = false
  hideLabel()
  place(point)
  touchAt(point, { zone: point.zone, soft: true })
}

export function pressEnd() {
  pointer.classList.remove('press', 'ready', 'charge')
  pointer.style.removeProperty('--charge')
}

export function setPress(point) {
  if (!point) {
    pressEnd()
    return
  }
  pointer.classList.add('on', 'charge')
  pointer.classList.remove('press')
  pointer.style.setProperty('--charge', Math.round(point.progress * 100) + '%')
  place(point)
  if (point.progress >= 1) {
    pointer.classList.add('ready')
    pointerLabel.textContent = point.readyLabel || '松开就好'
    setTag('')
  }
}

// A ring expanding from the contact point. `strong` is the release of a hold,
// which is a bigger commitment than a tap and should read as one.
export function touchAt(point, { zone = null, strong = false, soft = false } = {}) {
  if (!fx || !point) return null
  const ring = document.createElement('span')
  ring.className = 'touch' + (strong ? ' strong' : '') + (soft ? ' soft' : '')
  ring.style.left = point.x + 'px'
  ring.style.top = point.y + 'px'
  ring.style.setProperty('--zone-rgb', zoneRgb(zone))
  fx.appendChild(ring)
  setTimeout(() => ring.remove(), strong ? 760 : soft ? 360 : 620)
  return ring
}

// Rapid taps on the same part escalate: the count appears at the contact point
// and the third one changes the wording, matching the spoken complaint.
export function comboAt(point, combo) {
  if (!fx || !point || combo < 2) return
  const badge = document.createElement('span')
  badge.className = 'combo' + (combo >= 3 ? ' warn' : '')
  badge.textContent = combo >= 3 ? '够了啦 ×' + combo : '×' + combo
  badge.style.left = point.x + 'px'
  badge.style.top = point.y + 'px'
  fx.appendChild(badge)
  setTimeout(() => badge.remove(), 900)
}

export function pointerState() {
  return {
    on: pointer.classList.contains('on'),
    charge: pointer.classList.contains('charge'),
    ready: pointer.classList.contains('ready'),
    pressed: pointer.classList.contains('press'),
    zone: pointer.dataset.zone || null,
    label: pointerLabel.textContent,
    tint: getComputedStyle(pointer).borderTopColor,
  }
}

export function fxState() {
  const badges = fx ? fx.querySelectorAll('.combo') : []
  // Report the newest badge: an older ×2 can still be fading out while a third
  // tap has already escalated to 「够了啦」.
  const combo = badges.length ? badges[badges.length - 1] : null
  return {
    ripples: fx ? fx.querySelectorAll('.touch').length : 0,
    combo: combo?.textContent || null,
  }
}
