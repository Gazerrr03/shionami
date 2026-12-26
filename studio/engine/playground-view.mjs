// Offline Playground workspace sitting parallel to Explorer (文件管理器) and Viewer (阅览器).
// Features a collapsible left module sidebar switching between:
//   1. 角色与召回 (character): Macro modes [动作与表情预览 | Agent 召回测试], big idle-first 3D stage
//      with in-viewport model selector, prompt suggestions + dialog, and right Trace sidebar.
//   2. 总谱与对比 (craft): Offline articulation JSON editor & A/B model output comparison with curves.
//   3. Agent Trace (trace): Offline deterministic spatial inspection blueprint replay.
import { renderTraceBlueprint } from './blueprint.mjs'
import { icon } from './icons.mjs'

const SIDEBAR_KEY = 'shionami.engine.pgSidebar.v1'

function el(parent, tag, text, cls) {
  const e = document.createElement(tag)
  if (text != null) e.textContent = text
  if (cls) e.className = cls
  parent.append(e)
  return e
}

function iconBtn(parent, icoName, label, cls = 'pill-btn', size = 12) {
  const b = el(parent, 'button', null, cls)
  b.type = 'button'
  b.append(icon(icoName, size))
  if (label) el(b, 'span', label)
  return b
}

function svgEl(parent, tag, attrs = {}) {
  const e = document.createElementNS('http://www.w3.org/2000/svg', tag)
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v))
  parent.append(e)
  return e
}

function evalTrack(track, t, dur) {
  const duration = Math.max(0.1, Number(dur || 2))
  const delay = (Number(track.delayMs) || 0) / 1000
  const u = (t - delay) / duration
  if (u <= 0 || u >= 1) return 0
  const [e0, e1, e2, e3] = Array.isArray(track.envelope) && track.envelope.length === 4 ? track.envelope : [0, 0.2, 0.75, 1]
  const smooth = x => { const c = Math.max(0, Math.min(1, x)); return c * c * (3 - 2 * c) }
  let env = 0
  if (u <= e0 || u >= e3) env = 0
  else if (u < e1) env = e1 > e0 ? smooth((u - e0) / (e1 - e0)) : 1
  else if (u <= e2) env = 1
  else env = e3 > e2 ? smooth((e3 - u) / (e3 - e2)) : 0
  const base = Number(track.value) || 0
  const wave = track.wave ? (Number(track.wave.amp) || 0) * Math.sin(u * Math.PI * 2 * (Number(track.wave.cycles) || 1)) : 0
  return (base + wave) * env
}

const CURVE_COLORS = ['#0d7a6e', '#236fe0', '#c97f0a', '#c93b30', '#7c5cdb', '#1e8f5f']

function renderCurveChart(host, motion) {
  host.replaceChildren()
  if (!motion?.tracks?.length) {
    el(host, 'div', '运行校验后显示解剖学曲线与随动滞后波形', 'pgEmptySmall')
    return null
  }
  const dur = Math.max(0.1, Number(motion.seconds) || 2)
  const w = 640, h = 84, padL = 36, padR = 12, padT = 8, padB = 16
  const innerW = w - padL - padR, innerH = h - padT - padB
  const samples = 100
  let maxAbs = 15
  const series = motion.tracks.map(tr => {
    const pts = []
    for (let i = 0; i <= samples; i++) {
      const t = (i / samples) * dur
      const v = evalTrack(tr, t, dur)
      if (Math.abs(v) > maxAbs) maxAbs = Math.abs(v)
      pts.push([t, v])
    }
    return { track: tr, pts }
  })
  maxAbs = Math.ceil(maxAbs / 5) * 5

  const svg = svgEl(host, 'svg', { viewBox: `0 0 ${w} ${h}`, class: 'pgCurveSvg', preserveAspectRatio: 'none' })
  const yOf = v => padT + innerH / 2 - (v / maxAbs) * (innerH / 2)
  const xOf = t => padL + (t / dur) * innerW

  svgEl(svg, 'line', { x1: padL, y1: yOf(0), x2: w - padR, y2: yOf(0), class: 'pgCurveZero' })
  const topLbl = svgEl(svg, 'text', { x: 4, y: padT + 8, class: 'pgCurveAxis' })
  topLbl.textContent = `+${maxAbs}°`
  const botLbl = svgEl(svg, 'text', { x: 4, y: h - padB, class: 'pgCurveAxis' })
  botLbl.textContent = `-${maxAbs}°`
  const endLbl = svgEl(svg, 'text', { x: w - padR - 26, y: h - 3, class: 'pgCurveAxis' })
  endLbl.textContent = `${dur.toFixed(1)}s`

  series.forEach(({ track, pts }, idx) => {
    const color = CURVE_COLORS[idx % CURVE_COLORS.length]
    const d = pts.map(([t, v], i) => `${i ? 'L' : 'M'} ${xOf(t).toFixed(1)} ${yOf(v).toFixed(1)}`).join(' ')
    svgEl(svg, 'path', {
      d,
      fill: 'none',
      stroke: color,
      'stroke-width': track.role === 'primary' ? 2.1 : 1.5,
      'stroke-dasharray': track.role === 'secondary' ? '4 2.5' : 'none',
    })
  })
  const playhead = svgEl(svg, 'line', { x1: xOf(0), y1: padT, x2: xOf(0), y2: h - padB, class: 'pgPlayhead' })
  const legend = el(host, 'div', null, 'pgCurveLegend')
  series.forEach(({ track }, idx) => {
    const chip = el(legend, 'span', null, 'pgLegendItem')
    const dot = el(chip, 'i', null, 'pgLegendDot')
    dot.style.background = CURVE_COLORS[idx % CURVE_COLORS.length]
    el(chip, 'span', `${track.group}.${track.channel}` + (track.role === 'secondary' ? ` (${track.delayMs ?? 0}ms)` : ''))
  })
  return nextT => {
    const x = xOf(Math.max(0, Math.min(dur, nextT))).toFixed(1)
    playhead.setAttribute('x1', x)
    playhead.setAttribute('x2', x)
  }
}

