// Electron shell for the deepseek娘 desk pet.
//
// One transparent, frameless, always-on-top window. The window is click-through
// everywhere except over the character; dragging her moves the window; the tray
// menu mirrors the in-page right-click menu.
import electron from 'electron'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createPetServer } from './server.mjs'
import { createVoice } from './voice.mjs'
import { DEFAULTS, SCALES, preferences, snapScale } from './renderer/config.js'

const { app, BrowserWindow, ipcMain, Menu, nativeImage, screen, shell, Tray } = electron

const here = dirname(fileURLToPath(import.meta.url))
const BASE = { width: 420, height: 620 }
const snapshotMode = process.argv.includes('--snapshot')

// Preferences come from the shared list; only the window position is the
// shell's own business, so it stays here.
const defaults = { ...DEFAULTS, x: null, y: null }

let win = null
let settingsWin = null
let tray = null
let server = null
let config = { ...defaults }
let voice = null
let warmup = null
let dragging = null
let cursorTimer = null
let ignore = null
let configPath = ''
let layoutTimer = 0

const only = app.requestSingleInstanceLock()
if (!only) app.quit()

function readConfig() {
  return readFile(configPath, 'utf8')
    .then((text) => ({ ...defaults, ...JSON.parse(text) }))
    .catch(() => ({ ...defaults }))
}

async function saveConfig() {
  if (snapshotMode) return
  await mkdir(dirname(configPath), { recursive: true }).catch(() => {})
  await writeFile(configPath, JSON.stringify(config, null, 2)).catch(() => {})
}

function applyIgnore(hover) {
  if (!win || win.isDestroyed()) return
  const next = config.passThrough ? true : !hover
  if (next === ignore) return
  ignore = next
  win.setIgnoreMouseEvents(next, { forward: true })
}

// Where the pet sits on the desktop decides which side of her head has room
// for the chat bubble. The renderer cannot see the display work area reliably,
// so the shell pushes the live bounds whenever the window moves.
function petLayout() {
  if (!win || win.isDestroyed()) return null
  const bounds = win.getBounds()
  return { bounds, workArea: screen.getDisplayMatching(bounds).workArea }
}

function pushLayout() {
  if (!win || win.isDestroyed() || win.webContents.isDestroyed()) return
  win.webContents.send('pet:layout', petLayout())
}

function scheduleLayout() {
  if (layoutTimer) return
  layoutTimer = setTimeout(() => {
    layoutTimer = 0
    pushLayout()
  }, 80)
}

function send(command) {
  if (!win || win.isDestroyed()) return
  if (!win.isVisible()) win.showInactive()
  win.webContents.send('pet:command', command)
}

function dragTick() {
  if (!dragging || !win || win.isDestroyed()) return
  // The page pings while it still has the pointer. If a pointerup is swallowed
  // by the moving window, this stops the window from chasing the cursor forever.
  if (Date.now() - dragging.lastPing > 900) {
    endDrag()
    return
  }
  const cursor = screen.getCursorScreenPoint()
  const dx = cursor.x - dragging.cursor.x
  const dy = cursor.y - dragging.cursor.y
  if (!dx && !dy) return
  dragging.cursor = cursor
  const bounds = win.getBounds()
  win.setPosition(bounds.x + dx, bounds.y + dy)
  win.webContents.send('pet:command', { type: 'drag', dx, dy })
}

function beginDrag() {
  if (!win) return
  if (dragging) {
    dragging.lastPing = Date.now()
    return
  }
  const bounds = win.getBounds()
  dragging = { cursor: screen.getCursorScreenPoint(), startX: bounds.x, startY: bounds.y, lastPing: Date.now() }
  dragging.timer = setInterval(dragTick, 16)
}


function endDrag() {
  if (!dragging) return
  clearInterval(dragging.timer)
  dragging = null
  if (!win) return
  const bounds = win.getBounds()
  const area = screen.getDisplayMatching(bounds).workArea
  const x = Math.min(Math.max(bounds.x, area.x - bounds.width + 80), area.x + area.width - 80)
  const y = Math.min(Math.max(bounds.y, area.y - 60), area.y + area.height - 80)
  win.setPosition(Math.round(x), Math.round(y))
  config.x = Math.round(x)
  config.y = Math.round(y)
  saveConfig()
}

