const $ = (selector) => document.querySelector(selector)
const el = (tag, text, className) => {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (text !== undefined) node.textContent = text
  return node
}
let snapshot,
  draft,
  saving = false,
  dirty = false
let byokState,
  byokDraft,
  byokSaving = false,
  byokDirty = false
let vrPreview,
  vrLoading,
  vrDirty = false,
  vrInitialQuery = ''
let motionWorkbench,
  motionDirty = false
let timer,
  toastTimer,
  sequence = 0

async function api(path, method = 'GET', data) {
  const response = await fetch('/api/' + path, {
    method,
    headers: { 'X-Mate-Console': '1', 'Content-Type': 'application/json' },
    body: data ? JSON.stringify(data) : undefined,
  }).catch(() => {
    throw new Error('无法连接控制台，请在本机运行 npm run console。')
  })
  const result = await response.json()
  if (!response.ok) throw new Error(result.error || '操作失败，请检查本机服务。')
  return result
}

let checkingGame = false
async function updateGameConnection() {
  if (document.hidden || checkingGame) return
  checkingGame = true
  const label = $('#gameConnection')
  try {
    const { connected } = await api('game')
    if (label.dataset.connected === String(connected)) return
    label.dataset.connected = String(connected)
    label.textContent = connected
      ? '游戏已连接'
      : '仅编辑配置 · 未连接游戏。头显对话请从「启动潮间」连接 Quest。'
  } catch {
    if (label.dataset.connected === 'unknown') return
    label.dataset.connected = 'unknown'
    label.textContent = '暂时无法确认游戏连接'
  } finally {
    checkingGame = false
  }
}
window.addEventListener('focus', updateGameConnection)
document.addEventListener('visibilitychange', updateGameConnection)
setInterval(updateGameConnection, 8000)

function notice(text) {
  clearTimeout(toastTimer)
  $('#toast').textContent = text
  $('#toast').hidden = false
  toastTimer = setTimeout(() => {
    $('#toast').hidden = true
  }, 2800)
}

function error(message) {
  $('#error').hidden = !message
  $('#error span').textContent = message || ''
  if (message) $('#error').scrollIntoView({ block: 'center' })
}

