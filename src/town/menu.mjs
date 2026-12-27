import { displayReport } from './frame-stats.mjs'
import { modes } from './atlas.mjs'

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
  let page = '', cursor = 0, saved = false
  function go(next) {
    if (page === '地图') p.atlas.close()
    page = next
    cursor = 0
    saved = false
    if (next === '地图') return p.atlas.open(change)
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
    let title = page, detail = ''
    const invite = () => {
      if (!partner) return
      add(partner.enabled ? '结束同行' : '邀请同行', done(partner.invite))
    }
    if (!page) {
      title = clock() + '   ' + ui.sky
      detail = p.area + '  ·  ' + (partner?.walking ? partnerName + '同行' : partner?.enabled ? '等候同行' : '独自行走')
      for (const label of sections) add(label, () => go(label))
    } else if (page === '地图') {
      const nav = p.atlas
      if (vr) {
        const count = nav.places.length
        title = nav.selected ? nav.selected.name + '   ' + (nav.cursor+1) + '/' + count : '地图'
        detail = nav.status || [nav.mode, nav.query, nav.summary].filter(Boolean).join(' · ')
        for (const type of modes) add(type, () => nav.modeTo(type))
        if (count) {
          add('上一处', () => nav.step(-1))
          add('标记路线', () => { if (nav.mark()) close() })
          add('下一处', () => nav.step(1))
        }
        if (nav.speech) add(nav.listening ? '取消收音' : '语音搜索', nav.dictate)
        add('商店', () => nav.search('商店'))
        add('清空搜索', () => nav.search(''))
        add('全町', () => p.table?.overview())
        add('回正', () => p.table?.fit())
        if (ui.destination) add('结束导航', done(ui.endTrip))
      }
    } else if (page === '同行') {
      detail = partner?.waiting ? partnerName + '在原地等候' : partner?.walking ? partnerName + '正在同行' : partner?.enabled ? '在空旷处会合' : '独自行走'
      if (partner?.walking) {
        add('招手', done(partner.wave))
        add('过来', done(partner.call))
        add(partner.waiting ? '继续同行' : '在这等我', done(partner.wait))
        if (talk && chat && partner.body?.senses.enabled) {
          if (partner.body.motion.invitingHand || partner.body.palm.offered)
            add('收回手', done(() => chat.offerHand('release')))
          else {
            add('来击个掌', done(() => chat.offerHand('five')))
            add('伸出手', done(() => chat.offerHand('palm')))
          }
        }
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
        if (ui.seated) add('起身', done(p.stand))
        add('校准视高', done(() => p.recenter()))
        add('退出 VR', done(() => p.st.renderer.xr.getSession()?.end()))
      } else {
        const resolution = p.st.quality?.resolution
        if (p.st.supportsVR && resolution && !resolution.fixed)
          add('VR 分辨率 · ' + Math.round(resolution.scale * 100) + '%', () => { resolution.toggle(); change() })
        if (p.info?.consolePath === '/console' && !p.info.paired)
          add('Mate 控制台', () => window.open('/console','_blank','noopener,noreferrer'))
        add('更多操作', done(() => {
          const tools = p.st.overlayLayer.querySelector('.townTools')
          tools.hidden = !tools.hidden
        }))
        add('回小屋', done(() => location.assign('/')))
      }
      add('画面检测', () => go('画面检测'))
    } else if (page === '画面检测') {
      detail = displayReport(p.st,vr)
      add('返回设置', () => go('设置'))
    } else if (!talk) {
      detail = partner?.enabled ? '等待同行伙伴连接' : '先邀请她同行'
      invite()
    } else if (page === '对话') {
      const mic = talk.info.speech ? (talk.live ? '麦克风已开' : '麦克风已关') : '语音输入未就绪'
      const mode = talk.info.model ? (talk.info.externalProvider ? '外部对话模型' : '本机对话模型')
        : location.port === '5175' ? '画面测试 · 对话请用 5174' : '仅场景问答'
      detail = [mode, mic, talk.info.chineseVoice && !talk.muted ? '朗读' : '字幕'].join(' · ')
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
    return { title, detail, choices, page }
  }
  return { read, go, get page() { return page } }
}