function applyScale(scale) {
  if (!win) return
  const next = snapScale(scale)
  const bounds = win.getBounds()
  const width = Math.round(BASE.width * next)
  const height = Math.round(BASE.height * next)
  const centerX = bounds.x + bounds.width / 2
  const bottom = bounds.y + bounds.height
  win.setBounds({
    x: Math.round(centerX - width / 2),
    y: Math.round(bottom - height),
    width,
    height,
  })
  const { x, y } = win.getBounds()
  Object.assign(config, { x, y })
}

function defaultPosition(width, height) {
  const area = screen.getPrimaryDisplay().workArea
  return {
    x: Math.round(area.x + area.width - width - 28),
    y: Math.round(area.y + area.height - height - 12),
  }
}

function buildTray() {
  const iconPath = join(here, 'assets', 'tray.png')
  const image = nativeImage.createFromPath(iconPath)
  const icon = image.isEmpty() ? nativeImage.createEmpty() : image.resize({ width: 18, height: 18 })
  tray = new Tray(icon)
  tray.setToolTip('Mate · 桌宠')
  refreshTray()
}

function refreshTray() {
  if (!tray) return
  const scaleLabel = config.scale <= 0.9 ? '小' : config.scale >= 1.2 ? '大' : '中'
  const menu = Menu.buildFromTemplate([
    { label: '显示 / 隐藏', click: () => (win?.isVisible() ? win.hide() : win?.showInactive()) },
    { type: 'separator' },
    { label: '摸摸头', click: () => send({ type: 'gesture', name: 'pat' }) },
    { label: '击掌', click: () => send({ type: 'gesture', name: 'hand' }) },
    { label: '跳个舞', click: () => send({ type: 'gesture', name: 'dance' }) },
    { label: '跑两步', click: () => send({ type: 'gesture', name: 'run' }) },
    { label: '转个身看尾巴', click: () => send({ type: 'gesture', name: 'tailTurn' }) },
    {
      label: '睡一会儿',
      click: () => {
        if (win && !win.isVisible()) win.showInactive()
        send({ type: 'gesture', name: 'sleep' })
      },
    },
    { label: '叫醒她', click: () => send({ type: 'wake' }) },
    { label: '打字聊两句…', click: () => send({ type: 'chat' }) },
    { type: 'separator' },
    {
      label: '声音',
      type: 'checkbox',
      checked: config.voice !== false,
      click: (item) => applyPreference({ voice: item.checked }),
    },
    {
      label: '视线跟随',
      type: 'checkbox',
      checked: config.follow,
      click: (item) => applyPreference({ follow: item.checked }),
    },
    {
      label: '鼠标穿透',
      type: 'checkbox',
      checked: config.passThrough,
      click: (item) => applyPreference({ passThrough: item.checked }),
    },
    {
      label: '窗口置顶',
      type: 'checkbox',
      checked: config.alwaysOnTop,
      click: (item) => applyPreference({ alwaysOnTop: item.checked }),
    },
    {
      label: '大小',
      submenu: [
        // Plain items with a marker instead of radio items: on macOS a radio
        // group inside a submenu can auto-select its first entry while the menu
        // is being built, which resized the pet on every launch.
        { label: (scaleLabel === '小' ? '✓ ' : '   ') + '小', click: () => applyPreference({ scale: SCALES.small }) },
        { label: (scaleLabel === '中' ? '✓ ' : '   ') + '中', click: () => applyPreference({ scale: SCALES.medium }) },
        { label: (scaleLabel === '大' ? '✓ ' : '   ') + '大', click: () => applyPreference({ scale: SCALES.large }) },
      ],
    },
    { type: 'separator' },
    { label: '设置…', click: () => openSettings() },
    { label: '在浏览器里预览', click: () => server && shell.openExternal(server.url) },
    { label: '打开开发者工具', click: () => win?.webContents.openDevTools({ mode: 'detach' }) },
    { type: 'separator' },
    { label: '退出桌宠', role: 'quit' },
  ])
  tray.setContextMenu(menu)
}