function group(attr) {
  const buttons = [...document.querySelectorAll('[data-' + attr + ']')]
  for (const button of buttons) {
    button.addEventListener('click', () => {
      for (const item of buttons) {
        item.setAttribute('aria-pressed', String(button === item))
        $('#' + item.dataset[attr]).hidden = item !== button
      }
    })
  }
}
group('tab')
group('view')
const intro = $('.profile p').textContent
let live
function loadVrScript() {
  if (window.ShionamiVrPreview) return Promise.resolve(window.ShionamiVrPreview)
  vrLoading ??= new Promise((resolve, reject) => {
    const script = document.createElement('script')
    script.src = '/vr-ui/preview.js'
    script.onload = () =>
      window.ShionamiVrPreview ? resolve(window.ShionamiVrPreview) : reject(new Error('预览脚本无效'))
    script.onerror = () => {
      vrLoading = undefined
      reject(new Error('无法载入 VR 预览资源，请检查控制台日志后重试。'))
    }
    document.head.append(script)
  })
  return vrLoading
}
async function openVrTab() {
  if (vrPreview) {
    vrPreview.syncMateLabel()
    vrPreview.resume()
    return
  }
  const noticeEl = $('#vr-ui [data-vr="notice"]')
  if (noticeEl) noticeEl.textContent = '正在准备 VR 预览资源…'
  try {
    const mod = await loadVrScript()
    if (!vrPreview) {
      vrPreview = mod.mountVrPreview({
        canvas: $('#vrCanvas'),
        form: $('#vrForm'),
        headers: { 'X-Mate-Console': '1' },
        getMateName: () => snapshot?.mateName || 'mate',
        initialQuery: vrInitialQuery,
        onDirty: (dirtyState) => {
          vrDirty = dirtyState
        },
      })
      vrInitialQuery = ''
    } else if (!$('#vr-ui').hidden) {
      vrPreview.resume()
    }
  } catch (err) {
    if (noticeEl) {
      noticeEl.textContent = err.message || '无法载入 VR 预览。'
      noticeEl.dataset.state = 'error'
    }
  }
}
const ASSET_TABS = new Set(['motions', 'expressions', 'surfaces'])
async function openMotionWorkbench(tab) {
  if (!motionWorkbench) {
    const mod = await import('./motion.mjs')
    if ($('#' + tab).hidden) return
    motionWorkbench ??= mod.createMotionWorkbench({
      api,
      notice,
      onDirty: (state) => {
        motionDirty = state
      },
      onSwitchTab: (target) => {
        const btn = document.querySelector('[data-tab="' + target + '"]')
        btn?.click()
      },
    })
  }
  await motionWorkbench.activate(tab)
}
const DOMAIN_EYEBROWS = {
  persona: 'AGENT 侧 · 心智与人设',
  memory: 'AGENT 侧 · 记忆策略',
  skills: 'AGENT 侧 · 技能与工具',
  desire: 'AGENT 侧 · 欲望与情绪策略',
  byok: 'AGENT 侧 · 模型路由',
  motions: '资产侧 · 共享动作库',
  expressions: '资产侧 · 表情与微表演',
  'vr-ui': '体验端 · VR 空间界面',
  surfaces: '体验端 · VR & Mobile 适配',
}
for (const button of document.querySelectorAll('[data-tab]')) {
  button.addEventListener('click', async () => {
    const tab = button.dataset.tab
    const isDesire = tab === 'desire'
    const isVr = tab === 'vr-ui'
    const isAssetStage = ASSET_TABS.has(tab)
    const standalone = isDesire || isVr || isAssetStage
    const hash = isDesire || isVr || isAssetStage ? '#' + tab : location.pathname
    history.replaceState(null, '', hash)
    $('#configPreview').hidden = $('.bottom').hidden = standalone
    $('#effects').hidden = !isDesire
    $('#vrStage').hidden = !isVr
    $('#motionStage').hidden = !isAssetStage
    $('.eyebrow').textContent = DOMAIN_EYEBROWS[tab] || 'PI AGENT · 本机配置'
    $('.profile p').textContent = isDesire
      ? '调整 Agent 侧欲望策略，观察她何时想靠近以及如何表达。'
      : isVr
        ? '在模拟房间里微调液态玻璃参数，应用后 VR 腕表与字幕自动同步。'
        : tab === 'motions'
          ? '在工作台试演动作并保存到文件。游戏、手机原型与桌宠尚未读取这套动作库。'
          : tab === 'expressions'
            ? '浏览并试演 9 项基础表情预设与微表演词条，对齐脸部与呆毛/耳鳍反馈。'
            : tab === 'surfaces'
              ? '按 VR 空间与移动端竖屏视角检查热区映射、交互边界与发布状态。'
              : intro
    if (!isDesire) live?.stop()
    if (!isVr) vrPreview?.pause()
    if (!isAssetStage) motionWorkbench?.pause()
    if (isDesire) {
      try {
        const module = await import('./live.mjs')
        live ??= module.liveEditor(api, notice)
        if (!$('#desire').hidden) live.start()
      } catch {
        $('#liveStatus').textContent = '需要新版控制台'
        $('#liveHelp').textContent = '请从新版游戏的设置中打开 Mate 控制台。'
      }
    }
    if (isVr) void openVrTab()
    if (isAssetStage) {
      try {
        await openMotionWorkbench(tab)
      } catch (err) {
        notice(err?.message || '无法载入动作工作台。')
      }
    }
  })
}

function updateStatus() {
  dirty = JSON.stringify(draft) !== JSON.stringify(snapshot.config)
  const initial = snapshot.revision === 'default'
  $('#save').disabled = saving || (!dirty && !initial)
  $('#undo').disabled = saving || !dirty
  $('#reset').disabled = saving
  $('#status').textContent = saving ? '保存中…' : dirty ? '未保存' : initial ? '内置默认' : '已保存'
  $('#status').classList.toggle('dirty', dirty)
}

