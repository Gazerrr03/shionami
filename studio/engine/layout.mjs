// Unity-style resizable splitters, collapsible panes, maximize (Shift+Space) & layout presets.
const STORAGE_KEY = 'shionami.engine.layout.v2'

export const DEFAULT_LAYOUT = {
  preset: 'default',
  theme: 'light', // 'light' | 'dark'
  leftWidth: 248,
  rightWidth: 320,
  bottomHeight: 214,
  showLeft: true,
  showRight: true,
  showBottom: true,
  maximized: null, // null | 'hierarchy' | 'viewport' | 'inspector' | 'bottom'
}

export const LAYOUT_PRESETS = {
  default: { label: '默认四栏', patch: { leftWidth: 248, rightWidth: 320, bottomHeight: 214, showLeft: true, showRight: true, showBottom: true, maximized: null } },
  wide: { label: '宽视口', patch: { leftWidth: 210, rightWidth: 280, bottomHeight: 168, showLeft: true, showRight: true, showBottom: true, maximized: null } },
  tall: { label: '高检验（审阅批注）', patch: { leftWidth: 224, rightWidth: 388, bottomHeight: 152, showLeft: true, showRight: true, showBottom: true, maximized: null } },
  focus: { label: '纯净视口', patch: { showLeft: false, showRight: false, showBottom: false, maximized: null } },
}

const LIMITS = {
  leftWidth: [176, 460],
  rightWidth: [240, 540],
  bottomHeight: [112, 520],
}

const clamp = (v, [lo, hi]) => Math.round(Math.max(lo, Math.min(hi, v)))

export function createLayoutManager({ onChange, onThemeChange } = {}) {
  let state = { ...DEFAULT_LAYOUT }
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null')
    if (saved && typeof saved === 'object') {
      state = {
        ...DEFAULT_LAYOUT,
        ...saved,
        leftWidth: clamp(Number(saved.leftWidth) || DEFAULT_LAYOUT.leftWidth, LIMITS.leftWidth),
        rightWidth: clamp(Number(saved.rightWidth) || DEFAULT_LAYOUT.rightWidth, LIMITS.rightWidth),
        bottomHeight: clamp(Number(saved.bottomHeight) || DEFAULT_LAYOUT.bottomHeight, LIMITS.bottomHeight),
        maximized: null, // Start unmaximized on fresh load so layout feels predictable.
      }
    }
  } catch { /* ignore storage errors */ }

  let hoveredPane = null
  const appShell = document.body

  function persist() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...state, maximized: null }))
    } catch { /* ignore */ }
  }

  function apply() {
    document.documentElement.dataset.theme = state.theme
    appShell.dataset.maxPane = state.maximized || ''
    appShell.classList.toggle('hide-left', !state.showLeft)
    appShell.classList.toggle('hide-right', !state.showRight)
    appShell.classList.toggle('hide-bottom', !state.showBottom)

    const root = document.documentElement.style
    root.setProperty('--left-w', `${state.leftWidth}px`)
    root.setProperty('--right-w', `${state.rightWidth}px`)
    root.setProperty('--bottom-h', `${state.bottomHeight}px`)

    onChange?.({ ...state })
  }

  function update(patch, save = true) {
    state = { ...state, ...patch }
    if (save) persist()
    apply()
  }

  function togglePane(pane) {
    const key = pane === 'left' ? 'showLeft' : pane === 'right' ? 'showRight' : 'showBottom'
    update({ [key]: !state[key], maximized: null, preset: 'custom' })
  }

  function toggleMaximize(pane) {
    const target = pane || hoveredPane || 'viewport'
    const next = state.maximized === target ? null : target
    update({ maximized: next }, false)
  }

  function applyPreset(name) {
    const p = LAYOUT_PRESETS[name]
    if (!p) return
    update({ ...p.patch, preset: name })
  }

  function reset() {
    update({
      ...DEFAULT_LAYOUT,
      theme: state.theme,
    })
  }

  function toggleTheme() {
    const next = state.theme === 'dark' ? 'light' : 'dark'
    update({ theme: next })
    onThemeChange?.(next)
  }

  function bindSplitter(handle, { prop, dir, invert = false }) {
    if (!handle) return
    handle.addEventListener('pointerdown', e => {
      if (e.button !== 0 || state.maximized) return
      e.preventDefault()
      handle.setPointerCapture(e.pointerId)
      handle.classList.add('dragging')
      document.body.classList.add(dir === 'x' ? 'resizing-x' : 'resizing-y')
      const startPos = dir === 'x' ? e.clientX : e.clientY
      const startVal = state[prop]

      const onMove = ev => {
        const delta = (dir === 'x' ? ev.clientX : ev.clientY) - startPos
        const raw = startVal + (invert ? -delta : delta)
        const next = clamp(raw, LIMITS[prop])
        if (next !== state[prop]) {
          state = { ...state, [prop]: next, preset: 'custom' }
          document.documentElement.style.setProperty(
            prop === 'leftWidth' ? '--left-w' : prop === 'rightWidth' ? '--right-w' : '--bottom-h',
            `${next}px`
          )
        }
      }
      const onUp = () => {
        handle.classList.remove('dragging')
        document.body.classList.remove('resizing-x', 'resizing-y')
        handle.removeEventListener('pointermove', onMove)
        handle.removeEventListener('pointerup', onUp)
        handle.removeEventListener('pointercancel', onUp)
        persist()
        onChange?.({ ...state })
      }
      handle.addEventListener('pointermove', onMove)
      handle.addEventListener('pointerup', onUp)
      handle.addEventListener('pointercancel', onUp)
    })
    handle.addEventListener('dblclick', () => {
      update({ [prop]: DEFAULT_LAYOUT[prop], preset: 'custom' })
    })
  }

  function registerPane(el, name) {
    if (!el) return
    el.addEventListener('pointerenter', () => { hoveredPane = name })
  }

  // Global Unity shortcut: Shift + Space maximizes hovered pane
  window.addEventListener('keydown', e => {
    if (e.shiftKey && e.code === 'Space' && !e.ctrlKey && !e.metaKey && !e.altKey) {
      if (e.target.matches('input,textarea,select,[contenteditable]')) return
      e.preventDefault()
      toggleMaximize()
    }
  })

  apply()

  return {
    get state() { return { ...state } },
    togglePane,
    toggleMaximize,
    applyPreset,
    reset,
    toggleTheme,
    bindSplitter,
    registerPane,
  }
}
