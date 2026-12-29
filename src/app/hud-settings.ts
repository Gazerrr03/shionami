import type { IconNode } from 'lucide'
import { mateNameHint, validMateName } from '../game/mate.mjs'
import { sharedInteractionToggles, snapshotMenuState } from './menu'
import { el, icon, icons, type SheetHost } from './hud-dom'

export type SettingsRefs = {
  adultToggle?: HTMLButtonElement
  shareToggle?: HTMLButtonElement
}

function renderNameEditor(host: SheetHost) {
  const form = document.createElement('form')
  form.className = 'mate-name'
  const label = document.createElement('label')
  label.htmlFor = 'mate-name'
  label.textContent = '伴侣名字'
  const input = document.createElement('input')
  input.id = 'mate-name'
  input.autocomplete = 'off'
  input.value = host.chat.mateName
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
    save.disabled = !name || name === host.chat.mateName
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
      await host.chat.rename(input.value)
      const current = host.panel.querySelector('#mate-hint')
      if (current) {
        host.sheet.scrollTop = 0
        current.textContent = `已保存，现在叫${host.chat.mateName}。已连接的设备会同步更新。`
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
  host.panel.append(form)
}

function renderDialogueLanguage(host: SheetHost) {
  const label = document.createElement('span')
  label.textContent = '对话语言'
  const group = document.createElement('div')
  group.className = 'dialogue-language'
  group.setAttribute('role', 'group')
  group.setAttribute('aria-label', '对话语言')
  group.append(label)
  const refresh = () => {
    for (const button of group.querySelectorAll('button')) {
      button.setAttribute('aria-pressed', String(host.chat.dialogueLanguage === button.value))
    }
  }
  for (const [code, textLabel, voice] of [
    ['zh', '中文', 'Qwen3-TTS · Base'],
    ['ja', '日语', 'GPT-SoVITS · D'],
  ] as const) {
    const button = document.createElement('button')
    button.value = code
    button.setAttribute('aria-label', textLabel)
    button.disabled = code === 'ja' && !host.chat.info.japaneseVoice
    const detail = document.createElement('small')
    detail.textContent = button.disabled
      ? '未就绪'
      : code === 'zh' && host.chat.info.chineseVoice === false
        ? '仅字幕'
        : voice
    button.append(textLabel, detail)
    button.onclick = () => {
      host.chat.setDialogueLanguage(code)
      refresh()
    }
    group.append(button)
  }
  refresh()
  host.panel.append(group)
}

function renderSettingsHelp(host: SheetHost) {
  const { info, mateName } = host.chat
  const more = (title: string, summary: string, lines: string[]) => {
    const block = document.createElement('details')
    block.className = 'settings-info'
    const heading = document.createElement('summary')
    const status = document.createElement('small')
    status.textContent = summary
    heading.append(title, status, icon(icons.ChevronDown))
    block.append(heading)
    for (const line of lines) {
      const p = document.createElement('p')
      p.textContent = line
      block.append(p)
    }
    host.panel.append(block)
    return block
  }
  const mic =
    window.isSecureContext &&
    typeof navigator.mediaDevices?.getUserMedia === 'function' &&
    'AudioWorkletNode' in window
  const guide = host.player.phone
    ? '点麦克风连续对话，点气泡打字，点红色电话结束通话。'
    : host.player.touch
      ? '按住左下角拖动走路，在右边拖动转身。点头发、手或茶杯互动。'
      : `拖动环顾，滚轮调视角，W A S D 移动。F 看向${mateName}，C 叫她过来。空格开关麦克风，Esc 打断。`
  more('操作指南', info.paired ? (mic ? '可申请麦克风权限' : '无法申请麦克风权限') : '游戏与 Quest', [
    guide,
    '按住发夹、鲸鱼包、杯子或风铃半秒再松开，开麦问「这个是什么？」',
    info.japaneseVoice
      ? '语言从下轮自由对话起生效，本设备会记住选择。麦克风识别普通话，固定剧情用中文。'
      : '在 Mac 上运行 npm run models:ja，按说明放好日语参考声后重启游戏。',
    '开启语音打断后，伴侣说话时也会听你讲话。外放可能有回声，打开菜单会暂停聆听。',
    '轻量画面会简化模型和描边，关闭人物投影，并限制平面画面的分辨率。Quest 默认开启。',
    'VR 默认用头显推荐的分辨率。画面卡顿时可以关闭「VR 全分辨率」，下次进入 VR 生效。',
    '自选 VRM 只在当前页面使用，文件不会上传。刷新后恢复原有外观。',
    el('vr').hidden ? '当前浏览器未报告沉浸模式。' : '沉浸模式可用。',
    `Quest · A 开关麦克风，B 打断，X 开关腕表，Y 叫${mateName}过来。扳机点物件，也可以挥手和轻碰掌心。`,
    '翻腕看表，用另一只手点按、捏合或扣扳机选择。B 返回。腕表设置可调整移动方式、昼夜、字幕、佩戴手和固定投影。',
    '左摇杆行走，右摇杆转身。右摇杆前推后松开可移到绿色圆环处，橙色表示无法到达。保持前推并拨向一侧可取消。',
  ])
  const external = info.externalProvider
  more('对话与隐私', info.model || (info.graphicsOnly ? '画面测试' : '未接入模型'), [
    external
      ? '对话、人设、名字、场景、选中的记忆和工具结果会发送至所选模型接口，可能产生费用。'
      : info.model
        ? '对话在 Mac 上处理。'
        : info.graphicsOnly ? '画面测试只提供场景问答。请从「启动潮间」进入游戏或连接 Quest。' : '未连接对话模型。',
    (info.speech ? '录音片段交给 Mac 识别，不保存录音。' : '语音识别未安装。') +
      '麦克风默认关闭，配对设备共享会话。',
    '最近 12 轮只留在内存。名字、收藏和海玻璃进度保存在 Mac。清空对话与收藏会移除表情草稿，保留名字及控制台里的常驻记忆。',
    `${mateName} 是 AI，可能记错或误解你的话。`,
  ])
  const stats = host.controls.screen.report()
  if (stats) {
    const metrics = more('画面表现', stats.split(' · ')[0].replace(/^屏幕 /, ''), [
      stats,
      '仅在本页统计最近 240 帧，退出 VR 后可查看头显表现。',
    ])
    metrics.open = stats.includes('上次 VR ')
  }
}

export function renderSettingsSheet(host: SheetHost): SettingsRefs {
  const c = host.controls
  const { info, mateName } = host.chat
  const isLocalHost =
    !info.paired &&
    ['127.0.0.1', 'localhost'].includes(location.hostname) &&
    location.protocol === 'http:'
  host.openTitle('控制与设置')
  host.sheet.scrollTop = 0
  renderNameEditor(host)
  renderDialogueLanguage(host)
  if (isLocalHost && info.consolePath) {
    const link = document.createElement('a')
    link.className = 'mate-console'
    link.href = info.consolePath
    link.target = '_blank'
    link.rel = 'noopener noreferrer'
    link.setAttribute('aria-label', 'Mate 控制台')
    const hint = document.createElement('small')
    hint.textContent = '人设 · 记忆 · 技能 · 欲望 · VR 界面'
    link.append(icon(icons.SlidersHorizontal), 'Mate 控制台', hint, icon(icons.ArrowUpRight))
    host.panel.append(link)
  }

  const switches = document.createElement('div')
  switches.className = 'settings-switches'
  const toggle = (symbol: IconNode, label: string, get: () => boolean, set: () => void) => {
    const button = host.option(symbol, label, () => {
      set()
      button.setAttribute('aria-pressed', String(get()))
    })
    button.setAttribute('aria-pressed', String(get()))
    button.append(document.createElement('span'))
    switches.append(button)
    return button
  }
  toggle(
    icons.Mic,
    '戴耳机时允许语音打断',
    () => host.chat.interruptible,
    () => {
      host.chat.interruptible = !host.chat.interruptible
    },
  )
  toggle(
    icons.Monitor,
    '轻量画面',
    () => c.screen.light,
    () => c.screen.toggle(),
  )
  if (!el('vr').hidden && !c.screen.resolution.fixed) {
    toggle(
      icons.Monitor,
      'VR 全分辨率',
      () => c.screen.resolution.scale === 1,
      () => c.screen.resolution.toggle(),
    )
  }
  toggle(
    icons.Wind,
    '减少动态效果',
    () => c.quiet(),
    () => c.toggleQuiet(),
  )

  const refs: SettingsRefs = {}
  const state = snapshotMenuState(host.player, host.chat, c.night())
  const shared = sharedInteractionToggles(state, {
    toggleAdult: () => {
      host.chat.setAdult(!host.chat.adult)
      if (refs.shareToggle) {
        refs.shareToggle.hidden = !host.chat.adult
        refs.shareToggle.setAttribute('aria-pressed', 'false')
      }
    },
    toggleShareLines: () => host.chat.setShareLines(!host.chat.shareLines),
    toggleTouch: () => host.player.body.setTouchEnabled(!host.player.body.senses.enabled),
    toggleContactDebug: () => {
      host.player.body.senses.debug = !host.player.body.senses.debug
    },
  })
  const readShared = (id: (typeof shared)[number]['id']) => {
    if (id === 'adult') return host.chat.adult
    if (id === 'shareLines') return host.chat.shareLines
    if (id === 'touch') return host.player.body.senses.enabled
    return host.player.body.senses.debug
  }
  for (const item of shared) {
    const button = toggle(icons[item.icon], item.hudLabel, () => readShared(item.id), item.toggle)
    if (item.hidden) button.hidden = true
    if (item.id === 'adult') refs.adultToggle = button
    if (item.id === 'shareLines') refs.shareToggle = button
  }
  host.panel.append(switches)

  const shortcuts = document.createElement('div')
  shortcuts.className = 'settings-shortcuts'
  shortcuts.append(
    host.option(
      host.player.phone ? icons.Footprints : icons.Video,
      host.player.phone ? '切换到自由行走' : '切换到视频通话',
      () => {
        host.close()
        c.mode()
      },
    ),
    host.option(icons.RotateCcw, `回到${mateName}身边`, () => {
      host.close()
      c.go(host.player.anchor)
    }),
  )
  host.panel.append(shortcuts)

  const action = (symbol: IconNode, label: string, run: () => void) => {
    const button = host.option(symbol, label, run)
    button.className = 'settings-action'
    button.append(icon(icons.ChevronRight))
  }
  if (isLocalHost) action(icons.Smartphone, '连接手机或 Quest', () => void host.openDevices())
  action(icons.Shirt, '试用自己的 VRM 1.0 模型', () => {
    const pick = document.createElement('input')
    pick.type = 'file'
    pick.accept = '.vrm'
    pick.onchange = () => {
      const file = pick.files?.[0]
      if (file) {
        host.close()
        void c.wear(file)
      }
    }
    pick.click()
  })
  if (host.player.body.costume) {
    action(icons.RotateCcw, `恢复${mateName}的形象`, () => {
      host.close()
      void c.wear()
    })
  }
  renderSettingsHelp(host)
  return refs
}