function renderSpPresets() {
  const box = $('#spPresets')
  if (!box || !snapshot?.presets) return
  box.replaceChildren()
  for (const preset of snapshot.presets) {
    const btn = el('button', preset.name)
    btn.title = preset.description || ''
    btn.setAttribute('aria-pressed', String(draft?.profile ? draft.profile === preset.id : draft?.systemPrompt === preset.systemPrompt))
    btn.onclick = () => {
      if ('profile' in draft) draft.profile = preset.id
      draft.systemPrompt = preset.systemPrompt
      $('#sp').value = preset.systemPrompt
      change()
    }
    box.append(btn)
  }
}

function change() {
  updateStatus()
  renderSpPresets()
  $('#raw').textContent = JSON.stringify(draft, null, 2)
  $('#length').textContent = draft.systemPrompt.length + ' / 1200'
  $('#recentCount').textContent = draft.memory.recentTurns + ' 轮'
  $('#savedCount').textContent = draft.memory.savedLimit + ' 条'
  queuePreview()
}

function renderPreview(result) {
  if (snapshot.mateName !== result.mateName) {
    snapshot.mateName = result.mateName
    $('#mate').textContent = result.mateName
    $('#name').placeholder = result.mateName
    vrPreview?.syncMateLabel()
    conditionsLabel()
  }
  const root = $('#result')
  const packet = el('div', undefined, 'packet')
  packet.tabIndex = 0
  const block = (title, text) => packet.append(el('h3', title), document.createTextNode(text))
  const summary = (text) => root.append(el('p', text, 'summary'))
  const scroll = $('.packet')?.scrollTop || 0
  root.replaceChildren()
  if (result.source !== 'model') {
    root.append(el('div', result.source === 'scene' ? '游戏场景规则' : '游戏回忆规则', 'route'))
    summary('游戏直接回应。这一轮不会把人设或技能发送给模型。')
    block('游戏回复', result.reply)
  } else {
    if (draft.profile === 'adult-romance')
      summary('这里预览未开启成人互动时的日常对话。开启后的状态请到「欲望」查看。')
    const { prompt, tools, disabled, custom, selection, memory } = result
    root.append(el('div', selection ? 'Pi · 先调用工具' : 'Pi · 自由对话', 'route'))
    const list = [
      '最近 ' + memory.recentTurns + ' 轮',
      '收藏 ' + memory.saved + ' 条',
      '常驻 ' + memory.notes + ' 条',
      '工具 ' + tools.length + ' 项',
    ]
    summary(list.join('　'))
    if (disabled.length)
      summary('已停用　' + disabled.map((id) => snapshot.catalog[id].title).join('、'))
    if (custom.length) summary('匹配技能　' + custom.join('、'))
    for (const tool of tools)
      summary((tool.required ? '必须调用　' : '可用工具　') + tool.label + ' · ' + tool.name)
    if (selection) block('SYSTEM · 选择工具', selection)
    for (const { role, content } of prompt) {
      const labels = { system: 'SYSTEM · 回复指令', user: 'USER · 玩家', assistant: 'ASSISTANT · 伴侣' }
      block(labels[role], content)
    }
  }
  root.append(packet)
  packet.scrollTop = scroll
}

function conditionsLabel() {
  const labels = [
    $('#name').value || snapshot.mateName,
    $('#place').selectedOptions[0].text,
    $('#language').selectedOptions[0].text,
  ]
  if ($('#history').checked) labels.push('示例')
  if ($('#useSaved').checked) labels.push('本机收藏')
  $('#conditionsLabel').textContent = labels.join(' · ')
}

