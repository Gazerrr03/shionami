import {
  ArrowUpRight,
  ChevronRight,
  SlidersHorizontal,
  Monitor,
  Wind,
  Ear,
  Disc3,
  Shirt,
  Smartphone,
  createElement,
  ArrowUp,
  Mic,
  MicOff,
  Square,
  BookHeart,
  X,
  Glasses,
  Sunset,
  MoonStar,
  Volume2,
  VolumeX,
  ChevronDown,
  PhoneOff,
  Footprints,
  Video,
  House,
  Settings2,
  Hand,
  Guitar,
  Coffee,
  Bell,
  HandHeart,
  Star,
  Trash2,
  ScanFace,
  MessageCircle,
  Waves,
  Compass,
  Check,
  Heart,
  RotateCcw,
} from 'lucide'
import type { IconNode } from 'lucide'
import { request, type Conversation, type Info, type Speaker, type Turn } from './conversation'
import { mateNameHint, validMateName } from '../game/mate.mjs'
import { stargazing, type Trip } from '../game/intent'
import { locations, type EventName, type Place } from '../game/home'
import type { Player } from '../world/player'

const icons = {
  ArrowUp,
  Mic,
  MicOff,
  Square,
  BookHeart,
  X,
  Glasses,
  Sunset,
  MoonStar,
  Volume2,
  VolumeX,
  ChevronDown,
  PhoneOff,
  Footprints,
  Video,
  House,
  Settings2,
  Hand,
  Guitar,
  Coffee,
  Bell,
  HandHeart,
  Star,
  Trash2,
  ScanFace,
  MessageCircle,
  Waves,
  Compass,
  Check,
  Heart,
  RotateCcw,
}
export const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const icon = (node: IconNode) =>
  createElement(node, { width: 21, height: 21, 'stroke-width': 1.7, 'aria-hidden': 'true' })
function changeIcon(id: string, node: IconNode, label: string) {
  const button = el(id)
  button.replaceChildren(icon(node))
  button.setAttribute('aria-label', label)
  button.title = label
}
export function loadIcons() {
  document
    .querySelectorAll<HTMLElement>('[data-icon]')
    .forEach((node) => node.replaceChildren(icon(icons[node.dataset.icon as keyof typeof icons])))
  document
    .querySelectorAll<HTMLButtonElement>('button[aria-label]')
    .forEach((node) => (node.title = node.getAttribute('aria-label')!))
}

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
type Controls = {
  stroll: () => void
  recital: () => void
  resume: (id?: string) => void
  listen: () => void
  tell: () => void
  discard: () => void
  screen: import('../world/stage').Stage['screen']
  go: (p: Place, options?: Trip) => void
  day: () => void
  night: () => boolean
  mode: () => void
  startXR: () => void
  fire: (e: EventName) => void
  watch: (on: boolean) => void
  end: () => void
  wear: (file?: File) => Promise<void>
  quiet: () => boolean
  toggleQuiet: () => void
}

