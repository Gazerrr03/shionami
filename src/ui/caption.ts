import { colors, font, type Ink } from './ink.ts'
import type { LiquidGlass } from './liquidGlass'
import type { Speaker } from '../app/conversation'

const cannotStart = /^[。，、；：！？…—～·」』）〉》】”’.,!?;:)\]]/u
const cannotEnd = /[「『（〈《【“‘(\[]$/u
const stop = /[。，、；：！？…」』,.!?:;]$/u
const alphabet = /[\p{Script=Latin}\d]/u
const graphemes = new Intl.Segmenter('zh', { granularity: 'grapheme' })
const words = new Intl.Segmenter('zh', { granularity: 'word' })

// Fit a complete spoken phrase (up to 45 characters). Only very long player
// transcripts need an ellipsis. Keep punctuation attached and prefer a pause.
export function captionLines(text: string, measure: (s: string) => number, width: number, latest = false) {
  const value = text.trim().replace(/\s+/gu, ' ')
  if (measure(value) <= width) return [value]
  const clusters = Array.from(graphemes.segment(value))
  const chars = clusters.map(s => s.segment)
  const breaks = new Set(Array.from(words.segment(value), s => s.index))
  const lengths = [0]
  for (const ch of chars) lengths.push(lengths.at(-1)! + measure(ch))
  const lines: string[] = []
  let start = 0
  while (start < chars.length) {
    const left = lengths.at(-1)! - lengths[start]
    if (left <= width) {
      lines.push(chars.slice(start).join(''))
      break
    }
    if (!latest && lines.length === 3) {
      let end = start
      const limit = width - measure('…')
      while (end < chars.length && lengths[end + 1] - lengths[start] <= limit) end++
      while (end > start && cannotEnd.test(chars[end - 1])) end--
      lines.push(chars.slice(start, end).join('').trimEnd() + '…')
      break
    }
    const count = Math.min(latest ? 4 : 4 - lines.length, Math.ceil(left / width))
    const target = left / count
    let best = start + 1, cost = Infinity
    for (let i = start + 1; i < chars.length; i++) {
      const used = lengths[i] - lengths[start]
      if (used > width) break
      const a = chars[i - 1], b = chars[i]
      const overflow = Math.max(0, left - used - (count - 1) * width)
      const loss = Math.abs(used - target) + overflow * 3 +
        (cannotEnd.test(a) || cannotStart.test(b) ? width : 0) +
        (breaks.has(clusters[i].index) ? 0 : width * .13) +
        (alphabet.test(a) && alphabet.test(b) ? width / 2 : 0) -
        (stop.test(a) ? width * .18 : 0)
      if (loss <= cost) {
        best = i
        cost = loss
      }
    }
    lines.push(chars.slice(start, best).join('').trim())
    start = best
    if (chars[start] === ' ') start++
  }
  if (lines.length <= 4) return lines
  const recent = lines.slice(-4)
  const first = Array.from(graphemes.segment(recent[0]), s => s.segment)
  while (first.length && (measure('…' + first.join('')) > width || cannotStart.test(first[0]))) first.shift()
  recent[0] = '…' + first.join('')
  return recent
}

const inset = 64, lineHeight = 70

// Reserve a single four-line canvas. Only the glass edge moves with the
// content; all lines keep the same pixel density and right-hand anchor.
function drawCaption(c: Ink, value: string, who: string, accent: string, player: boolean) {
  const { width, height } = c.canvas
  const right = width - inset, limit = width - 2 * inset
  c.clearRect(0, 0, width, height)
  c.save()
  c.textBaseline = 'middle'
  c.textAlign = 'right'
  c.font = font(54)
  const measure = (s: string) => c.measureText(s).width
  const lines = captionLines(value, measure, limit, player)
  const longest = Math.max(...lines.map(measure))
  c.font = font(39)
  const label = who ? Math.min(limit, measure(who) + 88) : 0
  const content = Math.ceil(Math.max(182, longest, label))
  c.shadowColor = '#061022dc'
  c.shadowBlur = 8
  c.shadowOffsetY = 2
  if (who) {
    c.fillStyle = accent
    c.fillText(who, right, 67, label - 88)
    c.lineCap = 'round'
    c.lineWidth = 6
    c.strokeStyle = accent
    c.beginPath()
    const wave = [9, 22, 34, 16, 26, 10]
    wave.forEach((h, i) => {
      const px = right - label + i * 11
      c.moveTo(px, 66 - h / 2)
      c.lineTo(px, 66 + h / 2)
    })
    c.stroke()
    if (content - label > 90) {
      const x = right - content
      const glint = c.createLinearGradient(x, 0, right - label, 0)
      glint.addColorStop(0, accent + '00')
      glint.addColorStop(1, accent + '98')
      c.fillStyle = glint
      c.fillRect(x, 65, content - label - 25, 2.5)
    }
  }
  const first = who ? 131 : 70
  c.fillStyle = colors.caption
  c.font = font(54)
  lines.forEach((text, i) => c.fillText(text, right, first + i * lineHeight, limit))
  c.restore()
  return { width: content + 2 * inset, height: first + (lines.length - 1) * lineHeight + 69 }
}

export function lensCaption(glass: LiquidGlass) {
  const sheet = glass.panel('OptInCaption', 1024, 416, 1.02, 'reading')
  const { mesh } = sheet
  // One head-relative plane for both eyes. After the vignette, before the
  // blink that covers teleportation, regardless of the scene depth.
  mesh.position.set(.54, .54, -1.6)
  mesh.material.depthTest = false
  mesh.renderOrder = 999
  mesh.frustumCulled = false
  let line = '', author = ''
  function draw(value: string, speaker: Speaker, name: string) {
    mesh.visible = !!value
    const next = speaker === 'mate' ? speaker + name : speaker
    if (!value || (line === value && author === next)) return
    line = value
    author = next
    const who = speaker === 'mate' ? name : speaker === 'player' ? '你' : ''
    const size = drawCaption(sheet.c, value, who, speaker ? colors[speaker] : colors.caption, speaker === 'player')
    sheet.extent.set(size.width, size.height)
    sheet.update()
  }
  return { mesh, extent: sheet.extent, draw }
}
