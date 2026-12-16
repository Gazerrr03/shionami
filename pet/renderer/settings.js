// Settings window: the same preferences the tray and the context menu expose,
// plus the voice panel the pet did not have before.
//
// Everything goes through the preload bridge. The page never guesses a path or
// a provider: it renders whatever the main process reports, so a missing
// Japanese model shows up as "未安装 · 回退系统音色" instead of a switch that
// silently does nothing.
const bridge = window.deepseekPet
const $ = (id) => document.getElementById(id)

const ENGINE_NAME = {
  qwen3: 'Qwen3-TTS · 本机',
  sovits: 'GPT-SoVITS · 本机',
  say: 'macOS 系统音色',
}
const SOURCE_NAME = {
  bundled: '项目内发布音色',
  local: '本机覆盖',
  team: '团队目录',
  legacy: '旧路径',
}

let config = {}
let status = null
let refreshing = false

const size = (bytes) => (bytes > 1024 * 1024 ? (bytes / 1024 / 1024).toFixed(1) + ' MB' : Math.round(bytes / 1024) + ' KB')

function active(buttons, value) {
  for (const button of buttons) button.classList.toggle('on', button.dataset.value === String(value))
}

function paint() {
  $('voice-enabled').checked = config.voice !== false
  const language = config.voiceLanguage || 'auto'
  active(document.querySelectorAll('#language button'), language)
  $('language-note').textContent =
    language === 'ja'
      ? '日语：日语模型装好后用少女音色·日语，否则回退系统 Kyoko。'
      : language === 'zh'
        ? '中文：固定用中文音色，日语台词也按中文音色合成。'
        : '自动：中文台词用中文音色，出现假名时自动换成日语。'
  const scale = Number(config.scale) || 1
  active(document.querySelectorAll('#scale button'), scale <= 0.9 ? '0.85' : scale >= 1.2 ? '1.25' : '1')
  $('follow').checked = config.follow !== false
  $('pass-through').checked = !!config.passThrough
  $('always-on-top').checked = config.alwaysOnTop !== false
}

function engineCard(language, info) {
  const card = document.createElement('div')
  card.className = 'engine'

  const head = document.createElement('div')
  head.className = 'engine-head'
  const dot = document.createElement('span')
  dot.className = 'dot ' + (info.engine === 'say' ? 'warn' : 'ok')
  const title = document.createElement('strong')
  title.textContent = info.voice || '不可用'
  const badge = document.createElement('span')
  badge.className = 'badge'
  badge.textContent = (language === 'zh' ? '中文 · ' : '日语 · ') + (ENGINE_NAME[info.engine] || '无引擎')
  head.append(dot, title, badge)

  const meta = document.createElement('p')
  meta.className = 'meta'
  const bits = []
  if (info.source) bits.push(SOURCE_NAME[info.source] || info.source)
  if (info.engine === 'say' && info.reference) bits.push('参考声已就位但模型未装')
  if (info.engine !== 'say') bits.push(info.warm ? '已预热' : '首次说话前需要加载')
  meta.textContent = bits.join(' · ') || '没有找到可用的音色'
  card.append(head, meta)

  if (info.reference) {
    const path = document.createElement('p')
    path.className = 'meta path'
    path.textContent = info.reference.replace(/^.*\/projects\//, '…/')
    path.title = info.reference
    card.append(path)
  }
  return card
}

function paintStatus() {
  if (!status) return
  const box = $('engines')
  box.replaceChildren(engineCard('zh', status.languages.zh), engineCard('ja', status.languages.ja))
  $('cache').textContent = status.cache.files
    ? `${status.cache.files} 个文件 · ${size(status.cache.bytes)}`
    : '空'
  const zh = status.languages.zh
  const ja = status.languages.ja
  $('about-voice').textContent =
    `中文：${zh.voice || '不可用'}（${ENGINE_NAME[zh.engine] || '无引擎'}）。` +
    `日语：${ja.voice || '不可用'}（${ENGINE_NAME[ja.engine] || '无引擎'}）。` +
    (status.forced === 'system' ? ' 当前被 PET_TTS=system 强制为系统音色。' : '') +
    (status.lastError ? ` 最近一次失败：${status.lastError}` : '')
}

async function refreshStatus() {
  if (!bridge || refreshing) return
  refreshing = true
  try {
    status = await bridge.voiceStatus()
    paintStatus()
  } catch (error) {
    $('footer-note').textContent = '读取语音状态失败：' + (error?.message || error)
  } finally {
    refreshing = false
  }
}

function wire() {
  const save = (patch) => {
    Object.assign(config, patch)
    bridge.saveConfig(patch)
    paint()
  }

  $('voice-enabled').addEventListener('change', (event) => {
    save({ voice: event.target.checked })
    if (event.target.checked) refreshStatus()
  })

  for (const button of document.querySelectorAll('#language button')) {
    button.addEventListener('click', () => {
      save({ voiceLanguage: button.dataset.value })
      refreshStatus()
    })
  }

  for (const button of document.querySelectorAll('#scale button')) {
    button.addEventListener('click', () => save({ scale: Number(button.dataset.value) }))
  }

  for (const [id, key] of [['follow', 'follow'], ['pass-through', 'passThrough'], ['always-on-top', 'alwaysOnTop']]) {
    $(id).addEventListener('change', (event) => save({ [key]: event.target.checked }))
  }

  for (const [id, language] of [['preview-zh', 'zh'], ['preview-ja', 'ja']]) {
    $(id).addEventListener('click', async () => {
      const note = $('preview-note')
      note.textContent = '合成中…'
      try {
        const result = await bridge.previewVoice({ language })
        if (!result) {
          note.textContent = '这条音色现在不可用，先看上面的状态。'
          return
        }
        const audio = new Audio(result.url)
        audio.volume = 0.9
        await audio.play().catch(() => {})
        note.textContent = `${result.voice} · ${result.duration.toFixed(1)} 秒`
        refreshStatus()
      } catch (error) {
        note.textContent = '试听失败：' + (error?.message || error)
      }
    })
  }

  $('clear-cache').addEventListener('click', async () => {
    const removed = await bridge.clearVoiceCache().catch(() => null)
    $('footer-note').textContent = removed ? `已清空 ${removed.files} 个缓存文件` : '缓存本来就是要清的？'
    refreshStatus()
  })

  $('open-preview').addEventListener('click', () => bridge.openPreview())
  for (const id of ['done']) $(id).addEventListener('click', () => bridge.closeSettings())
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') bridge.closeSettings()
  })
}

async function boot() {
  if (!bridge) {
    document.body.classList.add('no-bridge')
    $('footer-note').textContent = '设置窗口只在桌宠里可用。这个页面是浏览器预览。'
    return
  }
  config = await bridge.readConfig().catch(() => ({}))
  paint()
  wire()
  await refreshStatus()
  bridge.onConfig?.((patch) => {
    Object.assign(config, patch)
    paint()
  })
  // Warming takes a few seconds after launch; keep the badges honest without
  // making the user press anything.
  setInterval(refreshStatus, 2500)
}

boot()