const MODULES = [
  { id: 'character', ico: 'sparkles', label: '角色与召回', desc: '动作表情预览 & Agent 召回' },
  { id: 'craft', ico: 'split', label: '总谱与对比', desc: 'articulation A/B 体检与试演' },
  { id: 'trace', ico: 'nodes', label: 'Agent Trace', desc: '离线空间巡检蓝图链路' },
]

const STATUS_LABELS = {
  pass: '通过',
  'soft-repaired': '已软修复',
  retry: '建议重试',
  fallback: '兜底降级',
}

export function createPlaygroundController(host, { api, getCharacterModels }) {
  let activeModule = 'character' // 'character' | 'craft' | 'trace'
  let sidebarCollapsed = false
  try { sidebarCollapsed = localStorage.getItem(SIDEBAR_KEY) === '1' } catch { /* ignore */ }

  let library = null
  let samples = null

  // Shared model selector
  let modelList = []
  let selectedModelPath = ''

  // Module 1: 角色与召回
  let charMode = 'preview' // 'preview' | 'recall'
  let previewTab = 'motions' // 'motions' | 'expressions'
  let selectedMotion = null
  let selectedExpression = null
  let enableMotion = true
  let enableExpression = true
  let promptText = ''
  let recallHistory = []
  let activeRecall = null

  // Module 2: 总谱与对比
  let compareMode = false
  let retryCount = 0
  let editorA = ''
  let editorB = ''
  let craftResult = null
  let compareResult = null
  let activePreviewSlot = 'a'
  let craftMotionPreview = null

  // Shared 3D stage lifecycle
  let stageAbort = null
  let stageCtrl = null
  let traceAbort = null
  let cameraPreset = 'full'
  let stageCanvasHost = null
  let statusPillEl = null
  let curveUpdater = null
  let curveHostEl = null

  function refreshModels() {
    modelList = getCharacterModels?.() ?? []
    if (!selectedModelPath || !modelList.some(m => m.path === selectedModelPath)) {
      const preferred = modelList.find(m => /avatar\.glb$/i.test(m.path)) ?? modelList[0]
      selectedModelPath = preferred?.path ?? ''
    }
  }

  function currentModelFile() {
    return modelList.find(m => m.path === selectedModelPath) ?? modelList[0] ?? null
  }

  function destroyStage() {
    if (stageAbort) stageAbort.abort()
    stageAbort = null
    stageCtrl = null
    curveUpdater = null
  }

  function destroyTrace() {
    if (traceAbort) traceAbort.abort()
    traceAbort = null
  }

  async function ensureData() {
    const [lib, smp] = await Promise.all([
      library ? Promise.resolve(library) : api('/api/playground/library'),
      samples ? Promise.resolve(samples) : api('/api/playground/samples'),
    ])
    library = lib
    samples = smp
    refreshModels()
    if (!selectedMotion && library.clips?.[0]) selectedMotion = { source: 'clip', item: library.clips[0] }
    if (!selectedExpression && library.expressionPresets?.[0]) selectedExpression = { source: 'preset', item: library.expressionPresets[0] }
    if (!editorA && samples.drafts?.[0]) editorA = JSON.stringify(samples.drafts[0].draft, null, 2)
    if (!editorB && samples.drafts?.[1]) editorB = JSON.stringify(samples.drafts[1].draft, null, 2)
  }

  function safeParseJson(text, label) {
    try { return { ok: true, value: JSON.parse(text) } }
    catch (e) { return { ok: false, error: `${label} JSON 解析失败：${e.message}` } }
  }

  function setSidebarCollapsed(next) {
    sidebarCollapsed = Boolean(next)
    try { localStorage.setItem(SIDEBAR_KEY, sidebarCollapsed ? '1' : '0') } catch { /* ignore */ }
    shell.classList.toggle('pg-sidebar-collapsed', sidebarCollapsed)
    renderSidebarToggle()
  }

  function applyCurrentToStage() {
    if (!stageCtrl) return
    if (activeModule === 'craft') {
      stageCtrl.setExpression({ preset: 'neutral', skill: null })
      stageCtrl.setMotion(craftMotionPreview ?? null, { autoPlay: true })
      updateStageBadge()
      return
    }
    if (charMode === 'preview') {
      if (selectedMotion) {
        if (selectedMotion.source === 'clip') {
          stageCtrl.playClip(selectedMotion.item.clip, {
            loopOnce: !selectedMotion.item.loop,
            timeScale: selectedMotion.item.timeScale || 1,
          })
        } else if (selectedMotion.source === 'draft') {
          stageCtrl.setMotion(selectedMotion.item.motion, { autoPlay: true })
        } else {
          stageCtrl.setMotion(selectedMotion.item, { autoPlay: true })
        }
      }
      if (selectedExpression) {
        stageCtrl.setExpression(selectedExpression.source === 'skill'
          ? { preset: 'neutral', skill: selectedExpression.item }
          : { preset: selectedExpression.item.id, skill: null })
      }
    } else if (activeRecall) {
      applyRecallToStage(activeRecall)
      return
    }
    updateStageBadge()
  }

  function applyRecallToStage(result) {
    if (!stageCtrl) return
    if (result.enableExpression && result.expression) {
      stageCtrl.setExpression(result.expression.skill
        ? { preset: result.expression.preset || 'neutral', skill: result.expression.skill }
        : { preset: result.expression.preset || 'neutral', skill: null })
    } else {
      stageCtrl.setExpression({ preset: 'neutral', skill: null })
    }

    if (result.enableMotion && result.motion) {
      const sel = result.motion.selected ?? {}
      if (result.motion.action === 'stop') {
        stageCtrl.reset()
      } else {
        const baseClip = sel.base ? library?.clips?.find(c => c.id === sel.base) : null
        const procId = sel.head || sel.accent || sel.upper
        const proc = procId ? library?.motions?.find(m => m.id === procId) : null
        if (baseClip) {
          stageCtrl.playClip(baseClip.clip, { loopOnce: false, timeScale: baseClip.timeScale || 1 })
          if (proc) stageCtrl.setMotion(proc, { autoPlay: true })
        } else if (proc) {
          stageCtrl.playClip('DeepSeek | Listening', { loopOnce: false })
          stageCtrl.setMotion(proc, { autoPlay: true })
        } else {
          stageCtrl.setMotion(null)
        }
      }
    } else {
      stageCtrl.setMotion(null)
    }
    updateStageBadge()
  }

  function updateStageBadge() {
    if (!statusPillEl) return
    const parts = []
    if (activeModule === 'craft') {
      parts.push(craftMotionPreview ? `试演：${craftMotionPreview.name || craftMotionPreview.id}` : '默认待机 (idle)')
    } else if (charMode === 'preview') {
      if (selectedMotion) parts.push(`动作：${selectedMotion.item.name || selectedMotion.item.motion?.name || selectedMotion.item.id}`)
      if (selectedExpression) parts.push(`表情：${selectedExpression.item.label || selectedExpression.item.intent || selectedExpression.item.id}`)
    } else if (activeRecall) {
      if (activeRecall.enableMotion) {
        const sel = Object.values(activeRecall.motion?.selected ?? {})
        parts.push(`动作：${sel.length ? sel.join(' + ') : (activeRecall.motion?.escalate?.length ? '待慢环编排' : '待机')}`)
      }
      if (activeRecall.enableExpression) {
        const ex = activeRecall.expression
        parts.push(`表情：${ex?.skill ? ex.skill.intent : (ex?.presetLabel || '平静')}`)
      }
    } else {
      parts.push('默认待机 (idle)')
    }
    statusPillEl.textContent = parts.join(' · ')
  }

  async function mountStage(container) {
    destroyStage()
    const file = currentModelFile()
    container.replaceChildren()
    if (!file) {
      el(container, 'div', '当前项目尚未挂载角色模型 (.glb)', 'pgEmptySmall')
      return
    }
    const loading = el(container, 'div', `正在载入 ${file.title}…`, 'pgStageLoading')
    stageAbort = new AbortController()
    try {
      const { articulationPreview } = await import('/viewport.mjs')
      if (stageAbort.signal.aborted) return
      const ctrl = await articulationPreview(container, file, stageAbort.signal, {
        onTick({ time }) { curveUpdater?.(time) },
      })
      if (stageAbort.signal.aborted) return
      loading.remove()
      stageCtrl = ctrl
      ctrl.setCameraPreset(cameraPreset)
      applyCurrentToStage()
    } catch (e) {
      if (!stageAbort?.signal.aborted) loading.textContent = '模型加载失败：' + e.message
    }
  }

  function renderViewportChrome(parent, { compactCams = false } = {}) {
    const vp = el(parent, 'div', null, 'pgViewportStage')
    stageCanvasHost = el(vp, 'div', null, 'pgStageHost')

    const modelWrap = el(vp, 'label', null, 'pgModelSelectWrap')
    modelWrap.append(icon('cube', 12))
    const sel = el(modelWrap, 'select', null, 'pgModelSelect')
    sel.title = '选择要测试的角色模型'
    for (const m of modelList) {
      const opt = el(sel, 'option', m.title || m.path.split('/').pop())
      opt.value = m.path
      if (m.path === selectedModelPath) opt.selected = true
    }
    sel.onchange = () => {
      selectedModelPath = sel.value
      mountStage(stageCanvasHost)
    }

    const cams = compactCams
      ? [['full', '全身'], ['tail', '尾巴'], ['back', '背面']]
      : [['full', '全身'], ['face', '脸部'], ['tail', '尾巴'], ['back', '背面']]
    const camWrap = el(vp, 'div', null, 'pgCamPills segmented')
    for (const [id, label] of cams) {
      const b = el(camWrap, 'button', label, cameraPreset === id ? 'active' : '')
      b.type = 'button'
      b.onclick = () => {
        cameraPreset = id
        camWrap.querySelectorAll('button').forEach(x => x.classList.toggle('active', x === b))
        stageCtrl?.setCameraPreset(id)
      }
    }

    const bottomHud = el(vp, 'div', null, 'pgViewportHud')
    statusPillEl = el(bottomHud, 'span', '默认待机 (idle)', 'pgTelemetryPill')
    const hudBtns = el(bottomHud, 'div', null, 'pgHudBtns')
    iconBtn(hudBtns, 'play', '重播', 'pgHudBtn', 11).onclick = () => applyCurrentToStage()
    iconBtn(hudBtns, 'reset', '待机', 'pgHudBtn', 11).onclick = () => {
      stageCtrl?.reset()
      if (statusPillEl) statusPillEl.textContent = '默认待机 (idle)'
    }
    return vp
  }

  // Root responsive shell: Collapsible Left Module Sidebar + Main Module Area
  host.replaceChildren()
  const shell = el(host, 'div', null, 'pgLayout' + (sidebarCollapsed ? ' pg-sidebar-collapsed' : ''))

  const moduleRail = el(shell, 'aside', null, 'panel glass-panel pgModRail')
  const railHead = el(moduleRail, 'div', null, 'panelHeader')
  el(railHead, 'span', 'Playground', 'panelTitle')
  const collapseInRailBtn = el(railHead, 'button', null, 'icon-btn mini')
  collapseInRailBtn.type = 'button'
  collapseInRailBtn.title = '收起模块栏'
  collapseInRailBtn.append(icon('sidebarLeft', 13))
  collapseInRailBtn.onclick = () => setSidebarCollapsed(true)
  const railBody = el(moduleRail, 'div', null, 'panelBody pgModList')

  const mainWrap = el(shell, 'div', null, 'pgMainArea')
  const expandBtnHolder = el(mainWrap, 'div', null, 'pgExpandSlot')
  const moduleContent = el(mainWrap, 'div', null, 'pgModuleContent')

  function renderSidebarToggle() {
    expandBtnHolder.replaceChildren()
    if (!sidebarCollapsed) return
    const b = el(expandBtnHolder, 'button', null, 'pill-btn pgExpandBtn')
    b.type = 'button'
    b.title = '展开 Playground 模块栏'
    b.append(icon('sidebarLeft', 13))
    el(b, 'span', '模块')
    b.onclick = () => setSidebarCollapsed(false)
  }

  function renderModuleRail() {
    railBody.replaceChildren()
    el(railBody, 'div', '试验模块', 'treeHeading')
    for (const mod of MODULES) {
      const b = el(railBody, 'button', null, 'pgModBtn' + (activeModule === mod.id ? ' active' : ''))
      b.type = 'button'
      b.append(icon(mod.ico, 14))
      const meta = el(b, 'div', null, 'pgModMeta')
      el(meta, 'b', mod.label)
      el(meta, 'small', mod.desc)
      b.onclick = () => {
        if (activeModule === mod.id) return
        activeModule = mod.id
        render()
      }
    }
    if (activeModule === 'craft' && samples?.drafts?.length) {
      const sec = el(railBody, 'div', null, 'treeSection')
      el(sec, 'div', '模型输出样本', 'treeHeading')
      for (const s of samples.drafts) {
        const b = el(sec, 'button', null, 'pgPresetBtn')
        b.type = 'button'
        el(b, 'b', s.label)
        el(b, 'small', s.note)
        b.onclick = () => {
          if (compareMode && activePreviewSlot === 'b') editorB = JSON.stringify(s.draft, null, 2)
          else editorA = JSON.stringify(s.draft, null, 2)
          runCraft({ save: false }).then(() => renderCraftEditorsSync())
        }
      }
    }
  }

  // ---- Module 1: 角色与召回 ----
  let traceBodyEl = null
  let historyListEl = null

  async function submitRecall(text) {
    const q = String(text ?? '').trim()
    if (!q) return
    promptText = q
    const result = await api('/api/playground/recall', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: q, enableMotion, enableExpression }),
    })
    activeRecall = result
    recallHistory = [{ text: q, result }, ...recallHistory].slice(0, 12)
    applyRecallToStage(result)
    renderRecallTrace(traceBodyEl)
    renderRecallHistory(historyListEl)
  }

  function renderPreviewInspector(inspBody, inspMeta) {
    inspBody.replaceChildren()
    if (previewTab === 'motions' && selectedMotion) {
      const m = selectedMotion.item
      inspMeta.textContent = selectedMotion.source === 'clip' ? '内嵌片段' : selectedMotion.source === 'draft' ? '本地草稿' : '程序动作'
      const card = el(inspBody, 'div', null, 'inspCard')
      el(card, 'h3', m.name || m.motion?.name || m.id)
      const kv = el(card, 'dl', null, 'inspKv')
      const add = (k, v) => { if (v != null && v !== '') { el(kv, 'dt', k); el(kv, 'dd', String(v)) } }
      if (selectedMotion.source === 'clip') {
        add('ID / 片段', `${m.id} · ${m.clip}`)
        add('循环', m.loop ? '是' : '单次播放')
        add('时长', `${m.seconds ?? '—'} s`)
      } else {
        const data = selectedMotion.source === 'draft' ? m.motion : m
        add('ID', data.id)
        add('槽位', data.slot || '—')
        add('分类', data.category || data.kind)
        add('时长', `${data.seconds ?? '—'} s`)
        add('配合表情', data.expression || 'neutral')
        add('意图', data.agent?.intent || '—')
        add('标签', (data.agent?.tags ?? []).join('、') || '—')
      }
      const data = selectedMotion.source === 'draft' ? m.motion : m
      if (data.tracks?.length) {
        const tc = el(inspBody, 'div', null, 'inspCard')
        el(tc, 'h3', `驱动轨道 (${data.tracks.length})`)
        el(tc, 'pre', JSON.stringify(data.tracks, null, 2), 'pgCodeBlock')
      }
    } else if (previewTab === 'expressions' && selectedExpression) {
      const ex = selectedExpression.item
      inspMeta.textContent = selectedExpression.source === 'skill' ? '微表情技能' : '表情预设'
      const card = el(inspBody, 'div', null, 'inspCard')
      el(card, 'h3', ex.intent || ex.label || ex.id)
      const kv = el(card, 'dl', null, 'inspKv')
      const add = (k, v) => { if (v != null && v !== '') { el(kv, 'dt', k); el(kv, 'dd', String(v)) } }
      add('ID', ex.id)
      if (selectedExpression.source === 'skill') {
        add('来源', ex.source || 'expressions.json')
        add('时长区间', Array.isArray(ex.duration) ? `${ex.duration[0]}～${ex.duration[1]}s` : ex.duration)
        add('触发例句', (ex.user ?? []).slice(0, 6).join(' / '))
        add('否定词', (ex.avoid ?? []).slice(0, 6).join(' / '))
        const bc = el(inspBody, 'div', null, 'inspCard')
        el(bc, 'h3', `节拍关键帧 (${ex.beats?.length ?? 0})`)
        el(bc, 'pre', JSON.stringify(ex.beats ?? [], null, 2), 'pgCodeBlock')
      } else {
        add('触发词示例', (ex.keywords ?? []).join(' / ') || '默认静止')
      }
    } else {
      inspMeta.textContent = '属性'
      el(inspBody, 'div', '从左侧选择一个动作或表情在中央视窗直接预览。', 'emptyTreeNote')
    }
  }

  function renderRecallTrace(target) {
    if (!target) return
    target.replaceChildren()
    if (!activeRecall) {
      el(target, 'div', '在下方对话框输入 Prompt，或点击建议词，这里会实时展示完整召回 Trace。', 'emptyTreeNote')
      return
    }
    for (const s of activeRecall.trace ?? []) {
      const card = el(target, 'div', null, `pgTraceCard status-${s.status || 'ok'}`)
      const head = el(card, 'div', null, 'pgTraceHead')
      el(head, 'span', s.step.toUpperCase(), 'bpBadge')
      el(head, 'b', s.title)
      if (s.detail && !s.detail.skipped) {
        const pre = el(card, 'pre', JSON.stringify(s.detail, null, 2), 'pgCodeBlock')
        pre.style.maxHeight = '160px'
      }
    }
    if (activeRecall.motion?.escalate?.length) {
      const esc = activeRecall.motion.escalate[0]
      const ec = el(target, 'div', null, 'pgTraceCard status-warn')
      el(ec, 'div', null, 'pgTraceHead').append(el(document.createElement('b'), 'span', `慢环披露：${esc.group}`))
      el(ec, 'div', `锁定：${(esc.schema?.locked ?? []).join(', ')} · 参考：${esc.fewShots.map(f => f.id).join('、')}`, 'inspNote')
      el(ec, 'pre', JSON.stringify(esc.schema, null, 2), 'pgCodeBlock')
    }
  }

  function renderRecallHistory(target) {
    if (!target) return
    target.replaceChildren()
    for (const h of recallHistory.slice(0, 5)) {
      const chip = el(target, 'button', h.text, 'pgHistItem')
      chip.type = 'button'
      chip.onclick = () => {
        activeRecall = h.result
        applyRecallToStage(h.result)
        renderRecallTrace(traceBodyEl)
      }
    }
  }

  function renderCharacterModule() {
    const wrap = el(moduleContent, 'div', null, 'pgModWrap')
    const topBar = el(wrap, 'div', null, 'glass-panel pgSubBar')
    const modeSeg = el(topBar, 'div', null, 'segmented')
    for (const [id, ico, label] of [
      ['preview', 'play', '动作与表情预览'],
      ['recall', 'sparkles', 'Agent 召回测试'],
    ]) {
      const b = iconBtn(modeSeg, ico, label, charMode === id ? 'active' : '', 12)
      b.onclick = () => { if (charMode !== id) { charMode = id; render() } }
    }

    const right = el(topBar, 'div', null, 'pgTopRight')
    if (charMode === 'recall') {
      const mToggle = el(right, 'label', null, 'pgModuleToggle' + (enableMotion ? ' on' : ''))
      const mCb = el(mToggle, 'input'); mCb.type = 'checkbox'; mCb.checked = enableMotion
      mCb.onchange = () => { enableMotion = mCb.checked; mToggle.classList.toggle('on', enableMotion); if (promptText.trim()) submitRecall(promptText) }
      el(mToggle, 'span', '启用动作')

      const eToggle = el(right, 'label', null, 'pgModuleToggle' + (enableExpression ? ' on' : ''))
      const eCb = el(eToggle, 'input'); eCb.type = 'checkbox'; eCb.checked = enableExpression
      eCb.onchange = () => { enableExpression = eCb.checked; eToggle.classList.toggle('on', enableExpression); if (promptText.trim()) submitRecall(promptText) }
      el(eToggle, 'span', '启用表情')
    } else {
      el(right, 'span', '默认待机 (idle) · 手臂自然放下', 'pgSubtleInline')
    }

    if (charMode === 'preview') {
      const grid = el(wrap, 'div', null, 'pgGrid pgPreviewGrid')

      const left = el(grid, 'aside', null, 'panel glass-panel pgPane')
      const lHead = el(left, 'div', null, 'panelHeader')
      const tabSeg = el(lHead, 'div', null, 'segmented')
      const mTab = el(tabSeg, 'button', '动作', previewTab === 'motions' ? 'active' : '')
      const eTab = el(tabSeg, 'button', '表情', previewTab === 'expressions' ? 'active' : '')
      mTab.onclick = () => { previewTab = 'motions'; render() }
      eTab.onclick = () => { previewTab = 'expressions'; render() }
      const lBody = el(left, 'div', null, 'panelBody pgScrollList')

      const center = el(grid, 'main', null, 'panel glass-panel pgPane pgStagePane')
      renderViewportChrome(center)

      const insp = el(grid, 'aside', null, 'panel glass-panel pgPane')
      const rHead = el(insp, 'div', null, 'panelHeader')
      el(rHead, 'span', '参数详情', 'panelTitle')
      const rMeta = el(rHead, 'small', '属性')
      const rBody = el(insp, 'div', null, 'panelBody')

      if (previewTab === 'motions') {
        const clipSec = el(lBody, 'div', null, 'treeSection')
        el(clipSec, 'div', `烘焙循环（原地 · ${library?.clips?.length ?? 0}）`, 'treeHeading')
        for (const c of library?.clips ?? []) {
          const b = el(clipSec, 'button', null, 'pgLibItem' + (selectedMotion?.source === 'clip' && selectedMotion.item.id === c.id ? ' active' : ''))
          b.type = 'button'
          el(b, 'b', c.name || c.id)
          el(b, 'small', `${c.id} · 原地循环`)
          b.onclick = () => {
            selectedMotion = { source: 'clip', item: c }
            applyCurrentToStage()
            renderPreviewInspector(rBody, rMeta)
            lBody.querySelectorAll('.pgLibItem').forEach(x => x.classList.toggle('active', x === b))
          }
        }
        const procSec = el(lBody, 'div', null, 'treeSection')
        el(procSec, 'div', `核心程序动作 (${library?.motions?.length ?? 0})`, 'treeHeading')
        for (const m of library?.motions ?? []) {
          const b = el(procSec, 'button', null, 'pgLibItem' + (selectedMotion?.source === 'motion' && selectedMotion.item.id === m.id ? ' active' : ''))
          b.type = 'button'
          el(b, 'b', m.name || m.id)
          el(b, 'small', `${m.slot || 'head'} · ${m.seconds}s`)
          b.onclick = () => {
            selectedMotion = { source: 'motion', item: m }
            applyCurrentToStage()
            renderPreviewInspector(rBody, rMeta)
            lBody.querySelectorAll('.pgLibItem').forEach(x => x.classList.toggle('active', x === b))
          }
        }
        if (library?.drafts?.length) {
          const draftSec = el(lBody, 'div', null, 'treeSection')
          el(draftSec, 'div', `本地草稿 (${library.drafts.length})`, 'treeHeading')
          for (const d of library.drafts) {
            const b = el(draftSec, 'button', null, 'pgLibItem' + (selectedMotion?.source === 'draft' && selectedMotion.item.id === d.id ? ' active' : ''))
            b.type = 'button'
            el(b, 'b', d.motion?.name || d.id)
            el(b, 'small', `${d.motion?.slot || 'accent'} · ${d.motion?.seconds || 0}s`)
            b.onclick = () => {
              selectedMotion = { source: 'draft', item: d }
              applyCurrentToStage()
              renderPreviewInspector(rBody, rMeta)
              lBody.querySelectorAll('.pgLibItem').forEach(x => x.classList.toggle('active', x === b))
            }
          }
        }
        if (library?.shelved?.legacyMotions) {
          el(lBody, 'div', `已悬置 ${library.shelved.legacyMotions} 个旧骨架程序动作，待按解剖学新规范重做。`, 'emptyTreeNote')
        }
      } else {
        const presetSec = el(lBody, 'div', null, 'treeSection')
        el(presetSec, 'div', `核心表情 (${library?.expressionPresets?.length ?? 0})`, 'treeHeading')
        for (const p of library?.expressionPresets ?? []) {
          const b = el(presetSec, 'button', null, 'pgLibItem' + (selectedExpression?.source === 'preset' && selectedExpression.item.id === p.id ? ' active' : ''))
          b.type = 'button'
          el(b, 'b', p.label)
          el(b, 'small', p.role || p.id)
          b.onclick = () => {
            selectedExpression = { source: 'preset', item: p }
            applyCurrentToStage()
            renderPreviewInspector(rBody, rMeta)
            lBody.querySelectorAll('.pgLibItem').forEach(x => x.classList.toggle('active', x === b))
          }
        }
        if (library?.shelved?.legacySkills) {
          el(lBody, 'div', `已悬置 ${library.shelved.legacySkills} 个旧草稿微表情，待重新设计后接入。`, 'emptyTreeNote')
        }
      }

      renderPreviewInspector(rBody, rMeta)
      mountStage(stageCanvasHost)
      return
    }

    // Recall mode: Big Viewport + Suggestions + Prompt Input | Right Trace Sidebar
    const grid = el(wrap, 'div', null, 'pgGrid pgRecallGrid')
    const centerCol = el(grid, 'main', null, 'panel glass-panel pgPane pgStagePane')
    renderViewportChrome(centerCol)

    const composer = el(centerCol, 'div', null, 'pgPromptArea')
    const suggestRow = el(composer, 'div', null, 'pgSuggestions')
    for (const s of library?.suggestions ?? []) {
      const chip = el(suggestRow, 'button', s.label, 'pgSuggestChip')
      chip.type = 'button'
      chip.title = s.hint || ''
      chip.onclick = () => {
        inputEl.value = s.text
        promptText = s.text
        submitRecall(s.text)
      }
    }
    const form = el(composer, 'form', null, 'pgDialogForm')
    const inputEl = el(form, 'input', null, 'pgTextInput')
    inputEl.type = 'text'
    inputEl.value = promptText
    inputEl.placeholder = '输入一句话测试 Agent 的动作与表情召回逻辑…'
    inputEl.oninput = () => { promptText = inputEl.value }
    const sendBtn = iconBtn(form, 'arrowUpRight', '测试召回', 'primaryBtn', 12)
    sendBtn.type = 'submit'
    form.onsubmit = e => { e.preventDefault(); submitRecall(inputEl.value) }

    const tracePane = el(grid, 'aside', null, 'panel glass-panel pgPane')
    const tHead = el(tracePane, 'div', null, 'panelHeader')
    el(tHead, 'span', 'Trace', 'panelTitle')
    el(tHead, 'small', '召回链路')
    const tWrap = el(tracePane, 'div', null, 'panelBody pgTraceScroll')
    traceBodyEl = el(tWrap, 'div', null, 'pgTraceList')
    if (recallHistory.length) el(tWrap, 'div', '最近测试', 'treeHeading')
    historyListEl = el(tWrap, 'div', null, 'pgHistList')
    renderRecallTrace(traceBodyEl)
    renderRecallHistory(historyListEl)
    mountStage(stageCanvasHost)
  }

  // ---- Module 2: 总谱与对比 ----
  let editorAEl = null
  let editorBEl = null
  let craftInspBody = null
  let craftInspMeta = null

  function renderCraftEditorsSync() {
    if (editorAEl && editorAEl.value !== editorA) editorAEl.value = editorA
    if (editorBEl && editorBEl.value !== editorB) editorBEl.value = editorB
  }

  async function runCraft({ save = false } = {}) {
    if (compareMode && !save) {
      const a = safeParseJson(editorA, '模型输出 A')
      const b = safeParseJson(editorB, '模型输出 B')
      if (!a.ok || !b.ok) {
        compareResult = { error: [a.error, b.error].filter(Boolean).join('\n') }
        renderCraftInspector()
        return
      }
      compareResult = await api('/api/playground/compare', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ draftA: a.value, draftB: b.value, retryCount }),
      })
      craftResult = activePreviewSlot === 'b' ? compareResult.b : compareResult.a
      craftMotionPreview = craftResult?.motion ?? null
    } else {
      const text = compareMode && activePreviewSlot === 'b' ? editorB : editorA
      const parsed = safeParseJson(text, '模型输出')
      if (!parsed.ok) {
        craftResult = { status: 'retry', issues: [parsed.error], repairs: [] }
        renderCraftInspector()
        return
      }
      craftResult = await api('/api/playground/craft', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ draft: parsed.value, save, retryCount }),
      })
      craftMotionPreview = craftResult?.motion ?? null
      if (save && craftResult.savedPath) {
        library = await api('/api/playground/library')
      }
    }
    if (stageCtrl) stageCtrl.setMotion(craftMotionPreview ?? null, { autoPlay: true })
    if (curveHostEl) curveUpdater = renderCurveChart(curveHostEl, craftMotionPreview)
    updateStageBadge()
    renderCraftInspector()
  }

  function renderCraftInspector() {
    if (!craftInspBody) return
    craftInspBody.replaceChildren()
    if (craftInspMeta) craftInspMeta.textContent = compareMode ? 'A/B 对照' : '体检报告'
    if (compareMode && compareResult) {
      if (compareResult.error) {
        const ec = el(craftInspBody, 'div', null, 'inspCard')
        el(ec, 'h3', '解析失败')
        el(ec, 'p', compareResult.error, 'inspText')
        return
      }
      const sum = el(craftInspBody, 'div', null, 'inspCard')
      el(sum, 'h3', '模型 A vs B 对照')
      const kv = el(sum, 'dl', null, 'inspKv')
      const add = (k, v) => { el(kv, 'dt', k); el(kv, 'dd', v) }
      add('状态 A / B', `${STATUS_LABELS[compareResult.a.status]} / ${STATUS_LABELS[compareResult.b.status]}`)
      add('修复次数', `A:${compareResult.a.repairs?.length ?? 0} · B:${compareResult.b.repairs?.length ?? 0}`)
      add('共有通道', `${compareResult.diff.shared.length} 条`)
      if (compareResult.diff.onlyA.length) add('仅 A', compareResult.diff.onlyA.join(', '))
      if (compareResult.diff.onlyB.length) add('仅 B', compareResult.diff.onlyB.join(', '))
    }
    if (!craftResult) {
      el(craftInspBody, 'div', '点击「校验 & 预览」查看 Soft-Clamp 修复、随动压限与硬冲突报告。', 'emptyTreeNote')
      return
    }
    const card = el(craftInspBody, 'div', null, 'inspCard')
    const h = el(card, 'h3')
    el(h, 'span', compareMode ? `模型 ${activePreviewSlot.toUpperCase()}` : '体检结果')
    const tone = craftResult.status === 'pass' ? 'resolved' : craftResult.status === 'soft-repaired' ? 'pending-verify' : 'open'
    el(h, 'span', STATUS_LABELS[craftResult.status] || craftResult.status, `statusPill ${tone}`)
    if (craftResult.savedPath) el(card, 'div', `已写入：${craftResult.savedPath}`, 'inspNote')
    if (craftResult.issues?.length) {
      const ic = el(craftInspBody, 'div', null, 'inspCard')
      el(ic, 'h3', `硬冲突 (${craftResult.issues.length})`)
      for (const msg of craftResult.issues) el(ic, 'div', msg, 'pgIssueRow')
    }
    if (craftResult.repairs?.length) {
      const rc = el(craftInspBody, 'div', null, 'inspCard')
      el(rc, 'h3', `软修复 (${craftResult.repairs.length})`)
      for (const r of craftResult.repairs) {
        const row = el(rc, 'div', null, 'pgRepairRow')
        el(row, 'b', `${r.action}${r.group ? ` · ${r.group}.${r.channel}` : ''}`)
        if (r.from !== undefined && r.to !== undefined) el(row, 'span', `${r.from} → ${r.to}`, 'pgDelta')
        el(row, 'small', r.reason)
      }
    }
  }

  function renderCraftModule() {
    const wrap = el(moduleContent, 'div', null, 'pgModWrap')
    const topBar = el(wrap, 'div', null, 'glass-panel pgSubBar')
    const seg = el(topBar, 'div', null, 'segmented')
    const sBtn = el(seg, 'button', '单输出试演', !compareMode ? 'active' : '')
    const aBtn = el(seg, 'button', '模型 A/B 对比', compareMode ? 'active' : '')
    sBtn.onclick = () => { compareMode = false; render() }
    aBtn.onclick = () => { compareMode = true; runCraft({ save: false }).then(render) }

    const right = el(topBar, 'div', null, 'pgTopRight')
    if (compareMode) {
      const pSeg = el(right, 'div', null, 'segmented')
      for (const slot of ['a', 'b']) {
        const b = el(pSeg, 'button', `预览 ${slot.toUpperCase()}`, activePreviewSlot === slot ? 'active' : '')
        b.onclick = () => {
          activePreviewSlot = slot
          if (compareResult) {
            craftResult = slot === 'b' ? compareResult.b : compareResult.a
            craftMotionPreview = craftResult?.motion ?? null
            stageCtrl?.setMotion(craftMotionPreview ?? null, { autoPlay: true })
            if (curveHostEl) curveUpdater = renderCurveChart(curveHostEl, craftMotionPreview)
            updateStageBadge()
            renderCraftInspector()
          }
          pSeg.querySelectorAll('button').forEach((x, i) => x.classList.toggle('active', (i === 0 ? 'a' : 'b') === slot))
        }
      }
    }
    const retrySel = el(right, 'select', null, 'pgMiniSelect')
    for (const [v, t] of [['0', '第 1 次'], ['1', '重试兜底']]) {
      const o = el(retrySel, 'option', t); o.value = v; if (Number(v) === retryCount) o.selected = true
    }
    retrySel.onchange = () => { retryCount = Number(retrySel.value) }
    iconBtn(right, 'play', '校验 & 预览', 'primaryBtn', 12).onclick = () => runCraft({ save: false })
    iconBtn(right, 'save', '存草稿', 'pill-btn', 12).onclick = () => runCraft({ save: true })

    const grid = el(wrap, 'div', null, 'pgGrid pgCraftGrid')
    const center = el(grid, 'main', null, 'panel glass-panel pgPane pgCraftCenter')
    renderViewportChrome(center, { compactCams: true })
    curveHostEl = el(center, 'div', null, 'pgCurveWrap')
    curveUpdater = renderCurveChart(curveHostEl, craftMotionPreview)

    const editWrap = el(center, 'div', null, 'pgEditors' + (compareMode ? ' dual' : ''))
    const boxA = el(editWrap, 'div', null, 'pgEditorBox')
    el(boxA, 'div', compareMode ? '模型输出 A (JSON)' : 'articulation JSON', 'pgEditorHead')
    editorAEl = el(boxA, 'textarea', null, 'pgJsonInput')
    editorAEl.value = editorA; editorAEl.spellcheck = false
    editorAEl.oninput = () => { editorA = editorAEl.value }
    if (compareMode) {
      const boxB = el(editWrap, 'div', null, 'pgEditorBox')
      el(boxB, 'div', '模型输出 B (JSON)', 'pgEditorHead')
      editorBEl = el(boxB, 'textarea', null, 'pgJsonInput')
      editorBEl.value = editorB; editorBEl.spellcheck = false
      editorBEl.oninput = () => { editorB = editorBEl.value }
    }

    const insp = el(grid, 'aside', null, 'panel glass-panel pgPane')
    const rHead = el(insp, 'div', null, 'panelHeader')
    el(rHead, 'span', '体检与对照', 'panelTitle')
    craftInspMeta = el(rHead, 'small', '报告')
    craftInspBody = el(insp, 'div', null, 'panelBody')
    renderCraftInspector()
    mountStage(stageCanvasHost)
  }

  // ---- Module 3: Agent Trace ----
  function renderTraceModule() {
    const grid = el(moduleContent, 'div', null, 'pgGrid pgRecallGrid')
    const main = el(grid, 'main', null, 'panel glass-panel pgPane')
    const bpHost = el(main, 'div', null, 'bpHost')
    const insp = el(grid, 'aside', null, 'panel glass-panel pgPane')
    const rHead = el(insp, 'div', null, 'panelHeader')
    el(rHead, 'span', 'Trace 节点', 'panelTitle')
    el(rHead, 'small', '详情')
    const rBody = el(insp, 'div', null, 'panelBody')

    traceAbort = new AbortController()
    renderTraceBlueprint(bpHost, {
      signal: traceAbort.signal,
      onSelectNode(node) {
        rBody.replaceChildren()
        const card = el(rBody, 'div', null, 'inspCard')
        el(card, 'h3', node.title)
        if (node.note) el(card, 'p', node.note, 'inspText')
        el(card, 'pre', JSON.stringify(node.detail ?? {}, null, 2), 'pgCodeBlock')
      },
    })
  }

  function render() {
    destroyStage()
    destroyTrace()
    curveHostEl = null
    traceBodyEl = null
    historyListEl = null
    editorAEl = null
    editorBEl = null
    craftInspBody = null
    craftInspMeta = null

    renderSidebarToggle()
    renderModuleRail()
    moduleContent.replaceChildren()

    if (activeModule === 'character') renderCharacterModule()
    else if (activeModule === 'craft') renderCraftModule()
    else renderTraceModule()
  }

  return {
    async open({ targetModule, targetMode, targetTab } = {}) {
      await ensureData()
      if (targetModule && MODULES.some(m => m.id === targetModule)) activeModule = targetModule
      if (targetMode && ['preview', 'recall'].includes(targetMode)) {
        activeModule = 'character'
        charMode = targetMode
      }
      if (targetTab && ['motions', 'expressions'].includes(targetTab)) {
        activeModule = 'character'
        charMode = 'preview'
        previewTab = targetTab
      }
      if (activeModule === 'craft' && !craftResult) await runCraft({ save: false })
      render()
    },
    destroy() {
      destroyStage()
      destroyTrace()
    },
    syncTheme(theme) {
      stageCtrl?.syncTheme?.(theme)
    },
  }
}
