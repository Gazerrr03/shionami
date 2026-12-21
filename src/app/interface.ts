import type { IconNode } from 'lucide'
import { request, type Conversation, type Info, type Speaker } from './conversation'
import type { Player } from '../world/player'
import { changeIcon, el, icon, icons, loadIcons, type Controls, type SheetHost } from './hud-dom'
import { momentMenuItems, placeMenuItems, snapshotMenuState, type MenuActions } from './menu'
import { renderSettingsSheet, type SettingsRefs } from './hud-settings'
import { renderJournalSheet } from './hud-journal'
import { renderDevicesSheet } from './hud-devices'

export { el, loadIcons }

export async function connect(): Promise<Info> {
  try {
    return await (await request('state')).json()
  } catch (err) {
    if ((err as Error).message !== '401') throw err
    el('loading').textContent = '与家里的电脑配对'
    el('pair').hidden = false
    return new Promise((resolve) => {
      el('pair').onsubmit = async (e) => {
        e.preventDefault()
        try {
          await request('pair', {}, undefined, { 'X-Code': el<HTMLInputElement>('pin').value })
          const state = await (await request('state')).json()
          el<HTMLInputElement>('pin').value = ''
          el('pair').hidden = true
          el('loading').textContent = '正在打开海边的家…'
          resolve(state)
        } catch (err) {
          el('loading').textContent =
            (err as Error).message === '429' ? '请在一分钟后重试' : '配对未成功，请核对 Mac 上显示的数字'
        }
      }
    })
  }
}

export class Hud implements SheetHost {
  sheet = el<HTMLDialogElement>('sheet')
  panel = el('content')
  private clearText = 0
  private clearToast = 0
  private hintAfter = 0
  private started = Date.now()
  text = ''
  private quoted = ''
  get inWorldCaption() {
    const notice = el('toast').hidden ? '' : (el('toast').textContent ?? '')
    const speaker: Speaker = this.quoted || !this.text ? '' : this.speaker
    return { text: this.quoted || this.text, speaker, notice }
  }
  state = '在线'
  tab = ''
  removing?: string
  chat!: Conversation
  private displayedName = ''
  private settingsRefs: SettingsRefs = {}
  private speaker: Speaker = ''
  player!: Player
  controls!: Controls

  openTitle(title: string) {
    this.tab = title
    this.removing = undefined
    this.sheet.querySelector('h2')!.textContent = title
    this.panel.replaceChildren()
    this.player.takeOver()
    this.player.locked = true
    if (!this.sheet.open) {
      this.chat.pauseMic(true)
      this.sheet.showModal()
    }
  }

  close() {
    this.player.locked = false
    this.chat.pauseMic(false)
    this.sheet.close()
    this.panel.replaceChildren()
    this.removing = undefined
    this.tab = ''
  }

  note(text: string, tag = 'p') {
    const p = document.createElement(tag)
    p.textContent = text
    this.panel.append(p)
  }

  option(symbol: IconNode, label: string, fn: () => void, selected = false) {
    const button = document.createElement('button')
    button.append(icon(symbol), label)
    button.onclick = fn
    if (selected) button.className = 'selected'
    this.panel.append(button)
    return button
  }

  private menuActions(): MenuActions {
    const c = this.controls
    return {
      go: (p, opts) => {
        this.close()
        c.go(p, opts)
      },
      fire: (name) => {
        this.close()
        c.fire(name)
      },
      day: c.day,
      stroll: () => {
        this.close()
        c.stroll()
      },
      recital: () => {
        this.close()
        c.recital()
      },
      listen: () => {
        this.close()
        c.listen()
      },
      tell: () => {
        this.close()
        c.tell()
      },
      watch: (on) => {
        this.close()
        c.watch(on)
      },
      cancelChat: () => this.chat.cancel(),
      resume: () => {
        this.close()
        c.resume()
      },
      decline: () => {
        this.close()
        c.discard()
      },
      openPlaces: () => this.places(),
      setDialogueLanguage: (lang) => this.chat.setDialogueLanguage(lang),
      toggleAdult: () => this.chat.setAdult(!this.chat.adult),
      toggleShareLines: () => this.chat.setShareLines(!this.chat.shareLines),
      toggleTouch: () => this.player.body.setTouchEnabled(!this.player.body.senses.enabled),
      toggleContactDebug: () => {
        this.player.body.senses.debug = !this.player.body.senses.debug
      },
    }
  }

