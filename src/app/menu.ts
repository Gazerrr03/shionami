// Shared platform-agnostic menu, action and toggle definitions for both 2D HUD and VR wrist UI.
import { locations, type EventName, type Place } from '../game/home'
import { stargazing, type Trip } from '../game/intent'
import type { Player } from '../world/player'
import type { Conversation } from './conversation'

export type MenuIcon =
  | 'House'
  | 'BookHeart'
  | 'Sunset'
  | 'Footprints'
  | 'Waves'
  | 'Bell'
  | 'Guitar'
  | 'Coffee'
  | 'Hand'
  | 'HandHeart'
  | 'Heart'
  | 'Disc3'
  | 'Star'
  | 'Compass'
  | 'Ear'
  | 'MessageCircle'
  | 'X'
  | 'ScanFace'

export type MenuState = {
  place: Place
  mateName: string
  phone: boolean
  holding: boolean
  seated: boolean
  strolling: boolean
  tea: boolean
  costume: boolean
  guitar: boolean
  guitarPlaying: boolean
  recordPlaying: boolean
  palmOffered: boolean
  viewing: boolean
  story: 'beach' | 'bag' | 'chime'
  hasSaved: boolean
  night: boolean
  offer: string
  dialogueLanguage: 'zh' | 'ja'
  japaneseVoice: boolean
  motion: boolean
  adultMotion: boolean
  adult: boolean
  shareLines: boolean
  touchEnabled: boolean
  contactDebug: boolean
  showHands: boolean
}

export type MenuActions = {
  go: (place: Place, options?: Trip) => void
  fire: (event: EventName) => void
  day: () => void
  stroll: () => void
  recital: () => void
  listen: () => void
  tell: () => void
  watch: (on: boolean) => void
  cancelChat: () => void
  resume?: () => void
  accept?: () => void
  decline: () => void
  openPlaces?: () => void
  setDialogueLanguage: (lang: 'zh' | 'ja') => void
  toggleAdult: () => void
  toggleShareLines: () => void
  toggleTouch: () => void
  toggleContactDebug: () => void
  toggleShowHands?: () => void
  interrupt?: () => void
}

export type MenuItem = {
  id: string
  label: string
  icon: MenuIcon
  active?: boolean
  submenu?: 'music'
  run?: () => void
}

export type SharedToggle = {
  id: 'adult' | 'shareLines' | 'touch' | 'contactDebug'
  icon: MenuIcon
  hudLabel: string
  vrOnLabel: string
  vrOffLabel: string
  group: 'settings' | 'body'
  value: boolean
  hidden?: boolean
  toggle: () => void
}

const placeIcon: Record<Place, MenuIcon> = {
  room: 'House',
  studio: 'BookHeart',
  atelier: 'House',
  laundry: 'House',
  deck: 'Sunset',
  garden: 'Footprints',
  coast: 'Waves',
}

export function snapshotMenuState(
  player: Player,
  chat: Conversation,
  night: boolean,
  offer = '',
): MenuState {
  const { body } = player
  return {
    place: player.current,
    mateName: chat.mateName,
    phone: player.phone,
    holding: body.holding,
    seated: body.seated,
    strolling: !!body.gait.stroll,
    tea: !!body.tea,
    costume: !!body.costume,
    guitar: !!body.guitar,
    guitarPlaying: chat.audio.guitar.playing,
    recordPlaying: chat.audio.record.playing,
    palmOffered: body.palm.offered,
    viewing: !!body.view,
    story: chat.info.story,
    hasSaved: chat.info.saved.length > 0,
    night,
    offer,
    dialogueLanguage: chat.dialogueLanguage,
    japaneseVoice: !!chat.info.japaneseVoice,
    motion: !!chat.info.motion,
    adultMotion: !!chat.info.adultMotion,
    adult: chat.adult,
    shareLines: chat.shareLines,
    touchEnabled: body.senses.enabled,
    contactDebug: body.senses.debug,
    showHands: body.senses.showHands,
  }
}

export function menuStateKey(state: MenuState, extra = '') {
  return [
    extra,
    state.offer,
    state.place,
    state.seated,
    state.strolling,
    state.tea,
    state.costume,
    state.guitar,
    state.palmOffered,
    state.touchEnabled,
    state.showHands,
    state.contactDebug,
    state.viewing,
    state.mateName,
    state.dialogueLanguage,
    state.japaneseVoice,
    state.adult,
    state.shareLines,
    state.motion,
    state.adultMotion,
    state.story,
    state.hasSaved,
    state.guitarPlaying,
    state.recordPlaying,
  ].join('|')
}

