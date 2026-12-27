import { renderPcgBlueprint, renderRuntimeBlueprint, renderTraceBlueprint } from './blueprint.mjs'
import { icon } from './icons.mjs'
import { createLayoutManager, LAYOUT_PRESETS } from './layout.mjs'
import { createPlaygroundController } from './playground-view.mjs'

const $ = sel => document.querySelector(sel)
function el(parent, tag, text, cls) {
  const e = document.createElement(tag)
  if (text != null) e.textContent = text
  if (cls) e.className = cls
  parent.append(e)
  return e
}
function iconButton(parent, icoName, label, cls = 'pill-btn', size = 13) {
  const b = el(parent, 'button', null, cls)
  b.type = 'button'
  b.append(icon(icoName, size))
  if (label) el(b, 'span', label)
  return b
}

// Workbench state
const WB_MODE_KEY = 'shionami.engine.mode.v1'
let workbenchMode = 'viewer' // 'explorer' | 'viewer' | 'playground'
let catalog = []
let assets = []
let comments = []
let explorerCategory = 'all'
let explorerQuery = ''
let playgroundCtrl = null
let openTabIds = []
let activeAssetId = null
let activeDock = 'project'
let projectCategory = 'all'
let commentFilter = 'all'
let selectedCommentId = null
let selectedLayerId = null
let isolatedModelNode = null
let hiddenModelNodes = new Set()
let collapsedModelGroups = new Set()
let selectedBlueprintNode = null

let mapController = null
let modelController = null
let activeSession = new AbortController()
let activeAssetStamp = null
let layerVisibility = { terrain: true, contours: true, roads: true, parcels: true, buildings: true, interiors: true }

// Hydrate static monochrome icons in shell
function hydrateStaticIcons() {
  $('#brandIcon').replaceChildren(icon('brand', 16))
  $('#toggleLeftBtn').replaceChildren(icon('sidebarLeft', 15))
  $('#toggleBottomBtn').replaceChildren(icon('panelBottom', 15))
  $('#toggleRightBtn').replaceChildren(icon('sidebarRight', 15))
  $('#layoutIcon').replaceChildren(icon('layout', 13))
  $('#layoutChevron').replaceChildren(icon('chevronDown', 11))
  for (const holder of document.querySelectorAll('[data-ico]')) {
    holder.replaceChildren(icon(holder.dataset.ico, 13))
  }
}
hydrateStaticIcons()

// Unity-style window & splitter layout manager
const layout = createLayoutManager({
  onChange(st) {
    $('#toggleLeftBtn').classList.toggle('active', st.showLeft && !st.maximized)
    $('#toggleBottomBtn').classList.toggle('active', st.showBottom && !st.maximized)
    $('#toggleRightBtn').classList.toggle('active', st.showRight && !st.maximized)
    $('#themeToggleBtn').replaceChildren(icon(st.theme === 'dark' ? 'sun' : 'moon', 14))
    const maxMap = [
      ['#maxLeftBtn', 'hierarchy'],
      ['#maxViewportBtn', 'viewport'],
      ['#maxRightBtn', 'inspector'],
      ['#maxBottomBtn', 'bottom'],
    ]
    for (const [sel, pane] of maxMap) {
      const active = st.maximized === pane
      $(sel).replaceChildren(icon(active ? 'minimize' : 'maximize', 12))
      $(sel).classList.toggle('active', active)
    }
    renderLayoutPopover(st)
  },
  onThemeChange(theme) {
    modelController?.syncTheme?.(theme)
    playgroundCtrl?.syncTheme?.(theme)
  },
})

layout.bindSplitter($('#splitLeft'), { prop: 'leftWidth', dir: 'x', invert: false })
layout.bindSplitter($('#splitRight'), { prop: 'rightWidth', dir: 'x', invert: true })
layout.bindSplitter($('#splitBottom'), { prop: 'bottomHeight', dir: 'y', invert: true })
layout.registerPane($('#hierarchyPane'), 'hierarchy')
layout.registerPane($('#viewportPane'), 'viewport')
layout.registerPane($('#inspectorPane'), 'inspector')
layout.registerPane($('#bottomPane'), 'bottom')

$('#toggleLeftBtn').onclick = () => layout.togglePane('left')
$('#toggleBottomBtn').onclick = () => layout.togglePane('bottom')
$('#toggleRightBtn').onclick = () => layout.togglePane('right')
$('#maxLeftBtn').onclick = () => layout.toggleMaximize('hierarchy')
$('#maxViewportBtn').onclick = () => layout.toggleMaximize('viewport')
$('#maxRightBtn').onclick = () => layout.toggleMaximize('inspector')
$('#maxBottomBtn').onclick = () => layout.toggleMaximize('bottom')
$('#themeToggleBtn').onclick = () => layout.toggleTheme()

function renderLayoutPopover(st = layout.state) {
  const pop = $('#layoutPopover')
  pop.replaceChildren()
  for (const [key, def] of Object.entries(LAYOUT_PRESETS)) {
    const b = el(pop, 'button', null, 'popoverItem' + (st.preset === key ? ' active' : ''))
    b.type = 'button'
    el(b, 'span', def.label)
    if (st.preset === key) b.append(icon('check', 12))
    b.onclick = () => { layout.applyPreset(key); pop.hidden = true }
  }
  el(pop, 'div', null, 'popoverSep')
  const resetBtn = el(pop, 'button', '重置默认布局', 'popoverItem')
  resetBtn.type = 'button'
  resetBtn.onclick = () => { layout.reset(); pop.hidden = true }
}

$('#layoutMenuBtn').onclick = e => {
  e.stopPropagation()
  renderLayoutPopover()
  $('#layoutPopover').hidden = !$('#layoutPopover').hidden
}
window.addEventListener('click', e => {
  const pop = $('#layoutPopover')
  if (!pop.hidden && !e.target.closest('.layoutMenuWrap')) pop.hidden = true
})

// Fetch helper
async function api(url, options) {
  const res = await fetch(url, options)
  if (!res.ok) {
    const err = await res.json().catch(() => ({}))
    throw new Error(err.message || err.error || ('请求失败 ' + res.status))
  }
  return res.json()
}

function openLightbox(title, src) {
  $('#lightboxTitle').textContent = title
  $('#lightboxImg').src = src
  $('#lightboxModal').showModal()
}
$('#closeLightboxBtn').onclick = () => $('#lightboxModal').close()

// 2D Freeze-Frame Sketch Modal Controller
let pendingDraft = null
let sketchTool = 'pen'
let sketchStrokes = []
let currentStroke = null
let baseImage = null

