import * as T from 'three'
import { surface } from '../ui/surface'
import { circle, colors, glassButton, text, type Ink, type Rect } from '../ui/ink'
import type { LiquidGlass } from '../ui/liquidGlass'

const icons = {
  地图: 'M-21-14L-7-21L7-14L21-21V14L7 21L-7 14L-21 21ZM-7-21V14M7-14V21',
  同行: 'M-15 -10a8 8 0 1 0 16 0a8 8 0 1 0 -16 0M-21 17q0-13 14-13T7 17Z M9 -17a7 7 0 1 1 0 14 M13 5q9 1 9 12h-8',
  对话: 'M-19 10V-12Q-19-19-11-19H11Q20-19 20-10V7Q20 14 12 14H-6L-19 21ZM-9-6H10M-9 3H4',
  收藏: 'M-15 21V-15Q-15-21-9-21H9Q15-21 15-15V21L0 11Z',
  拍照: 'M-21-12H-10L-6-19H6L10-12H21V16H-21ZM-8 1A8 8 0 1 0 8 1A8 8 0 1 0-8 1Z',
  地点: 'M0 22C-13 6 -16 2 -16 -6A16 16 0 1 1 16 -6C16 2 13 6 0 22Z M-5 -6A5 5 0 1 0 5 -6A5 5 0 1 0 -5 -6Z',
  一起做:
    'M-15 -10a8 8 0 1 0 16 0a8 8 0 1 0 -16 0M-21 17q0-13 14-13T7 17Z M9 -17a7 7 0 1 1 0 14 M13 5q9 1 9 12h-8',
  设置: 'M-21 -12H-10M2 -12H21M-21 0H5M17 0H21M-21 12H-15M-3 12H21 M-10 -12a6 6 0 1 0 12 0a6 6 0 1 0 -12 0M5 0a6 6 0 1 0 12 0a6 6 0 1 0 -12 0M-15 12a6 6 0 1 0 12 0a6 6 0 1 0 -12 0',
  mic: 'M-7 -13A7 7 0 0 1 7 -13V0A7 7 0 0 1 -7 0ZM-13 0A13 13 0 0 0 13 0M0 14V20',
  back: 'M7 -14L-7 0L7 14',
  close: 'M-12 -12L12 12M12 -12L-12 12',
}
function icon(c: Ink, name: keyof typeof icons, x: number, y: number, tint: string, size = 1) {
  c.save()
  c.translate(x, y)
  c.scale(size, size)
  c.lineWidth = 3.8
  c.lineJoin = c.lineCap = 'round'
  c.strokeStyle = tint
  c.stroke(new Path2D(icons[name]))
  c.restore()
}
type Button = Rect & { index: number }
const W = 960,
  glassWidth = 0.374