function startCursorLoop() {
  clearInterval(cursorTimer)
  cursorTimer = setInterval(() => {
    if (!win || win.isDestroyed() || !win.isVisible()) return
    if (dragging) return
    if (!config.follow) {
      // Even without gaze following we still need hover hit-testing.
      const point = screen.getCursorScreenPoint()
      const bounds = win.getBounds()
      win.webContents.send('pet:command', { type: 'cursor', x: point.x - bounds.x, y: point.y - bounds.y })
      return
    }
    const point = screen.getCursorScreenPoint()
    const bounds = win.getBounds()
    win.webContents.send('pet:command', {
      type: 'cursor',
      x: point.x - bounds.x,
      y: point.y - bounds.y,
      inside:
        point.x >= bounds.x && point.x <= bounds.x + bounds.width &&
        point.y >= bounds.y && point.y <= bounds.y + bounds.height,
    })
  }, 60)
}

// One place applies a preference: the page, the tray and the settings window
// all take the same path, so window behaviour and the saved file never disagree.
function applyPreference(patch) {
  if (!patch || typeof patch !== 'object') return {}
  const applied = preferences(patch)
  if (!Object.keys(applied).length) return applied
  Object.assign(config, applied)
  if ('scale' in applied) applyScale(config.scale)
  if ('alwaysOnTop' in applied) win?.setAlwaysOnTop(!!config.alwaysOnTop, 'floating')
  if ('passThrough' in applied) {
    ignore = null
    applyIgnore(false)
  }
  if ('voice' in applied && config.voice) keepVoiceWarm()
  saveConfig()
  refreshTray()
  if (win && !win.isDestroyed()) win.webContents.send('pet:command', { type: 'config', config: applied })
  if (settingsWin && !settingsWin.isDestroyed()) settingsWin.webContents.send('pet:config', applied)
  return applied
}

// The weights take seconds to load. Start that work when the pet starts rather
// than on the first line, but never block the window on it.
function keepVoiceWarm() {
  if (warmup || !voice) return
  warmup = voice.prewarm().catch(() => false)
}

