// The desk and wrist share actions, route selection and the current conversation.
// Each choice runs directly against live game state. No separate inventory/save.
export const sections = ['地图','同行','对话','收藏','拍照','设置']
const pref = key => 'shionami.wrist.' + key
export function preference(key, fallback = false) {
  try { return (localStorage.getItem(pref(key)) ?? (fallback ? '1' : '0')) === '1' }
  catch { return fallback }
}
const flip = key => {
  try { localStorage.setItem(pref(key), preference(key, key === 'captions') ? '0' : '1') } catch {}
}
export function clock() {
  const now = new Date()
  return [now.getHours(), now.getMinutes()].map(n => String(n).padStart(2,'0')).join(':')
}
export function watchModel(p, vr, change, close) {
  const { ui, partner } = p.district
  let page = '', cursor = 0, groups, saved = false
  function go(next) {
    page = next
    cursor = 0
    saved = false
    if (next === '地图') {
      groups = ui.nearby()
    }
    change()
  }
  function step(by, count) {
    cursor = (cursor + by + count) % count
    change()
  }
  function read() {
    const talk = p.talk, chat = p.chat
    const done = fn => () => { close(); fn() }
    const option = (label, fn) => ({ label, run: fn })
    const choices = []
    function add(label, fn) { choices.push(option(label, fn)) }
    const partnerName = talk?.mateName && talk.mateName !== 'mate' ? talk.mateName
      : talk?.info.selection?.mateId === 'whale-01' ? '鲸鱼娘' : '同行伙伴'
    let title = page, detail = '', map
    const invite = () => {
      if (!partner) return
      add(partner.enabled ? '结束同行' : '邀请同行', done(partner.invite))
    }
    if (!page) {
      title = clock() + '   ' + ui.sky
      detail = p.area + '  ·  ' + (partner?.walking ? partnerName + '同行' : partner?.enabled ? '等候同行' : '独自行走')
      for (const label of sections) add(label, () => go(label))
    } else if (page === '地图') {
      if (groups?.length) {
        const route = groups[cursor]
        title = route.label
        detail = Math.round(route.metres) + ' m  ·  步行约 ' + Math.max(1, Math.round(route.seconds / 60)) + ' 分钟'
        map = route
        add('上一处', () => step(-1, groups.length))
        add('标记路线', done(() => ui.mark(route)))
        add('下一处', () => step(1, groups.length))
      } else detail = '这里暂未接通步道，请走到街上再试'
      if (ui.destination) add('结束导航', done(ui.endTrip))
      if (!vr) {
        add('全町地图', done(() => ui.show()))
        add('公共交通', done(ui.transport))
      }
    } else if (page === '同行') {
      detail = partner?.walking ? partnerName + '正在同行' : partner?.enabled ? '在空旷处会合' : '独自行走'
      if (partner?.walking) {
        add('招手', done(partner.wave))
        if (talk) add('牵手互动', done(() => talk.interact('hand')))
      }
      invite()
    } else if (page === '拍照') {
      detail = '保存当前视野，不含界面'
      add('保存照片', done(() => p.capture()))
      if (partner?.walking) add('让她招手', done(partner.wave))
      if (!vr) add('隐藏界面 P', done(() => p.st.overlayLayer.classList.add('townPhoto')))
    } else if (page === '设置') {
      detail = '光照 · ' + ui.sky + '    环境声 · ' + (ui.ambience ? '开' : '关')
      add('切换时段', () => { ui.changeSky(); change() })
      add(ui.ambience ? '关闭环境声' : '打开环境声', () => { ui.toggleAmbience(); change() })
      if (vr) {
        add(preference('right') ? '戴到左手' : '戴到右手', done(() => flip('right')))
        add(preference('pinned') ? '跟随腕表' : '固定面板', done(() => flip('pinned')))
        add(preference('captions',true) ? '关闭字幕' : '开启字幕', () => { flip('captions'); change() })
        add('退出 VR', done(() => p.st.renderer.xr.getSession()?.end()))
      } else {
        add('更多操作', done(() => {
          const tools = p.st.overlayLayer.querySelector('.townTools')
          tools.hidden = !tools.hidden
        }))
        add('回小屋', done(() => location.assign('/')))
      }
    } else if (!talk) {
      detail = partner?.enabled ? '等待同行伙伴连接' : '先邀请她同行'
      invite()
    } else if (page === '对话') {
      detail = [talk.live ? '麦克风已开' : '麦克风已关', talk.info.chineseVoice && !talk.muted ? '朗读' : '字幕'].join('  ·  ')
      if (!vr) add('打字聊天', done(chat.focus))
      if (talk.info.speech) add(talk.live ? '关闭麦克风' : '打开麦克风', done(chat.listen))
      if (talk.busy) add('打断', done(() => talk.interrupt()))
      if (talk.info.chineseVoice) add(talk.muted ? '恢复朗读' : '静音', () => { chat.toggleAudio(); change() })
      add('问问周围', done(() => talk.say('我们走到哪里了？附近有什么？')))
    } else if (page === '收藏') {
      const turns = (saved ? talk.info.saved : talk.info.recent).slice().sort((a,b) => b.at - a.at)
      const t = turns[cursor = Math.min(cursor, Math.max(turns.length - 1, 0))]
      title = (saved ? '已收藏' : '最近对话') + (t ? '   ' + (cursor + 1) + ' / ' + turns.length : '')
      detail = t ? '我  ' + t.user + '\n' + partnerName + '  ' + t.text : saved ? '还没有收藏的对话' : '还没有对话'
      if (t) {
        const kept = talk.info.saved.some(k => k.id === t.id)
        if (turns.length > 1) add('上一条', () => step(-1, turns.length))
        add(kept ? '取消收藏' : '收藏本轮', async () => { await chat.star(t.id, !kept); change() })
        if (turns.length > 1) add('下一条', () => step(1, turns.length))
      }
      add(saved ? '最近对话' : '只看收藏', () => { cursor = 0; saved = !saved; change() })
      if (!vr) add('完整记录', done(chat.log))
    }
    return { title, detail, map, choices, page }
  }
  return { read, go, get page() { return page } }
}