  private places() {
    this.openTitle('一起去哪儿？')
    const state = snapshotMenuState(this.player, this.chat, this.controls.night())
    for (const item of placeMenuItems(state, this.menuActions(), 'hud')) {
      this.option(item.active ? icons.Check : icons[item.icon], item.label, item.run!, item.active)
    }
    this.note(
      this.player.phone
        ? `切换到${this.chat.mateName}所在的房间或屋外。`
        : this.player.touch
          ? '在画面左下方按住并拖动可以走路，右侧拖动转身。'
          : `直接和${this.chat.mateName}一起移动。也可以按 W A S D 在家里走动，按 C 让她走过来。`,
    )
  }

  private moments() {
    this.openTitle('一起做点什么？')
    const state = snapshotMenuState(this.player, this.chat, this.controls.night())
    for (const item of momentMenuItems(state, this.menuActions(), 'hud')) {
      this.option(icons[item.icon], item.label, item.run!)
    }
    if (state.holding) {
      this.note(
        `说「你可以说了」或点「轮到${this.chat.mateName}说」才会交给她。说「取消」、切换地点或挂断会丢弃这一段。`,
      )
    }
  }

  openOptions() {
    this.settingsRefs = renderSettingsSheet(this)
  }

  openJournal() {
    renderJournalSheet(this)
  }

  openDevices(mode?: 'open' | 'usb' | 'close') {
    return renderDevicesSheet(this, mode)
  }

  debugContact(text: string) {
    const output = el('contact-reading')
    if (!output) return
    output.hidden = !text
    if (text && output.textContent !== text) output.textContent = text
  }

  offer(label: string, accept: () => void, decline: () => void, quote = '', cancel = '暂时不用') {
    const clipped = quote.length > 52 ? quote.slice(0, 50) + '…' : quote
    this.quoted = quote ? '「' + clipped + '」' : ''
    el('verbatim').textContent = this.quoted
    el('verbatim').hidden = !quote
    el('proposal').textContent = label
    el('accept').onclick = accept
    el('decline').onclick = decline
    el('decline').setAttribute('aria-label', this.player.body.holding ? '丢弃这一段' : cancel)
    el('offer').hidden = !label
  }

  private showName() {
    const name = this.chat.mateName
    this.displayedName = name
    document.title = `潮间 · 和${name}在海边`
    el('view').setAttribute('aria-label', `海边小屋。拖动看四周，点${name}的头发打招呼。`)
    el<HTMLInputElement>('message').placeholder = `和${name}说点什么…`
    changeIcon('focus', icons.ScanFace, `看向${name}`)
    if (this.speaker === 'mate') el('who').textContent = name
    el('hint').textContent = this.player.touch
      ? '按住左下方移动　·　拖动看四周　·　点头发互动'
      : `拖动环顾　·　W A S D 走动　·　点头发互动　·　F 看向${name}`
  }

  changed(offer: string) {
    if (this.tab === '控制与设置') {
      const { adultToggle, shareToggle } = this.settingsRefs
      if (!!adultToggle !== !!(this.chat.info.motion && this.chat.info.adultMotion)) this.openOptions()
      else adultToggle?.setAttribute('aria-pressed', String(this.chat.adult))
      if (shareToggle) {
        shareToggle.hidden = !this.chat.adult
        shareToggle.setAttribute('aria-pressed', String(this.chat.shareLines))
      }
    }
    if (this.displayedName !== this.chat.mateName) {
      this.showName()
      el('proposal').textContent = offer
      if (this.tab === '控制与设置') this.openOptions()
      if (this.tab === '一起做点什么？') this.moments()
      if (this.tab === '一起去哪儿？') this.places()
    }
    const missing =
      this.removing &&
      ![...this.chat.info.saved, ...this.chat.info.recent].some((t) => t.id === this.removing)
    if (this.tab === '聊天与收藏' || missing) this.openJournal()
  }

  caption(speaker: Speaker, text: string, ttl = 7200) {
    // Finishing playback extends the caption without announcing it twice.
    if (speaker !== this.speaker || text !== this.text) {
      this.text = text
      el('caption').classList.toggle('visible', !!text)
      this.speaker = speaker
      el('who').textContent = speaker === 'mate' ? this.chat.mateName : speaker === 'player' ? '你' : ''
      const words = el('words')
      words.classList.toggle('player', speaker === 'player')
      words.textContent = speaker !== 'player' && text.length > 84 ? text.slice(0, 81) + '…' : text
    }
    clearTimeout(this.clearText)
    if (!text || ttl === 0) return
    this.clearText = window.setTimeout(() => {
      el('caption').classList.remove('visible')
      this.text = ''
    }, ttl)
  }

  toast(text: string) {
    el('toast').hidden = false
    el('toast').textContent = text
    clearTimeout(this.clearToast)
    this.clearToast = window.setTimeout(() => (el('toast').hidden = true), 4600)
  }

  handHint(show: boolean) {
    const text = '按住她的手心试试'
    if (show) this.toast(text)
    else if (el('toast').textContent === text) el('toast').hidden = true
  }

