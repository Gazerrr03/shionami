// A visit belongs to this browser. Carry the current view home as a small
// printed card. No account, image upload, or change to the town document.
import * as T from 'three'
import { scenePoint } from './city-routes.mjs'

const key = 'kazemachi.stamps.1'
const cinnabar = '#ba4434'
const ink = '#1c4954'
function hanko(ctx, x, y, r, id, found) {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate((id * 11 % 23 - 11) * Math.PI / 180)
  ctx.scale(r / 60, r / 60)
  ctx.fillStyle = ctx.strokeStyle = found ? cinnabar : '#a6b3a9'
  ctx.beginPath()
  ctx.arc(0, 0, 55, 0, Math.PI * 2)
  ctx.lineWidth = found ? 5 : 2
  if (!found) ctx.setLineDash([6, 4])
  ctx.stroke()
  if (found) {
    ctx.lineWidth = 5
    ctx.beginPath()
    ctx.moveTo(-35, -3)
    ctx.lineTo(-30, -35)
    ctx.lineTo(-13, -21)
    ctx.quadraticCurveTo(0, -25, 13, -21)
    ctx.lineTo(30, -35)
    ctx.lineTo(35, -3)
    ctx.bezierCurveTo(41, 32, -41, 32, -35, -3)
    ctx.stroke()
    for (const s of [-1, 1]) {
      ctx.beginPath()
      ctx.arc(14 * s, -3, 4, 0, 2 * Math.PI)
      ctx.fill()
      ctx.fillRect(s * 34 - 9, 4, 18, 3)
    }
    ctx.fillRect(-4, 1, 8, 5)
  }
  ctx.font = 'bold ' + (found ? 19 : 37) + 'px serif'
  ctx.textAlign = 'center'
  ctx.fillText(String(id + 1).padStart(2, '0'), 0, found ? 43 : 13)
  ctx.restore()
}

function postcard(source, places, found) {
  const card = document.createElement('canvas')
  const w = card.width = 2160, h = card.height = 1488
  const ctx = card.getContext('2d')
  ctx.fillStyle = '#fffaf0'
  ctx.fillRect(0, 0, w, h)
  const width = w - 106, height = h - 310
  const scale = Math.max(width / source.width, height / source.height)
  const x = width / scale, y = height / scale
  ctx.drawImage(source, (source.width - x) / 2, (source.height - y) / 2, x, y, 53, 53, width, height)
  ctx.fillStyle = ink
  ctx.font = 'bold 76px "Hiragino Mincho ProN",serif'
  ctx.fillText('風待町', 56, h - 125)
  ctx.font = '34px "Hiragino Mincho ProN",serif'
  ctx.fillText('ねこの散歩道', 315, h - 126)
  ctx.font = '500 28px sans-serif'
  ctx.fillText('K A Z E M A C H I    /    潮 間', 61, h - 61)
  for (const item of places) {
    const x = 798 + item.id * 172
    const seen = found.has(item.id)
    hanko(ctx, x, h - 160, 68, item.id, seen)
    ctx.fillStyle = seen ? cinnabar : ink
    ctx.font = 'bold 26px sans-serif'
    ctx.textAlign = 'center'
    ctx.fillText(seen ? item.name : '・・・', x, h - 54)
  }
  card.toBlob(image => {
    if (!image) return
    const save = document.createElement('a')
    save.href = URL.createObjectURL(image)
    save.download = '風待町・猫の散歩道-' + found.size + '.png'
    save.click()
    setTimeout(() => URL.revokeObjectURL(save.href), 30000)
  }, 'image/png')
}

export function album({ host, tools, canvas, camera, post, places, el, button, close, jump, end, signal }) {
  const book = el(host, 'div', 'townDirectory townAlbum')
  const found = new Set()
  try {
    for (const id of JSON.parse(localStorage.getItem(key) || '[]')) if (places.some(v => v.id === id)) found.add(id)
  } catch { /* Browsers with storage disabled still get a play session. */ }
  book.hidden = true
  const toggle = button(tools, '找猫', 'J　猫的散步手帖', show)
  const top = el(book, 'header')
  const title = el(top, 'b')
  button(top, '×', '收起手帖', close)
  const note = el(book, 'p')
  const cards = el(book, 'section')
  const foot = el(book, 'footer')
  const caption = el(foot, 'small', '', post ? '留一张照片，带到邮局盖风景印。' : '用眼前的风景寄一张明信片给自己。')
  if (post) button(foot, '留影', '记住这一刻的风景，带到邮局写明信片', () => {
    post.keep()
    caption.textContent = '留影已收好。到任一家邮局，在书写台按 I。'
  })
  button(foot, '保存明信片', '把画面和猫印存为本机 PNG', () => postcard(canvas, places, found), 'townGo')
  const strip = el(host, 'div', 'townTrip townHint')
  strip.hidden = true
  const message = el(strip, 'span')
  button(strip, '手帖', '查看小猫线索', show)
  button(strip, '×', '收起', clear)
  let timer, looking = null
  function clear() {
    clearTimeout(timer)
    strip.hidden = true
    looking = null
  }
  function show() {
    const visible = !book.hidden
    close()
    if (visible) return
    end()
    draw()
    book.hidden = false
  }
  function draw() {
    title.textContent = '猫の散歩道　' + found.size + ' / ' + places.length
    note.textContent = found.size === places.length ? '八位街坊都见过了。试着在另一种天色下重访吧。' :
      '选一条线索，走近后把猫放进画面，就能盖章。'
    cards.replaceChildren()
    for (const v of places) {
      const seen = found.has(v.id)
      const item = button(cards, '', '去' + v.place + '附近', () => {
        close()
        end()
        looking = v
        message.textContent = v.place + '　' + (seen ? v.note : v.hint)
        strip.hidden = false
        jump({ position: scenePoint(v.approach), target: scenePoint(v.point) })
      })
      const seal = el(item, 'canvas')
      seal.width = seal.height = 124
      hanko(seal.getContext('2d'), 62, 62, 60, v.id, seen)
      const text = el(item, 'div')
      el(text, 'b', '', v.place + (seen ? '　' + v.name : ''))
      el(text, 'small', '', seen ? v.note : v.hint)
    }
    toggle.title = 'J　猫的散步手帖　' + found.size + ' / ' + places.length
  }
  const target = new T.Vector3()
  function update(game, feet) {
    if (!looking) return
    if (!game) return clear()
    const v = looking
    target.set(...scenePoint(v.point))
    const dist = Math.hypot(feet[0] - target.x, feet[2] - target.z)
    if (dist > 40) return clear()
    if (found.has(v.id) || dist > 2.56 || Math.abs(target.y - feet[1]) > 2.3) return
    target.project(camera)
    if (target.z < -1 || target.z > 1 || Math.abs(target.x) > .83 || Math.abs(target.y) > .84) return
    found.add(v.id)
    try { localStorage.setItem(key, JSON.stringify([...found])) } catch { /* transient */ }
    message.textContent = v.name + '　' + v.note + '　' + found.size + ' / ' + places.length
    toggle.title = 'J　猫的散步手帖　' + found.size + ' / ' + places.length
    timer = setTimeout(clear, 9000)
  }
  signal.addEventListener('abort', clear, { once: true })
  return { show, clear, update, book }
}