function setupSketchModal() {
  const modal = $('#commentModal')
  const canvas = $('#sketchCanvas')
  const ctx = canvas.getContext('2d')

  for (const btn of modal.querySelectorAll('[data-draw]')) {
    btn.onclick = () => {
      sketchTool = btn.dataset.draw
      for (const b of modal.querySelectorAll('[data-draw]')) b.classList.toggle('active', b === btn)
    }
  }

  function redraw() {
    if (!baseImage) return
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(baseImage, 0, 0, canvas.width, canvas.height)
    ctx.strokeStyle = '#ff453a'
    ctx.lineWidth = Math.max(3, Math.round(canvas.width / 260))
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'

    for (const s of [...sketchStrokes, ...(currentStroke ? [currentStroke] : [])]) {
      if (s.kind === 'pen' && s.pts.length > 1) {
        ctx.beginPath()
        ctx.moveTo(s.pts[0][0], s.pts[0][1])
        for (const [x, y] of s.pts.slice(1)) ctx.lineTo(x, y)
        ctx.stroke()
      } else if (s.kind === 'circle' && s.end) {
        const cx = (s.start[0] + s.end[0]) / 2, cy = (s.start[1] + s.end[1]) / 2
        const rx = Math.abs(s.end[0] - s.start[0]) / 2, ry = Math.abs(s.end[1] - s.start[1]) / 2
        ctx.beginPath()
        ctx.ellipse(cx, cy, Math.max(4, rx), Math.max(4, ry), 0, 0, Math.PI * 2)
        ctx.stroke()
      } else if (s.kind === 'arrow' && s.end) {
        const [x1, y1] = s.start, [x2, y2] = s.end
        const ang = Math.atan2(y2 - y1, x2 - x1)
        const head = Math.max(14, canvas.width / 48)
        ctx.beginPath()
        ctx.moveTo(x1, y1)
        ctx.lineTo(x2, y2)
        ctx.lineTo(x2 - head * Math.cos(ang - 0.42), y2 - head * Math.sin(ang - 0.42))
        ctx.moveTo(x2, y2)
        ctx.lineTo(x2 - head * Math.cos(ang + 0.42), y2 - head * Math.sin(ang + 0.42))
        ctx.stroke()
      }
    }
  }

  function toCanvasCoords(e) {
    const r = canvas.getBoundingClientRect()
    return [
      (e.clientX - r.left) * (canvas.width / r.width),
      (e.clientY - r.top) * (canvas.height / r.height),
    ]
  }

  canvas.onpointerdown = e => {
    canvas.setPointerCapture(e.pointerId)
    const pt = toCanvasCoords(e)
    currentStroke = sketchTool === 'pen' ? { kind: 'pen', pts: [pt] } : { kind: sketchTool, start: pt, end: pt }
    redraw()
  }
  canvas.onpointermove = e => {
    if (!currentStroke) return
    const pt = toCanvasCoords(e)
    if (currentStroke.kind === 'pen') currentStroke.pts.push(pt)
    else currentStroke.end = pt
    redraw()
  }
  canvas.onpointerup = () => {
    if (currentStroke) { sketchStrokes.push(currentStroke); currentStroke = null; redraw() }
  }

  $('#sketchUndoBtn').onclick = () => { sketchStrokes.pop(); redraw() }
  $('#sketchClearBtn').onclick = () => { sketchStrokes = []; redraw() }
  $('#cancelCommentBtn').onclick = () => modal.close()

  $('#commentForm').onsubmit = async e => {
    e.preventDefault()
    if (!pendingDraft) return
    const text = $('#commentInput').value.trim()
    if (!text) return
    const annotatedPng = sketchStrokes.length > 0 ? canvas.toDataURL('image/png') : null
    const created = await api('/api/comments', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        assetId: activeAssetId,
        ...pendingDraft,
        text,
        annotatedPng,
      }),
    })
    modal.close()
    pendingDraft = null
    selectedCommentId = created.id
    await reloadComments()
    renderInspector()
  }

  $('#commentInput').addEventListener('keydown', e => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
      e.preventDefault()
      $('#commentForm').requestSubmit()
    }
  })

  return function openComposer(draft) {
    pendingDraft = draft
    sketchStrokes = []
    currentStroke = null
    $('#commentInput').value = ''

    const sp = draft.spatial
    const kindNames = { pov: '第一人称体验机位', point: '空间点选', polyline: '地表画线', box: '地表框选' }
    const lines = [
      `类型：${kindNames[draft.kind] || draft.kind}（${draft.viewMode === 'game' ? `Game · ${draft.camera.aspectMode} · FOV ${draft.camera.fov}°` : 'Scene 城规视角'}）`,
      `锚点：(${sp.anchor.join(', ')}) · 海拔 ${sp.elevation} m` + (sp.slopePct != null ? ` · 坡度 ${sp.slopePct}%` : '') + (sp.location ? ` · ${sp.location}` : ''),
    ]
    if (sp.polylineStats) {
      const s = sp.polylineStats
      lines.push(`画线：${s.pointCount} 点 · 长 ${s.lengthM} m · 高差 ${s.netClimbM} m · 均坡 ${s.avgSlopePct}%（最大 ${s.maxSlopePct}%）`)
    }
    if (sp.boxStats) {
      const s = sp.boxStats
      lines.push(`框选：${s.widthM} × ${s.depthM} m（${s.areaM2} m²）· 海拔 ${s.minElevM}～${s.maxElevM} m · 均坡 ${s.avgSlopePct}%`)
    }
    if (sp.targetObject) lines.push(`命中对象：${sp.targetObject} (${sp.targetLayer})`)
    $('#draftContextMeta').innerText = lines.join('\n')

    const img = new Image()
    img.onload = () => {
      baseImage = img
      canvas.width = img.naturalWidth
      canvas.height = img.naturalHeight
      redraw()
      modal.showModal()
      $('#commentInput').focus()
    }
    img.src = draft.beforePng
  }
}

const openCommentComposer = setupSketchModal()

const CAT_ICONS = { map: 'map', model: 'cube', texture: 'image', audio: 'audio', blueprint: 'nodes' }

// Open Asset Tab Bar in Top Toolbar
function renderAssetTabs() {
  const bar = $('#assetTabs')
  bar.replaceChildren()
  for (const tid of openTabIds) {
    const a = assets.find(x => x.id === tid)
    if (!a) continue
    const tab = el(bar, 'button', null, 'assetTab' + (tid === activeAssetId ? ' active' : ''))
    tab.type = 'button'
    tab.append(icon(CAT_ICONS[a.category] || 'cube', 12))
    el(tab, 'span', a.title, 'assetTabLabel')
    tab.onclick = () => openAsset(tid)
    if (openTabIds.length > 1) {
      const close = el(tab, 'span', null, 'assetTabClose')
      close.append(icon('close', 10))
      close.title = '关闭标签'
      close.onclick = e => {
        e.stopPropagation()
        const idx = openTabIds.indexOf(tid)
        openTabIds = openTabIds.filter(id => id !== tid)
        if (tid === activeAssetId) openAsset(openTabIds[Math.max(0, idx - 1)])
        else renderAssetTabs()
      }
    }
  }
}

