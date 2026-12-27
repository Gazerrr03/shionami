import * as T from 'three'
import { Search, Mic, X, Square, Layers, Compass, Box, Plus, Minus, Scan, Navigation,
  MapPin, Bus, Route, Store, Home, ArrowUpRight, Globe } from 'lucide'
import { el, button, icon } from './controls.mjs'
import { modes, categories } from './atlas.mjs'
import { miniature } from './miniature.mjs'

export function mapView(p,sheet,close) {
  const nav = p.atlas
  const { ui } = p.district
  const root = el(sheet,'div','mapView')
  const finder = el(root,'div','mapFinder')
  const box = el(finder,'div','mapSearch')
  box.append(icon(Search,18))
  const input = el(box,'input','')
  input.type = 'search'
  input.setAttribute('aria-label','搜索地点')
  input.placeholder = '商店、地名或部分门牌'
  input.autocomplete = 'off'
  const clear = button(box,'清空搜索',() => { nav.search(''); input.focus() },X)
  const voice = button(box,'语音搜索',nav.dictate,Mic)
  voice.className = 'mapVoice'
  voice.disabled = !nav.speech
  if (!nav.speech) voice.title = '本机未启用语音识别'
  const quick = el(finder,'div','mapQuick')
  for (const word of categories) button(quick,word,() => nav.search(word)).append(word)
  const feedback = el(finder,'div','mapFeedback')
  feedback.setAttribute('role','status')
  const results = el(finder,'div','mapResults')
  results.setAttribute('aria-label','匹配地点')
  const more = el(finder,'div','mapMore')
  button(more,'生活圈',() => { close(); ui.show() },Route).append('生活圈')
  button(more,'公共交通',() => { close(); ui.transport() },Bus).append('公共交通')
  const viewport = el(root,'div','mapViewport')
  const tabs = el(viewport,'div','mapTabs')
  for (const [i,name] of modes.entries())
    button(tabs,name,() => nav.modeTo(name),[Layers,Compass,Box][i]).append(name)
  const scene = new T.Scene(), camera = new T.OrthographicCamera(-1,1,1,-1,.01,12)
  camera.position.z = 4
  const canvas = el(viewport,'canvas','mapCanvas')
  const zoom = el(viewport,'div','mapZoom')
  button(zoom,'放大',() => resize(1.4),Plus)
  button(zoom,'缩小',() => resize(1/1.4),Minus)
  button(zoom,'全町',() => { p.table.overview(); draw(true) },Globe)
  button(zoom,'回正',() => { p.table.fit(); draw(true) },Scan)
  for (const control of zoom.children) control.title = control.getAttribute('aria-label')
  const scale = el(viewport,'span','mapScale')
  const hint = el(viewport,'span','mapHint')
  const trip = el(viewport,'div','mapPlan')
  const info = el(trip,'div','')
  const name = el(info,'strong','')
  const summary = el(info,'span','')
  const end = button(trip,'结束导航',() => { ui.endTrip(); refresh() },X)
  end.title = '结束导航'
  const mark = button(trip,'标记路线',() => { if (nav.mark()) close() },Navigation)
  mark.className = 'mapMark'
  mark.append('标记路线')

  input.oninput = e => { if (!e.isComposing && input.value !== nav.query) nav.search(input.value) }
  input.oncompositionend = () => nav.search(input.value)
  input.onkeydown = e => {
    if (e.isComposing) return
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      nav.step(e.key === 'ArrowDown' ? 1 : -1)
    } else if (e.key === 'Enter') {
      e.preventDefault()
      mark.click()
    }
  }
  let drag
  canvas.onpointerdown = e => {
    if (drag || e.button) return
    canvas.setPointerCapture(e.pointerId)
    drag = e
  }
  canvas.onlostpointercapture = () => { drag = null }
  canvas.onpointermove = e => {
    if (!drag || e.pointerId !== drag.pointerId) return
    const size = Math.min(canvas.clientWidth,canvas.clientHeight)
    p.table.drag((e.clientX-drag.clientX)*2.33/size,(e.clientY-drag.clientY)*2.33/size,e.shiftKey)
    drag = e
    draw(true)
  }
  canvas.onwheel = e => {
    e.preventDefault()
    resize(Math.exp(-T.MathUtils.clamp(e.deltaY,-200,200)*.002))
  }
  function resize(factor) { p.table.resize(factor); draw(true) }
  let renderer, width, height, lastView, generation = -1, picked
  function draw(force = false) {
    const w = canvas.clientWidth, h = canvas.clientHeight
    if (!w || !h || !nav.active) return
    // The map renders on demand. Street rendering and the XR session keep
    // their own size, framebuffer, colour management and postprocessing.
    renderer ??= new T.WebGLRenderer({canvas, antialias:true, alpha:true, powerPreference:'low-power'})
    const k = 1.165 / Math.min(w,h)
    if (w !== width || h !== height) {
      width = w
      height = h
      renderer.setPixelRatio(Math.min(2,devicePixelRatio))
      renderer.setSize(w,h,false)
      force = true
    }
    const table = p.table ??= miniature(p)
    if (table.board.parent !== scene) {
      scene.add(table.board)
      table.board.position.set(0,0,0)
      table.board.rotation.set(0,0,0)
      table.board.scale.setScalar(1)
      force = true
    }
    const view = [nav.version,...p.st.camera.quaternion.toArray(),...p.feet].join(',')
    if (!force && view === lastView) return
    lastView = view
    table.update()
    // Let the foreshortened board use the width of the landscape panel.
    const frame = nav.mode === '沙盘' ? Math.max(1.165/w,k*Math.min(1,.25+Math.sin(table.tilt)*.8)) : k
    Object.assign(camera,{left:-frame*w,right:frame*w,top:frame*h,bottom:-frame*h})
    camera.updateProjectionMatrix()
    renderer.render(scene,camera)
    const degrees = Math.round(T.MathUtils.radToDeg(table.bearing)+360)%360
    scale.textContent = '半径 ' + Math.round(table.radius) + ' m' + (nav.mode === '罗盘' ? '  ·  ' + degrees + '°' : '')
  }
  function refresh() {
    if (generation !== nav.generation) {
      generation = nav.generation
      if (input.value !== nav.query) input.value = nav.query
      clear.hidden = !nav.query
      for (const q of quick.children) q.setAttribute('aria-pressed',String(q.textContent === nav.query))
      const list = document.createDocumentFragment()
      nav.places.forEach((s,i) => {
        const row = button(list,s.name,() => nav.select(i))
        row.append(icon(s.kind === 'home' ? Home : s.words.includes('商店') ? Store : MapPin,18))
        const text = el(row,'span','')
        el(text,'strong','',s.name)
        el(text,'small','',[s.type,s.district,s.district && s.id].filter(Boolean).join(' · '))
        el(row,'small','',Math.round(s.metres) + ' m')
        row.append(icon(ArrowUpRight,15))
      })
      results.replaceChildren(list)
      results.scrollTop = 0
      picked = null
    }
    const row = results.children[nav.cursor]
    if (row !== picked) {
      picked?.removeAttribute('aria-pressed')
      picked = row
      row?.setAttribute('aria-pressed','true')
      row?.scrollIntoView({block:'nearest'})
    }
    voice.setAttribute('aria-label',nav.listening ? '取消收音' : '语音搜索')
    if (nav.speech) voice.title = nav.listening ? '取消收音' : '说出地点或类别'
    voice.setAttribute('aria-pressed',String(nav.listening))
    voice.replaceChildren(icon(nav.listening ? Square : Mic,19))
    const count = nav.query ? '匹配到 ' + nav.places.length + ' 处' : '附近地点'
    const order = nav.query ? '匹配度和步行时间' : '步行时间'
    feedback.textContent = nav.status || count + (Number.isFinite(nav.selected?.seconds) ? ' · 按' + order + '排序' : '')
    for (const [i,tab] of Array.from(tabs.children).entries())
      tab.setAttribute('aria-pressed',String(modes[i] === nav.mode))
    canvas.setAttribute('aria-label','風待町' + nav.mode + '地图')
    hint.textContent = nav.mode === '沙盘' ? '拖动旋转 · ⇧ 拖动平移' : nav.mode === '罗盘' ? '朝向在上 · 拖动平移' : '北向在上 · 拖动平移'
    name.textContent = nav.selected?.name ?? p.area
    summary.textContent = nav.summary
    mark.disabled = !Number.isFinite(nav.selected?.seconds)
    end.hidden = !ui.destination
    draw(true)
  }
  p.signal.addEventListener('abort', () => renderer?.dispose(), {once:true})
  return { refresh, draw }
}
