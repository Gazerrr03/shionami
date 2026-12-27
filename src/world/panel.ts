import { watchNote } from '../ui/watchNote'
import { watchFace } from './watchFace'
import { lensCaption } from '../ui/caption'
import type { LiquidGlass } from '../ui/liquidGlass'
import { contactLabel } from './contact-view'
import type { Player } from './player'
import type { Conversation, Speaker } from '../app/conversation'
import type { EventName, Place } from '../game/home'
import type { Trip } from '../game/intent'
import { controls, type Sticks } from './locomotion'
import {
  menuStateKey,
  momentMenuItems,
  musicMenuItems,
  placeMenuItems,
  sharedInteractionToggles,
  snapshotMenuState,
  type MenuActions,
  type MenuItem,
} from '../app/menu'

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
type Tab = 'home' | 'places' | 'together' | 'settings' | 'move' | 'music' | 'body' | 'talk' | 'journal' | 'photo'
type Choice = [label: string, action: Tab | (() => void)]
const title = {
  home: '潮间',
  places: '地点',
  together: '一起做',
  talk: '对话',
  journal: '收藏',
  photo: '拍照',
  settings: '设置',
  move: '移动方式',
  music: '音乐',
  body: '身体互动',
}
const read = (key: string, fallback = false) => {
  try {
    const saved = localStorage.getItem('shionami.wrist.' + key)
    return saved === null ? fallback : saved === '1'
  } catch {
    return fallback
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
  photograph: () => void,
) {
  const view = watchFace(glass)
  const subtitle = lensCaption(glass)
  const note = watchNote()
  let record = 0, saved = false
  function records() {
    return (saved ? chat.info.saved : chat.info.recent).slice().sort((a,b) => b.at - a.at)
  }
  const stack: Tab[] = []
  const tab = () => stack.at(-1)
  let onRight = read('right'),
    captions = read('captions', true),
    pinned = read('pinned')
  let revision = 0,
    selected = '',
    options: Choice[] = []

  const actions: MenuActions = {
    go: cmd.go,
    fire: cmd.fire,
    day: cmd.day,
    stroll: cmd.stroll,
    recital: cmd.recital,
    listen: cmd.listen,
    tell: cmd.tell,
    watch: cmd.watch,
    cancelChat: () => chat.cancel(),
    accept: cmd.accept,
    decline: cmd.decline,
    setDialogueLanguage: (next) => {
      chat.setDialogueLanguage(next)
      cmd.toast(next === 'ja' ? '下一轮用日语聊天' : '下一轮用中文聊天')
    },
    toggleAdult: () => chat.setAdult(!chat.adult),
    toggleShareLines: () => chat.setShareLines(!chat.shareLines),
    toggleTouch: () => player.body.setTouchEnabled(!player.body.senses.enabled),
    toggleContactDebug: () => {
      player.body.senses.debug = !player.body.senses.debug
    },
    toggleShowHands: () => {
      player.body.senses.showHands = !player.body.senses.showHands
    },
    interrupt: () => chat.interrupt(),
  }

  const toChoices = (items: MenuItem[]): Choice[] =>
    items.map((item) => [item.label, item.submenu ?? item.run!])

  function choices(page: Tab, state: ReturnType<typeof snapshotMenuState>): Choice[] {
    const shared = sharedInteractionToggles(state, actions)
    switch (page) {
      case 'home':
        return [
          ['地点', 'places'],
          ['一起做', 'together'],
          ['对话', 'talk'],
          ['收藏', 'journal'],
          ['拍照', 'photo'],
          ['设置', 'settings'],
        ]
      case 'talk': {
        const list: Choice[] = []
        if (chat.info.speech) list.push([chat.live ? '关闭麦克风' : '打开麦克风', () => void chat.mic()])
        if (chat.info.chineseVoice) list.push([chat.muted ? '恢复朗读' : '静音', () => chat.soundOff(!chat.muted)])
        if (chat.busy) list.push(['打断', () => chat.interrupt()])
        list.push(['聊天记录', 'journal'])
        return list
      }
      case 'journal': {
        const turns = records()
        const turn = turns[record]
        const list: Choice[] = []
        const step = (by: number) => { record = (record + by + turns.length) % turns.length }
        if (turn) {
          const kept = chat.info.saved.some(t => t.id === turn.id)
          if (turns.length > 1) list.push(['上一条', () => step(-1)])
          list.push([kept ? '取消收藏' : '收藏本轮', () => {
            void chat.memory(turn.id, !kept).catch(() => cmd.toast('未能更新收藏'))
          }])
          if (turns.length > 1) list.push(['下一条', () => step(1)])
        }
        list.push([saved ? '最近对话' : '只看收藏', () => { record = 0; saved = !saved }])
        return list
      }
      case 'photo':
        return [['保存照片', photograph], ['请她招手', () => cmd.fire('wave')]]
      case 'places':
        return toChoices(placeMenuItems(state, actions, 'vr'))
      case 'settings': {
        const settings: Choice[] = [
          [captions ? '关闭字幕' : '打开字幕', () => save('captions', (captions = !captions))],
          ['移动方式', 'move'],
          ['切换昼夜', cmd.day],
          [onRight ? '改戴左手' : '改戴右手', () => save('right', (onRight = !onRight))],
          [pinned ? '跟随手腕' : '固定投影', () => save('pinned', (pinned = !pinned))],
        ]
        if (state.japaneseVoice) {
          const next = state.dialogueLanguage === 'zh' ? 'ja' : 'zh'
          settings.push([
            next === 'ja' ? '改说日语' : '改说中文',
            () => actions.setDialogueLanguage(next),
          ])
        }
        for (const item of shared) {
          if (item.group === 'settings' && !item.hidden)
            settings.push([item.value ? item.vrOnLabel : item.vrOffLabel, item.toggle])
        }
        settings.push(['身体互动', 'body'], ['退出 VR', exit])
        return settings
      }
      case 'body': {
        const list: Choice[] = [
          [state.showHands ? '隐藏双手' : '显示双手', () => actions.toggleShowHands!()],
        ]
        for (const item of shared) {
          if (item.group === 'body' && item.id !== 'shareLines')
            list.push([item.value ? item.vrOnLabel : item.vrOffLabel, item.toggle])
        }
        list.push(['停止动作', () => actions.interrupt!()])
        const share = shared.find((item) => item.id === 'shareLines')
        if (share && !share.hidden) list.push([share.value ? share.vrOnLabel : share.vrOffLabel, share.toggle])
        return list
      }
      case 'move':
        return (Object.keys(controls) as (keyof typeof controls)[]).map((k) => [
          (sticks.mode === k ? '✓ ' : '') + controls[k][0],
          () => cmd.toast(sticks.select(k)),
        ])
      case 'music':
        return toChoices(musicMenuItems(state, actions))
      case 'together':
        return toChoices(momentMenuItems(state, actions, 'vr'))
    }
  }
  function change(to?: Tab) {
    if (to === 'journal') { record = 0; saved = false }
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
    const state = snapshotMenuState(player, chat, false, next)
    const turns = page === 'journal' ? records() : []
    if (page === 'journal') record = Math.min(record, Math.max(0, turns.length - 1))
    const turn = turns[record]
    const detail = page === 'home' ? player.label + '  ·  ' + (chat.live ? '麦克风已开' : '麦克风已关')
      : page === 'talk' ? (chat.live ? '麦克风已开' : '麦克风已关') + '  ·  ' + (chat.info.chineseVoice && !chat.muted ? '朗读' : '字幕')
      : page === 'journal' ? (turn ? '我  ' + turn.user + '\n' + chat.mateName + '  ' + turn.text : saved ? '还没有收藏' : '还没有聊天记录')
      : page === 'photo' ? '保存当前视野，不含界面' : ''
    const key = menuStateKey(state, page) + JSON.stringify([detail, turn?.id, turns.length, chat.info.saved.length, saved, chat.busy])
    if (key === selected) return
    selected = key
    options = choices(page, state)
    revision++
    view.layout(
      page === 'home',
      options.map((o) => o[0]),
      detail ? note(detail, page === 'journal') : undefined,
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
      if (tab() !== 'journal') close()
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
      view.time(showDial, chat.live, !!state.offer, night, player.label)
      const prompt =
        state.status === '正在打开麦克风'
          ? state.status
          : /麦克风|语音包|没能贴合|这里走不过去|现在无法完成|没有收到回复|另一端正在说话|语音识别失败|没听清/.test(
                state.notice,
              )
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