// Viewport Header Toolbar
function renderToolbar() {
  const asset = assets.find(a => a.id === activeAssetId)
  $('#activeTitle').textContent = asset ? asset.title : '未选择'
  $('#resetMapBtn').hidden = activeAssetId !== 'maps/blank-terrain.json'
  renderAssetTabs()

  const tabs = $('#modeTabs')
  const tools = $('#contextTools')
  const floatBar = $('#viewportFloatBar')
  tabs.replaceChildren()
  tools.replaceChildren()
  floatBar.replaceChildren()
  floatBar.hidden = true

  if (!asset) return
  if (asset.category === 'map' && mapController) {
    const st = mapController.state
    for (const [m, label] of [['scene', 'Scene'], ['game', 'Game']]) {
      const b = el(tabs, 'button', label)
      b.classList.toggle('active', st.mode === m)
      b.onclick = () => mapController.setMode(m)
    }

    floatBar.hidden = false
    if (st.mode === 'scene') {
      floatBar.style.paddingLeft = '5px'
      const group = el(floatBar, 'div', null, 'segmented')
      for (const [t, ico, label] of [
        ['navigate', 'hand', '漫游'],
        ['pin', 'pin', '点选'],
        ['polyline', 'line', '画线'],
        ['box', 'box', '框选'],
      ]) {
        const b = iconButton(group, ico, label, st.tool === t ? 'active' : '', 12)
        b.onclick = () => mapController.setTool(t)
      }
      el(floatBar, 'span', null, 'toolSep')
      iconButton(floatBar, 'focus', '全景', 'pill-btn', 12).onclick = () => mapController.fitScene(false)

      const cutWrap = el(tools, 'label', null, 'inlineField')
      cutWrap.style.marginLeft = 'auto'
      cutWrap.append(icon('slice', 12))
      el(cutWrap, 'span', '剖切')
      const cutSel = el(cutWrap, 'select')
      cutSel.title = '水平剖切标高'
      for (const [val, txt] of [['none', '完整显示'], ['open', '揭开屋面'], ['2', '+2 m'], ['6', '+6 m'], ['12', '+12 m'], ['20', '+20 m']]) {
        const opt = el(cutSel, 'option', txt)
        opt.value = val
      }
      cutSel.onchange = () => mapController.setSection(cutSel.value)
    } else {
      floatBar.style.paddingLeft = '12px'
      const aspectWrap = el(floatBar, 'label', '画幅', 'inlineField')
      const aspectSel = el(aspectWrap, 'select')
      for (const [val, txt] of [['desktop', '桌面 16:9'], ['mobile', '手机 390×844'], ['vr', 'Quest 1:1']]) {
        const opt = el(aspectSel, 'option', txt)
        opt.value = val
        if (st.aspectMode === val) opt.selected = true
      }
      aspectSel.onchange = () => mapController.setAspect(aspectSel.value)

      const fovWrap = el(floatBar, 'label', `FOV ${st.fov}°`, 'inlineField')
      const fovInput = el(fovWrap, 'input')
      fovInput.type = 'range'; fovInput.min = '45'; fovInput.max = '105'; fovInput.value = String(st.fov)
      fovInput.oninput = () => {
        fovWrap.firstChild.textContent = `FOV ${fovInput.value}°`
        mapController.setFov(Number(fovInput.value))
      }

      el(floatBar, 'span', null, 'toolSep')
      const pinBtn = iconButton(floatBar, 'camera', '定格批注 (C)', 'primaryBtn', 13)
      pinBtn.onclick = () => mapController.triggerPovComment()

      if (st.views?.length) {
        const jumpSel = el(tools, 'select')
        jumpSel.style.marginLeft = 'auto'
        jumpSel.style.height = '24px'
        jumpSel.style.borderRadius = '999px'
        jumpSel.style.fontSize = '11.5px'
        const ph = el(jumpSel, 'option', '前往视点…')
        ph.value = ''
        for (const v of st.views) { const o = el(jumpSel, 'option', v.label); o.value = v.id }
        jumpSel.onchange = () => { if (jumpSel.value) { mapController.jumpToView(jumpSel.value); jumpSel.value = '' } }
      }
    }
  } else {
    const label = { model: '3D Model', texture: 'Texture', audio: 'Audio', blueprint: 'Blueprint' }[asset.category] || 'Preview'
    const b = el(tabs, 'button', label, 'active')
    b.disabled = true
  }
}

const isOutlineMesh = name => /\|\s*line$/i.test(name)

function classifyModelMesh(name) {
  if (/^(hairstyle|hair\s*\||locks(\s*\||$))/i.test(name) || /hair|locks/i.test(name)) return 'hair'
  if (/^(face|head\s*\||headband)/i.test(name) || /face|head|eye|brow|lash|mouth/i.test(name)) return 'head'
  if (/^body(\s*\||$)/i.test(name)) return 'body'
  if (/^(bodice|shoulder\s+lace|sleeves|skirt|apron|dress)/i.test(name) || /dress|bodice|apron|sleeve|lace|skirt|cloth/i.test(name)) return 'outfit'
  if (/^(hosiery|shoes)/i.test(name) || /hosiery|hose|shoe|boot|sock/i.test(name)) return 'footwear'
  return 'other'
}

function groupModelMeshes(meshes) {
  const buckets = new Map()
  for (const m of meshes) {
    const key = classifyModelMesh(m.node)
    if (!buckets.has(key)) buckets.set(key, [])
    buckets.get(key).push(m)
  }
  const hasSemantic = ['hair', 'head', 'body', 'outfit', 'footwear'].some(k => buckets.has(k))
  const defs = hasSemantic
    ? [
        ['hair', '头发'],
        ['head', '面部与头饰'],
        ['body', '身体'],
        ['outfit', '服装'],
        ['footwear', '鞋袜'],
        ['other', '尾部与附件'],
      ]
    : [['other', '网格结构']]

  const orderItems = list => {
    const out = []
    const used = new Set()
    const baseKey = n => n.replace(/\s*\|\s*line$/i, '').trim().toLowerCase()
    const pairOwner = line => {
      const target = baseKey(line.node)
      return list.find(x => !isOutlineMesh(x.node) && x.node.toLowerCase() === target)
        ?? (target === 'hair' ? list.find(x => x.node.toLowerCase() === 'hairstyle') : null)
        ?? (target === 'head' ? list.find(x => x.node.toLowerCase() === 'face') : null)
    }
    for (const m of list) {
      if (used.has(m.index) || isOutlineMesh(m.node)) continue
      used.add(m.index)
      out.push({ mesh: m, child: false, isLine: false })
      for (const l of list) {
        if (used.has(l.index) || !isOutlineMesh(l.node)) continue
        if (pairOwner(l)?.index === m.index) {
          used.add(l.index)
          out.push({ mesh: l, child: true, isLine: true })
        }
      }
    }
    for (const m of list) {
      if (!used.has(m.index)) out.push({ mesh: m, child: false, isLine: isOutlineMesh(m.node) })
    }
    return out
  }

  return defs
    .filter(([k]) => buckets.has(k))
    .map(([key, label]) => {
      const items = orderItems(buckets.get(key))
      return { key, label, items, indices: items.map(x => x.mesh.index) }
    })
}

function applyModelVisibility(meshes) {
  isolatedModelNode = null
  modelController?.setVisibility?.(hiddenModelNodes)
}