function queuePreview() {
  const id = ++sequence
  clearTimeout(timer)
  conditionsLabel()
  $('#result').setAttribute('aria-busy', 'true')
  timer = setTimeout(async () => {
    try {
      const result = await api('preview', 'POST', {
        config: draft,
        name: $('#name').value,
        input: { text: $('#line').value, place: $('#place').value, language: $('#language').value, motion: true },
        example: $('#history').checked,
        useSaved: $('#useSaved').checked,
      })
      if (id === sequence) renderPreview(result)
    } catch (err) {
      if (id === sequence) $('#result').replaceChildren(el('p', err.message, 'problem'))
    } finally {
      if (id === sequence) $('#result').setAttribute('aria-busy', 'false')
    }
  }, 150)
}

function toggle(item, label) {
  const check = el('input', undefined, 'toggle')
  check.type = 'checkbox'
  check.checked = item.enabled
  check.setAttribute('role', 'switch')
  check.setAttribute('aria-label', label)
  check.onchange = () => {
    item.enabled = check.checked
    change()
  }
  return check
}

function field(item, key, limit, placeholder, label, multiline = true) {
  const control = el(multiline ? 'textarea' : 'input')
  if (multiline) control.rows = 2
  control.maxLength = limit
  control.value = item[key]
  control.placeholder = placeholder
  control.setAttribute('aria-label', label)
  control.oninput = () => {
    item[key] = control.value
    change()
  }
  return control
}

function remove(list, index, render) {
  const button = el('button', '移除', 'link')
  button.onclick = () => {
    const [item] = list.splice(index, 1)
    render()
    change()
    if (item.text || item.name || item.instruction) notice('已从草稿移除，尚未写入本机。')
  }
  return button
}

function notes() {
  const list = draft.memory.notes
  $('#notes').replaceChildren()
  $('#addNote').disabled = list.length >= 8
  list.forEach((note, i) => {
    const row = el('div', undefined, 'entry')
    const label = '常驻记忆 ' + (i + 1)
    row.append(
      toggle(note, '启用' + label),
      field(note, 'text', 120, '例如，玩家喜欢在雨天散步。', label),
      remove(list, i, notes),
    )
    $('#notes').append(row)
  })
}

function builtins() {
  $('#builtins').replaceChildren()
  for (const [key, spec] of Object.entries(snapshot.catalog)) {
    const item = draft.skills[key]
    const row = el('div', undefined, 'builtin')
    const top = el('div', undefined, 'entry-top')
    const title = el('h3', spec.title)
    title.append(el('small', spec.scope))
    top.append(title, toggle(item, '启用' + spec.title))
    const details = el('details')
    details.append(
      el('summary', '编辑指引 · ' + key),
      field(item, 'instruction', 160, '可选，说明拿到结果后如何回应。', spec.title + '指引'),
    )
    row.append(top, el('p', spec.trigger), details)
    $('#builtins').append(row)
  }
}

function custom() {
  const list = draft.customSkills
  $('#custom').replaceChildren()
  $('#addSkill').disabled = list.length >= 8
  list.forEach((item, i) => {
    const row = el('div', undefined, 'custom')
    const top = el('div', undefined, 'entry-top')
    const title = '技能 ' + (i + 1)
    top.append(toggle(item, '启用' + title), el('h3', title), remove(list, i, custom))
    const fields = el('div', undefined, 'fields')
    const name = el('label', '名称')
    const keywords = el('label', '触发词，用逗号分隔')
    const instruction = el('label', '技能指引')
    name.append(field(item, 'name', 24, '睡前故事', '技能名称', false))
    keywords.append(field(item, 'keywords', 80, '晚安，讲故事', '触发词', false))
    instruction.append(field(item, 'instruction', 160, '用一两句话讲一个海边小故事。', '技能指引'))
    fields.append(name, keywords)
    row.append(top, fields, instruction)
    $('#custom').append(row)
  })
}

function edit(config) {
  draft = structuredClone(config)
  $('#sp').value = draft.systemPrompt
  $('#recent').value = draft.memory.recentTurns
  $('#savedLimit').value = draft.memory.savedLimit
  notes()
  builtins()
  custom()
  change()
}

