export type Ink = CanvasRenderingContext2D
export type Rect = { x: number; y: number; w: number; h: number }

export const colors = {
  day: '#ffffff',
  night: '#e6f1ff',
  selected: '#102f43',
  mate: '#94fff0',
  player: '#ffdcac',
  caption: '#f8fcff',
}

export function font(size: number) {
  return '600 ' + size + 'px "PingFang SC","Hiragino Sans","Noto Sans CJK SC",system-ui,sans-serif'
}

export function text(c: Ink, value: string, x: number, y: number, size: number, color: string, max = 900) {
  c.fillStyle = color
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  c.font = font(size)
  c.fillText(value, x, y, max)
}
export function circle(c: Ink, x: number, y: number, r: number, fill: string | CanvasGradient) {
  c.fillStyle = fill
  c.beginPath()
  c.arc(x, y, r, 0, Math.PI * 2)
  c.fill()
}

// Keep the same hit rectangles for rays and fingertips. The control's
// inner reflection is lighter on top, with a fine rim below.
export function glassButton(c: Ink, b: Rect, active: boolean, night: boolean, round = false) {
  const x = round ? b.x + b.w / 2 - 41 : b.x + 3
  const y = round ? b.y + b.h / 2 - 41 : b.y + 2
  const w = round ? 82 : b.w - 6, h = round ? 82 : b.h - 4
  const tint = c.createLinearGradient(x, y, x + w * .16, y + h)
  if (active) {
    tint.addColorStop(0, night ? '#d0fff7e8' : '#f2fffcfa')
    tint.addColorStop(1, night ? '#76d6d8dc' : '#97ebe9ed')
  } else {
    tint.addColorStop(0, '#e1f4ff30')
    tint.addColorStop(.52, '#c3ddff12')
    tint.addColorStop(1, '#a8d9ff1b')
  }
  const edge = c.createLinearGradient(x, y, x + w * .25, y + h)
  edge.addColorStop(0, '#ffffffad')
  edge.addColorStop(.52, '#f2f8ff14')
  edge.addColorStop(1, '#d4faff44')
  c.save()
  c.beginPath()
  c.roundRect(x, y, w, h, Math.min(53, h / 2))
  c.fillStyle = tint
  c.shadowColor = active ? '#80fffba6' : '#000f2b69'
  c.shadowOffsetY = active ? 0 : 6
  c.shadowBlur = active ? 22 : 14
  c.fill()
  c.shadowBlur = c.shadowOffsetY = 0
  c.lineWidth = active ? 3.5 : 2.2
  c.strokeStyle = active ? '#edffffed' : edge
  c.stroke()
  c.restore()
}