export function watchFace(glass: LiquidGlass) {
  const projection = glass.panel('WristProjection', W, 328, glassWidth, 'controls')
  const { mesh: panel, c } = projection
  const face = surface('Time', 256, 256, 0.052)
  const dial = new T.Group()
  dial.name = 'TideWatch'
  dial.visible = false
  const casing = new T.Mesh(
    new T.CylinderGeometry(0.0275, 0.028, 0.009, 32),
    new T.MeshBasicMaterial({ color: 0x5c6e7a }),
  )
  casing.rotation.x = Math.PI / 2
  const band = new T.Mesh(
    new T.TorusGeometry(0.032, 0.0045, 6, 28),
    new T.MeshBasicMaterial({ color: 0x344354 }),
  )
  band.rotation.x = Math.PI / 2
  band.scale.set(1.12, 1, 2.3)
  band.position.z = -0.033
  const bezel = new T.Mesh(
    new T.TorusGeometry(0.0264, 0.0018, 6, 36),
    new T.MeshBasicMaterial({ color: 0xbfcace }),
  )
  bezel.position.z = 0.004
  face.mesh.position.z = 0.005
  face.mesh.visible = true
  dial.add(casing, band, bezel, face.mesh)
  let timeKey = '',
    drawKey = '',
    root = true
  let buttons: Button[] = [],
    labels: string[] = []
  let inset: HTMLCanvasElement | undefined
  function layout(home: boolean, items: string[], preview?: HTMLCanvasElement) {
    inset = preview
    const offset = preview?.height ?? 0
    labels = items
    root = home
    drawKey = ''
    const cols = home || items.length > 4 ? 3 : 2,
      rows = Math.ceil(items.length / cols)
    const width = (W - 76) / cols,
      height = home ? 194 : 116
    const h = 132 + height * rows + 28 + offset
    projection.resizeHeight(h)
    buttons = [
      { x: 38, y: 26, w: 120, h: 96, index: -2 },
      { x: W - 158, y: 26, w: 120, h: 96, index: -3 },
    ]
    items.forEach((_, i) => {
      const n = Math.min(cols, items.length - Math.floor(i / cols) * cols)
      buttons.push({
        x: 44 + ((i % cols) + (cols - n) * 0.5) * width,
        y: 128 + offset + Math.floor(i / cols) * height,
        w: width - 12,
        h: height - 12,
        index: i,
      })
    })
  }
  function hit(u: number, v: number) {
    const x = u * W,
      y = (1 - v) * c.canvas.height
    return buttons.find((b) => x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h)?.index ?? -1
  }
  function draw(title: string, hover: number, night: boolean, mic: boolean, offer: boolean) {
    const key = [title, hover, night, mic, offer].join('|')
    if (key === drawKey) return
    drawKey = key
    const h = c.canvas.height
    c.clearRect(0, 0, W, h)
    const ink = night ? colors.night : colors.day
    c.save()
    c.shadowColor = '#11233d96'
    c.shadowOffsetY = 3
    c.shadowBlur = 9
    text(c, title, W / 2, 76, 44, ink, W - 338)
    if (inset) c.drawImage(inset, (W - inset.width) / 2, 126)
    c.restore()
    for (const b of buttons) {
      const x = b.x + b.w * .5,
        y = b.y + b.h * .5,
        i = b.index,
        active = i === hover,
        color = active ? colors.selected : ink
      glassButton(c, b, active, night, i < 0)
      c.save()
      if (!active) {
        c.shadowColor = '#041126a1'
        c.shadowOffsetY = 3
        c.shadowBlur = 7
      }
      if (i === -2) icon(c, root ? 'close' : 'back', x, y, color, 1.07)
      else if (i === -3) {
        icon(c, 'mic', x, y, mic && !active ? '#80ffdb' : color, 1.04)
        if (!mic) {
          c.beginPath()
          c.moveTo(x - 17, y - 18)
          c.lineTo(x + 17, y + 18)
          c.strokeStyle = color
          c.lineWidth = 4
          c.stroke()
        }
      } else {
        if (root) icon(c, labels[i] as keyof typeof icons, x, y - 32,
          active ? color : ['#d2efff', '#9af5e9', '#ffdaac'][i % 3], 1.42)
        text(c, labels[i], x, y + (root ? 41 : 2), root ? 42 : 40, color, b.w - 30)
        if (offer && root && i === 1) circle(c, x + 62, y - 50, 10, active ? '#bd561c' : '#ffda95')
      }
      c.restore()
    }
    projection.update()
  }
  function time(show: boolean, mic: boolean, offer: boolean, night: boolean, location = '') {
    dial.visible = show
    if (!show) return
    const stamp = Math.floor(Date.now() / 60000),
      key = [stamp, mic, offer, night, location].join('|')
    if (timeKey === key) return
    timeKey = key
    const now = new Date(),
      m = now.getMinutes(),
      hour = now.getHours() + m / 60
    const c = face.c
    c.clearRect(0, 0, 256, 256)
    const crystal = c.createRadialGradient(76, 22, 2, 120, 123, 160)
    crystal.addColorStop(0, night ? '#365465' : '#5d8e9e')
    crystal.addColorStop(.58, night ? '#112842' : '#223e55')
    crystal.addColorStop(.84, '#14283f')
    crystal.addColorStop(1, '#6c91a8')
    circle(c, 128, 128, 128, crystal)
    c.strokeStyle = '#d7f4ff80'
    c.lineWidth = 5
    c.stroke()
    c.save()
    c.translate(128, 128)
    c.lineCap = 'round'
    for (let i = 0; i < 12; i++) {
      c.beginPath()
      c.moveTo(0, -112)
      c.lineTo(0, i % 3 ? -105 : -98)
      c.strokeStyle = '#afc8cc'
      c.lineWidth = i % 3 ? 4 : 7
      c.stroke()
      c.rotate(Math.PI / 6)
    }
    c.restore()
    icon(c, 'mic', 128, 182, mic ? '#6dffce' : '#8ba1af', 1.32)
    if (!mic) {
      c.beginPath()
      c.moveTo(107, 160)
      c.lineTo(149, 204)
      c.strokeStyle = '#95aab5'
      c.lineWidth = 5
      c.stroke()
    }
    if (location) text(c, location, 128, 78, 26, '#ceffff', 158)
    if (offer) circle(c, 128, 55, 12, '#ffd794')
    for (const [angle, length, weight] of [
      [(hour * Math.PI) / 6, 50, 11],
      [(m * Math.PI) / 30, 86, 7],
    ]) {
      c.beginPath()
      c.moveTo(128, 128)
      c.lineTo(128 + Math.sin(angle) * length, 128 - Math.cos(angle) * length)
      c.strokeStyle = '#fff8ee'
      c.lineWidth = weight
      c.lineCap = 'round'
      c.stroke()
    }
    circle(c, 128, 128, 10, '#93ddd6')
    face.update()
  }
  return { panel, dial, layout, hit, draw, time }
}
