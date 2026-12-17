// DOM overlay: speech bubble, floating hearts, context menu, first-run hint.
const bubble = document.getElementById('bubble')
const bubbleText = bubble.querySelector('span')
const hearts = document.getElementById('hearts')
const hint = document.getElementById('hint')
const menu = document.getElementById('menu')
const loading = document.getElementById('loading')
const pointer = document.getElementById('pointer')
const pointerLabel = pointer.querySelector('span')

let bubbleTimer = 0
let menuOpen = false
let labelTimer = 0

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

export function heartsAt(count = 3, anchor = null) {
  if (!count) return
  const base = anchor || { x: window.innerWidth / 2, y: window.innerHeight * 0.24 }
  for (let i = 0; i < count; i++) {
    const heart = document.createElement('span')
    heart.className = 'heart' + (i % 3 === 2 ? ' blue' : '')
    heart.textContent = i % 3 === 2 ? '✦' : '♥'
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
// A ring follows the cursor while it is over a hot zone, before anything is
// clicked. Holding turns the ring into a charge meter. The zone name appears
// only after a short dwell so it guides without labelling the artist's work
// the whole time.

export function setHover(point) {
  if (!point) {
    pointer.classList.remove('on', 'charge')
    delete pointer.dataset.zone
    pointerLabel.textContent = ''
    clearTimeout(labelTimer)
    return
  }
  pointer.classList.add('on')
  pointer.classList.remove('charge')
  pointer.style.transform = `translate(${point.x}px, ${point.y}px) translate(-50%, -50%)`
  if (pointer.dataset.zone === point.zone && (labelTimer || pointerLabel.textContent === point.label)) return
  pointer.dataset.zone = point.zone
  clearTimeout(labelTimer)
  if (pointerLabel.textContent !== point.label) {
    pointerLabel.textContent = ''
    labelTimer = setTimeout(() => {
      labelTimer = 0
      if (pointer.dataset.zone === point.zone && pointer.classList.contains('on')) {
        pointerLabel.textContent = point.label
      }
    }, 320)
  }
}

export function setPress(point) {
  if (!point) {
    pointer.classList.remove('charge')
    pointer.style.removeProperty('--charge')
    return
  }
  pointer.classList.add('on', 'charge')
  clearTimeout(labelTimer)
  labelTimer = 0
  pointer.style.setProperty('--charge', Math.round(point.progress * 100) + '%')
  pointer.style.transform = `translate(${point.x}px, ${point.y}px) translate(-50%, -50%)`
  pointer.dataset.zone = point.zone
  if (point.progress >= 1) pointerLabel.textContent = point.readyLabel || ''
}

export function clearPress() {
  pointer.classList.remove('charge')
  pointer.style.removeProperty('--charge')
}
