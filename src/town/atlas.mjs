import { Sound } from '../app/sound.ts'
import { Utterance } from '../app/listen.ts'
import { transcribe } from '../app/conversation.ts'
import { matching } from '../../studio/engine/city-search.mjs'
import { scenePoint } from '../../studio/engine/city-routes.mjs'

export const modes = ['平面','罗盘','沙盘']
export const categories = ['商店','餐厅','交通','公园','医疗']

// The search mic owns one utterance. It cannot create a conversation turn,
// even when the player's continuous conversation mic was already running.
export function atlas(p, speech) {
  const { streets } = p.city
  const sites = p.district.ui.placeNames.map(s => ({ ...s, point: scenePoint(streets.nodes[s.node]) }))
  let origin, from, places = [], cursor = 0, query = '', active = false
  let version = 0, mode = '平面', capture, status = '', generation = 0, notify
  const picked = () => places[cursor]
  function changed() { version++; notify?.() }
  function updateOrigin() {
    from = [...p.feet]
    origin = p.district.ui.routeOrigin(from)
    for (const s of sites) {
      s.seconds = origin?.time[s.node] ?? Infinity
      s.direct = Math.hypot(from[0] - s.point[0], from[2] - s.point[2])
      s.metres = Number.isFinite(s.seconds) ? origin.distance[s.node] : s.direct
    }
  }
  function filter(text, keep) {
    query = text
    places = matching(sites,text)
    if (!text.trim()) places = places.filter(s => s.direct > 8)
    cursor = keep ? Math.max(0,places.findIndex(s => s.id === keep)) : 0
    generation++
    changed()
  }
  function stop(resume = true) {
    const c = capture
    if (!c) return
    capture = undefined
    clearTimeout(c.timeout)
    c.life.abort()
    c.audio.dispose()
    if (resume && c.previous?.live === false && p.talk === c.previous && !document.hidden && !p.signal.aborted)
      void c.previous.mic()
  }
  function cancel(resume = true) {
    stop(resume)
    status = ''
    changed()
  }
  function search(text) {
    stop()
    status = ''
    filter(text)
  }
  async function dictate() {
    if (!active) return
    if (capture) { cancel(); return }
    if (!speech) { status = '本机未启用语音识别'; changed(); return }
    const c = capture = { audio: new Sound(), life: new AbortController(), previous: p.talk?.live ? p.talk : null }
    const gate = new Utterance()
    const { signal } = c.life
    p.talk?.closeMic()
    if (p.talk?.busy) p.talk.interrupt()
    function fail(message) {
      if (signal.aborted) return
      stop()
      status = message
      changed()
    }
    async function finish() {
      if (signal.aborted || c.sent) return
      c.sent = true
      c.audio.close()
      clearTimeout(c.timeout)
      const samples = gate.finish()
      if (!samples) return fail('没听清，请重试')
      status = '正在识别…'
      changed()
      try {
        // Loading a local recognizer for its first request can take longer
        // than the entire utterance, especially alongside the town renderer.
        const deadline = AbortSignal.timeout(45000)
        const result = (await transcribe(samples.buffer, AbortSignal.any([signal,deadline]))).trim()
        if (signal.aborted) return
        if (!result) return fail('没听清，请重试')
        search(result)
      } catch (error) {
        fail(error.name === 'TimeoutError' ? '本机识别超时，请重试' : '未能识别，请重试')
      }
    }
    status = '正在打开麦克风…'
    changed()
    try {
      await c.audio.open(signal, frame => {
        if (signal.aborted || c.sent) return
        if (gate.accept(frame).end) void finish()
      }, () => fail('麦克风已断开'))
      if (signal.aborted) return
      status = '正在听，请说地点或类别…'
      c.timeout = setTimeout(finish, 9500)
      changed()
    } catch { fail('麦克风未开启，请检查浏览器权限') }
  }
  function close() {
    active = false
    notify = undefined
    stop()
    status = ''
  }
  function select(i) {
    if (!places.length) return
    cursor = (i + places.length) % places.length
    changed()
  }
  const interrupt = () => { if (capture) cancel(false) }
  document.addEventListener('visibilitychange', () => { if (document.hidden) interrupt() }, { signal: p.signal })
  window.addEventListener('pagehide', interrupt, { signal: p.signal })
  p.signal.addEventListener('abort', () => stop(false), { once:true })
  return {
    open(refresh) {
      active = true
      notify = refresh
      updateOrigin()
      filter(query, query.trim() ? picked()?.id : undefined)
    },
    close, search, dictate, select, speech,
    follow() {
      if (!active || Math.hypot(...from.map((x,i)=>x-p.feet[i])) < 2) return
      updateOrigin()
      filter(query,picked()?.id)
    },
    step(by) { select(cursor + by) },
    modeTo(next) { if (modes.includes(next)) { mode = next; changed() } },
    route() {
      const target = picked()
      if (target && Number.isFinite(target.seconds)) return origin.route(target.id)
    },
    mark() {
      if (!picked()) return false
      const id = picked().id
      updateOrigin()
      filter(query,id)
      const route = this.route()
      if (!route || route.id !== id || route.path.length < 2) {
        status = '请先走到附近的街道，再标记路线'
        changed()
        return false
      }
      p.district.ui.mark(route)
      return true
    },
    get selected() { return picked() },
    get listening() { return !!capture },
    get places() { return places },
    get cursor() { return cursor },
    get query() { return query },
    get status() { return status },
    get mode() { return mode },
    get active() { return active },
    get version() { return version },
    get generation() { return generation },
    get summary() {
      const s = picked()
      if (!s) return '没有匹配地点，换个关键词试试'
      const length = Math.round(s.metres) + ' m'
      return Number.isFinite(s.seconds) ? length + ' · 步行约 ' + Math.max(1,Math.round(s.seconds/60)) + ' 分钟'
        : '直线 ' + length + ' · 暂无步行路线'
    },
  }
}
