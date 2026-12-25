import { departments } from './motions.js'

export function makeCatalog(actor, stage, state, ui) {
  const { el, tag, click, pressed, addButton, icon, remember, redraw, playback } = ui
  const count = actor.clips.length
  const ordered = departments.flatMap((_, i) => actor.clips.filter((c) => c.group === i))
  let group = 0,
    current = -2,
    pane = 'browse',
    lastTail = -1,
    queue = 0
  const list = () => ordered.filter((c) => group === -1 || group === c.group)
  const clipSelect = el('clip')
  for (const [i, name] of departments.entries()) {
    const section = tag('optgroup')
    section.label = name
    for (const item of ordered.filter((c) => c.group === i))
      section.append(new Option(item.label, String(item.id)))
    clipSelect.append(section)
  }
  clipSelect.append(new Option('绑定原姿', '-1'))
  el('movieCount').textContent = String(count)
  function paneMode(next) {
    if (pane === next) return
    pane = next
    el('catalog').hidden = pane !== 'browse'
    el('workbench').hidden = pane !== 'edit'
    for (const k of ['browse', 'edit']) el(k).classList.toggle('active', pane === k)
    state.pins = pane === 'edit'
    pressed(el('pins'), state.pins)
    el('tip').textContent = state.pins ? '拖圆点摆姿势 · 拖空白处旋转 · 滚轮缩放' : '拖动空白处旋转 · 滚轮缩放'
    redraw()
  }
  function sync() {
    if (state.tailMotion !== lastTail) {
      for (const b of el('tailStrength').children) {
        b.classList.toggle('active', +b.dataset.weight === state.tailMotion)
        pressed(b, b.classList.contains('active'))
      }
      lastTail = state.tailMotion
    }
    if (current === state.clip) return
    current = state.clip
    const item = actor.clips[current]
    el('nowName').textContent = item ? departments[item.group] + '  /  ' + item.label : '静态  /  绑定原姿'
    for (const b of el('moves').children) {
      const match = +b.dataset.clip === current
      pressed(b, match)
      if (match) {
        const viewport = el('moves')
        const t = b.offsetTop,
          d = t + b.offsetHeight
        if (t < viewport.scrollTop || d > viewport.scrollTop + viewport.clientHeight) viewport.scrollTop = t
      }
    }
  }
  function auto(active) {
    state.auto = active
    pressed(el('loop'), !active && state.loop)
    pressed(el('continuous'), active)
  }
  function pick(id, record = true) {
    if (record) remember()
    const shot = actor.clips[id]
    if (shot && group !== -1 && group !== shot.group) filter(shot.group)
    if (!shot) auto(false)
    const changed = id !== state.clip
    if (changed && !Object.keys(state.pose.targets).length && !state.replay && shot) {
      state.blend = { from: actor.capture(), seconds: 0.22 }
    } else state.blend = null
    state.clip = id
    state.time = 0
    playback(!!shot)
    if (changed && ['stretch', 'jump'].includes(shot?.key) && stage.focus === 'all') stage.fitTall()
    redraw(true)
  }
  function advance(by = 1, record = true) {
    const candidates = list()
    const i = candidates.findIndex((c) => c.id === state.clip)
    pick(candidates[i === -1 ? 0 : (i + by + candidates.length) % candidates.length].id, record)
  }
  function filter(which) {
    group = which
    const items = list()
    for (const b of el('categories').children) pressed(b, +b.dataset.group === group)
    el('groupCount').textContent = (departments[group] || '全部') + ' · ' + items.length + ' 组'
    const root = el('moves'),
      pending = []
    root.replaceChildren()
    for (const item of items) {
      const b = addButton('', 'takeMotion', () => pick(item.id))
      b.dataset.clip = item.id
      b.setAttribute('aria-label', item.label)
      const img = tag('img')
      img.alt = ''
      const title = tag('span', 'cardMeta')
      title.append(tag('b', '', item.label), tag('small', '', item.duration.toFixed(1) + ' s'))
      b.append(img, title, icon('play'))
      root.append(b)
      pending.push({ img, item })
    }
    root.scrollTop = 0
    current = -2
    sync()
    const token = ++queue
    // Schedule only one preview in a frame. The stage remains interactive.
    function draw() {
      if (queue !== token || !pending.length) return
      const { img, item } = pending.shift()
      img.src = stage.preview(item)
      if (pending.length) requestAnimationFrame(draw)
    }
    requestAnimationFrame(draw)
  }
  for (const [i, name] of ['全部', ...departments].entries()) {
    const b = addButton(name, '', () => {
      filter(i - 1)
      if (state.auto && !list().some((c) => c.id === state.clip)) advance()
    })
    b.dataset.group = i - 1
    el('categories').append(b)
  }
  for (const b of el('tailStrength').children)
    b.onclick = () => {
      remember()
      state.tailMotion = +b.dataset.weight
      sync()
      redraw(true)
    }
  clipSelect.onchange = () => pick(+clipSelect.value)
  click('browse', () => paneMode('browse'))
  click('edit', () => paneMode('edit'))
  click('rest', () => pick(-1))
  click('continuous', () => {
    auto(!state.auto)
    if (state.auto) {
      if (!list().some((c) => c.id === state.clip)) advance()
      else playback(true)
    }
  })
  click('skip', () => advance())
  click('tailView', () => {
    const cam = stage.cameraState()
    const back = cam.position[2] < cam.target[2]
    stage.frame('all', back ? 'threeQuarter' : 'rearQuarter')
  })
  filter(group)
  function restoreGroup() {
    const item = actor.clips[state.clip]
    if (item && group !== -1 && group !== item.group) filter(item.group)
    if (!item) auto(false)
    sync()
  }
  return { sync, restoreGroup, advance, auto, edit: () => paneMode('edit') }
}