function updateByokStatus() {
  if (!byokDraft) return
  byokDirty =
    JSON.stringify(byokDraft) !== JSON.stringify(byokState) ||
    byokDraft.profiles.some((p) => Boolean(p.apiKey))
  $('#saveByok').disabled = byokSaving || !byokDirty
  $('#byokStatus').textContent = byokSaving ? '保存中…' : byokDirty ? '未保存' : '已生效'
}

function renderByokActive() {
  const select = $('#byokActive')
  select.replaceChildren()
  const def = el('option', '内置默认（本机模型 / 环境变量）')
  def.value = 'default'
  select.append(def)
  for (const p of byokDraft.profiles) {
    if (!p.enabled) continue
    const opt = el('option', `${p.name || p.id} · ${p.model || '未填模型'}`)
    opt.value = p.id
    select.append(opt)
  }
  if (byokDraft.activeId !== 'default' && !byokDraft.profiles.some((p) => p.id === byokDraft.activeId && p.enabled)) {
    byokDraft.activeId = 'default'
  }
  select.value = byokDraft.activeId
}

function renderByokList() {
  renderByokActive()
  const list = $('#byokList')
  list.replaceChildren()
  if (!byokDraft.profiles.length) {
    list.append(el('p', '还没有自定义路由，可以点击上方预设快速添加。'))
  }
  byokDraft.profiles.forEach((profile, index) => {
    const card = el('div', undefined, 'byok-card')
    const top = el('div', undefined, 'entry-top')
    const sw = toggle(profile, '启用此路由')
    sw.onchange = () => {
      profile.enabled = sw.checked
      renderByokActive()
      updateByokStatus()
    }
    const title = el('h3', profile.name || profile.id)
    const del = el('button', '删除', 'link')
    del.onclick = () => {
      byokDraft.profiles.splice(index, 1)
      renderByokList()
      updateByokStatus()
    }
    top.append(sw, title, del)

    const grid = el('div', undefined, 'byok-grid')
    const makeInput = (labelText, key, type = 'text', placeholder = '', span2 = false) => {
      const wrap = el('label', labelText, span2 ? 'span2' : '')
      const input = el('input')
      input.type = type
      input.placeholder = placeholder
      input.value = profile[key] ?? ''
      input.oninput = () => {
        if (type === 'number') {
          profile[key] = input.value === '' ? undefined : Number(input.value)
        } else {
          profile[key] = input.value
        }
        if (key === 'name') title.textContent = input.value || profile.id
        if (key === 'name' || key === 'model') renderByokActive()
        updateByokStatus()
      }
      wrap.append(input)
      return wrap
    }

    const nameField = makeInput('显示名称', 'name', 'text', 'DeepSeek V4.1 Flash')
    const modelField = makeInput('模型 ID', 'model', 'text', 'deepseek-flash')
    const urlField = makeInput('接口地址 (Base URL)', 'baseUrl', 'url', 'https://api.deepseek.com', true)
    const keyHint = profile.hasKey ? `已保存 (${profile.apiKeyPreview})，留空保持不变` : '输入 sk-...（本机服务可留空）'
    const keyField = makeInput('API Key', 'apiKey', 'password', keyHint, true)
    const tempField = makeInput('Temperature (0–2)', 'temperature', 'number', '0.78')
    tempField.querySelector('input').step = '0.05'
    tempField.querySelector('input').min = '0'
    tempField.querySelector('input').max = '2'
    const tokField = makeInput('Max Tokens', 'maxTokens', 'number', '160')
    tokField.querySelector('input').step = '16'
    tokField.querySelector('input').min = '32'
    tokField.querySelector('input').max = '2048'

    const thinkWrap = el('label', '思考模式 (Thinking)')
    const thinkSel = el('select')
    for (const [val, text] of [
      ['disabled', '关闭（低延迟直出）'],
      ['auto', '模型默认'],
    ]) {
      const o = el('option', text)
      o.value = val
      thinkSel.append(o)
    }
    thinkSel.value = profile.thinking || 'disabled'
    thinkSel.onchange = () => {
      profile.thinking = thinkSel.value
      updateByokStatus()
    }
    thinkWrap.append(thinkSel)

    grid.append(nameField, modelField, urlField, keyField, tempField, tokField, thinkWrap)

    const foot = el('div', undefined, 'byok-foot')
    const msg = el('span', '', 'byok-test-msg')
    const testBtn = el('button', '测试连通性', 'small')
    testBtn.onclick = async () => {
      testBtn.disabled = true
      msg.className = 'byok-test-msg'
      msg.textContent = '正在测试…'
      try {
        const res = await api('byok/test', 'POST', {
          id: profile.id,
          baseUrl: profile.baseUrl,
          model: profile.model,
          apiKey: profile.apiKey,
          thinking: profile.thinking,
        })
        if (res.ok) {
          msg.className = 'byok-test-msg ok'
          msg.textContent = `连通成功 (${res.latencyMs} ms)`
        } else {
          msg.className = 'byok-test-msg err'
          msg.textContent = res.error || '连接失败'
        }
      } catch (err) {
        msg.className = 'byok-test-msg err'
        msg.textContent = err.message
      } finally {
        testBtn.disabled = false
      }
    }
    foot.append(testBtn, msg)
    card.append(top, grid, foot)
    list.append(card)
  })
}