// Left Hierarchy Tree
function renderHierarchy() {
  const tree = $('#hierarchyTree')
  const meta = $('#hierarchyMeta')
  tree.replaceChildren()
  const asset = assets.find(a => a.id === activeAssetId)
  if (!asset) { meta.textContent = ''; return }

  if (asset.category === 'map') {
    const mapComments = comments.filter(c => c.assetId === asset.id)
    meta.textContent = asset.writable ? '沙盒' : '只读'

    const layerSec = el(tree, 'div', null, 'treeSection')
    el(layerSec, 'div', '空间图层', 'treeHeading')
    const layers = [
      ['terrain', '地形与水体', asset.city ? '山海' : asset.layers ? '高程场' : '海面'],
      ['contours', '等高线 (1m/5m)', asset.layers ? (layerVisibility.contours ? '已开启' : '已关闭') : '—'],
      ['roads', '路网与台阶', asset.layers ? `${asset.layers.roads}` : '—'],
      ['parcels', asset.city ? '庭院与树木' : '地块分区', asset.layers ? `${asset.layers.parcels}` : '—'],
      ['buildings', '建筑体量', asset.layers ? `${asset.layers.buildings}` : 'GLB'],
      ['interiors', '室内与陈设', asset.layers ? `${asset.layers.interiors}` : '—'],
    ]
    for (const [lid, name, count] of layers) {
      const row = el(layerSec, 'div', null, 'treeRow' + (selectedLayerId === lid && !selectedCommentId ? ' active' : ''))
      const eye = el(row, 'button', null, 'eyeBtn' + (layerVisibility[lid] ? '' : ' off'))
      eye.append(icon(layerVisibility[lid] ? 'eye' : 'eyeOff', 13))
      eye.title = '显示/隐藏图层'
      eye.onclick = e => {
        e.stopPropagation()
        layerVisibility[lid] = !layerVisibility[lid]
        mapController?.setLayerVisible(lid, layerVisibility[lid])
        renderHierarchy()
      }
      el(row, 'span', name, 'treeLabel')
      el(row, 'span', count, 'treeCount')
      row.onclick = () => {
        selectedCommentId = null
        selectedLayerId = lid
        mapController?.setComments(mapComments, null)
        renderHierarchy()
        renderInspector()
      }
      row.ondblclick = () => mapController?.fitScene(false)
    }

    const pinSec = el(tree, 'div', null, 'treeSection')
    const head = el(pinSec, 'div', null, 'treeHeading')
    el(head, 'span', `空间批注 (${mapComments.length})`)
    if (!mapComments.length) {
      el(pinSec, 'div', '在 Scene 使用画线/框选/点选，或在 Game 按 C 定格打钉。', 'emptyTreeNote')
    }
    const kindIcons = { pov: 'camera', point: 'pin', polyline: 'line', box: 'box' }
    for (const c of mapComments) {
      const row = el(pinSec, 'div', null, 'treeRow' + (selectedCommentId === c.id ? ' active' : ''))
      row.append(icon(kindIcons[c.kind] || 'pin', 12))
      el(row, 'span', `#${c.number} ${c.text}`, 'treeLabel')
      el(row, 'span', c.status === 'resolved' ? '已解' : c.status === 'pending-verify' ? '待验' : '', 'treeCount')
      row.onclick = () => {
        selectedCommentId = c.id
        mapController?.setComments(mapComments, c.id)
        renderHierarchy()
        renderInspector()
      }
      row.ondblclick = () => mapController?.teleportToComment(c)
    }
  } else if (asset.category === 'model') {
    const file = catalog.find(f => f.path === asset.id)
    const meshes = file?.value?.meshes ?? []
    const lineIndices = meshes.filter(m => isOutlineMesh(m.node)).map(m => m.index)
    const allHiddenCount = meshes.filter(m => hiddenModelNodes.has(m.index)).length
    const linesAllHidden = lineIndices.length > 0 && lineIndices.every(idx => hiddenModelNodes.has(idx))
    meta.textContent = allHiddenCount ? `${meshes.length - allHiddenCount}/${meshes.length}` : `${meshes.length} 部位`

    const sec = el(tree, 'div', null, 'treeSection')
    const head = el(sec, 'div', null, 'treeHeading')
    el(head, 'span', '模型部件')
    const actions = el(head, 'div', null, 'treeMiniActions')
    if (lineIndices.length) {
      const lineBtn = el(actions, 'button', linesAllHidden ? '显描边' : '隐描边', 'treeMiniBtn')
      lineBtn.type = 'button'
      lineBtn.onclick = () => {
        if (linesAllHidden) for (const idx of lineIndices) hiddenModelNodes.delete(idx)
        else for (const idx of lineIndices) hiddenModelNodes.add(idx)
        applyModelVisibility(meshes)
        renderHierarchy()
        renderInspector()
      }
    }
    if (allHiddenCount || isolatedModelNode != null) {
      const resetBtn = el(actions, 'button', '全显', 'treeMiniBtn')
      resetBtn.type = 'button'
      resetBtn.onclick = () => {
        hiddenModelNodes.clear()
        applyModelVisibility(meshes)
        renderHierarchy()
        renderInspector()
      }
    }

    const groups = groupModelMeshes(meshes)
    for (const grp of groups) {
      const collapsed = collapsedModelGroups.has(grp.key)
      const visCount = grp.indices.filter(idx => !hiddenModelNodes.has(idx)).length
      const grpAllOff = visCount === 0
      const grpHead = el(sec, 'div', null, 'treeGroupHead')
      const chevBtn = el(grpHead, 'button', null, 'treeChevron' + (collapsed ? ' collapsed' : ''))
      chevBtn.type = 'button'
      chevBtn.append(icon('chevronDown', 11))
      chevBtn.onclick = () => {
        if (collapsed) collapsedModelGroups.delete(grp.key)
        else collapsedModelGroups.add(grp.key)
        renderHierarchy()
      }
      const labelSpan = el(grpHead, 'span', grp.label, 'treeGroupLabel')
      labelSpan.onclick = () => chevBtn.click()
      el(grpHead, 'span', `${visCount}/${grp.indices.length}`, 'treeCount')
      const grpEye = el(grpHead, 'button', null, 'eyeBtn' + (grpAllOff ? ' off' : ''))
      grpEye.type = 'button'
      grpEye.title = grpAllOff ? `显示${grp.label}` : `隐藏${grp.label}`
      grpEye.append(icon(grpAllOff ? 'eyeOff' : 'eye', 12))
      grpEye.onclick = e => {
        e.stopPropagation()
        if (grpAllOff) for (const idx of grp.indices) hiddenModelNodes.delete(idx)
        else for (const idx of grp.indices) hiddenModelNodes.add(idx)
        applyModelVisibility(meshes)
        renderHierarchy()
        renderInspector()
      }

      if (collapsed) continue
      for (const { mesh: m, child, isLine } of grp.items) {
        const isHidden = hiddenModelNodes.has(m.index)
        const isSolo = isolatedModelNode === m.index
        const row = el(sec, 'div', null,
          'treeRow' +
          (child ? ' child' : '') +
          (selectedLayerId === m.index ? ' active' : '') +
          (isHidden ? ' hiddenPart' : '')
        )
        const eye = el(row, 'button', null, 'eyeBtn' + (isHidden ? ' off' : ''))
        eye.type = 'button'
        eye.title = isHidden ? `显示 ${m.node}` : `隐藏 ${m.node}`
        eye.append(icon(isHidden ? 'eyeOff' : 'eye', 12))
        eye.onclick = e => {
          e.stopPropagation()
          if (hiddenModelNodes.has(m.index)) hiddenModelNodes.delete(m.index)
          else hiddenModelNodes.add(m.index)
          applyModelVisibility(meshes)
          renderHierarchy()
          renderInspector()
        }
        el(row, 'span', m.node, 'treeLabel')
        if (isSolo) el(row, 'span', '独显', 'treeBadge accent')
        else if (isLine) el(row, 'span', '描边', 'treeBadge')
        row.title = '单击查看材质 · 双击独显并居中'
        row.onclick = () => {
          selectedLayerId = m.index
          renderHierarchy()
          renderInspector()
        }
        row.ondblclick = () => {
          selectedLayerId = m.index
          if (isolatedModelNode === m.index) {
            isolatedModelNode = null
            modelController?.setVisibility?.(hiddenModelNodes)
            modelController?.frame?.()
          } else {
            isolatedModelNode = m.index
            hiddenModelNodes = new Set(meshes.filter(x => x.index !== m.index).map(x => x.index))
            modelController?.focus?.(m.index)
          }
          renderHierarchy()
          renderInspector()
        }
      }
    }
  } else {
    meta.textContent = asset.category.toUpperCase()
    const sec = el(tree, 'div', null, 'treeSection')
    const row = el(sec, 'div', null, 'treeRow active')
    row.append(icon(CAT_ICONS[asset.category] || 'cube', 12))
    el(row, 'span', asset.title, 'treeLabel')
  }
}