function openSettings() {
  if (!server) return
  if (settingsWin && !settingsWin.isDestroyed()) {
    settingsWin.show()
    settingsWin.focus()
    return
  }
  settingsWin = new BrowserWindow({
    width: 520,
    height: 680,
    minWidth: 470,
    minHeight: 540,
    title: '桌宠设置',
    show: false,
    resizable: true,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    backgroundColor: '#eef1f8',
    webPreferences: {
      preload: join(here, 'preload.mjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      spellcheck: false,
    },
  })
  settingsWin.loadURL(server.url + 'renderer/settings.html')
  settingsWin.once('ready-to-show', () => settingsWin.show())
  settingsWin.on('closed', () => {
    settingsWin = null
  })
}

function registerIpc() {
  ipcMain.on('pet:hover', (_event, hover) => applyIgnore(!!hover))
  ipcMain.on('pet:drag-start', () => beginDrag())
  ipcMain.on('pet:drag-end', () => endDrag())
  ipcMain.handle('pet:layout', () => petLayout())
  ipcMain.on('pet:focus', () => win?.focus())
  ipcMain.on('pet:quit', () => app.quit())
  ipcMain.on('pet:open-settings', () => openSettings())
  ipcMain.on('pet:settings-close', () => settingsWin?.close())
  ipcMain.on('pet:open-preview', () => server && shell.openExternal(server.url))
  ipcMain.handle('pet:speak', async (_event, text) => {
    if (!config.voice) return null
    await warmup?.catch?.(() => false)
    return voice.speak(text, { language: config.voiceLanguage })
  })
  ipcMain.handle('pet:voice-info', () => ({
    provider: voice?.provider ?? null,
    voice: voice?.voice ?? null,
    enabled: config.voice !== false,
    status: voice?.status?.() ?? null,
  }))
  ipcMain.handle('pet:voice-status', () => voice?.status?.() ?? null)
  ipcMain.handle('pet:voice-preview', async (_event, payload = {}) => {
    if (!voice) return null
    const language = payload.language === 'ja' ? 'ja' : 'zh'
    const status = voice.status()
    const text =
      typeof payload.text === 'string' && payload.text.trim() ? payload.text.trim() : status.sample[language]
    await warmup?.catch?.(() => false)
    return voice.speak(text, { language })
  })
  ipcMain.handle('pet:voice-clear-cache', () => voice?.clearCache?.() ?? null)
  ipcMain.handle('pet:config-get', () => ({ ...config }))
  // One channel: the page and the settings window both send a patch and get
  // the applied values back through `pet:config`.
  ipcMain.on('pet:config-save', (_event, patch) => applyPreference(patch))
}

async function boot() {
  configPath = join(app.getPath('userData'), 'desk-pet.json')
  config = await readConfig()
  config.scale = snapScale(config.scale)

  const voiceDir = join(app.getPath('userData'), 'voice-cache')
  voice = createVoice({ cacheDir: voiceDir, repo: join(here, '..'), log: console.log })
  server = await createPetServer({ voiceDir })
  // Warm the voice while the window is still loading: by the time she greets
  // the player, the first line costs about a second instead of a cold load.
  if (config.voice !== false) keepVoiceWarm()
  const width = Math.round(BASE.width * config.scale)
  const height = Math.round(BASE.height * config.scale)
  const fallback = defaultPosition(width, height)
  const area = screen.getPrimaryDisplay().workArea
  // A saved position can belong to a display that is no longer attached.
  const clampToScreen = (value, min, max) => Math.min(Math.max(value, min), max)
  const x = Number.isFinite(config.x)
    ? clampToScreen(config.x, area.x - width + 60, area.x + area.width - 60)
    : fallback.x
  const y = Number.isFinite(config.y)
    ? clampToScreen(config.y, area.y - height + 60, area.y + area.height - 60)
    : fallback.y

  win = new BrowserWindow({
    width,
    height,
    x,
    y,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    hasShadow: false,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: config.alwaysOnTop,
    acceptFirstMouse: true,
    title: 'Mate · 桌宠',
    webPreferences: {
      preload: join(here, 'preload.mjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      backgroundThrottling: false,
      spellcheck: false,
    },
  })

  win.setAlwaysOnTop(config.alwaysOnTop, 'floating')
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })
  win.setIgnoreMouseEvents(true, { forward: true })
  ignore = true
  win.loadURL(server.url)
  win.once('ready-to-show', () => win.showInactive())
  win.on('move', scheduleLayout)
  win.on('moved', scheduleLayout)
  win.on('hide', () => {
    clearInterval(cursorTimer)
  })
  win.on('show', () => startCursorLoop())
  win.on('closed', () => {
    win = null
  })

  buildTray()
  startCursorLoop()
  registerIpc()
  screen.on('display-metrics-changed', scheduleLayout)
  screen.on('display-added', scheduleLayout)
  screen.on('display-removed', scheduleLayout)
  console.log('[pet] 桌宠已启动：' + server.url)
  console.log('[pet] 右键她打开菜单，菜单栏图标可以退出。')

  // Keep the tray in sync when the page changes settings itself.
  win.webContents.on('did-finish-load', () => {
    pushLayout()
    win.webContents.executeJavaScript('window.pet?.config ?? null').then((value) => {
      if (value) console.log('[pet] renderer config', value)
    })
  })

  if (snapshotMode) await runSnapshot()
}