function addByokProfile(preset) {
  let id = preset?.id || 'custom'
  let n = 2
  while (byokDraft.profiles.some((p) => p.id === id)) id = (preset?.id || 'custom') + '-' + n++
  byokDraft.profiles.push({
    id,
    name: preset?.name || '自定义模型',
    enabled: true,
    baseUrl: preset?.baseUrl || 'https://api.openai.com/v1',
    model: preset?.model || '',
    apiKey: '',
    hasKey: false,
    apiKeyPreview: '',
    temperature: preset?.temperature ?? 0.78,
    maxTokens: preset?.maxTokens ?? 160,
    thinking: preset?.thinking ?? 'disabled',
  })
  byokDraft.activeId = id
  renderByokList()
  updateByokStatus()
}

function loadByok(data) {
  const presetsBox = $('#byokPresets')
  presetsBox.replaceChildren()
  for (const preset of data.presets || []) {
    const btn = el('button', '＋ ' + preset.name, 'small')
    btn.onclick = () => addByokProfile(preset)
    presetsBox.append(btn)
  }
  const customBtn = el('button', '＋ 自定义', 'small')
  customBtn.onclick = () => addByokProfile()
  presetsBox.append(customBtn)
  byokState = { version: data.version, activeId: data.activeId, profiles: data.profiles }
  byokDraft = structuredClone(byokState)
  renderByokList()
  updateByokStatus()
}

async function saveByok() {
  if ($('#saveByok').disabled) return
  byokSaving = true
  $('#byok').inert = true
  updateByokStatus()
  try {
    const payload = {
      version: 1,
      activeId: byokDraft.activeId,
      profiles: byokDraft.profiles.map((p) => ({
        id: p.id,
        name: p.name,
        enabled: p.enabled,
        baseUrl: p.baseUrl,
        model: p.model,
        apiKey: p.apiKey || '',
        keepKey: p.hasKey && !p.apiKey,
        temperature: p.temperature,
        maxTokens: p.maxTokens,
        thinking: p.thinking,
      })),
    }
    const saved = await api('byok', 'PUT', payload)
    byokState = saved
    byokDraft = structuredClone(saved)
    renderByokList()
    error()
    notice('BYOK 路由已保存，下轮对话立即生效。')
  } catch (err) {
    error(err.message)
  } finally {
    $('#byok').inert = false
    byokSaving = false
    updateByokStatus()
  }
}