export function placeMenuItems(
  state: MenuState,
  actions: Pick<MenuActions, 'go' | 'stroll'>,
  mode: 'hud' | 'vr',
): MenuItem[] {
  const items: MenuItem[] = (Object.keys(locations) as Place[]).map((place) => ({
    id: 'place:' + place,
    label: locations[place].label,
    icon: placeIcon[place],
    active: state.place === place,
    run: () => actions.go(place),
  }))
  if (mode === 'hud') {
    items.push({
      id: 'stroll',
      label: state.strolling ? '结束散步' : '从客厅散步到海边',
      icon: 'Footprints',
      run: actions.stroll,
    })
  } else {
    items.push({
      id: 'stargaze',
      label: '关麦等流星',
      icon: 'Star',
      run: () => actions.go('coast', stargazing),
    })
  }
  return items
}

export function musicMenuItems(
  state: MenuState,
  actions: Pick<MenuActions, 'recital' | 'fire'>,
): MenuItem[] {
  return [
    {
      id: 'recital',
      label: state.guitar ? '再弹一遍' : `听${state.mateName}弹琴`,
      icon: 'Guitar',
      run: actions.recital,
    },
    {
      id: 'record',
      label: state.recordPlaying ? '收起唱片' : '听唱片',
      icon: 'Disc3',
      run: () => actions.fire('record'),
    },
  ]
}

export function momentMenuItems(
  state: MenuState,
  actions: Pick<
    MenuActions,
    'go' | 'fire' | 'day' | 'stroll' | 'recital' | 'listen' | 'tell' | 'watch' | 'cancelChat' | 'resume' | 'accept' | 'decline' | 'openPlaces'
  >,
  mode: 'hud' | 'vr',
): MenuItem[] {
  const vr = mode === 'vr'
  const items: MenuItem[] = []
  const pick = (id: EventName, label: string, icon: MenuIcon) =>
    items.push({ id, label, icon, run: () => actions.fire(id) })

  if (vr && state.offer && actions.accept) {
    return [
      { id: 'accept', label: state.offer, icon: 'HandHeart', run: actions.accept },
      { id: 'decline', label: state.holding ? '丢弃这段' : '暂时不用', icon: 'X', run: actions.decline },
    ]
  }
  if (!vr && state.holding) {
    return [{ id: 'discard', label: '丢弃还没送出的话', icon: 'X', run: actions.decline }]
  }

  if (!vr && state.hasSaved && actions.resume) {
    items.push({ id: 'postcard', label: '翻翻明信片', icon: 'BookHeart', run: actions.resume })
  }
  items.push(
    { id: 'listen', label: vr ? '听我说完' : '先听我说完', icon: 'Ear', run: actions.listen },
    { id: 'tell', label: vr ? '换你说' : '换你说一会儿', icon: 'MessageCircle', run: actions.tell },
  )

  const home = state.place === 'room' || state.place === 'deck'
  const nearSea = state.place === 'deck' || state.place === 'coast'

  if (!vr) {
    if (state.story === 'beach' && state.place === 'coast') pick('pick', '捡起蓝色海玻璃', 'Waves')
    if (state.place === 'coast') pick('tide', '一起踩踩水', 'Footprints')
    if (state.story === 'bag' && home) pick('hang', '把海玻璃挂到风铃上', 'Bell')
    if (state.story === 'chime' && home) pick('keepsake', '听听海玻璃的声音', 'Bell')
    if (nearSea) {
      items.push({
        id: 'watch',
        label: state.viewing ? '转回来聊聊天' : '一起静静看海',
        icon: 'Sunset',
        run: () => {
          actions.cancelChat()
          actions.watch(!state.viewing)
        },
      })
    }
    if (state.place === 'room' && !state.costume) {
      items.push({
        id: 'recital',
        label: state.guitarPlaying
          ? '停下弹奏'
          : state.guitar
            ? '再弹一遍'
            : `坐下听${state.mateName}弹琴`,
        icon: 'Guitar',
        run: actions.recital,
      })
    }
    if (state.seated) {
      items.push({ id: 'stand', label: '回到窗边', icon: 'Footprints', run: () => actions.go('room') })
    } else {
      if (!state.costume) {
        items.push({
          id: 'tea-sit',
          label: '坐下来喝杯茶',
          icon: 'Coffee',
          run: () => actions.go('room', { place: 'room', night: false, tea: true }),
        })
      }
      if (!state.phone || state.place === 'coast') pick('come', `叫${state.mateName}到身边来`, 'Footprints')
    }
    pick('wave', `跟${state.mateName}打个招呼`, 'Hand')
    if (!state.guitar) {
      pick('five', '来击个掌', 'HandHeart')
      pick('palm', state.palmOffered ? '松开手' : '伸手陪我一会儿', 'Hand')
    }
    pick('pat', '轻轻摸摸头', 'Heart')
    if (state.place === 'room') {
      if (state.tea || state.costume) pick('tea', '碰一下茶杯', 'Coffee')
      if (state.guitar) {
        items.push({
          id: 'tea-after-guitar',
          label: '放下吉他喝杯茶',
          icon: 'Coffee',
          run: () => actions.go('room', { place: 'room', night: false, tea: true }),
        })
      }
      pick('record', state.recordPlaying ? '收起唱片' : '听唱片《风停以前》', 'Disc3')
      if (state.costume) pick('music', '听一小段吉他', 'Guitar')
    }
    if (home) pick('chime', '碰一下风铃', 'Bell')
    items.push(
      {
        id: 'night-coast',
        label: '去海边看夜光浪',
        icon: 'Waves',
        run: () => {
          if (!state.night) actions.day()
          actions.go('coast')
        },
      },
      {
        id: 'stargaze',
        label: '关麦等流星',
        icon: 'Star',
        run: () => actions.go('coast', stargazing),
      },
    )
    if (actions.openPlaces) {
      items.push({ id: 'places', label: '换个地方', icon: 'Compass', run: actions.openPlaces })
    }
    return items
  }

  // VR wrist menu: concise labels backed by the same state & actions.
  if (state.seated) {
    items.push({ id: 'stand', label: '回客厅', icon: 'Footprints', run: () => actions.go('room') })
  } else {
    pick('come', '来身边', 'Footprints')
  }
  if (nearSea) {
    items.push({
      id: 'watch',
      label: state.viewing ? '看着我' : '一起看海',
      icon: 'Sunset',
      run: () => {
        actions.cancelChat()
        actions.watch(!state.viewing)
      },
    })
  } else if (!state.costume && !state.tea) {
    items.push({
      id: 'tea-sit',
      label: '坐下喝茶',
      icon: 'Coffee',
      run: () => actions.go('room', { place: 'room', night: false, tea: true }),
    })
  }
  if (state.place === 'coast') {
    pick('tide', '踩踩水', 'Footprints')
    if (state.story === 'beach') pick('pick', '捡海玻璃', 'Waves')
  }
  if (state.place === 'room') {
    if (state.guitarPlaying) items.push({ id: 'recital', label: '停下弹奏', icon: 'Guitar', run: actions.recital })
    else if (state.costume || state.recordPlaying)
      pick('record', state.recordPlaying ? '收起唱片' : '听唱片', 'Disc3')
    else items.push({ id: 'music-menu', label: '听音乐', icon: 'Guitar', submenu: 'music' })
  }
  if (state.place === 'deck') {
    if (state.story === 'bag') pick('hang', '挂海玻璃', 'Bell')
    else pick('chime', '听风铃', 'Bell')
  }
  if (!state.guitar) {
    pick('five', '击掌', 'HandHeart')
    pick('palm', state.palmOffered ? '松开手' : '牵牵手', 'Hand')
  }
  items.push({ id: 'stroll', label: state.strolling ? '结束散步' : '散步到海边', icon: 'Footprints', run: actions.stroll })
  if (state.hasSaved) pick('postcard', '明信片', 'BookHeart')
  return items
}

