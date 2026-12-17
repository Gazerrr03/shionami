// Motion & Asset Workbench module for Mate Console.
// Handles the Assets domain (Motions, Expressions), the Surfaces domain overview
// (VR & Mobile mapping checks), and the shared 3D dual-surface preview stage.
import { compileMotionGesture, MOTION_ZONES } from '/shared/motions.js'

const $ = (selector) => document.querySelector(selector)
const el = (tag, text, className) => {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (text !== undefined) node.textContent = text
  return node
}

const CATEGORY_LABELS = {
  touch: '互动反应',
  idle: '闲置动作',
  state: '状态切换',
  menu: '菜单触发',
  clip: '烘焙整段',
}

const EXPRESSION_LABELS = {
  neutral: '自然 neutral',
  smile: '微笑 smile',
  happy: '开心 happy',
  shy: '害羞 shy',
  surprise: '惊讶 surprise',
  sad: '难过 sad',
  sleepy: '犯困 sleepy',
  pout: '嘟嘴 pout',
  attention: '专注 attention',
}

const POSTURE_LABELS = {
  any: '任意姿态',
  standing: '仅站姿',
  seated: '仅坐姿',
}

const TRIGGER_LABELS = {
  tap: '单击',
  hold: '长按',
  repeat: '长按连拍',
  none: '不绑定热区',
}

const SIDE_MODE_LABELS = {
  fixed: '固定骨骼',
  near: '近侧镜像 (.L/.R)',
  far: '远侧镜像 (.L/.R)',
}

const clone = (value) => JSON.parse(JSON.stringify(value))

function createStage({ onTick }) {
  let THREE, OrbitControls, PetRig
  let renderer, scene, camera, controls, rig, grid
  let rafId = 0
  let running = false
  let paused = false
  let lastNow = 0
  let ready = false
  let loading = null
  let surfaceMode = 'mobile'
  let pokeSide = 1
  let activeMotion = null
  let currentExprBeat = null

  const overlay = $('#stageOverlay')
  const canvas = $('#motionCanvas')
  const viewport = $('#motionViewport')

  function setOverlay(text, visible = true) {
    if (!overlay) return
    overlay.textContent = text
    overlay.hidden = !visible
  }

  function applyCamera(mode) {
    surfaceMode = mode
    viewport.dataset.surface = mode
    for (const btn of document.querySelectorAll('[data-surface-view]')) {
      btn.setAttribute('aria-pressed', String(btn.dataset.surfaceView === mode))
    }
    if (!camera || !controls) return
    if (mode === 'mobile') {
      camera.fov = 34
      camera.position.set(0, 1.08, 2.28)
      controls.target.set(0, 0.96, 0)
      if (grid) grid.visible = false
    } else {
      camera.fov = 42
      camera.position.set(0.55, 1.28, 2.85)
      controls.target.set(0, 0.88, 0)
      if (grid) grid.visible = true
    }
    camera.updateProjectionMatrix()
    controls.update()
  }

  function resize() {
    if (!renderer || !camera || !viewport) return
    const width = Math.max(1, viewport.clientWidth)
    const height = Math.max(1, viewport.clientHeight)
    renderer.setSize(width, height, false)
    camera.aspect = width / height
    camera.updateProjectionMatrix()
  }

  async function ensureLoaded(modelUrl = '/models/quest3/deepseek.glb') {
    if (ready) return true
    if (loading) return loading
    loading = (async () => {
      try {
        setOverlay('正在加载 3D 引擎与角色模型…', true)
        const [threeMod, orbitMod, rigMod] = await Promise.all([
          import('/vendor/three/build/three.module.js'),
          import('/vendor/three/examples/jsm/controls/OrbitControls.js'),
          import('/shared/rig.js'),
        ])
        THREE = threeMod
        OrbitControls = orbitMod.OrbitControls
        PetRig = rigMod.PetRig

        renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true })
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
        renderer.outputColorSpace = THREE.SRGBColorSpace

        scene = new THREE.Scene()
        camera = new THREE.PerspectiveCamera(34, 1, 0.1, 40)

        const hemi = new THREE.HemisphereLight(0xf6fbfa, 0x263842, 1.05)
        scene.add(hemi)
        const dir = new THREE.DirectionalLight(0xffffff, 0.45)
        dir.position.set(1.5, 2.5, 2)
        scene.add(dir)

        grid = new THREE.GridHelper(4.4, 16, 0x3b867d, 0x243b42)
        grid.position.y = 0
        grid.visible = surfaceMode === 'vr'
        scene.add(grid)

        controls = new OrbitControls(camera, canvas)
        controls.enableDamping = true
        controls.dampingFactor = 0.08
        controls.minDistance = 1.1
        controls.maxDistance = 5.5
        controls.maxPolarAngle = Math.PI * 0.54

        rig = new PetRig({ scene, camera })
        await rig.load(modelUrl)
        applyCamera(surfaceMode)
        resize()
        new ResizeObserver(resize).observe(viewport)
        ready = true
        setOverlay('', false)
        startLoop()
        return true
      } catch (err) {
        setOverlay('3D 舞台无法初始化（' + (err?.message || '需要 WebGL 支持') + '），仍可继续编辑与保存动作库。', true)
        loading = null
        return false
      }
    })()
    return loading
  }

  function stepExpressionBeat(dt) {
    if (!currentExprBeat || !rig) return
    currentExprBeat.t += dt
    const p = currentExprBeat.t / currentExprBeat.duration
    if (p >= 1) {
      currentExprBeat = null
      rig.setExpression('neutral')
      return
    }
    const beats = currentExprBeat.beats
    if (!beats.length) return
    let target = beats[0][1]
    for (const [at, pose] of beats) {
      if (p >= at) target = pose
    }
    if (target.curl) rig.rot('Curl', -target.curl * 0.45, 0, 0)
    if (target.fins) {
      rig.rot('Fin.L', 0, 0, -target.fins * 0.45)
      rig.rot('Fin.R', 0, 0, target.fins * 0.45)
    }
    if (target.tilt) rig.rot('Head', 0, 0, target.tilt * 0.16)
    if (target.down) rig.rot('Head', target.down * 0.12, 0, 0)
  }

  function frame(now) {
    if (!running) return
    rafId = requestAnimationFrame(frame)
    const dt = lastNow ? Math.min(0.05, (now - lastNow) / 1000) : 1 / 60
    lastNow = now
    if (rig?.loaded) {
      if (!paused) {
        rig.update(dt)
        stepExpressionBeat(dt)
      }
      if (rig.gesture && activeMotion) {
        const dur = Math.max(0.01, rig.gesture.seconds || activeMotion.seconds || 1)
        const t = Math.min(dur, rig.gesture.t || 0)
        onTick?.(t, dur)
      }
    }
    controls?.update()
    renderer?.render(scene, camera)
  }

  function startLoop() {
    if (running || !ready) return
    running = true
    lastNow = 0
    rafId = requestAnimationFrame(frame)
  }

  function pauseLoop() {
    running = false
    if (rafId) cancelAnimationFrame(rafId)
    rafId = 0
  }

  function playMotion(motion) {
    activeMotion = motion
    currentExprBeat = null
    if (!motion || !rig?.loaded) return
    paused = false
    $('#stagePause').textContent = '暂停'
    rig.pokeSide = pokeSide
    const scale = surfaceMode === 'mobile' ? (motion.mobile?.scale ?? 1) : 1
    const compiled = compileMotionGesture(motion, { scale })
    if (motion.id !== 'wake' && rig.sleeping && motion.sleeping !== true) rig.sleeping = false
    rig.startGesture(compiled)
    onTick?.(0, compiled.seconds)
  }

  function scrubTo(fraction) {
    if (!rig?.loaded || !activeMotion) return
    if (!rig.gesture || rig.gesture.key !== activeMotion.id) {
      playMotion(activeMotion)
    }
    paused = true
    $('#stagePause').textContent = '继续'
    const dur = Math.max(0.01, rig.gesture.seconds || activeMotion.seconds || 1)
    rig.gesture.t = Math.min(dur - 0.001, Math.max(0, fraction * dur))
    if (rig.oneShot && activeMotion.kind === 'clip') {
      rig.oneShot.time = rig.gesture.t * (activeMotion.timeScale ?? 1)
    }
    rig.update(0.0001)
    renderer?.render(scene, camera)
    onTick?.(rig.gesture.t, dur)
  }

  function previewExpressionPreset(name) {
    if (!rig?.loaded) return
    activeMotion = null
    currentExprBeat = null
    paused = false
    $('#stagePause').textContent = '暂停'
    rig.stopGesture()
    rig.setExpression(name, { hold: 4 })
  }

  function previewExpressionSkill(skill) {
    if (!rig?.loaded) return
    activeMotion = null
    paused = false
    $('#stagePause').textContent = '暂停'
    rig.stopGesture()
    const duration = Array.isArray(skill.duration) ? skill.duration[1] || 1.6 : 1.6
    // Map skill tone to nearest base preset while beats animate secondary bones.
    const hasSmile = skill.beats?.some(([, b]) => (b.smile || 0) > 0.3)
    const hasBlush = skill.beats?.some(([, b]) => (b.blush || 0) > 0.25)
    const hasWide = skill.beats?.some(([, b]) => (b.eyes || 0) > 0.45)
    const preset = hasBlush ? 'shy' : hasWide ? 'surprise' : hasSmile ? 'smile' : 'attention'
    rig.setExpression(preset, { hold: duration + 0.3 })
    currentExprBeat = { t: 0, duration, beats: skill.beats || [] }
  }

  return {
    ensureLoaded,
    startLoop,
    pauseLoop,
    applyCamera,
    playMotion,
    scrubTo,
    previewExpressionPreset,
    previewExpressionSkill,
    togglePause() {
      paused = !paused
      $('#stagePause').textContent = paused ? '继续' : '暂停'
      return paused
    },
    toggleSide() {
      pokeSide = -pokeSide
      $('#stageSide').textContent = pokeSide > 0 ? '右侧触发' : '左侧触发'
      if (activeMotion) playMotion(activeMotion)
    },
    getSurfaceMode: () => surfaceMode,
    isReady: () => ready,
  }
}

