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
        input: { text: $('#line').value, place: $('#place').value, language: $('#language').value },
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

async function load() {
  try {
    const data = await api('config')
    snapshot = data
    $('#mate').textContent = data.mateName
    $('#name').placeholder = data.mateName
    $('.workspace').hidden = false
    edit(data.config)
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
  if (!saving && (!dirty || confirm('重新载入将丢弃未保存的修改，继续吗？'))) load()
}
$('#save').onclick = save
window.addEventListener('keydown', (event) => {
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
    event.preventDefault()
    save()
  }
})
window.addEventListener('beforeunload', (event) => {
  if (dirty) {
    event.preventDefault()
    event.returnValue = true
  }
})
load()