async function load() {
  void updateGameConnection()
  try {
    const [data, byok] = await Promise.all([api('config'), api('byok')])
    snapshot = data
    $('#mate').textContent = data.mateName
    $('#name').placeholder = data.mateName
    $('.workspace').hidden = false
    edit(data.config)
    loadByok(byok)
    if (location.hash === '#desire' && $('#desire').hidden) $('[data-tab="desire"]').click()
    else if (location.hash === '#motions' && $('#motions').hidden) $('[data-tab="motions"]').click()
    else if (location.hash === '#expressions' && $('#expressions').hidden) $('[data-tab="expressions"]').click()
    else if (location.hash === '#surfaces' && $('#surfaces').hidden) $('[data-tab="surfaces"]').click()
    else if (location.hash.startsWith('#vr-ui')) {
      const qIndex = location.hash.indexOf('?')
      vrInitialQuery = qIndex >= 0 ? location.hash.slice(qIndex + 1) : ''
      if ($('#vr-ui').hidden) $('[data-tab="vr-ui"]').click()
    }
    error()
  } catch (err) {
    if (!snapshot) $('#status').textContent = '载入失败'
    error(err.message)
  }
}

async function save() {
  if ($('#save').disabled) return
  saving = true
  updateStatus()
  try {
    const result = await api('config', 'PUT', { config: draft, revision: snapshot.revision })
    Object.assign(snapshot, result)
    error()
    notice('已保存到本机。下轮自由对话会读取新配置。')
  } catch (err) {
    error(err.message)
  } finally {
    saving = false
    updateStatus()
  }
}

$('#sp').oninput = () => {
  draft.systemPrompt = $('#sp').value
  change()
}
$('#insert').onclick = () => {
  const sp = $('#sp')
  const key = '{{mate.name}}'
  if (sp.value.length - (sp.selectionEnd - sp.selectionStart) + key.length > sp.maxLength)
    return notice('人设提示词已达到字数上限。')
  sp.setRangeText(key, sp.selectionStart, sp.selectionEnd, 'end')
  sp.focus()
  sp.oninput()
}
$('#recent').oninput = () => {
  draft.memory.recentTurns = $('#recent').valueAsNumber
  change()
}
$('#savedLimit').oninput = () => {
  draft.memory.savedLimit = $('#savedLimit').valueAsNumber
  change()
}
$('#addNote').onclick = () => {
  draft.memory.notes.push({ enabled: true, text: '' })
  notes()
  change()
  $('#notes .entry:last-child textarea').focus()
}
$('#addSkill').onclick = () => {
  draft.customSkills.push({ enabled: true, name: '', keywords: '', instruction: '' })
  custom()
  change()
  $('#custom .custom:last-child input:not([type=checkbox])').focus()
}
$('#scenario').oninput = (event) => {
  if (event.target.id === 'example') {
    if (!event.target.value) return
    $('#line').value = event.target.value
    event.target.value = ''
  }
  queuePreview()
}
$('#copy').onclick = async () => {
  try {
    await navigator.clipboard.writeText($('#raw').textContent)
    notice('已复制当前配置。')
  } catch {
    notice('请在预览区选中配置并手动复制。')
  }
}
$('#reset').onclick = () => {
  if (confirm('将人设、记忆和技能恢复为内置默认值？保存前可撤销。')) edit(snapshot.defaults)
}
$('#undo').onclick = () => {
  if (confirm('放弃本页全部未保存的修改？')) {
    edit(snapshot.config)
    error()
  }
}
$('#reload').onclick = () => {
  if (!saving && !byokSaving && (!(dirty || byokDirty) || confirm('重新载入将丢弃未保存的修改，继续吗？'))) load()
}
$('#save').onclick = save
$('#byokActive').onchange = () => {
  byokDraft.activeId = $('#byokActive').value
  updateByokStatus()
}
$('#saveByok').onclick = saveByok
window.addEventListener('keydown', (event) => {
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
    event.preventDefault()
    if (!$('#vr-ui').hidden) void vrPreview?.save()
    else if (!$('#motions').hidden) void motionWorkbench?.save()
    else if (!$('#byok').hidden) void saveByok()
    else if (['persona', 'memory', 'skills'].some(id => !$('#' + id).hidden)) void save()
  }
})
window.addEventListener('beforeunload', (event) => {
  if (dirty || byokDirty || vrDirty || motionDirty) {
    event.preventDefault()
    event.returnValue = true
  }
})
load()
