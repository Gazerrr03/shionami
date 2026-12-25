import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import {
  createElement,
  Undo2,
  Redo2,
  GalleryHorizontalEnd,
  Plus,
  LocateFixed,
  Bone,
  Scan,
  Maximize,
  Minimize,
  House,
  Camera,
  Play,
  Pause,
  SkipBack,
  Repeat2,
  RotateCcw,
  PersonStanding,
  Hand,
  Fish,
  FlipHorizontal2,
  Focus,
  SplitSquareHorizontal,
  X,
  Download,
  Upload,
  Trash2,
  CircleHelp,
  Pin,
  PinOff,
  ArrowUp,
  Clapperboard,
  SkipForward,
  SlidersHorizontal,
  ListVideo,
} from 'lucide'
import { makeCatalog } from './catalog.js'
import { bindActor } from './actor.js'
import { makeStage } from './stage.js'
import {
  emptyPose,
  groups,
  digits,
  digitNames,
  paired,
  keyOf,
  readPose,
  isPoint,
} from '../../../src/game/body-profile.ts'

const icons = {
  undo: Undo2,
  redo: Redo2,
  gallery: GalleryHorizontalEnd,
  plus: Plus,
  pins: LocateFixed,
  bones: Bone,
  contact: Scan,
  clean: Maximize,
  exit: Minimize,
  home: House,
  camera: Camera,
  play: Play,
  pause: Pause,
  first: SkipBack,
  repeat: Repeat2,
  reset: RotateCcw,
  body: PersonStanding,
  hand: Hand,
  fish: Fish,
  mirror: FlipHorizontal2,
  focus: Focus,
  compare: SplitSquareHorizontal,
  close: X,
  export: Download,
  import: Upload,
  trash: Trash2,
  help: CircleHelp,
  pin: Pin,
  release: PinOff,
  up: ArrowUp,
  movies: Clapperboard,
  next: SkipForward,
  sliders: SlidersHorizontal,
  queue: ListVideo,
}
const el = (k) => document.getElementById(k),
  tag = (t, cl = '', text = '') => {
    const e = document.createElement(t)
    e.className = cl
    e.textContent = text
    return e
  }
const icon = (id) => createElement(icons[id], { 'aria-hidden': 'true' })
const addButton = (name, cls, fn, symbol) => {
  const b = tag('button', cls, name)
  if (symbol) b.prepend(icon(symbol))
  b.onclick = fn
  return b
}
const setIcon = (id, key) => el(id).replaceChildren(icon(key))
const pressed = (b, value) => b.setAttribute('aria-pressed', value ? 'true' : 'false')
const click = (id, fn) => (el(id).onclick = fn)
const mark = (id, key, value) => {
  for (const b of el(id).children) b.classList.toggle('active', b.dataset[key] === value)
}
const show = (id, x) => (el(id).hidden = !x)
const bound = (n, a, b) => Math.max(a, Math.min(b, n))
const titles = {
  arm: '肩臂',
  torso: '躯干',
  head: '头颈',
  leg: '腿脚',
  hand: '整手',
  tail: '尾干',
  fluke: '尾鳍',
  ear: '耳鳍',
  ...Object.fromEntries(digits.map((k, i) => [k, digitNames[i]])),
}
const tabs = { body: ['arm', 'torso', 'head', 'leg'], hand: ['hand', ...digits], tail: ['tail', 'fluke', 'ear'] }
const tabOf = (group) => Object.keys(tabs).find((k) => tabs[k].includes(group))
const channels = (k) => (k === 'fluke' ? groups.fin.slice(0, 2) : k === 'ear' ? groups.fin.slice(2) : groups[k])
const partner = (s) => (s === 'L' ? 'R' : 'L')
const sides = () => (state.sym ? ['L', 'R'] : [state.side])
const goalId = (s = state.side) => ({ arm: 'Hand' + s, leg: 'Foot' + s, tail: 'Tail4' })[state.group]
const state = {
  clip: 4,
  tailMotion: 1,
  auto: false,
  blend: null,
  time: 0,
  playing: false,
  speed: 1,
  loop: true,
  group: 'arm',
  side: 'L',
  sym: false,
  pins: false,
  skeleton: false,
  contacts: false,
  pose: emptyPose(),
  clean: false,
  comparing: false,
  replay: false,
}
const memory = { body: 'arm', hand: 'hand', tail: 'tail' }
let actor,
  catalog,
  stage,
  library,
  dirty = true,
  needsSample = true,
  queued = false,
  toastTimer,
  sequence
