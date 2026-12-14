import { watchFace } from './watchFace'
import { lensCaption } from '../ui/caption'
import type { LiquidGlass } from '../ui/liquidGlass'
import { contactLabel } from './contact-view'
import type { Player } from './player'
import type { Conversation, Speaker } from '../app/conversation'
import { locations, type Place, type EventName } from '../game/home'
import { stargazing, type Trip } from '../game/intent'
import { controls, type Sticks } from './locomotion'

export type Commands = {
  stroll: () => void
  fire: (event: EventName) => void
  day: () => void
  go: (p: Place, options?: Trip) => void
  read: () => { text: string; speaker: Speaker; status: string; offer: string; notice: string }
  accept: () => void
  decline: () => void
  listen: () => void
  tell: () => void
  recital: () => void
  watch: (on: boolean) => void
  toast: (s: string) => void
}
type Tab = 'home' | 'places' | 'together' | 'settings' | 'move' | 'music' | 'body'
type Choice = [label: string, action: Tab | (() => void)]
const title = {
  home: '潮间',
  places: '地点',
  together: '一起做',
  settings: '设置',
  move: '移动方式',
  music: '音乐',
  body: '身体互动',
}
const read = (key: string) => {
  try {
    return localStorage.getItem('shionami.wrist.' + key) === '1'
  } catch {
    return false
  }
}
const save = (key: string, value: boolean) => {
  try {
    localStorage.setItem('shionami.wrist.' + key, value ? '1' : '0')
  } catch {}
}