// Right Inspector Panel
function renderInspector() {
  const body = $('#inspectorBody')
  const kindLabel = $('#inspectorKind')
  body.replaceChildren()
  const asset = assets.find(a => a.id === activeAssetId)
  if (!asset) return

  // 1. Selected Spatial Comment Pin
  const comment = selectedCommentId ? comments.find(c => c.id === selectedCommentId) : null
  if (comment) {
    kindLabel.textContent = `批注 #${comment.number}`
    const card = el(body, 'div', null, 'inspCard')
    const h3 = el(card, 'h3')
    h3.append(icon('pin', 13))
    el(h3, 'span', `#${comment.number}`)
    const statusNames = { open: '待处理', 'pending-verify': '待验收', resolved: '已解决' }
    el(h3, 'span', statusNames[comment.status] || comment.status, `statusPill ${comment.status}`)

    el(card, 'p', comment.text, 'inspText')
    if (comment.resolutionNote) el(card, 'div', `Agent 备注：${comment.resolutionNote}`, 'inspNote')

    const snapTabs = el(card, 'div', null, 'snapTabs segmented')
    const snapBox = el(card, 'div', null, 'snapBox')
    const img = el(snapBox, 'img')
    const stamp = '?t=' + encodeURIComponent(comment.updatedAt || comment.createdAt)
    const primaryBefore = comment.screenshots?.annotated
      ? `/comment-media/${comment.id}/annotated${stamp}`
      : `/comment-media/${comment.id}/before${stamp}`
    img.src = primaryBefore
    img.alt = `批注 #${comment.number} 画面`
    snapBox.onclick = () => openLightbox(`批注 #${comment.number} 画面`, img.src)

    const btnBefore = el(snapTabs, 'button', comment.screenshots?.annotated ? 'Before (标注)' : 'Before', 'active')
    const btnAfter = el(snapTabs, 'button', comment.screenshots?.after ? 'After' : '重拍 After')
    btnBefore.onclick = () => {
      btnBefore.classList.add('active'); btnAfter.classList.remove('active')
      img.src = primaryBefore
    }
    btnAfter.onclick = async () => {
      if (mapController && comment.assetId === activeAssetId) {
        const afterPng = mapController.captureAtComment(comment)
        const updated = await api(`/api/comments/${comment.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ afterPng }),
        })
        const idx = comments.findIndex(c => c.id === comment.id)
        if (idx >= 0) comments[idx] = updated
        btnBefore.classList.remove('active'); btnAfter.classList.add('active')
        btnAfter.textContent = 'After'
        img.src = `/comment-media/${comment.id}/after?t=${Date.now()}`
      } else if (comment.screenshots?.after) {
        btnBefore.classList.remove('active'); btnAfter.classList.add('active')
        img.src = `/comment-media/${comment.id}/after${stamp}`
      }
    }

    const kv = el(card, 'dl', null, 'inspKv')
    const addKv = (k, v) => { if (v != null && v !== '') { el(kv, 'dt', k); el(kv, 'dd', String(v)) } }
    const sp = comment.spatial ?? {}
    addKv('批注类型', { pov: 'Game 机位钉', point: 'Scene 点选', polyline: '地表画线', box: '地表框选' }[comment.kind] || comment.kind)
    addKv('锚点坐标', sp.anchor ? `(${sp.anchor.join(', ')})` : null)
    addKv('海拔 / 坡度', `${sp.elevation ?? 0} m` + (sp.slopePct != null ? ` · ${sp.slopePct}%` : ''))
    addKv('相机参数', `FOV ${comment.camera.fov}° · ${comment.viewMode === 'game' ? comment.camera.aspectMode : 'Scene'}`)
    if (sp.polylineStats) {
      addKv('画线统计', `${sp.polylineStats.lengthM} m · 高差 ${sp.polylineStats.netClimbM} m · 均坡 ${sp.polylineStats.avgSlopePct}%`)
    }
    if (sp.boxStats) {
      addKv('框选范围', `${sp.boxStats.widthM}×${sp.boxStats.depthM} m (${sp.boxStats.areaM2} m²) · ${sp.boxStats.minElevM}～${sp.boxStats.maxElevM} m`)
    }
    addKv('CLI 读取', `cli.mjs comment ${comment.id}`)

    const actions = el(card, 'div', null, 'inspActions')
    const tpBtn = iconButton(actions, 'crosshair', '回到机位', 'primaryBtn', 12)
    tpBtn.onclick = async () => {
      if (activeAssetId !== comment.assetId) await openAsset(comment.assetId)
      mapController?.teleportToComment(comment)
    }
    const copyAgentBtn = iconButton(actions, 'copy', '复制给 Agent', 'pill-btn', 12)
    copyAgentBtn.onclick = async () => {
      const prompt = `请读取并处理本机引擎批注 ${comment.id}（执行 node studio/engine/cli.mjs comment ${comment.id} 查看完整空间坐标与截图）：${comment.text}`
      await navigator.clipboard.writeText(prompt).catch(() => {})
      copyAgentBtn.lastChild.textContent = '已复制'
      setTimeout(() => { copyAgentBtn.lastChild.textContent = '复制给 Agent' }, 1400)
    }
    const toggleResolve = iconButton(actions, 'check', comment.status === 'resolved' ? '重开' : '已解决', 'pill-btn', 12)
    toggleResolve.onclick = async () => {
      await api(`/api/comments/${comment.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: comment.status === 'resolved' ? 'open' : 'resolved' }),
      })
      await reloadComments()
      renderInspector()
    }
    const delBtn = iconButton(actions, 'trash', '删除', 'dangerBtn', 12)
    delBtn.onclick = async () => {
      await api(`/api/comments/${comment.id}`, { method: 'DELETE' })
      selectedCommentId = null
      await reloadComments()
      renderInspector()
    }
    return
  }

  // 2. Selected Blueprint Node
  if (asset.category === 'blueprint' && selectedBlueprintNode) {
    kindLabel.textContent = '蓝图节点'
    const card = el(body, 'div', null, 'inspCard')
    el(card, 'h3', selectedBlueprintNode.title)
    if (selectedBlueprintNode.note) el(card, 'p', selectedBlueprintNode.note, 'inspText')
    const pre = el(card, 'pre', JSON.stringify(selectedBlueprintNode.detail ?? {}, null, 2))
    pre.style.maxHeight = '360px'
    pre.style.overflow = 'auto'
    return
  }

  // 3. Map Overview
  if (asset.category === 'map') {
    kindLabel.textContent = '地图空间'
    const card = el(body, 'div', null, 'inspCard')
    el(card, 'h3', asset.title)
    el(card, 'div', asset.subtitle, 'inspNote')
    const kv = el(card, 'dl', null, 'inspKv')
    const addKv = (k, v) => { el(kv, 'dt', k); el(kv, 'dd', String(v)) }
    if (asset.layers) {
      addKv('工作区', asset.city ? '本机城市工程' : asset.writable ? '本机沙盒' : '正式资产')
      addKv('图层统计', `路网 ${asset.layers.roads} · 地块 ${asset.layers.parcels} · 建筑 ${asset.layers.buildings}`)
    }
    if (asset.city) el(card, 'p', 'M 打开生活圈，选择住户和目的地。H 切换沉浸漫游。T 改变时段。拖动看四周，WASD 步行，按住 Shift 加速。', 'inspNote')
    addKv('待处理批注', `${comments.filter(c => c.assetId === asset.id && c.status !== 'resolved').length} 条`)
    el(card, 'p', '• Scene 视角可拖动地表画线、框选片区或点选打钉\n• 双击地面原地落入 Game 第一人称视角\n• 按 F 聚焦选中项，Shift + Space 最大化任意面板', 'inspNote')
    return
  }

  // 4. 3D Model Inspector
  if (asset.category === 'model') {
    const file = catalog.find(f => f.path === asset.id)
    kindLabel.textContent = '3D 模型'
    const card = el(body, 'div', null, 'inspCard')
    el(card, 'h3', asset.title)
    el(card, 'div', asset.subtitle, 'inspNote')
    if (asset.clips?.length && modelController) {
      const animWrap = el(card, 'div', null, 'inspActions')
      asset.clips.forEach((clipName, idx) => {
        const label = asset.motionClips?.find(c => c.clip === clipName)?.name ?? clipName
        iconButton(animWrap, 'play', label, 'pill-btn', 11).onclick = () => modelController.play(idx)
      })
      iconButton(animWrap, 'pause', '暂停/继续', 'pill-btn', 11).onclick = () => modelController.pause()
    }
    const part = selectedLayerId != null ? file?.value?.meshes?.find(m => m.index === selectedLayerId) : null
    if (part && file) {
      const pCard = el(body, 'div', null, 'inspCard')
      el(pCard, 'h3', `部位：${part.node}`)
      const partActs = el(pCard, 'div', null, 'inspActions')
      const isSolo = isolatedModelNode === part.index
      const soloBtn = iconButton(partActs, 'focus', isSolo ? '恢复全部' : '独显此部位', isSolo ? 'primaryBtn' : 'pill-btn', 11)
      soloBtn.onclick = () => {
        const meshes = file.value.meshes ?? []
        if (isSolo) {
          isolatedModelNode = null
          hiddenModelNodes.clear()
          modelController?.focus?.(null)
        } else {
          isolatedModelNode = part.index
          hiddenModelNodes = new Set(meshes.filter(x => x.index !== part.index).map(x => x.index))
          modelController?.focus?.(part.index)
        }
        renderHierarchy()
        renderInspector()
      }
      const isHidden = hiddenModelNodes.has(part.index)
      const visBtn = iconButton(partActs, isHidden ? 'eye' : 'eyeOff', isHidden ? '显示' : '隐藏', 'pill-btn', 11)
      visBtn.onclick = () => {
        if (hiddenModelNodes.has(part.index)) hiddenModelNodes.delete(part.index)
        else hiddenModelNodes.add(part.index)
        applyModelVisibility(file.value.meshes ?? [])
        renderHierarchy()
        renderInspector()
      }
      for (const matIdx of new Set(part.materials)) {
        const mat = file.value.materials[matIdx]
        el(pCard, 'div', `材质：${mat?.name ?? '默认'}` + (part.vertexColors ? ' · 含顶点色' : ''), 'inspNote')
        for (const { slot, image } of mat?.maps ?? []) {
          const pic = file.value.pictures[image]
          const box = el(pCard, 'div', null, 'snapBox')
          box.style.marginTop = '6px'
          const im = el(box, 'img')
          im.src = `/media/${file.revision}/${image}`
          im.alt = pic.name
          box.onclick = () => openLightbox(`${slot} · ${pic.name}`, im.src)
        }
      }
    }
    return
  }

  kindLabel.textContent = asset.category.toUpperCase()
  const card = el(body, 'div', null, 'inspCard')
  el(card, 'h3', asset.title)
  el(card, 'div', asset.subtitle, 'inspNote')
}