export function createMotionWorkbench({ api, notice, onDirty, onSwitchTab }) {
  let snapshot = null
  let draft = null
  let meta = null
  let expressionsData = null
  let selectedId = null
  let saving = false
  let activeTab = 'motions'
  let activeExprPreset = 'neutral'

  const filters = { query: '', kind: 'all', surface: 'all', status: 'all' }

  const stage = createStage({
    onTick(t, dur) {
      $('#stageScrub').value = String(Math.min(1, Math.max(0, t / Math.max(0.01, dur))))
      $('#stageTime').textContent = t.toFixed(2) + ' / ' + dur.toFixed(2) + 's'
    },
  })

  function isDirty() {
    if (!snapshot || !draft) return false
    return JSON.stringify(draft) !== JSON.stringify(snapshot.library)
  }

  function updateStatus(customText, state) {
    const dirty = isDirty()
    onDirty?.(dirty)
    $('#motionSave').disabled = saving || !dirty
    $('#motionUndo').disabled = saving || !dirty
    const status = $('#motionStatus')
    if (customText) {
      status.textContent = customText
      status.className = state || ''
      return
    }
    status.textContent = saving ? '保存中…' : dirty ? '有未保存修改' : '与 public/motions.json 一致'
    status.className = dirty ? 'dirty' : 'ok'
  }

  function currentMotion() {
    return draft?.motions.find((m) => m.id === selectedId) || null
  }

  function filteredMotions() {
    if (!draft) return []
    const q = filters.query.trim().toLowerCase()
    return draft.motions.filter((m) => {
      if (filters.kind !== 'all' && m.kind !== filters.kind) return false
      if (filters.surface !== 'all' && !m.surfaces.includes(filters.surface)) return false
      if (filters.status !== 'all' && m.status !== filters.status) return false
      if (!q) return true
      const hay = [m.id, m.name, m.agent?.intent || '', ...(m.agent?.tags || [])].join(' ').toLowerCase()
      return hay.includes(q)
    })
  }

  function updateStageMeta(motion) {
    const metaBox = $('#stageMeta')
    const rawBox = $('#motionJsonRaw')
    if (!motion) {
      metaBox.textContent = '未选择动作'
      rawBox.textContent = ''
      return
    }
    const kindText = motion.kind === 'clip' ? '烘焙 Clip · ' + motion.clip : '程序化 · ' + (motion.tracks?.length || 0) + ' 条骨骼轨道'
    const surfacesText = motion.surfaces.length ? motion.surfaces.map((s) => (s === 'vr' ? 'VR' : 'Mobile')).join(' + ') : '未开放'
    metaBox.replaceChildren(
      el('span', motion.name + ' (' + motion.id + ') · ' + kindText),
      el('span', '表情 ' + motion.expression + ' · 开放端 ' + surfacesText, 'badge'),
    )
    rawBox.textContent = JSON.stringify(motion, null, 2)
  }

  function renderSummary() {
    if (!draft) return
    const total = draft.motions.length
    const clips = draft.clips.length
    const vrCount = draft.motions.filter((m) => m.surfaces.includes('vr')).length
    const mobileCount = draft.motions.filter((m) => m.surfaces.includes('mobile')).length
    const draftCount = draft.motions.filter((m) => m.status === 'draft').length
    const box = $('#motionSummary')
    box.replaceChildren(
      el('span', '烘焙 Clip ' + clips + ' 段', 'chip'),
      el('span', '总动作 ' + total + ' 个', 'chip'),
      el('span', 'VR 开放 ' + vrCount, 'chip'),
      el('span', 'Mobile 开放 ' + mobileCount, 'chip'),
      el('span', '草稿 ' + draftCount, draftCount ? 'badge draft' : 'badge muted'),
    )
  }

  function renderList() {
    const list = $('#motionList')
    const items = filteredMotions()
    list.replaceChildren()
    if (!items.length) {
      list.append(el('div', '没有匹配当前筛选条件的动作。', 'motion-item'))
      return
    }
    for (const m of items) {
      const row = el('div', undefined, 'motion-item')
      row.setAttribute('role', 'option')
      row.setAttribute('aria-selected', String(m.id === selectedId))
      row.onclick = () => {
        selectedId = m.id
        renderList()
        renderEditor()
        updateStageMeta(m)
        stage.playMotion(m)
      }
      const main = el('div', undefined, 'motion-item-main')
      const title = el('div', undefined, 'motion-item-title')
      title.append(el('span', m.name), el('code', m.id))
      title.append(el('span', m.status === 'published' ? '已发布' : '草稿', m.status === 'published' ? 'badge' : 'badge draft'))
      const metaLine = el('div', undefined, 'motion-item-meta')
      metaLine.append(
        el('span', m.kind === 'clip' ? 'Clip' : '程序化 ' + (m.tracks?.length || 0) + '轨'),
        el('span', '· ' + m.seconds + 's'),
        el('span', '· ' + (m.surfaces.length ? m.surfaces.map((s) => (s === 'vr' ? 'VR' : 'Mobile')).join('/') : '仅调试')),
      )
      if (m.mobile?.zone) metaLine.append(el('span', '· 热区 ' + m.mobile.zone))
      main.append(title, metaLine)

      const playBtn = el('button', '试播', 'small')
      playBtn.type = 'button'
      playBtn.onclick = (event) => {
        event.stopPropagation()
        selectedId = m.id
        renderList()
        renderEditor()
        updateStageMeta(m)
        stage.playMotion(m)
      }
      row.append(main, playBtn)
      list.append(row)
    }
  }

  function mutateMotion(fn, { replay = true, rerenderEditor = false } = {}) {
    const m = currentMotion()
    if (!m) return
    fn(m)
    updateStatus()
    renderSummary()
    renderList()
    renderSurfaces()
    updateStageMeta(m)
    if (rerenderEditor) renderEditor()
    if (replay) stage.playMotion(m)
  }

  function makeField(labelText, control, className) {
    const label = el('label', labelText, className)
    label.append(control)
    return label
  }

  function makeSelect(options, value, onChange) {
    const select = document.createElement('select')
    for (const [val, text] of options) {
      const opt = document.createElement('option')
      opt.value = val
      opt.textContent = text
      select.append(opt)
    }
    select.value = value
    select.onchange = () => onChange(select.value)
    return select
  }

  function renderTrackEditor(motion) {
    const section = el('section', undefined, 'me-section')
    const head = el('div', undefined, 'row')
    head.append(el('h3', '骨骼叠加轨道（' + (motion.tracks?.length || 0) + ' 条）'))
    const addBtn = el('button', '＋ 添加轨道', 'small')
    addBtn.type = 'button'
    addBtn.onclick = () => {
      mutateMotion(
        (m) => {
          m.tracks ??= []
          m.tracks.push({
            bone: 'Head',
            sideMode: 'fixed',
            rx: 0.1,
            ry: 0,
            rz: 0,
            envelope: [0, 0.2, 0.65, 1],
          })
        },
        { replay: true, rerenderEditor: true },
      )
    }
    head.append(addBtn)
    section.append(head)

    const list = el('div', undefined, 'track-list')
    const boneOptions = (meta?.bones || []).map((b) => [b, b])

    for (let i = 0; i < (motion.tracks || []).length; i++) {
      const track = motion.tracks[i]
      const card = el('div', undefined, 'track-card')

      const top = el('div', undefined, 'track-top')
      const boneOpts = boneOptions.some(([b]) => b === track.bone)
        ? boneOptions
        : [[track.bone, track.bone], ...boneOptions]
      top.append(
        makeField(
          '目标骨骼',
          makeSelect(boneOpts, track.bone, (val) => mutateMotion((m) => (m.tracks[i].bone = val))),
        ),
        makeField(
          '左右侧模式',
          makeSelect(Object.entries(SIDE_MODE_LABELS), track.sideMode || 'fixed', (val) =>
            mutateMotion((m) => (m.tracks[i].sideMode = val)),
          ),
        ),
      )
      const removeBtn = el('button', '移除', 'small')
      removeBtn.type = 'button'
      removeBtn.onclick = () =>
        mutateMotion((m) => m.tracks.splice(i, 1), { replay: true, rerenderEditor: true })
      top.append(removeBtn)
      card.append(top)

      // Three-axis rotation sliders (rx, ry, rz)
      const axes = el('div', undefined, 'track-axes')
      for (const [axis, label] of [
        ['rx', 'X 俯仰'],
        ['ry', 'Y 偏航'],
        ['rz', 'Z 侧倾'],
      ]) {
        const box = el('div', undefined, 'axis-box')
        const header = el('span')
        const valOut = el('strong', Number(track[axis] || 0).toFixed(2) + ' rad')
        header.append(el('em', label), valOut)
        const range = document.createElement('input')
        range.type = 'range'
        range.min = '-2.5'
        range.max = '2.5'
        range.step = '0.01'
        range.value = String(track[axis] ?? 0)
        range.setAttribute('aria-label', track.bone + ' ' + label)
        range.oninput = () => {
          const num = Math.round(range.valueAsNumber * 1000) / 1000
          valOut.textContent = num.toFixed(2) + ' rad'
          mutateMotion((m) => (m.tracks[i][axis] = num))
        }
        box.append(header, range)
        axes.append(box)
      }
      card.append(axes)

      // Envelope [a, b, c, d]
      const envRow = el('div', undefined, 'track-env')
      const envLabels = ['起淡入 a', '峰值起 b', '峰值止 c', '终淡出 d']
      for (let e = 0; e < 4; e++) {
        const input = document.createElement('input')
        input.type = 'number'
        input.min = '0'
        input.max = '1'
        input.step = '0.05'
        input.value = String(track.envelope?.[e] ?? [0, 0.2, 0.65, 1][e])
        input.onchange = () => {
          const val = Math.min(1, Math.max(0, Number(input.value) || 0))
          mutateMotion((m) => {
            const next = [...(m.tracks[i].envelope || [0, 0.2, 0.65, 1])]
            next[e] = Math.round(val * 100) / 100
            next.sort((x, y) => x - y)
            m.tracks[i].envelope = next
          }, { replay: true, rerenderEditor: true })
        }
        envRow.append(makeField(envLabels[e], input))
      }
      card.append(envRow)

      // Mirror flags + optional wave toggle
      const flags = el('div', undefined, 'me-checks')
      for (const [flag, title] of [
        ['mirrorY', 'Y 随触碰侧'],
        ['mirrorZ', 'Z 随触碰侧'],
        ['awayY', 'Y 反向躲避'],
        ['awayZ', 'Z 反向躲避'],
      ]) {
        const cb = document.createElement('input')
        cb.type = 'checkbox'
        cb.checked = Boolean(track[flag])
        cb.onchange = () =>
          mutateMotion((m) => {
            if (cb.checked) m.tracks[i][flag] = true
            else delete m.tracks[i][flag]
          })
        const lbl = el('label')
        lbl.append(cb, document.createTextNode(title))
        flags.append(lbl)
      }
      const waveCb = document.createElement('input')
      waveCb.type = 'checkbox'
      waveCb.checked = Boolean(track.wave)
      waveCb.onchange = () =>
        mutateMotion(
          (m) => {
            if (waveCb.checked) {
              m.tracks[i].wave = {
                axis: 'rz',
                amp: 0.12,
                cycles: 2,
                window: [...(m.tracks[i].envelope || [0, 0.2, 0.7, 1])],
              }
            } else {
              delete m.tracks[i].wave
            }
          },
          { replay: true, rerenderEditor: true },
        )
      const waveLbl = el('label')
      waveLbl.append(waveCb, document.createTextNode('叠加周期晃动'))
      flags.append(waveLbl)
      card.append(flags)

      if (track.wave) {
        const waveBox = el('div', undefined, 'track-wave')
        waveBox.append(
          makeField(
            '晃动轴',
            makeSelect(
              [
                ['rx', 'X 轴'],
                ['ry', 'Y 轴'],
                ['rz', 'Z 轴'],
              ],
              track.wave.axis,
              (val) => mutateMotion((m) => (m.tracks[i].wave.axis = val)),
            ),
          ),
        )
        const ampInput = document.createElement('input')
        ampInput.type = 'number'
        ampInput.step = '0.02'
        ampInput.min = '-1.5'
        ampInput.max = '1.5'
        ampInput.value = String(track.wave.amp)
        ampInput.onchange = () =>
          mutateMotion((m) => (m.tracks[i].wave.amp = Number(ampInput.value) || 0))
        waveBox.append(makeField('幅度 (rad)', ampInput))

        const cycInput = document.createElement('input')
        cycInput.type = 'number'
        cycInput.step = '0.5'
        cycInput.min = '0.5'
        cycInput.max = '12'
        cycInput.value = String(track.wave.cycles)
        cycInput.onchange = () =>
          mutateMotion((m) => (m.tracks[i].wave.cycles = Math.max(0.25, Number(cycInput.value) || 1)))
        waveBox.append(makeField('周期数', cycInput))
        card.append(waveBox)
      }

      list.append(card)
    }

    if (!motion.tracks?.length) {
      list.append(el('p', '当前没有骨骼轨道，点击右上角「＋ 添加轨道」开始编排动作。'))
    }
    section.append(list)
    return section
  }

  function renderEditor() {
    const container = $('#motionEditor')
    const m = currentMotion()
    container.replaceChildren()
    if (!m) {
      container.append(el('p', '从上方列表选择一个动作，或点击「＋ 新建动作」。'))
      return
    }

    // Section 1: Identity & asset metadata
    const basic = el('section', undefined, 'me-section')
    const basicHead = el('div', undefined, 'row')
    basicHead.append(el('h3', '基础资产信息'))
    const actionsRow = el('div', undefined, 'actions')
    const dupBtn = el('button', '复制为草稿', 'small')
    dupBtn.type = 'button'
    dupBtn.onclick = () => {
      const copy = clone(m)
      let suffix = 1
      while (draft.motions.some((item) => item.id === m.id + '-v' + suffix)) suffix++
      copy.id = m.id + '-v' + suffix
      copy.name = m.name + ' 副本'
      copy.status = 'draft'
      draft.motions.unshift(copy)
      selectedId = copy.id
      updateStatus()
      renderSummary()
      renderList()
      renderEditor()
      renderSurfaces()
      updateStageMeta(copy)
      stage.playMotion(copy)
      notice('已复制动作草稿 ' + copy.id)
    }
    const delBtn = el('button', '删除动作', 'small')
    delBtn.type = 'button'
    delBtn.onclick = () => {
      if (!confirm('确认从当前草稿删除动作「' + m.name + '」？保存前可撤销。')) return
      const idx = draft.motions.findIndex((item) => item.id === m.id)
      draft.motions.splice(idx, 1)
      selectedId = draft.motions[Math.min(idx, draft.motions.length - 1)]?.id || null
      updateStatus()
      renderSummary()
      renderList()
      renderEditor()
      renderSurfaces()
      updateStageMeta(currentMotion())
    }
    actionsRow.append(dupBtn, delBtn)
    basicHead.append(actionsRow)
    basic.append(basicHead)

    const grid1 = el('div', undefined, 'me-grid')
    const idInput = document.createElement('input')
    idInput.value = m.id
    idInput.onchange = () => {
      const nextId = idInput.value.trim()
      if (!/^[a-z][a-zA-Z0-9_-]{0,62}$/.test(nextId)) {
        notice('动作 ID 需以小写字母开头，只含字母、数字、- 或 _。')
        idInput.value = m.id
        return
      }
      if (nextId !== m.id && draft.motions.some((item) => item.id === nextId)) {
        notice('动作 ID "' + nextId + '" 已存在。')
        idInput.value = m.id
        return
      }
      mutateMotion((item) => {
        item.id = nextId
        selectedId = nextId
      }, { replay: false })
    }
    const nameInput = document.createElement('input')
    nameInput.value = m.name
    nameInput.oninput = () => mutateMotion((item) => (item.name = nameInput.value), { replay: false })

    const secInput = document.createElement('input')
    secInput.type = 'number'
    secInput.min = '0.2'
    secInput.max = '30'
    secInput.step = '0.05'
    secInput.value = String(m.seconds)
    secInput.onchange = () =>
      mutateMotion((item) => (item.seconds = Math.min(30, Math.max(0.2, Number(secInput.value) || 1))))

    const heartsInput = document.createElement('input')
    heartsInput.type = 'number'
    heartsInput.min = '0'
    heartsInput.max = '12'
    heartsInput.step = '1'
    heartsInput.value = String(m.hearts ?? 0)
    heartsInput.onchange = () =>
      mutateMotion((item) => (item.hearts = Math.min(12, Math.max(0, Math.round(Number(heartsInput.value) || 0)))), {
        replay: false,
      })

    grid1.append(
      makeField('动作 ID', idInput),
      makeField('中文名称', nameInput),
      makeField(
        '发布状态',
        makeSelect(
          [
            ['published', '已发布 published'],
            ['draft', '草稿 draft'],
          ],
          m.status,
          (val) => mutateMotion((item) => (item.status = val), { replay: false }),
        ),
      ),
      makeField(
        '资产分类',
        makeSelect(Object.entries(CATEGORY_LABELS), m.category, (val) =>
          mutateMotion((item) => (item.category = val), { replay: false }),
        ),
      ),
      makeField(
        '实现方式',
        makeSelect(
          [
            ['procedural', '程序化骨骼叠加'],
            ['clip', 'GLB 烘焙 Clip'],
          ],
          m.kind,
          (val) =>
            mutateMotion(
              (item) => {
                item.kind = val
                if (val === 'clip') {
                  item.clip = item.clip || draft.clips[1]?.id || draft.clips[0]?.id || 'dance'
                  item.timeScale = item.timeScale || 1
                  delete item.tracks
                } else {
                  delete item.clip
                  delete item.timeScale
                  item.tracks = item.tracks || [
                    { bone: 'Head', sideMode: 'fixed', rx: 0.1, ry: 0, rz: 0, envelope: [0, 0.2, 0.65, 1] },
                  ]
                }
              },
              { replay: true, rerenderEditor: true },
            ),
        ),
      ),
      makeField(
        '伴随表情',
        makeSelect(Object.entries(EXPRESSION_LABELS), m.expression, (val) =>
          mutateMotion((item) => (item.expression = val)),
        ),
      ),
      makeField('时长（秒）', secInput),
      makeField('爱心粒子数', heartsInput),
    )

    if (m.kind === 'clip') {
      const clipOptions = draft.clips.map((c) => [c.id, c.name + ' (' + c.clip + ')'])
      const speedInput = document.createElement('input')
      speedInput.type = 'number'
      speedInput.min = '0.25'
      speedInput.max = '3'
      speedInput.step = '0.05'
      speedInput.value = String(m.timeScale ?? 1)
      speedInput.onchange = () =>
        mutateMotion((item) => (item.timeScale = Math.min(3, Math.max(0.25, Number(speedInput.value) || 1))))
      grid1.append(
        makeField(
          '源 Clip',
          makeSelect(clipOptions, m.clip, (val) => mutateMotion((item) => (item.clip = val))),
        ),
        makeField('播放倍速', speedInput),
      )
    } else {
      const turnInput = document.createElement('input')
      turnInput.type = 'number'
      turnInput.min = '-3.15'
      turnInput.max = '3.15'
      turnInput.step = '0.1'
      turnInput.value = String(m.turnTarget ?? 0)
      turnInput.onchange = () =>
        mutateMotion((item) => {
          const val = Number(turnInput.value) || 0
          if (val === 0) delete item.turnTarget
          else item.turnTarget = val
        })
      grid1.append(
        makeField('整体转身角 (rad，0 不转)', turnInput),
        makeField(
          '单眼眨眼',
          makeSelect(
            [
              ['', '无'],
              ['L', '眨左眼'],
              ['R', '眨右眼'],
            ],
            m.winkSide || '',
            (val) =>
              mutateMotion((item) => {
                if (val) item.winkSide = val
                else delete item.winkSide
              }),
          ),
        ),
      )
    }
    basic.append(grid1)

    const silentChecks = el('div', undefined, 'me-checks')
    const silentCb = document.createElement('input')
    silentCb.type = 'checkbox'
    silentCb.checked = Boolean(m.silent)
    silentCb.onchange = () => mutateMotion((item) => (item.silent = silentCb.checked), { replay: false })
    const silentLbl = el('label')
    silentLbl.append(silentCb, document.createTextNode('静默动作（不冒台词气泡、不触发语音合成）'))
    silentChecks.append(silentLbl)
    basic.append(silentChecks)
    container.append(basic)

    // Section 2: Surface availability & Agent semantic bindings
    const cross = el('section', undefined, 'me-section')
    cross.append(el('h3', '体验端适配（VR & Mobile）与 Agent 语义'))

    const surfChecks = el('div', undefined, 'me-checks')
    for (const [key, label] of [
      ['vr', '开放至 VR 空间端'],
      ['mobile', '开放至移动端'],
    ]) {
      const cb = document.createElement('input')
      cb.type = 'checkbox'
      cb.checked = m.surfaces.includes(key)
      cb.onchange = () =>
        mutateMotion((item) => {
          const set = new Set(item.surfaces)
          if (cb.checked) set.add(key)
          else set.delete(key)
          item.surfaces = [...set]
        }, { replay: false })
      const lbl = el('label')
      lbl.append(cb, document.createTextNode(label))
      surfChecks.append(lbl)
    }
    cross.append(surfChecks)

    const grid2 = el('div', undefined, 'me-grid-3')
    grid2.style.marginTop = '12px'
    const zoneOptions = [['', '不绑定热区'], ...MOTION_ZONES.map((z) => [z.id, z.label + ' (' + z.id + ')'])]
    const scaleInput = document.createElement('input')
    scaleInput.type = 'number'
    scaleInput.min = '0.3'
    scaleInput.max = '1.5'
    scaleInput.step = '0.05'
    scaleInput.value = String(m.mobile?.scale ?? 1)
    scaleInput.onchange = () =>
      mutateMotion((item) => {
        item.mobile ??= { zone: '', trigger: 'none', scale: 1 }
        item.mobile.scale = Math.min(1.5, Math.max(0.3, Number(scaleInput.value) || 1))
      })

    grid2.append(
      makeField(
        '移动端热区',
        makeSelect(zoneOptions, m.mobile?.zone || '', (val) =>
          mutateMotion((item) => {
            item.mobile ??= { zone: '', trigger: 'none', scale: 1 }
            item.mobile.zone = val
            if (val && item.mobile.trigger === 'none') item.mobile.trigger = 'tap'
            if (!val) item.mobile.trigger = 'none'
          }, { replay: false, rerenderEditor: true }),
        ),
      ),
      makeField(
        '移动端触发方式',
        makeSelect(Object.entries(TRIGGER_LABELS), m.mobile?.trigger || 'none', (val) =>
          mutateMotion((item) => {
            item.mobile ??= { zone: '', trigger: 'none', scale: 1 }
            item.mobile.trigger = val
          }, { replay: false }),
        ),
      ),
      makeField('移动端幅度缩放', scaleInput),
      makeField(
        'VR 姿态兼容',
        makeSelect(Object.entries(POSTURE_LABELS), m.vr?.posture || 'any', (val) =>
          mutateMotion((item) => {
            item.vr ??= { posture: 'any', interruptible: true, allowContact: false }
            item.vr.posture = val
          }, { replay: false }),
        ),
      ),
    )

    const vrChecks = el('div', undefined, 'me-checks')
    vrChecks.style.gridColumn = 'span 2'
    for (const [field, title] of [
      ['interruptible', 'VR 允许被导航/对话打断'],
      ['allowContact', 'VR 涉及近距离接触'],
    ]) {
      const cb = document.createElement('input')
      cb.type = 'checkbox'
      cb.checked = Boolean(m.vr?.[field])
      cb.onchange = () =>
        mutateMotion((item) => {
          item.vr ??= { posture: 'any', interruptible: true, allowContact: false }
          item.vr[field] = cb.checked
        }, { replay: false })
      const lbl = el('label')
      lbl.append(cb, document.createTextNode(title))
      vrChecks.append(lbl)
    }
    grid2.append(vrChecks)

    const tagsInput = document.createElement('input')
    tagsInput.placeholder = '例如 affection, headpat（逗号分隔）'
    tagsInput.value = (m.agent?.tags || []).join(', ')
    tagsInput.onchange = () =>
      mutateMotion((item) => {
        item.agent ??= { tags: [], intent: '' }
        item.agent.tags = tagsInput.value
          .split(/[,，\s]+/)
          .map((t) => t.trim())
          .filter(Boolean)
          .slice(0, 8)
      }, { replay: false })

    const intentInput = document.createElement('input')
    intentInput.placeholder = '描述 Agent 在何种语境下调用或呈现此动作'
    intentInput.value = m.agent?.intent || ''
    intentInput.oninput = () =>
      mutateMotion((item) => {
        item.agent ??= { tags: [], intent: '' }
        item.agent.intent = intentInput.value
      }, { replay: false })

    grid2.append(
      makeField('Agent 语义标签', tagsInput),
      makeField('Agent 触发意图说明', intentInput, 'me-span2'),
    )
    cross.append(grid2)
    container.append(cross)

    // Section 3: Procedural bone tracks
    if (m.kind === 'procedural') {
      container.append(renderTrackEditor(m))
    }
  }

  function renderExpressions() {
    if (!expressionsData) return
    const presetsBox = $('#exprPresets')
    presetsBox.replaceChildren()
    for (const name of expressionsData.presets || []) {
      const btn = el('button', EXPRESSION_LABELS[name] || name, 'small')
      btn.type = 'button'
      btn.setAttribute('aria-pressed', String(name === activeExprPreset))
      btn.onclick = () => {
        activeExprPreset = name
        renderExpressions()
        stage.previewExpressionPreset(name)
        $('#stageMeta').replaceChildren(
          el('span', '基础表情预设 · ' + (EXPRESSION_LABELS[name] || name)),
          el('span', 'shared/expressions.js', 'badge'),
        )
      }
      presetsBox.append(btn)
    }

    const skills = expressionsData.skills || []
    $('#exprCount').textContent = skills.length + ' 条微表演'
    const list = $('#exprList')
    list.replaceChildren()
    for (const skill of skills) {
      const card = el('div', undefined, 'expr-card')
      const head = el('div', undefined, 'row')
      const title = el('div', undefined, 'motion-item-title')
      title.append(
        el('span', skill.intent || skill.id),
        el('code', skill.id + ' @v' + (skill.version || 1)),
        el('span', skill.status === 'published' ? '已发布' : skill.status || 'draft', skill.status === 'published' ? 'badge' : 'badge draft'),
      )
      const tryBtn = el('button', '在舞台试演', 'small')
      tryBtn.type = 'button'
      tryBtn.onclick = () => {
        stage.previewExpressionSkill(skill)
        $('#stageMeta').replaceChildren(
          el('span', '微表演 · ' + (skill.intent || skill.id) + '（' + (skill.beats?.length || 0) + ' 拍）'),
          el('span', skill.status || 'draft', skill.status === 'published' ? 'badge' : 'badge draft'),
        )
        $('#motionJsonRaw').textContent = JSON.stringify(skill, null, 2)
      }
      head.append(title, tryBtn)
      card.append(head)
      if (skill.source) card.append(el('p', skill.source))
      if (skill.example?.length) {
        card.append(el('p', '示例：玩家「' + skill.example[0] + '」→ 伴侣「' + (skill.example[1] || '') + '」'))
      }
      const beatsBox = el('div', undefined, 'expr-beats')
      for (const [at, pose] of skill.beats || []) {
        const keys = Object.entries(pose)
          .map(([k, v]) => k + ' ' + (v > 0 ? '+' : '') + v)
          .join(', ')
        beatsBox.append(el('span', Math.round(at * 100) + '%: ' + keys, 'badge muted'))
      }
      card.append(beatsBox)
      list.append(card)
    }
  }

  function renderSurfaces() {
    if (!draft) return
    const zoneBox = $('#mobileZoneSummary')
    zoneBox.replaceChildren()
    for (const z of MOTION_ZONES) {
      const bound = draft.motions.filter((m) => m.mobile?.zone === z.id)
      const tap = bound.find((m) => m.mobile.trigger === 'tap' || m.mobile.trigger === 'repeat')
      const hold = bound.find((m) => m.mobile.trigger === 'hold' || m.mobile.trigger === 'repeat')
      const issues = []
      if (!bound.length) issues.push('未绑定动作')
      for (const item of bound) {
        if (!item.surfaces.includes('mobile')) issues.push(item.id + ' 未开放移动端')
        if (item.status !== 'published') issues.push(item.id + ' 仍是草稿')
      }
      const card = el('div', undefined, 'surface-card' + (issues.length ? ' issue' : ''))
      const top = el('div', undefined, 'surface-card-row')
      top.append(
        el('strong', z.label + ' (' + z.id + ')'),
        el('span', issues.length ? issues[0] : '就绪', issues.length ? 'badge warn' : 'badge'),
      )
      card.append(top)
      const detail = el('div', undefined, 'surface-card-row')
      detail.append(
        el('span', '单击：' + (tap ? tap.name + ' (' + tap.id + ')' : '—')),
        el('span', '长按：' + (hold ? hold.name + ' (' + hold.id + ')' : '—')),
      )
      card.append(detail)
      if (tap || hold) {
        const btnRow = el('div', undefined, 'surface-card-row')
        const target = tap || hold
        const playBtn = el('button', 'Mobile 视口试播', 'small')
        playBtn.type = 'button'
        playBtn.onclick = () => {
          stage.applyCamera('mobile')
          updateStageMeta(target)
          stage.playMotion(target)
        }
        const editBtn = el('button', '去动作库编辑', 'small')
        editBtn.type = 'button'
        editBtn.onclick = () => {
          selectedId = target.id
          onSwitchTab?.('motions')
        }
        btnRow.append(playBtn, editBtn)
        card.append(btnRow)
      }
      zoneBox.append(card)
    }

    // VR summary
    const vrMotions = draft.motions.filter((m) => m.surfaces.includes('vr'))
    const contactCount = vrMotions.filter((m) => m.vr?.allowContact).length
    const standingCount = vrMotions.filter((m) => m.vr?.posture === 'standing').length
    const anyPosture = vrMotions.filter((m) => (m.vr?.posture || 'any') === 'any').length
    $('#vrMotionStats').replaceChildren(
      el('span', 'VR 已开放 ' + vrMotions.length + ' 个动作', 'badge'),
      el('span', '全姿态兼容 ' + anyPosture, 'badge muted'),
      el('span', '仅站姿 ' + standingCount, 'badge muted'),
      el('span', '近距离接触 ' + contactCount, 'badge draft'),
    )
    const vrList = $('#vrMotionList')
    vrList.replaceChildren()
    for (const m of vrMotions) {
      const row = el('div', undefined, 'surface-card')
      const top = el('div', undefined, 'surface-card-row')
      const title = el('div', undefined, 'motion-item-title')
      title.append(
        el('span', m.name),
        el('code', m.id),
        el('span', POSTURE_LABELS[m.vr?.posture || 'any'], 'badge muted'),
        el('span', m.vr?.allowContact ? '需接触权限' : '非接触', m.vr?.allowContact ? 'badge draft' : 'badge'),
      )
      const btns = el('div', undefined, 'actions')
      const playBtn = el('button', 'VR 视口试播', 'small')
      playBtn.type = 'button'
      playBtn.onclick = () => {
        stage.applyCamera('vr')
        updateStageMeta(m)
        stage.playMotion(m)
      }
      const editBtn = el('button', '编辑', 'small')
      editBtn.type = 'button'
      editBtn.onclick = () => {
        selectedId = m.id
        onSwitchTab?.('motions')
      }
      btns.append(playBtn, editBtn)
      top.append(title, btns)
      row.append(top)
      if (m.agent?.intent) row.append(el('p', 'Agent 语义：' + m.agent.intent))
      vrList.append(row)
    }
  }

  function bindOnce() {
    $('#motionSearch').oninput = (e) => {
      filters.query = e.target.value
      renderList()
    }
    $('#motionKindFilter').onchange = (e) => {
      filters.kind = e.target.value
      renderList()
    }
    $('#motionSurfaceFilter').onchange = (e) => {
      filters.surface = e.target.value
      renderList()
    }
    $('#motionStatusFilter').onchange = (e) => {
      filters.status = e.target.value
      renderList()
    }
    $('#motionNew').onclick = () => {
      if (!draft) return
      let idx = 1
      while (draft.motions.some((m) => m.id === 'custom-motion-' + idx)) idx++
      const created = {
        id: 'custom-motion-' + idx,
        name: '新建动作 ' + idx,
        category: 'touch',
        kind: 'procedural',
        status: 'draft',
        seconds: 1.6,
        expression: 'smile',
        hearts: 2,
        silent: false,
        surfaces: ['vr', 'mobile'],
        mobile: { zone: '', trigger: 'none', scale: 1 },
        vr: { posture: 'any', interruptible: true, allowContact: false },
        agent: { tags: ['custom'], intent: '' },
        tracks: [
          { bone: 'Head', sideMode: 'fixed', rx: -0.08, ry: 0.14, rz: 0.08, envelope: [0, 0.25, 0.7, 1] },
        ],
      }
      draft.motions.unshift(created)
      selectedId = created.id
      updateStatus()
      renderSummary()
      renderList()
      renderEditor()
      renderSurfaces()
      updateStageMeta(created)
      stage.playMotion(created)
      notice('已创建动作草稿 ' + created.id)
    }
    $('#motionUndo').onclick = () => {
      if (!snapshot || !confirm('放弃动作库全部未保存修改？')) return
      draft = clone(snapshot.library)
      if (!draft.motions.some((m) => m.id === selectedId)) selectedId = draft.motions[0]?.id || null
      updateStatus()
      renderSummary()
      renderList()
      renderEditor()
      renderSurfaces()
      updateStageMeta(currentMotion())
    }
    $('#motionSave').onclick = save

    for (const btn of document.querySelectorAll('[data-surface-view]')) {
      btn.onclick = () => {
        stage.applyCamera(btn.dataset.surfaceView)
        if (currentMotion()) stage.playMotion(currentMotion())
      }
    }
    for (const btn of document.querySelectorAll('[data-stage-mode]')) {
      btn.onclick = () => stage.applyCamera(btn.dataset.stageMode)
    }
    $('#stagePlay').onclick = () => {
      const m = currentMotion()
      if (m) stage.playMotion(m)
    }
    $('#stagePause').onclick = () => stage.togglePause()
    $('#stageSide').onclick = () => stage.toggleSide()
    $('#stageResetCam').onclick = () => stage.applyCamera(stage.getSurfaceMode())
    $('#stageScrub').oninput = (e) => stage.scrubTo(e.target.valueAsNumber)
  }

  let bound = false
  let dataLoaded = false

  async function loadData() {
    if (dataLoaded) return
    const [motionsRes, exprRes] = await Promise.all([api('motions'), api('expressions')])
    snapshot = motionsRes
    draft = clone(motionsRes.library)
    meta = motionsRes.meta
    expressionsData = exprRes
    selectedId = draft.motions[0]?.id || null
    dataLoaded = true
    updateStatus()
    renderSummary()
    renderList()
    renderEditor()
    renderExpressions()
    renderSurfaces()
    updateStageMeta(currentMotion())
  }

  async function save() {
    if (saving || !isDirty()) return
    saving = true
    updateStatus()
    try {
      const res = await api('motions', 'PUT', {
        library: draft,
        revision: snapshot.revision,
      })
      snapshot = res
      draft = clone(res.library)
      if (!draft.motions.some((m) => m.id === selectedId)) selectedId = draft.motions[0]?.id || null
      renderSummary()
      renderList()
      renderEditor()
      renderSurfaces()
      updateStageMeta(currentMotion())
      updateStatus(res.built ? '已保存并同步到已构建游戏' : '已保存到 public/motions.json', 'ok')
      notice(res.built ? '动作库已保存并同步到 dist/motions.json。' : '动作库已保存到 public/motions.json。')
    } catch (err) {
      updateStatus(err.message || '保存失败', 'dirty')
      notice(err.message || '保存动作库失败。')
    } finally {
      saving = false
      $('#motionSave').disabled = !isDirty()
      $('#motionUndo').disabled = !isDirty()
    }
  }

  return {
    async activate(tab) {
      activeTab = tab
      if (!bound) {
        bindOnce()
        bound = true
      }
      await loadData()
      renderSummary()
      renderList()
      renderEditor()
      renderSurfaces()
      const loaded = await stage.ensureLoaded(draft?.model || '/models/quest3/deepseek.glb')
      if (loaded) {
        stage.startLoop()
        if (tab === 'motions' && currentMotion()) stage.playMotion(currentMotion())
      }
    },
    pause() {
      stage.pauseLoop()
    },
    save,
  }
}