export function sharedInteractionToggles(
  state: MenuState,
  actions: Pick<MenuActions, 'toggleAdult' | 'toggleShareLines' | 'toggleTouch' | 'toggleContactDebug'>,
): SharedToggle[] {
  const list: SharedToggle[] = []
  if (state.motion && state.adultMotion) {
    list.push({
      id: 'adult',
      icon: 'Heart',
      hudLabel: '我已满 18 岁 · 本次开启成人互动',
      vrOnLabel: '关闭成人互动',
      vrOffLabel: '已满18 · 成人互动',
      group: 'settings',
      value: state.adult,
      toggle: actions.toggleAdult,
    })
    list.push({
      id: 'shareLines',
      icon: 'MessageCircle',
      hudLabel: '本次在控制台显示她的台词',
      vrOnLabel: '停止共享台词',
      vrOffLabel: '共享台词到控制台',
      group: 'body',
      value: state.shareLines,
      hidden: !state.adult,
      toggle: actions.toggleShareLines,
    })
  }
  list.push(
    {
      id: 'touch',
      icon: 'Hand',
      hudLabel: '允许触碰互动',
      vrOnLabel: '关闭触碰',
      vrOffLabel: '开启触碰',
      group: 'body',
      value: state.touchEnabled,
      toggle: actions.toggleTouch,
    },
    {
      id: 'contactDebug',
      icon: 'ScanFace',
      hudLabel: '身体接触调试',
      vrOnLabel: '关闭调试',
      vrOffLabel: '接触调试',
      group: 'body',
      value: state.contactDebug,
      toggle: actions.toggleContactDebug,
    },
  )
  return list
}