// Bottom Dock rendering (Project | Comments | Blueprints)
function renderDock() {
  for (const b of document.querySelectorAll('[data-dock]')) {
    b.classList.toggle('active', b.dataset.dock === activeDock)
  }
  const openCount = comments.filter(c => c.status !== 'resolved').length
  $('#commentCountBadge').textContent = String(openCount)

  const host = $('#dockBody')
  host.replaceChildren()
  const q = $('#assetSearch').value.trim().toLowerCase()

  if (activeDock === 'project') {
    const wrap = el(host, 'div', null, 'projectBrowser')
    const side = el(wrap, 'div', null, 'catSidebar')
    const grid = el(wrap, 'div', null, 'assetGrid')

    const cats = [
      ['all', 'layers', '全部内容'],
      ['map', 'map', '地图空间'],
      ['model', 'cube', '3D 模型'],
      ['texture', 'image', '图形贴图'],
      ['audio', 'audio', '音频'],
      ['blueprint', 'nodes', '蓝图'],
    ]
    for (const [cid, ico, label] of cats) {
      const count = cid === 'all' ? assets.length : assets.filter(a => a.category === cid).length
      const btn = el(side, 'button')
      btn.classList.toggle('active', projectCategory === cid)
      btn.append(icon(ico, 13))
      el(btn, 'span', label)
      el(btn, 'small', String(count))
      btn.onclick = () => { projectCategory = cid; renderDock() }
    }

    const filtered = assets.filter(a =>
      (projectCategory === 'all' || a.category === projectCategory) &&
      (!q || JSON.stringify([a.title, a.subtitle, a.category]).toLowerCase().includes(q))
    )
    if (!filtered.length) { el(grid, 'div', '没有匹配的内容', 'emptyHint'); return }

    for (const item of filtered) {
      const card = el(grid, 'button', null, 'assetCard' + (item.id === activeAssetId ? ' active' : ''))
      const thumb = el(card, 'div', null, 'assetThumb')
      if (item.category === 'texture' && item.mediaUrl) {
        const im = el(thumb, 'img')
        im.src = item.mediaUrl
        im.alt = item.title
      } else {
        thumb.append(icon(CAT_ICONS[item.category] || 'cube', 18))
      }
      const meta = el(card, 'div', null, 'assetMeta')
      el(meta, 'b', item.title)
      el(meta, 'small', item.subtitle)
      card.onclick = () => openAsset(item.id)
    }
  } else if (activeDock === 'comments') {
    const wrap = el(host, 'div', null, 'commentsQueue')
    const bar = el(wrap, 'div', null, 'queueToolbar')
    const seg = el(bar, 'div', null, 'segmented')
    for (const [st, label] of [['all', '全部'], ['open', '待处理'], ['pending-verify', '待验收'], ['resolved', '已解决']]) {
      const b = el(seg, 'button', label)
      b.classList.toggle('active', commentFilter === st)
      b.onclick = () => { commentFilter = st; renderDock() }
    }
    if (comments.some(c => c.status === 'resolved')) {
      const clearResolved = el(bar, 'button', '清理已解决', 'pill-btn')
      clearResolved.style.marginLeft = 'auto'
      clearResolved.onclick = async () => {
        await api('/api/comments?status=resolved', { method: 'DELETE' })
        if (comments.find(c => c.id === selectedCommentId)?.status === 'resolved') selectedCommentId = null
        await reloadComments()
        renderInspector()
      }
    }
    if (comments.length) {
      const clearAll = el(bar, 'button', '清空全部', 'dangerBtn')
      if (!comments.some(c => c.status === 'resolved')) clearAll.style.marginLeft = 'auto'
      clearAll.onclick = async () => {
        await api('/api/comments', { method: 'DELETE' })
        selectedCommentId = null
        await reloadComments()
        renderInspector()
      }
    }

    const list = el(wrap, 'div', null, 'queueList')
    const rows = comments.filter(c =>
      (commentFilter === 'all' || c.status === commentFilter) &&
      (!q || JSON.stringify([c.text, c.id, c.spatial?.location]).toLowerCase().includes(q))
    )
    if (!rows.length) {
      el(list, 'div', '暂无空间批注。在 Scene 使用画线/框选/点选，或在 Game 按 C 定格打钉。', 'emptyHint')
      return
    }
    for (const c of rows) {
      const card = el(list, 'div', null, 'commentCard' + (c.id === selectedCommentId ? ' active' : ''))
      const img = el(card, 'img')
      const slot = c.screenshots?.annotated ? 'annotated' : 'before'
      img.src = `/comment-media/${c.id}/${slot}?t=${encodeURIComponent(c.updatedAt)}`
      img.alt = c.id
      const body = el(card, 'div', null, 'commentCardBody')
      const head = el(body, 'div', null, 'commentCardHead')
      el(head, 'b', `#${c.number}`)
      el(head, 'span', c.kind.toUpperCase(), `statusPill ${c.status}`)
      el(head, 'small', c.spatial?.location || '')
      el(body, 'p', c.text)
      card.onclick = async () => {
        selectedCommentId = c.id
        if (activeAssetId !== c.assetId) await openAsset(c.assetId)
        mapController?.teleportToComment(c)
        mapController?.setComments(comments.filter(x => x.assetId === activeAssetId), c.id)
        renderHierarchy()
        renderInspector()
        renderDock()
      }
    }
  } else if (activeDock === 'blueprints') {
    const grid = el(host, 'div', null, 'assetGrid')
    grid.style.width = '100%'
    for (const item of assets.filter(a => a.category === 'blueprint')) {
      const card = el(grid, 'button', null, 'assetCard' + (item.id === activeAssetId ? ' active' : ''))
      el(card, 'div', null, 'assetThumb').append(icon('nodes', 18))
      const meta = el(card, 'div', null, 'assetMeta')
      el(meta, 'b', item.title)
      el(meta, 'small', item.subtitle)
      card.onclick = () => openAsset(item.id)
    }
  }
}