// A north-up route inset. Use the same graph and handedness as the walk solver.
export function routeInset(c, streets, route) {
  const { width, height } = c.canvas
  const points = route.path
  const xs = points.map(p => p[0]), ys = points.map(p => p[2])
  const left = Math.min(...xs), right = Math.max(...xs), top = Math.min(...ys), bottom = Math.max(...ys)
  const k = Math.min((width - 98)/Math.max(40, right-left), (height-68)/Math.max(24,bottom-top))
  const x = v => width/2 + (v - (left+right)/2)*k
  const y = v => height/2 + (v - (top+bottom)/2)*k
  c.fillStyle = '#193848'
  c.fillRect(0,0,width,height)
  c.beginPath()
  for (const [a,b] of streets.links) {
    const u = streets.nodes[a], v = streets.nodes[b]
    c.moveTo(x(u[0]),y(-u[1]))
    c.lineTo(x(v[0]),y(-v[1]))
  }
  c.lineWidth = 5
  c.strokeStyle = '#426070'
  c.stroke()
  c.beginPath()
  for (const p of points) c.lineTo(x(p[0]),y(p[2]))
  c.lineWidth = 8
  c.lineJoin = 'round'
  c.strokeStyle = '#ffd49b'
  c.stroke()
  for (const [p, color] of [[points[0],'#69f3d5'], [points.at(-1),'#ffad58']]) {
    c.beginPath()
    c.arc(x(p[0]),y(p[2]),14,0,2*Math.PI)
    c.fillStyle = color
    c.fill()
    c.lineWidth = 4
    c.strokeStyle = '#fff'
    c.stroke()
  }
  c.font = 'bold 28px system-ui'
  c.fillStyle = '#fff'
  c.fillText('↑ 北', 16, 36)
}
