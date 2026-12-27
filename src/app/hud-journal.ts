import { locations } from '../game/home'
import type { Turn } from './conversation'
import { icon, icons, type SheetHost } from './hud-dom'

export function renderConfirmEraseSheet(host: SheetHost, target: Turn | 'all') {
  const all = target === 'all'
  host.openTitle(all ? '清空对话与收藏？' : '删除这一轮？')
  if (all) host.note('将从这台 Mac 移除最近对话、收藏、表情草稿和海玻璃进度。')
  else {
    host.removing = target.id
    host.note('「' + target.user + '」')
    host.note('从最近对话和收藏中删除这轮问答。其他轮次里的内容和海玻璃进度会保留。')
  }
  host.note('所有连接的设备都会关麦、丢弃未提交的语音草稿。删除后无法撤销。')
  host.option(icons.X, '保留', () => host.openJournal())
  const confirm = host.option(icons.Trash2, all ? '确认清空' : '确认删除', async () => {
    confirm.disabled = true
    try {
      await host.chat.erase(all ? 'all' : target)
      if (confirm.isConnected) host.openJournal()
    } catch {
      confirm.disabled = false
      if (confirm.isConnected)
        host.note(`未能删除。请确认已连接，等${host.chat.mateName}说完后再试。`)
    }
  })
  confirm.classList.add('danger')
}

export function renderJournalSheet(host: SheetHost) {
  host.openTitle('聊天与收藏')
  const { saved, recent } = host.chat.info
  if (host.chat.info.story !== 'beach') {
    host.note('那颗蓝色的海玻璃', 'h3')
    host.note(
      host.chat.info.story === 'bag'
        ? '一起在海边捡到的玻璃暂时系在鲸鱼包上。回到客厅，可以把它挂到风铃上。'
        : '在沙滩上捡到的玻璃，现在挂在二楼的风铃上，碰一下听听看。',
    )
  }
  host.note(
    '点星星，把这轮对话留在 Mac 上。最近 12 轮随服务关闭而清空。取消星标后，该轮仍可能留在最近对话。',
  )
  const ids = new Set(saved.map((t) => t.id))
  if (!saved.length && !recent.length)
    host.note('还没有对话。等聊过几句，就可以把想记住的片段留在这里。')
  for (const turn of [...saved, ...recent.filter((t) => !ids.has(t.id))].sort((a, b) => b.at - a.at)) {
    const row = document.createElement('article'),
      text = document.createElement('div'),
      star = document.createElement('button')
    row.className = 'entry' + (ids.has(turn.id) ? ' saved' : '')
    const when = document.createElement('small')
    when.textContent =
      (turn.place === 'kazemachi' ? turn.location || '風待町' : locations[turn.place].label) +
      ' · ' +
      new Date(turn.at).toLocaleString('zh-CN', {
        hour: '2-digit',
        minute: '2-digit',
        month: 'numeric',
        day: 'numeric',
      })
    text.append(when, `\n你　${turn.user}\n${host.chat.mateName}　${turn.text}`)
    star.append(icon(icons.Star))
    star.setAttribute('aria-label', ids.has(turn.id) ? '取消收藏' : '收藏本轮')
    star.onclick = () =>
      void host.chat.memory(turn.id).catch(() => host.note('保存失败，请稍后重试。'))
    const remove = document.createElement('button')
    remove.append(icon(icons.Trash2))
    remove.setAttribute('aria-label', '删除这一轮')
    remove.onclick = () => renderConfirmEraseSheet(host, turn)
    const actions = document.createElement('aside')
    actions.append(star, remove)
    row.append(text, actions)
    if (ids.has(turn.id)) {
      const resume = document.createElement('button')
      resume.textContent = '接着聊'
      resume.className = 'resume'
      resume.onclick = () => {
        host.close()
        host.controls.resume(turn.id)
      }
      row.append(resume)
    }
    host.panel.append(row)
  }
  if (saved.length || recent.length || host.chat.info.story !== 'beach' || host.chat.info.hasDrafts)
    host.option(icons.Trash2, '清空对话与收藏', () => renderConfirmEraseSheet(host, 'all'))
}
