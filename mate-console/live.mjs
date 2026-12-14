import { initialDesire, expressionFor, faceNames, gestureNames, eyeNames } from './desire.mjs'

const fields = [
  ['libido', '基础性欲', '平时的欲望水平。兴奋会慢慢回到这里。'],
  ['arousal', '当下兴奋', '随互动变化，影响表达的直接程度和表情强度。'],
  ['inhibition', '抑制', '越高越倾向保持日常距离。'],
  ['initiative', '主动倾向', '越高越愿意开口邀请。设为 0 时不主动邀请。'],
]
const moods = { soft: '轻柔', care: '关切', smile: '微笑', bright: '明快', think: '思考' }
const samples = {
  calm: { libido: 48, arousal: 32, inhibition: 70, initiative: 38 },
  shy: { libido: 48, arousal: 58, inhibition: 24, initiative: 58 },
  bold: { libido: 72, arousal: 82, inhibition: 16, initiative: 80 },
}
const $ = id => document.getElementById(id)
function node(tag, text) {
  const element = document.createElement(tag)
  if (text !== undefined) element.textContent = text
  return element
}
const help = '先保存「成年浪漫模式」人设并启用身体动作，再由玩家在游戏设置里确认已满 18 岁并开启本次成人互动。'
const hint = '只在这次会话里生效。关闭成人互动会清空状态。'
export function liveEditor(api, notice) {
  let timer, version = 0, current, draft, revision, saving = false, sessions = []
  const widgets = fields.map(([key, label, explanation]) => {
    const entry = node('div')
    const title = node('label', label)
    const value = node('output', '—')
    const input = node('input')
    input.id = 'desire-' + key
    input.type = 'range'
    input.min = 0
    input.max = 100
    input.value = 0
    title.htmlFor = input.id
    value.htmlFor.add(input.id)
    const desc = node('p', explanation)
    desc.id = input.id + '-hint'
    input.setAttribute('aria-describedby', desc.id)
    title.append(value)
    entry.append(title, desc, input)
    $('liveSliders').append(entry)
    input.oninput = () => {
      if (!current || saving) return
      if (!draft) revision = current.revision
      draft = { ...(draft ?? current.values), [key]: Number(input.value) }
      preview()
    }
    return { key, input, value }
  })

  function preview() {
    const values = draft ?? current?.values
    const stale = draft && revision !== current.revision
    $('liveControls').disabled = !current || saving
    $('faceSamples').disabled = !current || current.paused || saving
    $('liveApply').disabled = !draft || stale || saving
    $('liveRevert').disabled = !draft
    $('liveHint').textContent = stale ? '此会话已在另一处调整。撤销调整后可同步最新状态。'
      : draft ? '数字左边是当前状态，右边是试调值。应用后从下一次互动开始生效。' : hint
    for (const { key, input, value } of widgets) {
      input.value = values?.[key] ?? 0
      value.value = !values ? '—' : draft && current.values[key] !== values[key]
        ? current.values[key] + ' → ' + values[key] : String(values[key])
    }
    const effect = values && expressionFor(values)
    $('forecastLabel').textContent = !values ? '等待开启' : draft ? '试调 · 未应用' : '按当前状态'
    $('liveTone').textContent = effect?.tone ?? '尚无会话'
    $('liveOffer').textContent = effect ? effect.eligible ? '由模型决定是否开口' : '暂不主动邀请' : ''
    $('liveStyle').textContent = effect?.style ?? '启用后，可在这里比较语气、表情和手势。'
    $('liveFace').textContent = effect?.face
      ? faceNames[effect.face] + ' · 红晕 ' + Math.round(effect.blush * 100) + '%'
      : values ? '跟随日常对话' : '—'
    $('liveGesture').textContent = effect ? gestureNames[effect.gesture] ?? '无额外手势' : '—'
  }

  function show(s, offline = false) {
    if (current?.id !== s?.id || !s) draft = undefined
    current = s
    $('liveStatus').textContent = s ? (s.paired ? '配对设备' : '本机') + ' · 已开启'
      : offline ? '未连接游戏' : '等待玩家开启'
    $('liveStatus').classList.toggle('route', !!s)
    $('liveHelp').textContent = s ? '建议与游戏并排打开。试调后点击「应用到本次」，回到游戏等待自然停顿。'
      : offline ? '请先启动对应的游戏服务，然后从游戏设置打开控制台。' : help
    $('liveReason').textContent = s?.reason ?? (offline ? '游戏服务离线' : '等待玩家在游戏中开启。')
    const last = s?.last
    const line = last?.sample
    $('spokenOffer').hidden = !line
    $('spokenOffer').textContent = line ?? ''
    $('livePrivacy').textContent = s?.sharing
      ? '玩家已允许显示她最近的台词。关闭共享或结束会话即清除。'
      : '默认不显示台词。需要时请在游戏设置开启「本次在控制台显示她的台词」。'
    $('modelChoice').textContent = s?.decision ?? '—'
    $('actualEyes').textContent = last ? (eyeNames[last.eyes] ?? '自然眼神') + ' · ' + Math.round((last.blush ?? 0)*100) + '%' : '—'
    $('actualTone').textContent = last ? last.tone + ' · ' + moods[last.mood] : '—'
    $('actualPose').textContent = last ? [faceNames[last.face], gestureNames[last.gesture]].filter(Boolean).join(' · ') || '无额外表演' : '—'
    $('liveMotion').textContent = s?.motion ?? '—'
    $('liveLog').replaceChildren(...(s?.log ?? []).map(item => {
      const entry = node('li')
      entry.append(node('time', new Date(item.at).toLocaleTimeString('zh-CN', { hour12: false })), node('span', item.text))
      return entry
    }))
    preview()
  }

  function receive(result) {
    sessions = result.sessions
    const picker = $('liveDevice')
    picker.hidden = sessions.length < 2
    if (sessions.map(s => s.id).join() !== [...picker.options].map(o => o.value).join()) {
      picker.replaceChildren(...sessions.map(s => new Option((s.paired ? '配对设备' : '本机') + ' · ' + s.id.slice(0, 6), s.id)))
    }
    const s = sessions.find(s => s.id === current?.id) ?? sessions[0]
    if (s) picker.value = s.id
    show(s, result.offline)
  }
  $('liveDevice').onchange = e => show(sessions.find(s => s.id === e.target.value))
  for (const button of document.querySelectorAll('[data-eye]')) {
    button.onclick = async () => {
      if (!current || current.paused || saving) return
      try {
        await api('desire','PUT',{id:current.id,revision:current.revision,preview:button.dataset.eye})
        notice('请看游戏中的表情。仅试演一次，不改变欲望状态。')
      } catch (error) { notice(error.message) }
    }
  }
  for (const button of document.querySelectorAll('[data-sample]')) {
    button.onclick = () => {
      revision = current.revision
      draft = { ...samples[button.dataset.sample] }
      preview()
    }
  }
  $('liveRevert').onclick = () => { draft = undefined; preview() }
  $('liveReset').onclick = () => {
    revision = current.revision
    draft = { ...initialDesire }
    preview()
  }
  $('liveApply').onclick = async () => {
    if (!current || !draft || saving || revision !== current.revision) return
    saving = true
    const id = ++version
    $('liveDevice').disabled = true
    preview()
    try {
      const result = await api('desire', 'PUT', { id: current.id, values: draft, revision })
      if (id !== version) return
      draft = undefined
      receive(result)
      notice('已应用到这次会话')
    } catch (error) {
      if (id === version) notice(error.message)
    } finally {
      if (id === version) {
        saving = $('liveDevice').disabled = false
        preview()
        void refresh()
      }
    }
  }
  async function refresh() {
    if (saving || $('desire').hidden) return
    const id = ++version
    try {
      const result = await api('desire')
      if (id === version) receive(result)
    } catch {
      if (id === version) receive({ sessions: [], offline: true })
    }
  }
  return {
    start() {
      clearInterval(timer)
      void refresh()
      timer = setInterval(refresh, 1500)
    },
    stop() {
      clearInterval(timer)
      version++
      saving = $('liveDevice').disabled = false
      receive({ sessions: [] })
    },
  }
}