let previous = performance.now()
const past = [],
  future = []
const copy = (o) => JSON.parse(JSON.stringify(o))
function toast(msg) {
  clearTimeout(toastTimer)
  el('toast').textContent = msg
  show('toast', true)
  toastTimer = setTimeout(() => show('toast', false), 2200)
}
function redraw(sample = false) {
  if (sample === true) needsSample = true
  dirty = true
  if (!queued) {
    queued = true
    requestAnimationFrame(tick)
  }
}
function playback(play) {
  if (!play) state.blend = null
  state.playing = Boolean(play && state.clip !== -1)
  setIcon('play', state.playing ? 'pause' : 'play')
  if (state.playing && state.time >= duration()) state.time = 0
  previous = performance.now()
  redraw(true)
}
function tick(now) {
  queued = false
  if (!stage) return
  const dt = bound((now - previous) / 1000, 0, 0.08)
  previous = now
  if (state.replay) {
    sequence.elapsed += dt * state.speed
    const t = sequence.elapsed / 1.65,
      frames = sequence.frames,
      i = Math.floor(t) % frames.length
    const alpha = bound(((t % 1) - 0.14) / 0.82, 0, 1)
    actor.mix(frames[i], frames[(i + 1) % frames.length], alpha * alpha * (3 - 2 * alpha))
    el('sequence').firstElementChild.textContent = '姿势连播　' + (i + 1) + ' / ' + frames.length
    dirty = true
  } else if (state.playing) {
    state.time += dt * state.speed
    if (state.time >= duration()) {
      if (state.auto) catalog.advance(1, false)
      else if (state.loop) {
        // Imported sequences include non-cyclic dance and listening clips.
        // Smooth their endpoints only during playback, preserving scrub frames.
        if (state.clip < 4 && !Object.keys(state.pose.targets).length)
          state.blend = { from: actor.capture(), seconds: state.clip === 0 ? 0.29 : 0.152 }
        state.time %= duration()
      } else {
        state.time = duration()
        playback(false)
      }
    }
    needsSample = dirty = true
  }
  if (dirty) {
    dirty = false
    if (needsSample && !state.replay) {
      actor.sample(state, state.comparing)
      if (state.blend && !state.comparing) {
        const t = state.time / state.blend.seconds
        if (t >= 1) state.blend = null
        else actor.mix(state.blend.from, actor.capture(), t * t * (3 - 2 * t))
      }
      needsSample = false
    }
    stage.render()
    syncTime()
    syncStatus()
  }
  if (state.playing || state.replay) redraw()
}
const duration = () => actor.clips[state.clip]?.duration || 0
function fillRange(input, neutral = 0) {
  const min = +input.min,
    max = +input.max,
    len = max - min || 1,
    pt = (x) => ((x - min) / len) * 100 + '%'
  input.style.setProperty('--from', pt(Math.min(+input.value, neutral)))
  input.style.setProperty('--to', pt(Math.max(+input.value, neutral)))
}
function syncTime() {
  const time = el('time')
  time.max = String(duration() || 1)
  time.value = String(state.time)
  fillRange(time)
  el('clock').textContent = state.time.toFixed(1) + ' / ' + duration().toFixed(1)
  el('clip').value = String(state.clip)
  for (const k of ['play', 'rewind', 'time', 'loop']) el(k).disabled = state.clip === -1 || state.replay
  el('clip').disabled = state.replay
  el('skip').disabled = state.replay
  catalog?.sync()
}
function syncStatus() {
  const rig = actor.rig,
    id = goalId(),
    targets = Object.keys(state.pose.targets)
  const result = rig.result.get(id)
  const worst = Math.max(0, ...Array.from(rig.result.values(), (v) => v.error))
  const node = el('status')
  let msg = ''
  if (state.comparing) msg = '正在查看原动作'
  else if (!state.clean && !state.replay) {
    if (worst > 0.002) msg = '目标超出当前范围　相差 ' + (worst * 100).toFixed(1) + ' cm'
    else if (rig.limited.size) msg = '部分关节已达试验限位'
    else if (state.contacts && innerWidth > 860) msg = '绿色为表面取样点 · 悬停查看离地高度'
  }
  show('status', !!msg)
  node.textContent = msg
  node.classList.toggle('warn', worst > 0.002 || rig.limited.size > 0)
  const edits = Object.keys(state.pose.values).length
  el('read').textContent =
    edits || targets.length ? '已调 ' + edits + ' 项　·　定位 ' + targets.length + ' 处' : '左右以角色自身为准'
  if (el('gap')) el('gap').textContent = result ? '差 ' + (result.error * 100).toFixed(1) + ' cm' : ''
  if (el('pinBtn')) {
    const yes = Boolean(state.pose.targets[id])
    el('pinBtn').textContent = yes ? '解除定位' : '固定当前位置'
    el('depthRow').hidden = !yes
    if (yes && document.activeElement !== el('depth')) {
      el('depth').value = state.pose.targets[id][2] * 100
      fillRange(el('depth'))
      el('depthVal').textContent = Math.round(state.pose.targets[id][2] * 100) + ' cm'
    }
  }
}
function snapshot() {
  return copy({
    clip: state.clip,
    tailMotion: state.tailMotion,
    time: state.time,
    pose: state.pose,
    group: state.group,
    side: state.side,
  })
}
function historyUI() {
  el('undo').disabled = !past.length
  el('redo').disabled = !future.length
}
function remember() {
  if (state.replay) stopSequence()
  state.blend = null
  if (state.comparing) compare(false)
  past.push(snapshot())
  if (past.length > 100) past.shift()
  future.length = 0
  historyUI()
}
function restore(t) {
  playback(false)
  Object.assign(
    state,
    copy({
      clip: t.clip,
      tailMotion: t.tailMotion ?? 0,
      time: t.time,
      pose: t.pose,
      group: t.group,
      side: t.side,
    }),
  )
  catalog?.restoreGroup()
  actor.sample(state)
  select(state.group, state.side, false)
  redraw(true)
}
function historyMove(from, to) {
  if (!from.length) return
  to.push(snapshot())
  restore(from.pop())
  historyUI()
}
function startDrag() {
  remember()
  playback(false)
}
function target(name, xyz) {
  state.pose.targets[name] = xyz
  if (state.sym && name !== 'Tail4') {
    const opposite = name.slice(0, -1) + partner(name.slice(-1))
    const hip = actor.position('Hips')
    state.pose.targets[opposite] = [2 * hip.x - xyz[0], xyz[1], xyz[2]]
  }
  redraw(true)
}
function release(name, record = true) {
  if (!name || !state.pose.targets[name]) return
  if (record) remember()
  delete state.pose.targets[name]
  if (state.sym && name !== 'Tail4') delete state.pose.targets[name.slice(0, -1) + partner(name.slice(-1))]
  redraw(true)
}
function setValue(channel, value) {
  const k = state.group
  const list = paired(k) ? sides() : [state.side]
  for (const s of list) {
    const key = keyOf(k, channel.id, s)
    if (value === 0) delete state.pose.values[key]
    else state.pose.values[key] = value
  }
  if (
    (k === 'arm' && !['wrist', 'roll', 'deviate'].includes(channel.id)) ||
    (k === 'leg' && !['toe', 'ankle', 'bank'].includes(channel.id)) ||
    k === 'tail'
  )
    release(goalId(), false)
  redraw(true)
}
let sliderEdit = null
function rangeEvents(input, fn) {
  const start = () => {
    if (sliderEdit !== input) {
      remember()
      sliderEdit = input
    }
  }
  input.onpointerdown = start
  input.oninput = () => {
    start()
    fn(+input.value)
  }
  const end = () => {
    if (sliderEdit === input) sliderEdit = null
  }
  input.onchange = input.onblur = input.onpointerup = input.onpointercancel = end
}
function drawSlider(channel) {
  const { id, label, min, max, unit } = channel,
    group = state.group
  const row = tag('div', 'track'),
    key = keyOf(group, id, state.side)
  const title = tag('label', '', label),
    slider = tag('input'),
    number = tag('output')
  slider.type = 'range'
  slider.id = 'edit-' + id
  slider.min = min
  slider.max = max
  slider.step = 1
  title.htmlFor = slider.id
  number.setAttribute('for', slider.id)
  const paint = (n) => {
    slider.value = n
    number.textContent = n + unit
    row.classList.toggle('used', !!n)
    fillRange(slider)
  }
  const reset = () => {
    if (+slider.value !== 0) {
      remember()
      paint(0)
      setValue(channel, 0)
    }
  }
  number.title = '还原此项'
  number.onclick = reset
  slider.ondblclick = reset
  rangeEvents(slider, (n) => {
    paint(n)
    setValue(channel, n)
  })
  paint(state.pose.values[key] || 0)
  row.append(title, slider, number)
  return row
}
function drawAnchor() {
  const id = goalId(),
    a = el('anchor')
  a.replaceChildren()
  show('anchor', Boolean(id))
  if (!id) return
  const row = tag('div', 'line'),
    title = tag('b', '', id === 'Tail4' ? '尾端目标' : state.group === 'arm' ? '手腕目标' : '脚踝目标'),
    gap = tag('output')
  gap.id = 'gap'
  const pin = addButton('固定当前位置', 'link pin', () => {
    if (state.pose.targets[id]) release(id)
    else {
      remember()
      target(id, actor.position(id).toArray())
    }
  })
  pin.id = 'pinBtn'
  row.append(title, gap, pin)
  const depthRow = tag('div', 'track'),
    depth = tag('input'),
    z = tag('output')
  depthRow.id = 'depthRow'
  depthRow.hidden = true
  depth.id = 'depth'
  depth.type = 'range'
  depth.min = -145
  depth.max = 145
  depth.step = '.5'
  depth.setAttribute('aria-label', '目标景深')
  z.id = 'depthVal'
  rangeEvents(depth, (n) => {
    const p = [...(state.pose.targets[id] ?? actor.position(id).toArray())]
    p[2] = n * 0.01
    target(id, p)
    z.textContent = Math.round(n) + ' cm'
    fillRange(depth)
  })
  depthRow.append(tag('label', '', '前后位置'), depth, z)
  a.append(row, depthRow)
}
function select(group, side, zoom = false) {
  const k = tabOf(group),
    change = group !== state.group || (!!side && state.side !== side)
  if (side) state.side = side
  state.group = group
  memory[k] = group
  mark('tabs', 'tab', k)
  el('parts').className = k
  el('parts').replaceChildren(
    ...tabs[k].map((id) =>
      addButton(titles[id], id === group ? 'active' : '', () => select(id, state.side, true)),
    ),
  )
  show('sideRow', paired(group))
  mark('side', 'side', state.side)
  mark('mode', 'mode', state.pose.replace ? 'replace' : 'add')
  pressed(el('sym'), state.sym)
  el('groupTitle').textContent =
    (paired(group) ? (state.side === 'L' ? '左侧 · ' : '右侧 · ') : '') + titles[group]
  el('sliders').replaceChildren(...channels(group).map(drawSlider))
  drawAnchor()
  const details = el('detail')
  details.replaceChildren()
  if (group === 'arm') {
    const lab = tag('label', 'check'),
      box = tag('input')
    box.type = 'checkbox'
    box.checked = state.pose.follow
    box.onchange = () => {
      remember()
      state.pose.follow = box.checked
      redraw(true)
    }
    lab.append(box, '接近臂展时让肩膀跟随')
    details.append(lab)
    const l = actor.rig.lengths(state.side)
    details.append(
      tag(
        'p',
        '',
        '肩到腕长 ' +
          ((l.upper + l.lower) * 100).toFixed(2) +
          ' cm。拖动手腕可固定目标，直接调肩臂会解除该侧定位。',
      ),
    )
  } else if (group === 'leg')
    details.append(tag('p', '', '拖动脚踝可固定落点。打开接触点，观察鞋底与地面的距离。'))
  else if (k === 'hand') details.append(tag('p', '', '整手和单指可以叠加。点击指根切换手指。双击滑杆还原单项。'))
  else if (group === 'tail')
    details.append(tag('p', '', '从尾根到末端共四节。拖动末端可让前三节协同弯曲，末段保留朝向调整。'))
  else if (group === 'torso') {
    const lab = tag('label', 'check'),
      box = tag('input')
    box.type = 'checkbox'
    box.checked = state.pose.support
    box.onchange = () => {
      remember()
      state.pose.support = box.checked
      redraw(true)
    }
    lab.append(box, '移胯时保持原有落脚点')
    details.append(lab, tag('p', '', '单独调整腿部可接管该侧落点。这里没有开启物理平衡。'))
  }
  if (change || zoom) el('scroller').scrollTop = 0
  if (zoom) {
    if (k !== 'body' || group === 'head' || stage.focus === 'part') stage.frame('part')
    else stage.frame('all')
  }
  redraw()
}
function compare(on) {
  if (state.replay) return
  state.comparing = on
  pressed(el('compare'), on)
  redraw(true)
}
function clean(on) {
  state.clean = on
  document.body.classList.toggle('clean', on)
  show('exit', on)
  show('cameraPanel', false)
  if (innerWidth <= 860) window.scrollTo(0, 0)
  redraw()
}
function stopSequence() {
  if (!state.replay) return
  state.replay = false
  sequence = null
  show('sequence', false)
  clean(false)
  actor.sample(state)
  stage.frame('all')
  redraw(true)
}
function sequencePlay(takes) {
  if (takes.length < 2) return
  playback(false)
  compare(false)
  const frames = takes.map((t) => {
    actor.sample(t)
    return actor.capture()
  })
  sequence = { frames, elapsed: 0 }
  state.replay = true
  el('library').close()
  clean(true)
  stage.frame('all')
  show('sequence', true)
  redraw()
}
const storageKey = 'tide.body-room.bb047866a198.v1'
function validate(x) {
  if (
    !x ||
    !Number.isInteger(x.clip) ||
    x.clip < -1 ||
    x.clip >= actor.clips.length ||
    ![undefined, 0, 1, 1.4].includes(x.tailMotion) ||
    !Number.isFinite(x.time) ||
    x.time < 0 ||
    x.time > (actor.clips[x.clip]?.duration ?? 0) + 1e-5 ||
    !tabOf(x.group) ||
    !['L', 'R'].includes(x.side)
  )
    throw Error('姿势格式不符')
  const c = x.camera
  if (
    !c ||
    !isPoint(c.position) ||
    !isPoint(c.target) ||
    !Number.isFinite(c.fov) ||
    c.fov < 15 ||
    c.fov > 64 ||
    !['mist', 'sand', 'slate'].includes(c.tone) ||
    !['all', 'half', 'part'].includes(c.focus)
  )
    throw Error('镜头数据无效')
  const result = {
    clip: x.clip,
    tailMotion: x.tailMotion ?? 0,
    time: x.time,
    pose: readPose(x.pose),
    side: x.side,
    group: x.group,
    title: String(x.title || '我的姿势').slice(0, 30),
    camera: { position: c.position, target: c.target, fov: c.fov, tone: c.tone, focus: c.focus },
  }
  if (
    typeof x.image === 'string' &&
    x.image.length < 150000 &&
    /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(x.image)
  )
    result.image = x.image
  return result
}
function parseLibrary(s) {
  const data = JSON.parse(s)
  if (data.format !== storageKey || !Array.isArray(data.takes) || data.takes.length > 150)
    throw Error('文件不属于这一版排练室')
  return data.takes.map(validate)
}
const serialize = () => JSON.stringify({ format: storageKey, takes: library })
function persist() {
  el('count').textContent = String(library.length)
  try {
    localStorage.setItem(storageKey, serialize())
    return true
  } catch {
    el('storeHint').textContent = '此浏览器未能写入本地存储，请导出文件以保留姿势。'
    return false
  }
}
function renderLibrary() {
  const out = el('takes')
  out.replaceChildren()
  if (!library.length) out.append(tag('p', '', '调整姿势后点击「保存姿势」。保存两份即可查看动作过渡。'))
  library.forEach((take, i) => {
    const row = tag('div', 'line take'),
      pic = tag('img'),
      info = tag('div', 'grow')
    if (take.image) pic.src = take.image
    pic.alt = ''
    const label = tag('input')
    label.value = take.title
    label.maxLength = 30
    label.setAttribute('aria-label', '姿势名称 ' + (i + 1))
    label.onchange = () => {
      take.title = label.value.trim() || '姿势 ' + (i + 1)
      label.value = take.title
      persist()
    }
    info.append(
      label,
      tag(
        'small',
        '',
        el('clip').querySelector('[value="' + take.clip + '"]').textContent + ' · ' + take.time.toFixed(2) + ' s',
      ),
    )
    const go = addButton('载入', 'light', () => {
      remember()
      restore(take)
      stage.restore(take.camera)
      syncCam()
      el('library').close()
    })
    const del = addButton(
      '',
      'icon',
      () => {
        if (del.textContent !== '确认') {
          del.textContent = '确认'
          return
        }
        library.splice(i, 1)
        persist()
        renderLibrary()
      },
      'trash',
    )
    del.title = '删除这一份'
    del.setAttribute('aria-label', '删除这一份')
    const up = addButton(
      '',
      'icon',
      () => {
        if (i > 0) {
          library.splice(i - 1, 0, ...library.splice(i, 1))
          persist()
          renderLibrary()
        }
      },
      'up',
    )
    up.title = '前移'
    up.setAttribute('aria-label', '前移')
    up.disabled = i === 0
    row.append(pic, info, up, go, del)
    out.append(row)
  })
  el('replay').disabled = library.length < 2
  el('export').disabled = !library.length
}
function initLibrary() {
  try {
    library = parseLibrary(localStorage.getItem(storageKey) || '')
  } catch {
    library = []
  }
  el('count').textContent = String(library.length)
  click('save', () => {
    if (library.length >= 150) return toast('姿势夹已满，请先导出并整理')
    actor.sample(state)
    const take = {
      ...snapshot(),
      title: '姿势 ' + String(library.length + 1).padStart(2, '0'),
      image: stage.thumbnail(),
      camera: stage.cameraState(),
    }
    library.push(take)
    toast(persist() ? take.title + ' 已保存到姿势夹' : '当前浏览器仅临时保留，请从姿势夹导出')
  })
  click('gallery', () => {
    renderLibrary()
    el('library').showModal()
  })
  click('replay', () => sequencePlay(library))
  click('endSeq', stopSequence)
  click('export', () => {
    const link = tag('a')
    link.download = '潮间-身体姿势-V61.json'
    link.href = URL.createObjectURL(new Blob([serialize()], { type: 'application/json' }))
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 1500)
  })
  click('import', () => el('file').click())
  el('file').onchange = async () => {
    const f = el('file').files[0]
    if (!f) return
    try {
      if (f.size > 24000000) throw Error('文件过大')
      const imported = parseLibrary(await f.text())
      if (library.length + imported.length > 150) throw Error('姿势夹空间不足')
      library.push(...imported)
      persist()
      renderLibrary()
      el('storeHint').textContent = '已追加 ' + imported.length + ' 个姿势。原有姿势已保留。'
    } catch (e) {
      el('storeHint').textContent = '导入失败，原有姿势已保留。' + e.message
    }
    el('file').value = ''
  }
}
function syncCam() {
  const cam = stage.cameraState()
  el('fov').value = cam.fov
  fillRange(el('fov'), 15)
  el('lens').textContent = cam.fov + '°'
  mark('bgs', 'tone', cam.tone)
}
function wire() {
  for (const b of document.querySelectorAll('[data-close]')) b.onclick = () => b.closest('dialog').close()
  for (const b of el('tabs').children) b.onclick = () => select(memory[b.dataset.tab], state.side, true)
  for (const b of el('side').children)
    b.onclick = () => select(state.group, b.dataset.side, stage.focus === 'part')
  for (const b of el('mode').children)
    b.onclick = () => {
      remember()
      state.pose.replace = b.dataset.mode === 'replace'
      mark('mode', 'mode', b.dataset.mode)
      redraw(true)
    }
  for (const b of el('cam').children) b.onclick = () => stage.frame(b.dataset.focus)
  for (const b of el('bgs').children)
    b.onclick = () => {
      el('stage').dataset.tone = b.dataset.tone
      syncCam()
    }
  for (const id of ['pins', 'skeleton', 'contacts'])
    click(id, () => {
      state[id] = !state[id]
      if (id === 'pins')
        el('tip').textContent = state.pins ? '拖圆点摆姿势 · 拖空白处旋转 · 滚轮缩放' : '拖动空白处旋转 · 滚轮缩放'
      pressed(el(id), state[id])
      redraw()
    })
  click('home', () => stage.frame('all'))
  click('front', () => stage.frame(stage.focus, 'front'))
  click('leftCam', () => stage.frame(stage.focus, 'side'))
  click('back', () => stage.frame(stage.focus, 'back'))
  click('cameraSettings', () => {
    show('cameraPanel', el('cameraPanel').hidden)
    syncCam()
  })
  el('floor').onchange = () => redraw()
  el('fov').oninput = () => {
    stage.lens(+el('fov').value)
    syncCam()
  }
  click('clean', () => clean(true))
  click('exit', () => (state.replay ? stopSequence() : clean(false)))
  click('sym', () => {
    state.sym = !state.sym
    pressed(el('sym'), state.sym)
    toast(state.sym ? '接下来的调整将左右同步' : '已恢复单侧调整')
  })
  click('reset', () => {
    remember()
    state.pose = emptyPose()
    select(state.group, state.side)
    redraw(true)
  })
  click('clear', () => {
    remember()
    for (const s of sides())
      for (const a of channels(state.group)) delete state.pose.values[keyOf(state.group, a.id, s)]
    release(goalId(), false)
    select(state.group, state.side)
    redraw(true)
  })
  click('zoom', () => stage.frame('part'))
  click('play', () => playback(!state.playing))
  click('rewind', () => {
    state.time = 0
    redraw(true)
  })
  click('loop', () => {
    if (state.auto) {
      state.loop = true
      catalog.auto(false)
    } else state.loop = !state.loop
    pressed(el('loop'), state.loop)
  })
  el('speed').onchange = () => (state.speed = +el('speed').value)
  el('time').oninput = () => {
    playback(false)
    state.time = +el('time').value
    redraw(true)
  }
  click('undo', () => historyMove(past, future))
  click('redo', () => historyMove(future, past))
  el('compare').onpointerdown = (e) => {
    el('compare').setPointerCapture(e.pointerId)
    compare(true)
  }
  el('compare').onlostpointercapture =
    el('compare').onpointerup =
    el('compare').onpointercancel =
      () => compare(false)
  window.addEventListener('blur', () => {
    if (state.comparing) compare(false)
  })
  window.addEventListener('keydown', (e) => {
    if (
      document.querySelector('dialog[open]') ||
      e.repeat ||
      e.target.matches('input:not([type=range]),select,textarea')
    )
      return
    const k = e.key.toLowerCase()
    if (k === 'escape') {
      if (state.replay) stopSequence()
      else if (state.clean) clean(false)
      else show('cameraPanel', false)
    }
    if (state.replay) return
    if (e.ctrlKey || e.metaKey) {
      if (k === 'z' || k === 'y') {
        e.preventDefault()
        el(k === 'y' || e.shiftKey ? 'redo' : 'undo').click()
      }
      return
    }
    if (k === ' ') {
      e.preventDefault()
      playback(!state.playing)
    }
    if (k === 't') el('tailView').click()
    if ((k === 'arrowright' || k === 'arrowleft') && !e.target.matches('input')) {
      e.preventDefault()
      catalog.advance(k === 'arrowright' ? 1 : -1)
    }
    if (k === 'b') compare(true)
    if (k === 'h') clean(!state.clean)
    if (k === 'f') stage.frame('all')
  })
  window.addEventListener('keyup', (e) => {
    if (e.key.toLowerCase() === 'b') compare(false)
  })
  const read = tag('span')
  read.id = 'read'
  el('summary').append(
    read,
    addButton('操作说明', 'link', () => el('help').showModal(), 'help'),
  )
  initLibrary()
}
async function main() {
  for (const i of document.querySelectorAll('[data-i]')) i.replaceWith(icon(i.dataset.i))
  const raw = atob(el('glb').textContent)
  el('glb').remove()
  const data = new Uint8Array(raw.length)
  for (let i = 0; i < raw.length; i++) data[i] = raw.charCodeAt(i)
  actor = bindActor(await new GLTFLoader().parseAsync(data.buffer, ''))
  actor.sample(state)
  stage = makeStage(actor, state, {
    dirty: () => redraw(),
    begin: startDrag,
    end: () => redraw(true),
    select: (...args) => {
      catalog.edit()
      select(...args)
    },
    target,
    release,
  })
  catalog = makeCatalog(actor, stage, state, {
    el,
    tag,
    click,
    pressed,
    addButton,
    icon,
    remember,
    redraw,
    playback,
  })
  wire()
  stage.frame('all', 'threeQuarter', true)
  playback(true)
  select('arm', 'L')
  el('loading').remove()
  redraw(true)
}
main().catch((e) => {
  console.error(e)
  el('loading').textContent = '模型暂时无法显示。' + e.message
})