// Open & mount an Experiential Asset into the Center Viewport
async function openAsset(assetId, startParam = null) {
  const asset = assets.find(a => a.id === assetId) ?? assets[0]
  if (!asset) return
  if (!openTabIds.includes(asset.id)) openTabIds.push(asset.id)
  const nextStamp = `${asset.id}|${asset.revision ?? ''}|${asset.modelRevision ?? ''}|${startParam ?? ''}`
  if (activeAssetStamp === nextStamp) { renderAssetTabs(); return }

  activeSession.abort()
  activeSession = new AbortController()
  const signal = activeSession.signal
  mapController = null
  modelController = null
  activeAssetId = asset.id
  activeAssetStamp = nextStamp
  selectedCommentId = null
  selectedLayerId = null
  isolatedModelNode = null
  hiddenModelNodes = new Set()
  collapsedModelGroups = new Set()
  selectedBlueprintNode = null
  layerVisibility = { terrain: true, contours: !asset.city, roads: true, parcels: true, buildings: true, interiors: true }

  const vpHost = $('#viewportHost')
  vpHost.replaceChildren()
  renderToolbar()
  renderHierarchy()
  renderInspector()
  renderDock()

  try {
    if (asset.category === 'map') {
      const file = catalog.find(f => f.path === asset.id)
      const model = catalog.find(f => f.kind === 'model' && (asset.city ? f.revision === asset.modelRevision : f.owner === asset.id))
      const loading = el(vpHost, 'div', '正在装入三维空间…', 'mediaStage')
      const { createMapViewport } = await import('/viewport.mjs')
      if (signal.aborted) return
      loading.remove()
      mapController = await createMapViewport(vpHost, {
        file,
        model,
        signal,
        start: startParam,
        onHover(hit) {
          if (!hit) { $('#cursorReadout').textContent = '移动鼠标查看三维坐标、海拔与坡度'; return }
          const slope = hit.slopePct != null ? ` · 坡度 ${hit.slopePct}%` : ''
          $('#cursorReadout').textContent = `${hit.location} · X ${hit.point[0]}  Z ${hit.point[2]} · 海拔 ${hit.elevation} m${slope}`
        },
        onDraftComment(draft) { openCommentComposer(draft) },
        onSelectPin(item) {
          selectedCommentId = item.id
          mapController?.setComments(comments.filter(c => c.assetId === activeAssetId), item.id)
          renderHierarchy()
          renderInspector()
          renderDock()
        },
        onStateChange() { renderToolbar() },
      })
      mapController.setComments(comments.filter(c => c.assetId === activeAssetId), selectedCommentId)
      renderToolbar()
      renderHierarchy()
    } else if (asset.category === 'model') {
      const file = catalog.find(f => f.path === asset.id)
      const loading = el(vpHost, 'div', '正在装入 3D 模型…', 'mediaStage')
      const { modelView } = await import('/viewport.mjs')
      if (signal.aborted) return
      loading.remove()
      modelController = await modelView(vpHost, file, signal)
      if (signal.aborted) return
      renderInspector()
      $('#cursorReadout').textContent = `${asset.title} · ${asset.subtitle}`
    } else if (asset.category === 'texture') {
      const stage = el(vpHost, 'div', null, 'mediaStage')
      const img = el(stage, 'img')
      img.src = asset.mediaUrl
      img.alt = asset.title
      el(stage, 'small', `${asset.title} · ${asset.subtitle}`)
      $('#cursorReadout').textContent = asset.subtitle
    } else if (asset.category === 'audio') {
      const stage = el(vpHost, 'div', null, 'mediaStage')
      el(stage, 'h2', asset.title)
      el(stage, 'small', asset.subtitle)
      const audio = el(stage, 'audio')
      audio.controls = true
      audio.src = asset.mediaUrl
      signal.addEventListener('abort', () => { audio.pause(); audio.removeAttribute('src') }, { once: true })
      $('#cursorReadout').textContent = asset.subtitle
    } else if (asset.category === 'blueprint') {
      const bpHost = el(vpHost, 'div', null, 'bpHost')
      if (asset.blueprintKind === 'pcg') {
        const primaryMap = assets.find(a => a.category === 'map')
        renderPcgBlueprint(bpHost, {
          mapAsset: primaryMap,
          comments,
          onSelectNode(node) { selectedCommentId = null; selectedBlueprintNode = node; renderInspector() },
          onOpenMap(mapId) { openAsset(mapId) },
        })
      } else if (asset.blueprintKind === 'runtime') {
        await renderRuntimeBlueprint(bpHost, {
          signal,
          onSelectNode(node) { selectedCommentId = null; selectedBlueprintNode = node; renderInspector() },
        })
      } else {
        await renderTraceBlueprint(bpHost, {
          signal,
          onSelectNode(node) { selectedCommentId = null; selectedBlueprintNode = node; renderInspector() },
        })
      }
      $('#cursorReadout').textContent = `${asset.title} · 点击蓝图节点在右侧 Inspector 查看详情`
    }
  } catch (e) {
    if (!signal.aborted) {
      vpHost.replaceChildren()
      el(vpHost, 'div', '加载失败：' + e.message, 'mediaStage')
    }
  }
}

async function reloadComments() {
  comments = await api('/api/comments')
  if (mapController) mapController.setComments(comments.filter(c => c.assetId === activeAssetId), selectedCommentId)
  renderHierarchy()
  renderDock()
}

let pollBusy = false
async function syncWorkspace(initial = false) {
  if (pollBusy) return
  pollBusy = true
  try {
    const [nextCatalog, nextAssets, nextComments] = await Promise.all([
      api('/catalog'),
      api('/assets'),
      api('/api/comments'),
    ])
    catalog = nextCatalog
    assets = nextAssets
    comments = nextComments
    $('#statusBadge').textContent = `${assets.length} 项内容`

    if (initial) {
      const hash = decodeURIComponent(location.hash.slice(1))
      const [hashPath, startParam] = hash.split('@')
      const target = assets.find(a => a.id === hashPath) ?? assets.find(a => a.id === 'maps/blank-terrain.json') ?? assets[0]
      if (target) await openAsset(target.id, startParam)
      let startMode = 'viewer'
      if (hashPath === 'playground') startMode = 'playground'
      else if (hashPath === 'explorer') startMode = 'explorer'
      else if (!hashPath) {
        try {
          const saved = localStorage.getItem(WB_MODE_KEY)
          if (['explorer', 'viewer', 'playground'].includes(saved)) startMode = saved
        } catch { /* ignore */ }
      }
      await setWorkbenchMode(startMode)
    } else {
      if (workbenchMode === 'explorer' && !document.activeElement?.closest('#explorerView input')) {
        renderExplorer()
      }
      const current = assets.find(a => a.id === activeAssetId)
      if (current) {
        if (activeAssetStamp && !activeAssetStamp.startsWith(`${current.id}|${current.revision ?? ''}|${current.modelRevision ?? ''}|`)) {
          activeAssetStamp = null
          await openAsset(current.id)
        } else {
          mapController?.setComments(comments.filter(c => c.assetId === activeAssetId), selectedCommentId)
          renderHierarchy()
          renderDock()
        }
      }
    }
  } catch {
    $('#statusBadge').textContent = '连接重试中'
  } finally {
    pollBusy = false
  }
}