export class Hud {
  private sheet = el<HTMLDialogElement>('sheet')
  private panel = el('content')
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
  private tab = ''
  private removing?: string
  private chat!: Conversation
  private displayedName = ''
  private adultToggle?: HTMLButtonElement
  private shareToggle?: HTMLButtonElement
  private speaker: Speaker = ''
  private player!: Player
  private controls!: Controls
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
  private note(text: string, tag = 'p') {
    const p = document.createElement(tag)
    p.textContent = text
    this.panel.append(p)
  }
  private option(symbol: IconNode, label: string, fn: () => void, selected = false) {
    const button = document.createElement('button')
    button.append(icon(symbol), label)
    button.onclick = fn
    if (selected) button.className = 'selected'
    this.panel.append(button)
    return button
  }
  private places() {
    this.openTitle('一起去哪儿？')
    for (const p of Object.keys(locations) as Place[]) {
      const active = this.player.current === p
      const glyph = {
        room: House,
        studio: BookHeart,
        atelier: House,
        laundry: House,
        deck: Sunset,
        garden: Footprints,
        coast: Waves,
      }[p]
      this.option(
        active ? Check : glyph,
        locations[p].label,
        () => {
          this.close()
          this.controls.go(p)
        },
        active,
      )
    }
    this.option(Footprints, this.player.body.gait.stroll ? '结束散步' : '从客厅散步到海边', () => {
      this.close()
      this.controls.stroll()
    })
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
    const pick = (name: EventName, label: string, glyph: IconNode) =>
      this.option(glyph, label, () => {
        this.close()
        this.controls.fire(name)
      })
    if (this.player.body.holding) {
      this.option(X, '丢弃还没送出的话', () => {
        this.close()
        this.controls.discard()
      })
      this.note(
        `说「你可以说了」或点「轮到${this.chat.mateName}说」才会交给她。说「取消」、切换地点或挂断会丢弃这一段。`,
      )
      return
    }
    if (this.chat.info.saved.length)
      this.option(BookHeart, '翻翻明信片', () => {
        this.close()
        this.controls.resume()
      })
    this.option(Ear, '先听我说完', () => {
      this.close()
      this.controls.listen()
    })
    this.option(MessageCircle, '换你说一会儿', () => {
      this.close()
      this.controls.tell()
    })
    const story = this.chat.info.story
    const home = this.player.current === 'room' || this.player.current === 'deck'
    if (story === 'beach' && this.player.current === 'coast') pick('pick', '捡起蓝色海玻璃', Waves)
    if (this.player.current === 'coast') pick('tide', '一起踩踩水', Footprints)
    if (story === 'bag' && home) pick('hang', '把海玻璃挂到风铃上', Bell)
    if (story === 'chime' && home) pick('keepsake', '听听海玻璃的声音', Bell)
    if (this.player.current === 'deck' || this.player.current === 'coast') {
      const viewing = !!this.player.body.view
      this.option(Sunset, viewing ? '转回来聊聊天' : '一起静静看海', () => {
        this.close()
        this.chat.cancel()
        this.controls.watch(!viewing)
      })
    }
    const { seated, guitar } = this.player.body
    if (this.player.current === 'room' && !this.player.body.costume)
      this.option(
        Guitar,
        this.chat.audio.guitar.playing
          ? '停下弹奏'
          : guitar
            ? '再弹一遍'
            : `坐下听${this.chat.mateName}弹琴`,
        () => {
          this.close()
          this.controls.recital()
        },
      )
    if (seated)
      this.option(Footprints, '回到窗边', () => {
        this.close()
        this.controls.go('room')
      })
    else {
      if (!this.player.body.costume)
        this.option(Coffee, '坐下来喝杯茶', () => {
          this.close()
          this.controls.go('room', { place: 'room', night: false, tea: true })
        })
      if (!this.player.phone || this.player.current === 'coast')
        pick('come', `叫${this.chat.mateName}到身边来`, Footprints)
    }
    pick('wave', `跟${this.chat.mateName}打个招呼`, Hand)
    if (!guitar) {
      pick('five', '来击个掌', HandHeart)
      pick('palm', this.player.body.palm.offered ? '松开手' : '伸手陪我一会儿', Hand)
    }
    pick('pat', '轻轻摸摸头', Heart)
    if (this.player.current === 'room') {
      if (this.player.body.tea || this.player.body.costume) pick('tea', '碰一下茶杯', Coffee)
      if (guitar)
        this.option(Coffee, '放下吉他喝杯茶', () => {
          this.close()
          this.controls.go('room', { place: 'room', night: false, tea: true })
        })
      pick('record', this.chat.audio.record.playing ? '收起唱片' : '听唱片《风停以前》', Disc3)
      if (this.player.body.costume) pick('music', '听一小段吉他', Guitar)
    }
    if (this.player.current === 'deck' || this.player.current === 'room')
      pick('chime', '碰一下风铃', Bell)
    this.option(Waves, '去海边看夜光浪', () => {
      this.close()
      if (!this.controls.night()) this.controls.day()
      this.controls.go('coast')
    })
    this.option(Star, '关麦等流星', () => {
      this.close()
      this.controls.go('coast', stargazing)
    })
    this.option(Compass, '换个地方', () => this.places())
  }
  private nameEditor() {
    const form = document.createElement('form')
    form.className = 'mate-name'
    const label = document.createElement('label')
    label.htmlFor = 'mate-name'
    label.textContent = '伴侣名字'
    const input = document.createElement('input')
    input.id = 'mate-name'
    input.autocomplete = 'off'
    input.value = this.chat.mateName
    input.enterKeyHint = 'done'
    const save = document.createElement('button')
    save.type = 'submit'
    save.textContent = '保存'
    save.disabled = true
    const note = document.createElement('p')
    note.id = 'mate-hint'
    note.setAttribute('role', 'status')
    input.setAttribute('aria-describedby', note.id)
    input.oninput = () => {
      const name = validMateName(input.value)
      save.disabled = !name || name === this.chat.mateName
      note.textContent = !name
        ? mateNameHint
        : save.disabled
          ? ''
          : '所有设备同步改名，聊天与收藏会保留。'
    }
    form.onsubmit = async (e) => {
      e.preventDefault()
      if (save.disabled) return
      save.disabled = input.disabled = true
      try {
        await this.chat.rename(input.value)
        const current = this.panel.querySelector('#mate-hint')
        if (current) {
          this.sheet.scrollTop = 0
          current.textContent = `已保存，现在叫${this.chat.mateName}。已连接的设备会同步更新。`
        }
      } catch (err) {
        save.disabled = input.disabled = false
        note.textContent =
          (err as Error).message === '409'
            ? '正在回复，请等这一轮结束再保存。'
            : '名字没能保存，请检查连接后重试。'
      }
    }
    form.append(label, input, save, note)
    this.panel.append(form)
  }
  private dialogueLanguage() {
    const label = document.createElement('span')
    label.textContent = '对话语言'
    const group = document.createElement('div')
    group.className = 'dialogue-language'
    group.setAttribute('role', 'group')
    group.setAttribute('aria-label', '对话语言')
    group.append(label)
    const refresh = () => {
      for (const button of group.querySelectorAll('button')) {
        button.setAttribute('aria-pressed', String(this.chat.dialogueLanguage === button.value))
      }
    }
    for (const [code, label, voice] of [
      ['zh', '中文', 'Qwen3-TTS · Base'],
      ['ja', '日语', 'GPT-SoVITS · D'],
    ] as const) {
      const button = document.createElement('button')
      button.value = code
      button.setAttribute('aria-label', label)
      button.disabled = code === 'ja' && !this.chat.info.japaneseVoice
      const detail = document.createElement('small')
      detail.textContent = button.disabled
        ? '未就绪'
        : code === 'zh' && this.chat.info.chineseVoice === false
          ? '仅字幕'
          : voice
      button.append(label, detail)
      button.onclick = () => {
        this.chat.setDialogueLanguage(code)
        refresh()
      }
      group.append(button)
    }
    refresh()
    this.panel.append(group)
  }
  private options() {
    const c = this.controls
    const { info, mateName } = this.chat
    const host =
      !info.paired &&
      ['127.0.0.1', 'localhost'].includes(location.hostname) &&
      location.protocol === 'http:'
    this.openTitle('控制与设置')
    this.sheet.scrollTop = 0
    this.nameEditor()
    this.dialogueLanguage()
    if (host && info.consolePath) {
      const link = document.createElement('a')
      link.className = 'mate-console'
      link.href = info.consolePath
      link.target = '_blank'
      link.rel = 'noopener noreferrer'
      link.setAttribute('aria-label', 'Mate 控制台')
      const hint = document.createElement('small')
      hint.textContent = '人设 · 记忆 · 技能 · 欲望'
      link.append(icon(SlidersHorizontal), 'Mate 控制台', hint, icon(ArrowUpRight))
      this.panel.append(link)
    }

    const switches = document.createElement('div')
    switches.className = 'settings-switches'
    const toggle = (symbol: IconNode, label: string, get: () => boolean, set: () => void) => {
      const button = this.option(symbol, label, () => {
        set()
        button.setAttribute('aria-pressed', String(get()))
      })
      button.setAttribute('aria-pressed', String(get()))
      button.append(document.createElement('span'))
      switches.append(button)
      return button
    }
    toggle(
      Mic,
      '戴耳机时允许语音打断',
      () => this.chat.interruptible,
      () => {
        this.chat.interruptible = !this.chat.interruptible
      },
    )
    toggle(
      Monitor,
      '轻量画面',
      () => c.screen.light,
      () => c.screen.toggle(),
    )
    toggle(
      Wind,
      '减少动态效果',
      () => c.quiet(),
      () => c.toggleQuiet(),
    )
    this.adultToggle = info.motion && info.adultMotion ? toggle(
      Heart,
      '我已满 18 岁 · 本次开启成人互动',
      () => this.chat.adult,
      () => {
        this.chat.setAdult(!this.chat.adult)
        if (this.shareToggle) {
          this.shareToggle.hidden = !this.chat.adult
          this.shareToggle.setAttribute('aria-pressed', 'false')
        }
      },
    ) : undefined
    this.shareToggle = this.adultToggle && toggle(
      MessageCircle,
      '本次在控制台显示她的台词',
      () => this.chat.shareLines,
      () => this.chat.setShareLines(!this.chat.shareLines),
    )
    if (this.shareToggle) this.shareToggle.hidden = !this.chat.adult
    toggle(
      Hand,
      '允许触碰互动',
      () => this.player.body.senses.enabled,
      () => this.player.body.setTouchEnabled(!this.player.body.senses.enabled),
    )
    toggle(
      ScanFace,
      '身体接触调试',
      () => this.player.body.senses.debug,
      () => { this.player.body.senses.debug = !this.player.body.senses.debug },
    )
    this.panel.append(switches)

    const shortcuts = document.createElement('div')
    shortcuts.className = 'settings-shortcuts'
    shortcuts.append(
      this.option(
        this.player.phone ? Footprints : Video,
        this.player.phone ? '切换到自由行走' : '切换到视频通话',
        () => {
          this.close()
          c.mode()
        },
      ),
      this.option(RotateCcw, `回到${mateName}身边`, () => {
        this.close()
        c.go(this.player.anchor)
      }),
    )
    this.panel.append(shortcuts)
    const action = (symbol: IconNode, label: string, run: () => void) => {
      const button = this.option(symbol, label, run)
      button.className = 'settings-action'
      button.append(icon(ChevronRight))
    }
    if (host) action(Smartphone, '连接手机或 Quest', () => void this.devices())
    action(Shirt, '试用自己的 VRM 1.0 模型', () => {
      const pick = document.createElement('input')
      pick.type = 'file'
      pick.accept = '.vrm'
      pick.onchange = () => {
        const file = pick.files?.[0]
        if (file) {
          this.close()
          void c.wear(file)
        }
      }
      pick.click()
    })
    if (this.player.body.costume)
      action(RotateCcw, `恢复${mateName}的形象`, () => {
        this.close()
        void c.wear()
      })
    this.settingsHelp()
  }
  private settingsHelp() {
    const { info, mateName } = this.chat
    const more = (title: string, summary: string, lines: string[]) => {
      const block = document.createElement('details')
      block.className = 'settings-info'
      const heading = document.createElement('summary')
      const status = document.createElement('small')
      status.textContent = summary
      heading.append(title, status, icon(ChevronDown))
      block.append(heading)
      for (const line of lines) {
        const p = document.createElement('p')
        p.textContent = line
        block.append(p)
      }
      this.panel.append(block)
      return block
    }
    const mic =
      window.isSecureContext &&
      typeof navigator.mediaDevices?.getUserMedia === 'function' &&
      'AudioWorkletNode' in window
    const guide = this.player.phone
      ? '点麦克风连续对话，点气泡打字，点红色电话结束通话。'
      : this.player.touch
        ? '按住左下角拖动走路，在右边拖动转身。点头发、手或茶杯互动。'
        : `拖动环顾，滚轮调视角，W A S D 移动。F 看向${mateName}，C 叫她过来。空格开关麦克风，Esc 打断。`
    more('操作指南', info.paired ? (mic ? '可申请麦克风权限' : '无法申请麦克风权限') : '游戏与 Quest', [
      guide,
      '按住发夹、鲸鱼包、杯子或风铃半秒再松开，开麦问「这个是什么？」',
      info.japaneseVoice
        ? '语言从下轮自由对话起生效，本设备会记住选择。麦克风识别普通话，固定剧情用中文。'
        : '在 Mac 上运行 npm run models:ja，按说明放好日语参考声后重启游戏。',
      '开启语音打断后，伴侣说话时也会听你讲话。外放可能有回声，打开菜单会暂停聆听。',
      '轻量画面会降低分辨率、简化模型和描边并关闭人物投影。Quest 默认开启。',
      '自选 VRM 只在当前页面使用，文件不会上传。刷新后恢复原有外观。',
      el('vr').hidden ? '当前浏览器未报告沉浸模式。' : '沉浸模式可用。',
      `Quest · A 开关麦克风，B 打断，X 开关腕表，Y 叫${mateName}过来。扳机点物件，也可以挥手和轻碰掌心。`,
      '翻腕看表，用另一只手点按、捏合或扣扳机选择。B 返回。腕表设置可调整移动方式、昼夜、字幕、佩戴手和固定投影。',
      '左摇杆行走，右摇杆转身。右摇杆前推后松开可移到绿色圆环处，橙色表示无法到达。保持前推并拨向一侧可取消。',
    ])
    const external = info.externalProvider
    more('对话与隐私', info.model || '未接入模型', [
      external
        ? '对话、人设、名字、场景、选中的记忆和工具结果会发送至所选模型接口，可能产生费用。'
        : info.model ? '对话在 Mac 上处理。' : '未连接对话模型。',
      (info.speech ? '录音片段交给 Mac 识别，不保存录音。' : '语音识别未安装。') +
        '麦克风默认关闭，配对设备共享会话。',
      '最近 12 轮只留在内存。名字、收藏和海玻璃进度保存在 Mac。清空对话与收藏会移除表情草稿，保留名字及控制台里的常驻记忆。',
      `${mateName} 是 AI，可能记错或误解你的话。`,
    ])
    const stats = this.controls.screen.report()
    if (stats) {
      const metrics = more('画面表现', stats.split(' · ')[0].replace(/^屏幕 /, ''), [
        stats,
        '仅在本页统计最近 240 帧，退出 VR 后可查看头显表现。',
      ])
      metrics.open = stats.includes('上次 VR ')
    }
  }
  private async devices(mode?: 'open' | 'usb' | 'close') {
    const title = '连接手机或 Quest'
    this.openTitle(title)
    this.note('正在检查连接…')
    try {
      const response = mode
        ? await request('devices', {}, undefined, { 'X-Link': mode })
        : await request('devices')
      const info = await response.json()
      if (this.tab !== title) return
      this.panel.replaceChildren()
      if (!info.enabled) {
        this.note(
          mode === 'close' ? '已关闭设备连接，旧配对码已失效。' : '现在只有这台 Mac 可以使用潮间。',
        )
        this.note(
          '开启后，同一 Wi-Fi 下的设备可以打开小屋。输入配对码后可查看、修改和清空你的对话与收藏。请只与自己的设备配对。',
        )
        this.option(Smartphone, '开启局域网连接', () => void this.devices('open'))
        this.option(Glasses, '只通过 USB 连接 Quest', () => void this.devices('usb'))
        this.note('USB 连接适合已开启开发者模式的头显，需要设置端口转发。')
      } else {
        if (info.usb) {
          this.note('仅开放本机的 5174 端口。将自己的头显用 USB 接上 Mac 并允许调试。')
          this.note(
            '有 ADB 时，在终端运行下方命令。也可用 Chrome 设备检查页，把 5174 转发到 localhost:5174。',
          )
          this.note('adb -d reverse --no-rebind tcp:5174 tcp:5174', 'code')
          this.note('然后在头显浏览器输入下方完整地址。')
        } else {
          this.note('在同一 Wi-Fi 下，用手机扫码，或在 Quest 浏览器打开下方地址。')
          const qr = (await import('qrcode-generator')).default(0, 'M')
          if (this.tab !== title) return
          qr.addData(info.address)
          qr.make()
          const image = new Image()
          image.className = 'qr'
          image.src = qr.createDataURL(5, 20)
          image.alt = '用手机扫码打开潮间'
          this.panel.append(image)
        }
        this.note(info.address, 'code')
        this.note('本次配对码', 'h3')
        this.note(info.code.slice(0, 4) + ' ' + info.code.slice(4), 'strong')
        this.note('配对后共用 Mac 上的会话和收藏。进入头显模式前，先确认麦克风权限。')
        this.option(X, '断开所有设备并关闭连接', () => void this.devices('close')).classList.add(
          'danger',
        )
        if (info.usb)
          this.note(
            '关闭后可拔掉数据线。如果使用了上面的 ADB 命令，在 Mac 上运行 adb -d reverse --remove tcp:5174 可以移除这条转发。',
          )
        else {
          this.note(
            '这是 Mac 生成的自签名证书。出现证书警告时，核对地址和 SHA-256 指纹。无法确认时请取消连接。',
          )
          this.note(info.fingerprint, 'small')
        }
      }
      this.option(Settings2, '返回设置', () => this.options())
    } catch {
      if (this.tab !== title) return
      this.panel.replaceChildren()
      this.note(
        mode === 'usb'
          ? '没有打开 USB 端口。请检查 5174 端口是否空闲，应用是否已构建。'
          : '没有完成连接。请确认 Mac 已连上家庭 Wi-Fi、8443 端口空闲，并已构建应用。',
      )
      this.option(RotateCcw, '重新检查', () => void this.devices())
    }
  }
  private journal() {
    this.openTitle('聊天与收藏')
    const { saved, recent } = this.chat.info
    if (this.chat.info.story !== 'beach') {
      this.note('那颗蓝色的海玻璃', 'h3')
      this.note(
        this.chat.info.story === 'bag'
          ? '一起在海边捡到的玻璃暂时系在鲸鱼包上。回到客厅，可以把它挂到风铃上。'
          : '在沙滩上捡到的玻璃，现在挂在二楼的风铃上，碰一下听听看。',
      )
    }
    this.note(
      '点星星，把这轮对话留在 Mac 上。最近 12 轮随服务关闭而清空。取消星标后，该轮仍可能留在最近对话。',
    )
    const ids = new Set(saved.map((t) => t.id))
    if (!saved.length && !recent.length)
      this.note('还没有对话。等聊过几句，就可以把想记住的片段留在这里。')
    for (const turn of [...saved, ...recent.filter((t) => !ids.has(t.id))].sort((a, b) => b.at - a.at)) {
      const row = document.createElement('article'),
        text = document.createElement('div'),
        star = document.createElement('button')
      row.className = 'entry' + (ids.has(turn.id) ? ' saved' : '')
      const when = document.createElement('small')
      when.textContent =
        locations[turn.place].label +
        ' · ' +
        new Date(turn.at).toLocaleString('zh-CN', {
          hour: '2-digit',
          minute: '2-digit',
          month: 'numeric',
          day: 'numeric',
        })
      text.append(when, `\n你　${turn.user}\n${this.chat.mateName}　${turn.text}`)
      star.append(icon(Star))
      star.setAttribute('aria-label', ids.has(turn.id) ? '取消收藏' : '收藏本轮')
      star.onclick = () =>
        void this.chat.memory(turn.id).catch(() => this.note('保存失败，请稍后重试。'))
      const remove = document.createElement('button')
      remove.append(icon(Trash2))
      remove.setAttribute('aria-label', '删除这一轮')
      remove.onclick = () => this.confirmErase(turn)
      const actions = document.createElement('aside')
      actions.append(star, remove)
      row.append(text, actions)
      if (ids.has(turn.id)) {
        const resume = document.createElement('button')
        resume.textContent = '接着聊'
        resume.className = 'resume'
        resume.onclick = () => {
          this.close()
          this.controls.resume(turn.id)
        }
        row.append(resume)
      }
      this.panel.append(row)
    }
    if (saved.length || recent.length || this.chat.info.story !== 'beach' || this.chat.info.hasDrafts)
      this.option(Trash2, '清空对话与收藏', () => this.confirmErase('all'))
  }
  private confirmErase(target: Turn | 'all') {
    const all = target === 'all'
    this.openTitle(all ? '清空对话与收藏？' : '删除这一轮？')
    if (all) this.note('将从这台 Mac 移除最近对话、收藏、表情草稿和海玻璃进度。')
    else {
      this.removing = target.id
      this.note('「' + target.user + '」')
      this.note('从最近对话和收藏中删除这轮问答。其他轮次里的内容和海玻璃进度会保留。')
    }
    this.note('所有连接的设备都会关麦、丢弃未提交的语音草稿。删除后无法撤销。')
    this.option(X, '保留', () => this.journal())
    const confirm = this.option(Trash2, all ? '确认清空' : '确认删除', async () => {
      confirm.disabled = true
      try {
        await this.chat.erase(all ? 'all' : target)
        if (confirm.isConnected) this.journal()
      } catch {
        confirm.disabled = false
        if (confirm.isConnected) this.note(`未能删除。请确认已连接，等${this.chat.mateName}说完后再试。`)
      }
    })
    confirm.classList.add('danger')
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
    changeIcon('focus', ScanFace, `看向${name}`)
    if (this.speaker === 'mate') el('who').textContent = name
    el('hint').textContent = this.player.touch
      ? '按住左下方移动　·　拖动看四周　·　点头发互动'
      : `拖动环顾　·　W A S D 走动　·　点头发互动　·　F 看向${name}`
  }
  changed(offer: string) {
    if (this.tab === '控制与设置') {
      if (!!this.adultToggle !== !!(this.chat.info.motion && this.chat.info.adultMotion)) this.options()
      else this.adultToggle?.setAttribute('aria-pressed', String(this.chat.adult))
      if (this.shareToggle) {
        this.shareToggle.hidden = !this.chat.adult
        this.shareToggle.setAttribute('aria-pressed', String(this.chat.shareLines))
      }
    }
    if (this.displayedName !== this.chat.mateName) {
      this.showName()
      el('proposal').textContent = offer
      if (this.tab === '控制与设置') this.options()
      if (this.tab === '一起做点什么？') this.moments()
      if (this.tab === '一起去哪儿？') this.places()
    }
    const missing =
      this.removing &&
      ![...this.chat.info.saved, ...this.chat.info.recent].some((t) => t.id === this.removing)
    if (this.tab === '聊天与收藏' || missing) this.journal()
  }
  caption(speaker: Speaker, text: string, ttl = 7200) {
    // Finishing playback extends the caption without announcing it twice.
    if (speaker !== this.speaker || text !== this.text) {
      this.text = text
      el('caption').classList.toggle('visible', !!text)
      this.speaker = speaker
      el('who').textContent = speaker === 'mate' ? this.chat.mateName : speaker === 'player' ? '你' : ''
      el('words').textContent = text.length > 84 ? text.slice(0, 81) + '…' : text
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
    changeIcon('mic', mic ? Mic : MicOff, mic ? '关闭麦克风' : '打开麦克风')
    el('mic').setAttribute('aria-pressed', String(mic))
  }
  light(night: boolean) {
    changeIcon('day', night ? Sunset : MoonStar, night ? '切到黄昏' : '切到夜晚')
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
      changeIcon('speaker', chat.muted ? VolumeX : Volume2, chat.muted ? '打开声音' : '静音')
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
      this.options()
      // The console can change providers between turns.
      const previous = [chat.info.model, chat.info.externalProvider]
      void chat.refresh().then(() => {
        if (this.tab === '控制与设置' &&
            (previous[0] !== chat.info.model || previous[1] !== chat.info.externalProvider))
          this.options()
      }).catch(() => this.toast('暂时无法同步模型设置。'))
    }
    el('where').onclick = () => this.places()
    el('moments').onclick = () => this.moments()
    el('journal').onclick = () => {
      this.journal()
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