  status(label: string, busy: boolean, mic: boolean) {
    this.state = label
    el('status').querySelector('span')!.textContent = label
    el('mic').classList.toggle('live', mic)
    el('mic').hidden = busy && !mic
    el('stop').hidden = !busy && !this.player.body.motion.active
    changeIcon('mic', mic ? icons.Mic : icons.MicOff, mic ? '关闭麦克风' : '打开麦克风')
    el('mic').setAttribute('aria-pressed', String(mic))
  }

  light(night: boolean) {
    changeIcon('day', night ? icons.Sunset : icons.MoonStar, night ? '切到黄昏' : '切到夜晚')
  }

  mode() {
    const phone = this.player.phone
    document.body.classList.toggle('phone', phone)
    document.body.classList.remove('typing')
    this.started = Date.now()
    this.hint()
  }

  private hint() {
    el('hint').style.opacity = '1'
    clearTimeout(this.hintAfter)
    this.hintAfter = window.setTimeout(() => (el('hint').style.opacity = '0'), 13000)
  }

  bind(player: Player, chat: Conversation, c: Controls) {
    this.chat = chat
    this.player = player
    this.controls = c
    this.showName()
    this.mode()
    this.light(c.night())
    const message = el<HTMLInputElement>('message')
    const volume = () =>
      changeIcon('speaker', chat.muted ? icons.VolumeX : icons.Volume2, chat.muted ? '打开声音' : '静音')
    volume()
    this.status(chat.info.model ? '在线' : '未接入模型', false, false)
    el('speaker').onclick = () => {
      chat.audio.enable()
      chat.soundOff(!chat.muted)
      volume()
      el('speaker').setAttribute('aria-pressed', String(chat.muted))
    }
    el('day').onclick = c.day
    el('speaker').setAttribute('aria-pressed', String(chat.muted))
    el('settings').onclick = () => {
      this.openOptions()
      // The console can change providers between turns.
      const previous = [chat.info.model, chat.info.externalProvider]
      void chat
        .refresh()
        .then(() => {
          if (
            this.tab === '控制与设置' &&
            (previous[0] !== chat.info.model || previous[1] !== chat.info.externalProvider)
          )
            this.openOptions()
        })
        .catch(() => this.toast('暂时无法同步模型设置。'))
    }
    el('where').onclick = () => this.places()
    el('moments').onclick = () => this.moments()
    el('journal').onclick = () => {
      this.openJournal()
      void chat.refresh().catch(() => this.note('暂时无法同步。'))
    }
    el('focus').onclick = () => player.focus()
    el('mic').onclick = () => void chat.mic()
    el('stop').onclick = () => {
      chat.interrupt()
      this.caption('', '')
    }
    el('close').onclick = () => this.close()
    el('hang').onclick = c.end
    el('vr').onclick = c.startXR
    el('type').onclick = () => {
      document.body.classList.add('typing')
      message.focus()
    }
    this.sheet.oncancel = () => this.close()
    this.sheet.onclick = (e) => {
      if (e.target === this.sheet) {
        const r = this.sheet.getBoundingClientRect()
        if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)
          this.close()
      }
    }
    const keyboard = () => {
      const v = window.visualViewport
      const inset =
        v && message === document.activeElement ? Math.max(0, innerHeight - v.height - v.offsetTop) : 0
      document.documentElement.style.setProperty('--keyboard', inset + 'px')
    }
    window.visualViewport?.addEventListener('resize', keyboard)
    window.visualViewport?.addEventListener('scroll', keyboard)
    message.addEventListener('focus', keyboard)
    message.addEventListener('blur', keyboard)
    message.onblur = () => setTimeout(() => document.body.classList.remove('typing'), 144)
    el('chat').onsubmit = (e) => {
      e.preventDefault()
      const text = message.value.trim()
      if (!text) return
      message.value = ''
      message.blur()
      void chat.say(text)
    }
    window.addEventListener('keydown', (e) => {
      if (this.sheet.open || e.repeat || player.xr || el('hud').hidden) return
      if (e.key === 'Escape') {
        message.blur()
        chat.interrupt()
        this.caption('', '')
        return
      }
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLButtonElement) return
      if (e.code === 'Space') {
        e.preventDefault()
        void chat.mic()
      }
      if (e.key === 'Enter') {
        document.body.classList.add('typing')
        message.focus()
      }
    })
    setInterval(() => {
      if (!this.player.phone) return
      const seconds = Math.floor((Date.now() - this.started) / 1000)
      el('status').querySelector('time')!.textContent =
        String(Math.floor(seconds / 60)).padStart(2, '0') + ':' + String(seconds % 60).padStart(2, '0')
    }, 1000)
    el('lobby').hidden = true
    el('hud').hidden = false
  }
}
