import { Watch, Glasses, MapPinned, UsersRound, MessageCircle, Bookmark,
  Camera, SlidersHorizontal, X, ArrowLeft, ChevronRight, Mic, MicOff, Navigation } from 'lucide'
import { button, el, icon } from './controls.mjs'
import { mapView } from './map-view.mjs'
import { watchModel } from './menu.mjs'

const icons = [MapPinned, UsersRound, MessageCircle, Bookmark, Camera, SlidersHorizontal]
export function playerConsole(p, headset) {
  const { canvas, overlayLayer: host } = p.st
  const { ui } = p.district
  const tools = host.querySelector('.townTools')
  tools.hidden = true
  const strip = el(host, 'div', 'townDock')
  const open = button(strip, '打开腕表', toggle, Watch)
  open.title = '腕表 · Tab'
  const area = el(open, 'span', '')
  const xr = button(strip, '进入 VR', async () => {
    try { await headset.start() }
    catch { xr.title = '未能进入 VR，请确认浏览器具有空间追踪权限后重试'; xr.lastChild.textContent = '重试 VR' }
  }, Glasses)
  const pc = p.st.vista && p.st.quality.name === 'pc'
  xr.append(pc ? 'VR · PC 原精度' : 'VR')
  xr.hidden = true
  navigator.xr?.isSessionSupported('immersive-vr').then(ok => {
    p.st.supportsVR = ok
    xr.hidden = !ok
  }).catch(() => {}).finally(showSupport)
  if (!navigator.xr) showSupport()
  function showSupport() {
    if (pc && !p.st.supportsVR) {
      xr.hidden = false
      xr.disabled = true
      xr.lastChild.textContent = 'PC · 未检测到 VR'
      xr.title = '连接 Link，检查 OpenXR 运行时后刷新电脑上的 Chrome'
    }
  }
  const shortcuts = button(strip, '城镇操作', () => { tools.hidden = !tools.hidden }, ChevronRight)
  shortcuts.title = '视点、交通与城镇操作'
  shortcuts.setAttribute('aria-expanded', 'false')
  const sheet = el(host, 'dialog', 'townWatch')
  sheet.setAttribute('aria-label','玩家腕表')
  const top = el(sheet, 'div', 'watchHead')
  const back = button(top, '关闭腕表', () => model.page ? model.go('') : close(), X)
  const heading = el(top, 'strong', '')
  const mic = button(top, '麦克风', () => p.chat?.listen(), MicOff)
  const detail = el(sheet, 'p', 'watchDetail')
  const map = mapView(p,sheet,close)
  const grid = el(sheet, 'div', 'watchGrid')
  const footer = el(sheet, 'div', 'watchFoot')
  const route = el(footer, 'span', '')
  const home = el(footer, 'a', '', '回小屋')
  home.href = '/'
  const model = watchModel(p, false, render, close)
  let revision = '', last = -Infinity
  function close() {
    if (model.page === '地图') p.atlas.close()
    if (sheet.open) sheet.close()
    canvas.focus()
  }
  function render() {
    if (!sheet.open) return
    const { title, choices, page, detail: text } = model.read()
    const live = !!p.talk?.live
    const key = JSON.stringify([title,page,text,live,p.atlas.version,choices.map(c => c.label),ui.destination,!!p.talk?.info.speech])
    if (key === revision) return
    revision = key
    back.replaceChildren(icon(page ? ArrowLeft : X))
    back.setAttribute('aria-label',page ? '返回' : '关闭腕表')
    heading.textContent = title
    detail.textContent = text
    detail.classList.toggle('record',page === '收藏')
    const reading = page === '地图'
    sheet.classList.toggle('mapOpen',reading)
    mic.hidden = reading
    if (reading) { map.refresh(); return }
    grid.replaceChildren()
    grid.classList.toggle('watchHome',!page)
    choices.forEach(({ label, run }, i) => {
      const item = button(grid, label, run, !page ? icons[i] : undefined)
      item.append(label)
    })
    mic.disabled = !p.talk?.info.speech
    mic.replaceChildren(icon(live ? Mic : MicOff))
    mic.setAttribute('aria-pressed', String(live))
    mic.title = mic.disabled ? '语音输入未连接' : live ? '关闭麦克风' : '打开麦克风'
    route.replaceChildren()
    if (ui.destination) route.append(icon(Navigation, 16), ui.destination)
    else route.textContent = 'WASD 行走   ·   拖动环顾   ·   回车聊天'
  }
  function toggle() {
    if (sheet.open) return close()
    p.clear()
    ui.hide()
    tools.hidden = true
    host.classList.remove('townPhoto')
    sheet.showModal()
    revision = ''
    model.go('')
  }
  const dismiss = button(top, '关闭地图', close, X)
  dismiss.className = 'mapClose'
  sheet.onpointermove = event => {
    const rect = sheet.getBoundingClientRect()
    sheet.style.setProperty('--glint', Math.round(event.clientX-rect.left)+'px')
  }
  p.st.showMap = () => {
    if (p.st.renderer.xr.isPresenting) return
    if (!sheet.open) toggle()
    model.go('地图')
  }
  sheet.oncancel = e => { e.preventDefault(); if (model.page) model.go(''); else close() }
  sheet.onclick = e => {
    if (e.target !== sheet) return
    const box = sheet.getBoundingClientRect()
    if (e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom) close()
  }
  canvas.addEventListener('pointerdown', () => { tools.hidden = true }, { signal: p.signal })
  return {
    toggle, get open() { return sheet.open },
    update(ms) {
      if (sheet.open && p.atlas.active) map.draw()
      if (ms-last < 180) return
      last = ms
      const label = p.area
      if (area.textContent !== label) area.textContent = label
      shortcuts.setAttribute('aria-expanded',String(!tools.hidden))
      render()
    },
  }
}
