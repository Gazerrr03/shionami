import { defaultGlass, glassKeys, sameGlass, validGlass } from '../../src/ui/glassSettings.mjs'

export function glassControls(glass, repaint) {
  const apply = document.querySelector('#apply')
  const revert = document.querySelector('#revert')
  const defaults = document.querySelector('#defaults')
  const notice = document.querySelector('#notice')
  const offline = location.protocol === 'file:'
  const titles = { transparency: '透明度', blur: '模糊程度', highlight: '边缘高光' }
  const inputs = {}
  let saved = defaultGlass, draft = { ...saved }, ready = false, busy = false

  function status(message, state = '') {
    notice.textContent = message
    notice.dataset.state = state
  }
  function preview(settings) {
    draft = { ...settings }
    for (const key of glassKeys) {
      const { range, number } = inputs[key]
      range.value = number.value = String(draft[key])
      range.style.setProperty('--position', draft[key] + '%')
    }
    glass.tune(draft)
    repaint()
    const dirty = !sameGlass(draft, saved)
    revert.disabled = !dirty
    apply.disabled = !offline && ready && !dirty
    if (offline) status('离线预览。可携带这三个数值打开本机编辑器。')
    else if (!ready) status('暂时无法读取游戏设置，请重试。', 'error')
    else if (dirty) status('正在预览，游戏设置尚未改变。', 'draft')
    else status('与当前游戏配置一致')
  }

  for (const key of glassKeys) {
    const row = document.createElement('div')
    row.className = 'adjust'
    row.innerHTML = `<label for="${key}">${titles[key]}</label>
      <div class="number"><input type="number" min="0" max="100" step="1" aria-label="${titles[key]}百分比">%</div>
      <input id="${key}" type="range" min="0" max="100" step="1">`
    apply.parentNode.before(row)
    const [number, range] = row.querySelectorAll('input')
    inputs[key] = { number, range }
    number.oninput = range.oninput = event => {
      event.stopPropagation()
      const value = event.target.valueAsNumber
      if (Number.isFinite(value))
        preview({ ...draft, [key]: Math.round(Math.max(0, Math.min(100, value))) })
    }
    number.onblur = () => { number.value = String(draft[key]) }
    number.onfocus = () => number.select()
    number.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); number.blur() } }
  }
  revert.onclick = () => preview(saved)
  defaults.onclick = () => preview(defaultGlass)
  const lock = state => {
    busy = state
    for (const el of document.querySelectorAll('#glass input,#glass button')) el.disabled = state
  }
  const headers = { 'X-VR-UI': '1' }
  async function load() {
    lock(true)
    try {
      const res = await fetch('/api/glass', { headers, signal: AbortSignal.timeout(4000) })
      const value = await res.json()
      if (!res.ok || !validGlass(value)) throw Error()
      saved = value
      ready = true
      apply.textContent = '应用到游戏'
    } catch {
      apply.textContent = '重新连接'
    }
    lock(false)
    preview(saved)
    if (ready && location.hash) {
      const query = new URLSearchParams(location.hash.slice(1))
      const values = Object.fromEntries(glassKeys.map(key => [key, Number(query.get(key) ?? NaN)]))
      if (validGlass(values)) preview(values)
      history.replaceState(null, '', location.pathname)
    }
  }

  apply.onclick = async () => {
    if (busy) return
    if (offline) {
      location.href = 'http://127.0.0.1:5192/#' + new URLSearchParams(draft)
      return
    }
    if (!ready) return load()
    lock(true)
    status('正在应用…')
    try {
      const res = await fetch('/api/glass', {
        method: 'PUT', headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ previous: saved, next: draft }), signal: AbortSignal.timeout(5000),
      })
      const value = await res.json()
      lock(false)
      if (res.status === 409 && validGlass(value)) {
        saved = value
        preview(draft)
        if (!sameGlass(draft, saved)) status('游戏配置有更新。撤销可查看，确认覆盖请再次应用。', 'draft')
        return
      }
      if (!res.ok || !validGlass(value.settings) || !sameGlass(value.settings, draft)) throw Error()
      saved = value.settings
      preview(saved)
      status(value.built ? '已应用到游戏，VR 会自动更新。' : '已保存，下次构建游戏时生效。', 'ok')
    } catch {
      lock(false)
      preview(draft)
      status('未确认写入。已保留预览，请检查本机编辑器后重试。', 'error')
    }
  }
  if (offline) {
    apply.textContent = '在本机编辑器中打开'
    preview(saved)
  } else void load()
}