// The menu never changes game state until a deliberate press is confirmed.
// Invitations live under 一起做. A new invitation cannot replace a pressed target.
export function watchMenu(
  player: Player,
  chat: Conversation,
  cmd: Commands,
  sticks: Sticks,
  glass: LiquidGlass,
  exit: () => void,
) {
  const view = watchFace(glass)
  const subtitle = lensCaption(glass)
  const stack: Tab[] = []
  const tab = () => stack.at(-1)
  let onRight = read('right'),
    captions = read('captions'),
    pinned = read('pinned')
  let revision = 0,
    selected = '',
    offer = '',
    options: Choice[] = []
  function choices(page: Tab, offer: string): Choice[] {
    const { body, current } = player
    switch (page) {
      case 'home':
        return [
          ['地点', 'places'],
          ['一起做', 'together'],
          ['设置', 'settings'],
        ]
      case 'places': {
        const list: Choice[] = (Object.keys(locations) as Place[]).map((p) => [
          p === 'room' ? '餐桌' : locations[p].label,
          () => cmd.go(p),
        ])
        list.push(['关麦等流星', () => cmd.go('coast', stargazing)])
        return list
      }
      case 'settings': {
        const settings: Choice[] = [
          [captions ? '关闭字幕' : '打开字幕', () => save('captions', (captions = !captions))],
          ['移动方式', 'move'],
          ['切换昼夜', cmd.day],
          [onRight ? '改戴左手' : '改戴右手', () => save('right', (onRight = !onRight))],
          [pinned ? '跟随手腕' : '固定投影', () => save('pinned', (pinned = !pinned))],
        ]
        if (chat.info.japaneseVoice) {
          const next = chat.dialogueLanguage === 'zh' ? 'ja' : 'zh'
          settings.push([next === 'ja' ? '改说日语' : '改说中文', () => {
            chat.setDialogueLanguage(next)
            cmd.toast(next === 'ja' ? '下一轮用日语聊天' : '下一轮用中文聊天')
          }])
        }
        if (chat.info.motion && chat.info.adultMotion) settings.push([
          chat.adult ? '关闭成人互动' : '已满18 · 成人互动',
          () => chat.setAdult(!chat.adult),
        ])
        settings.push(['身体互动', 'body'], ['退出 VR', exit])
        return settings
      }
      case 'body': {
        const senses = body.senses
        const options: Choice[] = [
          [senses.showHands ? '隐藏双手' : '显示双手', () => { senses.showHands = !senses.showHands }],
          [senses.enabled ? '关闭触碰' : '开启触碰', () => body.setTouchEnabled(!senses.enabled)],
          [senses.debug ? '关闭调试' : '接触调试', () => { senses.debug = !senses.debug }],
          ['停止动作', () => chat.interrupt()],
        ]
        if (chat.adult) options.push([
          chat.shareLines ? '停止共享台词' : '共享台词到控制台',
          () => chat.setShareLines(!chat.shareLines),
        ])
        return options
      }
      case 'move':
        return (Object.keys(controls) as (keyof typeof controls)[]).map((k) => [
          (sticks.mode === k ? '✓ ' : '') + controls[k][0],
          () => cmd.toast(sticks.select(k)),
        ])
      case 'music':
        return [
          [body.guitar ? '再弹一遍' : `听${chat.mateName}弹琴`, cmd.recital],
          [chat.audio.record.playing ? '收起唱片' : '听唱片', () => cmd.fire('record')],
        ]
      case 'together': {
        if (offer)
          return [
            [offer, cmd.accept],
            [body.holding ? '丢弃这段' : '暂时不用', cmd.decline],
          ]
        const list: Choice[] = [
          ['听我说完', cmd.listen],
          ['换你说', cmd.tell],
        ]
        if (body.seated) list.push(['回餐桌', () => cmd.go('room')])
        else list.push(['来身边', () => cmd.fire('come')])
        if (current === 'coast' || current === 'deck')
          list.push([
            body.view ? '看着我' : '一起看海',
            () => {
              chat.cancel()
              cmd.watch(!body.view)
            },
          ])
        else if (!body.costume && !body.tea)
          list.push(['坐下喝茶', () => cmd.go('room', { place: 'room', night: false, tea: true })])
        if (current === 'coast') {
          list.push(['踩踩水', () => cmd.fire('tide')])
          if (chat.info.story === 'beach') list.push(['捡海玻璃', () => cmd.fire('pick')])
        }
        if (current === 'room') {
          if (chat.audio.guitar.playing) list.push(['停下弹奏', cmd.recital])
          else if (body.costume || chat.audio.record.playing)
            list.push([chat.audio.record.playing ? '收起唱片' : '听唱片', () => cmd.fire('record')])
          else list.push(['听音乐', 'music'])
        }
        if (current === 'deck')
          list.push(
            chat.info.story === 'bag'
              ? ['挂海玻璃', () => cmd.fire('hang')]
              : ['听风铃', () => cmd.fire('chime')],
          )
        if (!body.guitar)
          list.push(
            ['击掌', () => cmd.fire('five')],
            [body.palm.offered ? '松开手' : '牵牵手', () => cmd.fire('palm')],
          )
        list.push([body.gait.stroll ? '结束散步' : '散步到海边', cmd.stroll])
        if (chat.info.saved.length) list.push(['明信片', () => cmd.fire('postcard')])
        return list
      }
    }
  }
  function change(to?: Tab) {
    if (to) stack.push(to)
    else stack.pop()
    revision++
    sticks.suspend()
    selected = ''
    options = []
    view.panel.visible = !!tab()
  }
  function close() {
    if (tab()) {
      stack.length = 1
      change()
    }
  }
  function refresh() {
    const page = tab()
    if (!page) return
    const next = cmd.read().offer
    const key = [
      page,
      next,
      player.current,
      player.body.seated,
      !!player.body.gait.stroll,
      !!player.body.tea,
      !!player.body.costume,
      !!player.body.guitar,
      player.body.palm.offered,
      player.body.senses.enabled,
      player.body.senses.showHands,
      player.body.senses.debug,
      player.body.view,
      chat.mateName,
      chat.dialogueLanguage,
      chat.info.japaneseVoice,
      chat.adult,
      chat.shareLines,
      chat.info.motion,
      chat.info.adultMotion,
      chat.info.story,
      chat.info.saved.length,
      chat.audio.guitar.playing,
      chat.audio.record.playing,
    ].join('|')
    if (key === selected) return
    selected = key
    offer = next
    options = choices(page, next)
    revision++
    view.layout(
      page === 'home',
      options.map((o) => o[0]),
    )
  }
  function press(x: number, y: number) {
    refresh()
    const index = view.hit(x, y)
    return index === -1 ? '' : revision + '/' + index
  }
  function confirm(id: string) {
    refresh()
    if (!tab() || !id || !id.startsWith(revision + '/')) return
    const i = Number(id.split('/')[1])
    if (i === -2) return change()
    if (i === -3) {
      void chat.mic()
      return
    }
    const action = options[i]?.[1]
    if (!action) return
    if (typeof action === 'string') change(action)
    else {
      close()
      action()
    }
  }
  return {
    panel: view.panel,
    dial: view.dial,
    caption: subtitle.mesh,
    get side() {
      return onRight ? 'right' : 'left'
    },
    get pinned() {
      return pinned
    },
    get open() {
      return !!tab()
    },
    get revision() {
      return revision
    },
    refresh,
    press,
    confirm,
    close,
    toggle() {
      if (tab()) close()
      else change('home')
    },
    back() {
      if (tab()) change()
      else chat.interrupt()
    },
    draw(hover: string, night: boolean, showDial: boolean) {
      const state = cmd.read()
      const page = tab()
      if (page) {
        refresh()
        view.draw(title[page], Number(hover.split('/')[1] ?? -1), night, chat.live, !!state.offer)
      }
      view.time(showDial, chat.live, !!state.offer, night)
      const prompt =
        state.status === '正在打开麦克风'
          ? state.status
          : /麦克风|语音包|没能贴合|这里走不过去|现在无法完成|没有收到回复|另一端正在说话|语音识别失败|没听清/.test(state.notice)
            ? state.notice
            : ''
      const debug = !page && player.body.senses.debug ? contactLabel(player.body) : ''
      const message = prompt || debug
      const line = state.text || state.notice || (page ? '' : state.offer)
      subtitle.draw(message || (captions ? line : ''), message ? '' : state.speaker, chat.mateName)
    },
  }
}
export type WatchMenu = ReturnType<typeof watchMenu>
