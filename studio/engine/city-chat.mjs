import * as T from 'three'
import { Conversation, request } from '../../src/app/conversation.ts'
import { intention } from '../../src/game/intent.ts'
import { locations } from '../../src/game/home.ts'

// The same utterance gate, voice queue, dialogue receipts, expression history
// and memory buttons as the house. The town only supplies its own scene hooks.
export function cityChat(st, body, revision, environment) {
  const { canvas, camera, overlayLayer } = st
  const life = new AbortController()
  const { signal } = life
  const actor = body.root
  const ray = new T.Raycaster(), cursor = new T.Vector2()
  const voice = new T.Vector3(), rotation = new T.Quaternion(), silent = new T.Vector3()
  let chat, here, lastStep = -Infinity, reference, suggested, drag, retrying
  let captionTimer, noticeTimer, micNote, micUntil = 0
  const name = () => chat?.mateName === 'mate' && chat.info.selection?.mateId === 'whale-01'
    ? '鲸鱼娘' : chat?.mateName
  function element(parent, tag, cls, text = '') {
    const el = document.createElement(tag)
    el.className = cls
    el.textContent = text
    parent.append(el)
    return el
  }
  function button(parent, cls, text, title, click) {
    const el = element(parent, 'button', cls, text)
    el.type = 'button'
    el.title = title
    el.onclick = () => { el.blur(); click() }
    return el
  }
  const panel = element(overlayLayer, 'section', 'townChat')
  panel.setAttribute('aria-label', '同行对话')
  const log = element(panel, 'section', 'talkLog')
  log.hidden = true
  const header = element(log, 'header', '', '聊天与收藏')
  button(header, '', '收起', '关闭回忆', () => { log.hidden = true; canvas.focus() })
  const hint = element(log, 'small', '', '和小屋共用最近 12 轮。点星标保留，点收藏的原话接着聊。')
  const entries = element(log, 'div', 'talkEntries')
  const notice = element(panel, 'div', 'talkNotice')
  notice.setAttribute('role', 'status')
  const subtitle = element(panel, 'div', 'talkCaption')
  subtitle.setAttribute('aria-live', 'polite')
  const speaker = element(subtitle, 'b', '')
  const words = element(subtitle, 'span', '')
  const save = button(subtitle, 'talkSave', '☆ 收藏', '收藏这一轮', () => star(suggested, true))
  const pinned = button(panel, 'talkReference', '', '取消引用', () => select())
  const bar = element(panel, 'form', 'talkBar')
  const status = element(bar, 'span', 'talkStatus', '连接小屋…')
  const retry = button(bar, 'talkRetry', '重连', '重试连接小屋服务', connect)
  const input = element(bar, 'input', 'talkInput')
  input.type = 'text'
  input.autocomplete = 'off'
  input.maxLength = 400
  input.setAttribute('aria-label', '和同行伙伴说话')
  const send = element(bar, 'button', 'talkSend', '发送')
  send.type = 'submit'
  const stop = button(bar, 'talkStop', '打断', '中止当前回复', () => { chat.interrupt(); canvas.focus() })
  const mic = button(bar, 'talkMic', '开麦 B', 'B　连续聆听，点一次关闭', listen)
  const audio = button(bar, 'talkAudio', '朗读', '切换声音和纯字幕', () => {
    chat.soundOff(!chat.muted)
    audio.textContent = chat.muted ? '静音' : '朗读'
    audio.setAttribute('aria-pressed', String(!chat.muted))
    canvas.focus()
  })
  button(bar, 'talkMemory', '回忆', '查看小屋和街上的聊天与收藏', () => {
    log.hidden = !log.hidden
    if (!log.hidden) history()
    canvas.focus()
  })
  const fold = button(bar, 'talkFold', '收起', '收起输入框，Enter 展开', () => {
    log.hidden = true
    panel.classList.toggle('folded')
    fold.textContent = panel.classList.contains('folded') ? '聊天 ↵' : '收起'
    canvas.focus()
  })
  if (st.player) {
    panel.classList.add('folded')
    fold.textContent = '聊天 ↵'
  }
  subtitle.hidden = notice.hidden = pinned.hidden = retry.hidden = stop.hidden = save.hidden = true
  function toast(message) {
    notice.textContent = message
    notice.hidden = !message
    clearTimeout(noticeTimer)
    noticeTimer = setTimeout(() => { notice.hidden = true }, 5100)
  }
  function caption(who, text, ttl = 5500) {
    clearTimeout(captionTimer)
    subtitle.hidden = !text
    speaker.textContent = who === 'mate' ? name() : '我'
    words.textContent = text
    if (who !== 'mate') suggested = undefined
    save.hidden = !suggested || who !== 'mate'
    if (ttl) captionTimer = setTimeout(() => { subtitle.hidden = true }, ttl)
  }
  function select(turn) {
    reference = turn?.id
    pinned.hidden = !turn
    pinned.textContent = turn ? '接着聊　' + turn.user.slice(0, 28) + '　×' : ''
    if (turn) focus()
  }
  async function star(id, keep) {
    try {
      await chat.memory(id, keep)
      if (suggested === id) { suggested = undefined; save.hidden = true }
      toast(keep ? '已收藏，回到小屋也能接着聊。' : '已取消收藏。')
    } catch { toast('没能更新收藏，请检查小屋连接。') }
  }
  function history() {
    if (!chat) return
    const { saved, recent } = chat.info
    const ids = new Set(saved.map(t => t.id))
    if (reference && !ids.has(reference)) select()
    if (log.hidden) return
    entries.replaceChildren()
    for (const turn of [...saved, ...recent.filter(t => !ids.has(t.id))].sort((a, b) => b.at-a.at)) {
      const kept = ids.has(turn.id)
      const row = element(entries, 'article', '')
      button(row, 'talkStar', kept ? '★' : '☆', kept ? '取消收藏' : '收藏本轮', () => star(turn.id, !kept))
      const place = turn.place === 'kazemachi' ? turn.location : locations[turn.place]?.label
      element(row, 'small', '', (place || '風待町') + ' · ' + new Date(turn.at).toLocaleString('zh-CN'))
      if (kept) button(row, 'talkQuote', turn.user, '带着这段回忆继续聊', () => select(turn))
      else element(row, 'div', '', turn.user)
      element(row, 'p', '', name() + '　' + turn.text)
    }
    if (!entries.children.length) element(entries, 'p', '', '还没有聊过天。')
  }
  function focus() {
    if (!chat || panel.hidden) return
    panel.classList.remove('folded')
    fold.textContent = '收起'
    log.hidden = true
    input.focus({ preventScroll: true })
  }
  async function listen() {
    if (!chat || panel.hidden) return toast(status.textContent || '等待同行伙伴连接')
    canvas.focus()
    const call = chat, was = call.live
    if (st.renderer.xr.isPresenting) {
      call.audio.enable()
      call.audio.headset(true)
    }
    await call.mic()
    if (chat !== call || was === call.live) return
    micNote = !call.live ? '麦克风已关' : call.info.model ? '正在听 · 再按 A 关麦'
      : location.port === '5175' ? '仅场景问答 · 完整对话请打开 localhost:5174' : '麦克风已开 · 仅场景问答'
    micUntil = performance.now() + 1900
  }
  bar.onsubmit = event => {
    event.preventDefault()
    const text = input.value.trim()
    if (!text || !chat || panel.hidden) return
    input.value = ''
    canvas.focus()
    void chat.say(text)
  }
  input.addEventListener('keydown', event => {
    if (event.isComposing) return
    if (event.key === 'Escape') {
      event.preventDefault()
      select()
      canvas.focus()
    }
  })
  window.addEventListener('keydown', event => {
    if (panel.hidden || !chat || document.querySelector('.townWatch[open]') || event.defaultPrevented || event.repeat || event.isComposing ||
        event.ctrlKey || event.metaKey || event.altKey || overlayLayer.classList.contains('townPhoto') ||
        event.target.matches('input,select,textarea,button,[contenteditable]')) return
    if (event.key === 'Enter') focus()
    else if (event.code === 'KeyB') listen()
    else if (event.code === 'Escape' && !log.hidden) log.hidden = true
    else return
    event.preventDefault()
  }, { signal })

  function aim(event) {
    cursor.set(0, 0)
    if (event) {
      const rect = canvas.getBoundingClientRect()
      cursor.set(2*(event.clientX-rect.left)/rect.width-1, 1-2*(event.clientY-rect.top)/rect.height)
    }
    ray.setFromCamera(cursor, camera)
    ray.far = event ? 2.45 : 16
    const hit = environment.hit(ray)
    const touch = actor.visible && body.touches?.surface.pick(ray, hit?.distance ?? Infinity)
    return { hit, touch }
  }
  const walking = () => performance.now()-lastStep < 360
  function context() {
    const { hit, touch } = aim()
    const sky = environment.sky()
    const sides = touch || (hit && hit.distance <= 7) ? [] : [-.14, .14].map(x => {
      ray.setFromCamera(cursor.set(x, .05), camera)
      return environment.hit(ray)
    })
    const town = environment.snapshot(here, actor.position.toArray(), walking(), sky, hit, !!touch, sides)
    const card = reference
    select()
    const state = body.motion.snapshot(camera.position)
    return {
      place: 'kazemachi', companion: 'kazemachi', town, reference: card,
      night: sky === '暮色' || sky === '夜航', seated: !!environment.seated?.(),
      body: { ...state, townWalk: true, free: state.free && !walking() },
    }
  }
  // These are local, explicit requests from the player. A model reply,
  // pointing at a resting hand, or asking about a gesture cannot start one.
  function offerHand(kind) {
    if (kind === 'release') {
      body.cancelHandOffer()
      body.palm.stop()
      return
    }
    const five = kind === 'five'
    const plan = [{part:'right', to:five ? 'high' : 'palm', seconds:five ? 4.8 : 6}]
    if (!chat || !here || !actor.visible || !body.senses.enabled || walking() ||
        !body.motion.start(plan, five ? '来击个掌' : '牵手', camera.position, here[1], camera.getWorldDirection(new T.Vector3())))
      return toast('请在同一层的空旷处站稳，等她空出手来。')
    const physical = st.renderer.xr.isPresenting
    micNote = five ? (physical ? '等她举掌，再用手掌或手柄轻碰' : '等她举掌，再点她举起的手')
      : (physical ? '等她伸手，轻轻握住，移开就松手' : '按住她伸出的手，松开就放手')
    micUntil = performance.now() + 3300
  }
  const hooks = {
    context,
    idle: () => ({ visible: !document.hidden, ready: false, reduced: false, night: false,
      place: 'kazemachi', body: body.motion.snapshot(camera.position) }),
    motion(text) {
      const eye = camera.position.clone(), facing = camera.getWorldDirection(new T.Vector3())
      return steps => {
        if (!here || eye.distanceTo(camera.position) > .28 || !Array.isArray(steps) ||
            steps.some(s => s?.to === 'palm' || s?.to === 'shoulder')) return false
        return body.motion.start(steps, text, camera.position, here[1], facing)
      }
    },
    action(text, voice) {
      const kind = intention(text, false, voice, chat?.mateName)
      if (kind === 'five' || kind === 'palm' || kind === 'release') return () => offerHand(kind)
    }, glance() {}, nearChime: () => false, ring() {}, collect: () => false,
    replyFinished() {}, caption, toast, change: history,
    suggestSave(id) { suggested = id; save.hidden = false },
    cleared() { select(); suggested = undefined; caption('', ''); log.hidden = true },
    status(label, busy, live) {
      status.textContent = label === '在线' ? name() : label.replace(/^mate(?=在|$)/, () => name())
      stop.hidden = !busy
      mic.textContent = live ? '关麦 B' : '开麦 B'
      mic.setAttribute('aria-pressed', String(live))
    },
  }
  async function connect() {
    if (chat || retrying) return
    retrying = true
    retry.hidden = true
    status.textContent = '连接小屋…'
    try {
      const info = await (await request('state', undefined, signal)).json()
      if (signal.aborted) return
      if (!info.avatarRevision || !revision.startsWith(info.avatarRevision))
        throw Error('avatar')
      chat = new Conversation(info, body, hooks)
      input.placeholder = '和' + name() + '说话　↵'
      hint.textContent += info.externalProvider ? ' 当前对话模型在外部，文字和地图摘要会随对话发出。' : ''
      status.textContent = info.model ? name() : location.port === '5175' ? '画面测试 · 对话请用 5174' : '仅场景问答'
      audio.disabled = !info.chineseVoice
      audio.textContent = info.chineseVoice ? '朗读' : '字幕'
      audio.setAttribute('aria-pressed', String(!!info.chineseVoice))
      mic.disabled = !info.speech
      void chat.sync(() => chat.closeMic(), undefined, signal)
    } catch (err) {
      if (signal.aborted) return
      status.textContent = err.message === 'avatar' ? '角色已更新，请刷新' : '小屋未连接'
      retry.hidden = false
    } finally {
      retrying = false
      if (!signal.aborted) for (const el of bar.elements) if (el !== retry && el !== audio && el !== mic) el.disabled = !chat
    }
  }
  for (const el of bar.elements) el.disabled = true
  retry.disabled = false
  void connect()

  function cancelTouch() {
    if (drag?.hold) body.palm.release()
    drag = undefined
    body.touches?.release(false)
  }
  canvas.addEventListener('pointerdown', event => {
    if (!chat || panel.hidden || event.button || !actor.visible || !body.touches || st.renderer.xr.isPresenting) return
    const { touch } = aim(event)
    if (!touch || !body.senses.enabled) return
    const candidate = { id: event.pointerId, x: event.clientX, y: event.clientY }
    if (touch.zone === 'hand') {
      const side = touch.side < 0 ? 'L' : 'R'
      if (body.acceptsHighFive(side)) drag = { ...candidate, five:side }
      else if (side === body.palm.side && body.palm.press()) drag = { ...candidate, hold:true }
      return
    }
    if (!body.touchable) return
    drag = candidate
    body.touches.press(touch, ray.ray)
  }, { signal })
  canvas.addEventListener('pointermove', event => {
    if (drag?.id === event.pointerId && Math.hypot(event.clientX-drag.x, event.clientY-drag.y) >= 9) cancelTouch()
  }, { signal })
  canvas.addEventListener('pointercancel', cancelTouch, { signal })
  canvas.addEventListener('pointerup', event => {
    if (drag?.id !== event.pointerId) return
    if (!actor.visible || panel.hidden || drag.hold) return cancelTouch()
    const { five } = drag
    drag = undefined
    const { touch } = aim(event)
    if (five) {
      if (touch?.zone === 'hand' && (touch.side < 0 ? 'L' : 'R') === five && body.acceptsHighFive(five))
        void chat.interact('hand')
      return
    }
    if (!body.touchable) return cancelTouch()
    if (body.touches.release(!!touch) || !touch) return
    if (touch.zone === 'crown') void chat.interact('pat')
    else body.touches.trigger(touch, 'touch')
  }, { signal })
  function reset() {
    cancelTouch()
    body.cancelHandOffer()
    body.palm.stop()
    chat?.interrupt()
    chat?.closeMic()
    select()
    log.hidden = true
    caption('', '')
    lastStep = -Infinity
    here = undefined
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) reset()
    chat?.audio.suspend(document.hidden)
  }, { signal })
  window.addEventListener('pagehide', reset, { signal })
  return {
    get conversation() { return chat },
    get microphone() {
      if (!notice.hidden) return notice.textContent
      if (performance.now() < micUntil) return micNote
      if (chat?.live && subtitle.hidden && !chat.busy) return status.textContent
      return ''
    },
    get subtitle() { return !notice.hidden ? { text: notice.textContent, who: '', name: '' } :
      { text: subtitle.hidden ? '' : words.textContent, who: speaker.textContent === '我' ? 'player' : 'mate', name: name() } },
    focus, listen, star, offerHand,
    toggleAudio() { if (!audio.disabled) audio.click() },
    log() { log.hidden = false; history() },
    wave() { if (chat) void chat.interact('wave'); else body.react('wave') },
    frame(feet, moving) {
      if (body.palm.met && chat) void request('event', { name:'hold' }).catch(() => {})
      if (moving) lastStep = performance.now()
      here = feet.slice()
      if (!chat) return
      const sound = chat.audio
      body.amplitude = sound.speechFrame()
      body.rounding = sound.rounding
      body.position('Head', voice).sub(camera.position).applyQuaternion(camera.getWorldQuaternion(rotation).invert())
      sound.update(voice, silent, 'kazemachi', !document.hidden)
      const line = body.touches?.takeLine()
      if (line && !chat.busy && !body.listening && !body.speaking && !document.hidden) {
        if (chat.live) caption('mate', line, 3100)
        else void chat.script({ text: line, mood: 'think' })
      }
    },
    dispose() {
      life.abort()
      cancelTouch()
      chat?.endSession()
      chat?.audio.dispose()
      clearTimeout(captionTimer)
      clearTimeout(noticeTimer)
      panel.remove()
    },
  }
}