// Top-level 3-pillar mode switcher: 文件管理器 | 阅览器 | Playground
function renderExplorer() {
  const root = $('#explorerView')
  root.replaceChildren()

  const rail = el(root, 'aside', null, 'panel glass-panel explorerRail')
  const railHead = el(rail, 'div', null, 'panelHeader')
  el(railHead, 'span', '文件管理器', 'panelTitle')
  el(railHead, 'small', `${assets.length} 项`)
  const railBody = el(rail, 'div', null, 'panelBody')
  const cats = [
    ['all', 'layers', '全部内容', assets.length],
    ['map', 'map', '地图空间', assets.filter(a => a.category === 'map').length],
    ['model', 'cube', '3D 模型', assets.filter(a => a.category === 'model').length],
    ['texture', 'image', '图形贴图', assets.filter(a => a.category === 'texture').length],
    ['audio', 'audio', '音频', assets.filter(a => a.category === 'audio').length],
    ['blueprint', 'nodes', '蓝图', assets.filter(a => a.category === 'blueprint').length],
  ]
  for (const [cid, ico, label, count] of cats) {
    const b = el(railBody, 'button', null, 'explorerCatBtn' + (explorerCategory === cid ? ' active' : ''))
    b.type = 'button'
    b.append(icon(ico, 14))
    el(b, 'span', label)
    el(b, 'small', String(count))
    b.onclick = () => { explorerCategory = cid; renderExplorer() }
  }

  const main = el(root, 'main', null, 'panel glass-panel explorerMain')
  const bar = el(main, 'div', null, 'viewportHeader')
  el(bar, 'b', cats.find(c => c[0] === explorerCategory)?.[2] || '全部内容')
  const tools = el(bar, 'div', null, 'contextTools')
  const searchWrap = el(tools, 'label', null, 'searchField')
  searchWrap.append(icon('search', 12))
  const searchInput = el(searchWrap, 'input')
  searchInput.type = 'search'
  searchInput.value = explorerQuery
  searchInput.placeholder = '筛选地图、模型、贴图、音频或蓝图…'
  searchInput.oninput = () => { explorerQuery = searchInput.value; renderExplorerGrid(grid) }

  const goPgBtn = iconButton(tools, 'flask', '打开 Playground', 'pill-btn', 12)
  goPgBtn.onclick = () => setWorkbenchMode('playground')

  const grid = el(main, 'div', null, 'explorerGrid')
  renderExplorerGrid(grid)
}

function renderExplorerGrid(grid) {
  grid.replaceChildren()
  const q = explorerQuery.trim().toLowerCase()
  const assetItems = assets.filter(a =>
    (explorerCategory === 'all' || a.category === explorerCategory) &&
    (!q || JSON.stringify([a.title, a.subtitle, a.category, a.id]).toLowerCase().includes(q))
  )

  if (!assetItems.length) {
    el(grid, 'div', '没有匹配的内容', 'emptyHint')
    return
  }

  for (const item of assetItems) {
    const card = el(grid, 'div', null, 'explorerCard' + (item.id === activeAssetId ? ' active' : ''))
    const thumb = el(card, 'div', null, 'explorerThumb')
    if (item.category === 'texture' && item.mediaUrl) {
      const im = el(thumb, 'img')
      im.src = item.mediaUrl
      im.alt = item.title
    } else {
      thumb.append(icon(CAT_ICONS[item.category] || 'cube', 22))
    }
    const meta = el(card, 'div', null, 'explorerMeta')
    el(meta, 'b', item.title)
    el(meta, 'small', item.subtitle)
    const acts = el(card, 'div', null, 'explorerActs')
    const viewBtn = iconButton(acts, 'eye', '阅览', 'pill-btn', 11)
    viewBtn.onclick = e => {
      e.stopPropagation()
      setWorkbenchMode('viewer')
      openAsset(item.id)
    }
    if (item.category === 'model' && item.clips?.length) {
      const pgBtn = iconButton(acts, 'flask', '试演', 'pill-btn', 11)
      pgBtn.onclick = e => {
        e.stopPropagation()
        setWorkbenchMode('playground', { targetMode: 'preview' })
      }
    }
    card.onclick = () => {
      setWorkbenchMode('viewer')
      openAsset(item.id)
    }
  }
}

async function setWorkbenchMode(mode, pgOptions = {}) {
  const next = ['explorer', 'viewer', 'playground'].includes(mode) ? mode : 'viewer'
  workbenchMode = next
  document.body.dataset.wbMode = next
  try { localStorage.setItem(WB_MODE_KEY, next) } catch { /* ignore */ }

  for (const btn of document.querySelectorAll('[data-wb-mode]')) {
    btn.classList.toggle('active', btn.dataset.wbMode === next)
  }

  const explorerEl = $('#explorerView')
  const pgEl = $('#playgroundView')
  explorerEl.hidden = next !== 'explorer'
  pgEl.hidden = next !== 'playground'

  if (next === 'explorer') {
    playgroundCtrl?.destroy?.()
    playgroundCtrl = null
    renderExplorer()
  } else if (next === 'playground') {
    if (!playgroundCtrl) {
      playgroundCtrl = createPlaygroundController(pgEl, {
        api,
        getCharacterModels: () => {
          const allModels = catalog.filter(f => f.kind === 'model' && !f.error)
          const chars = allModels.filter(f => (f.value?.bones ?? 0) > 0 || (f.value?.clips?.length ?? 0) > 0)
          return chars.length ? chars : allModels
        },
      })
    }
    await playgroundCtrl.open(pgOptions)
  } else {
    playgroundCtrl?.destroy?.()
    playgroundCtrl = null
    renderToolbar()
  }
  $('#copyViewBtn').onclick = async () => {
    const link = next === 'playground' ? '#playground'
      : next === 'explorer' ? '#explorer'
        : (mapController ? mapController.currentViewpointLink() : ('#' + (activeAssetId ?? '')))
    const full = location.origin + '/' + link
    await navigator.clipboard.writeText(full).catch(() => {})
    $('#copyViewBtn').textContent = '已复制'
    setTimeout(() => { $('#copyViewBtn').textContent = '复制视点' }, 1400)
  }
}

// Dock & Toolbar bindings
for (const btn of document.querySelectorAll('[data-wb-mode]')) {
  btn.onclick = () => setWorkbenchMode(btn.dataset.wbMode)
}
for (const btn of document.querySelectorAll('[data-dock]')) {
  btn.onclick = () => { activeDock = btn.dataset.dock; renderDock() }
}
$('#assetSearch').oninput = () => renderDock()

$('#copyViewBtn').onclick = async () => {
  const link = mapController ? mapController.currentViewpointLink() : ('#' + (activeAssetId ?? ''))
  const full = location.origin + '/' + link
  await navigator.clipboard.writeText(full).catch(() => {})
  $('#copyViewBtn').textContent = '已复制'
  setTimeout(() => { $('#copyViewBtn').textContent = '复制视点' }, 1400)
}

$('#resetMapBtn').onclick = async () => {
  await api('/api/maps/reset', { method: 'POST' })
  activeAssetStamp = null
  await syncWorkspace(false)
  await openAsset('maps/blank-terrain.json')
}

setInterval(() => { if (!document.hidden) syncWorkspace(false) }, 3000)
syncWorkspace(true)