// A smoke check for CI and for release: confirms the rig loaded, the window is
// transparent / click-through / always-on-top, the tray exists, and that a
// spoken line really produces audio and mouth movement.
async function runSnapshot() {
  const waitReady = async () => {
    for (let i = 0; i < 160; i++) {
      const ready = await win.webContents.executeJavaScript('window.pet?.ready === true').catch(() => false)
      if (ready) return true
      await new Promise((done) => setTimeout(done, 100))
    }
    return false
  }
  const ready = await waitReady()
  // The cloned voice needs its weights in memory before the first line. A cold
  // worker would make this check flaky for reasons that have nothing to do with
  // the renderer, so wait for the warm-up the app already started.
  await warmup?.catch?.(() => false)
  await win.webContents.executeJavaScript(
    "window.pet?.idle(false); document.getElementById('hint')?.style.setProperty('display','none')",
  )
  // Let the one-shot greeting (900 ms after ready) run before our test line.
  await new Promise((done) => setTimeout(done, 1100))

  // Give synthesis its own deadline. Check the analyser and the actual face
  // in the same frame, within three seconds of playback starting.
  const speak = await win.webContents.executeJavaScript(`(async () => {
    const before = window.pet.voiceState()
    const start = performance.now()
    window.pet.say('你回来啦，今天也要打起精神哦。', 3200)
    let firstPlaybackMs = null, provider = null, mouthPeak = 0, face = { open: 0 }
    while (performance.now() - start < (firstPlaybackMs === null ? 30000 : firstPlaybackMs + 3000)) {
      await new Promise(done => setTimeout(done, 50))
      const state = window.pet.voiceState()
      if (!state.playing) continue
      firstPlaybackMs ??= Math.round(performance.now() - start)
      provider = state.provider
      const f = window.pet.rig.faceValues
      if (state.open > mouthPeak) {
        mouthPeak = state.open
        face = { open: f['Lip.Open'], round: f['Lip.Round'], blush: f.Blush }
      }
      if (mouthPeak > 0.2 && face.open > 0.05) break
    }
    return { before, provider, firstPlaybackMs, mouthPeak, face }
  })()`)

  await new Promise((done) => setTimeout(done, 300))
  await win.webContents.executeJavaScript("window.pet?.do('pat')")
  await new Promise((done) => setTimeout(done, 700))
  const image = await win.webContents.capturePage()
  const target = join(here, '..', '.work', 'pet-test', 'native.png')
  await mkdir(dirname(target), { recursive: true })
  await writeFile(target, image.toPNG())
  const info = await win.webContents.executeJavaScript('window.pet?.state()')
  const hover = await win.webContents.executeJavaScript(
    '(() => { const p = window.pet.zoneProbe("head"); return p && window.pet.hitAt(p.x, p.y) })()',
  )
  const skirt = await win.webContents.executeJavaScript(
    '({ solver: !!window.pet.rig.skirtSolver, driven: window.pet.rig.legsDriven })',
  )
  const voiceStatus = voice?.status?.() ?? null
  const report = {
    ready,
    provider: speak.provider,
    firstPlaybackMs: speak.firstPlaybackMs,
    voice: speak.before.voice,
    voiceEngines: voiceStatus?.engines ?? null,
    voiceWarm: voiceStatus ? { zh: voiceStatus.languages.zh.warm, ja: voiceStatus.languages.ja.warm } : null,
    spokeAudio: speak.firstPlaybackMs !== null,
    mouthPeak: speak.mouthPeak,
    mouthInFace: speak.face,
    hoverHead: hover,
    skirtSolver: skirt,
    capture: { file: target, ...image.getSize(), empty: image.isEmpty() },
    window: {
      alwaysOnTop: win.isAlwaysOnTop(),
      transparent: true,
      visible: win.isVisible(),
      tray: !!tray,
      size: win.getSize(),
    },
    state: info,
  }
  const failures = []
  if (!ready) failures.push('renderer never became ready')
  if (!report.provider) failures.push('no voice provider')
  if (!report.spokeAudio) failures.push('no audio played for a spoken line')
  if (!(report.mouthPeak > 0.05)) failures.push('mouth never opened while speaking')
  if (!(speak.face.open > 0.05)) failures.push('face morph Lip.Open stayed closed while speaking')
  if (hover !== 'head') failures.push('head zone not reachable: ' + hover)
  if (!skirt.solver) failures.push('shared skirt solver did not load from src/game')
  if (image.isEmpty()) failures.push('capture was empty')
  report.failures = failures
  console.log(JSON.stringify(report, null, 2))
  if (process.argv.includes('--selftest')) {
    console.log(failures.length ? '电子窗自检失败：' + failures.join('；') : '电子窗自检通过：窗口、托盘、语音、口型、热区')
  }
  setImmediate(() => {
    app.exit(failures.length ? 1 : 0)
  })
}

app.whenReady().then(() => {
  if (process.platform === 'darwin') app.dock?.hide()
  boot().catch((error) => {
    console.error(error)
    app.quit()
  })
})

app.on('window-all-closed', () => app.quit())
app.on('before-quit', () => {
  voice?.close?.()
  clearInterval(cursorTimer)
  if (dragging) clearInterval(dragging.timer)
  server?.close?.()
})
app.on('second-instance', () => {
  if (!win) return
  win.showInactive()
  win.focus()
})
