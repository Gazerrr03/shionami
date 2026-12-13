import * as T from 'three'

// One premultiplied layer for each *visible* surface. The glass is a tinted
// transmission approximation, avoiding a framebuffer copy or blur per eye.
function surface(name: string, w: number, h: number, width: number) {
  const map = document.createElement('canvas')
  map.width = w
  map.height = h
  const c = map.getContext('2d')!
  const texture = new T.CanvasTexture(map)
  texture.colorSpace = T.SRGBColorSpace
  texture.anisotropy = 2
  const mesh = new T.Mesh(
    new T.PlaneGeometry(1, 1),
    new T.MeshBasicMaterial({
      transparent: true,
      depthWrite: false,
      toneMapped: false,
      map: texture,
    }),
  )
  mesh.name = name
  mesh.visible = false
  mesh.scale.set(width, (width * h) / w, 1)
  mesh.renderOrder = 91
  return {
    c,
    mesh,
    update() {
      texture.needsUpdate = true
    },
  }
}
const icons = {
  地点: 'M0 22C-13 6 -16 2 -16 -6A16 16 0 1 1 16 -6C16 2 13 6 0 22Z M-5 -6A5 5 0 1 0 5 -6A5 5 0 1 0 -5 -6Z',
  一起做:
    'M-5 17H-14Q-19 17 -19 12C-19 -3 -1 -3 -1 8V17H-5 M-17 -10A7 7 0 1 0 -3 -10A7 7 0 1 0 -17 -10Z M6 -16C17 -22 23 -5 11 -2 M7 4C17 2 22 9 21 16H9',
  设置: 'M-21 -12H-10M2 -12H21M-21 0H5M17 0H21M-21 12H-15M-3 12H21 M-10 -12a6 6 0 1 0 12 0a6 6 0 1 0 -12 0M5 0a6 6 0 1 0 12 0a6 6 0 1 0 -12 0M-15 12a6 6 0 1 0 12 0a6 6 0 1 0 -12 0',
  mic: 'M-7 -13A7 7 0 0 1 7 -13V0A7 7 0 0 1 -7 0ZM-13 0A13 13 0 0 0 13 0M0 14V20',
  back: 'M7 -14L-7 0L7 14',
  close: 'M-12 -12L12 12M12 -12L-12 12',
}
type Ink = CanvasRenderingContext2D
function icon(c: Ink, name: keyof typeof icons, x: number, y: number, tint: string, size = 1) {
  c.save()
  c.translate(x, y)
  c.scale(size, size)
  c.lineWidth = 3.5
  c.lineJoin = c.lineCap = 'round'
  c.strokeStyle = tint
  c.stroke(new Path2D(icons[name]))
  c.restore()
}
function text(c: Ink, value: string, x: number, y: number, size: number, color: string, max = 900) {
  c.fillStyle = color
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  c.font = '500 ' + size + 'px "PingFang SC", system-ui,sans-serif'
  c.fillText(value, x, y, max)
}
function circle(c: Ink, x: number, y: number, r: number, fill: string) {
  c.fillStyle = fill
  c.beginPath()
  c.arc(x, y, r, 0, Math.PI * 2)
  c.fill()
}
type Button = { x: number; y: number; w: number; h: number; index: number }
const W = 960,
  glassWidth = 0.374
function rounded(c: Ink, b: Button, r: number, fill: string | CanvasGradient) {
  c.beginPath()
  c.roundRect(b.x, b.y, b.w, b.h, r)
  c.fillStyle = fill
  c.fill()
}
export function glass() {
  const glass = surface('WristProjection', W, 328, glassWidth)
  const { mesh: panel, c } = glass
  const sub = surface('OptInCaption', 1152, 182, 1.1)
  const caption = sub.mesh
  caption.position.set(0, -0.48, -1.5)
  caption.rotation.x = -0.29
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
    line = '',
    root = true
  let buttons: Button[] = [],
    labels: string[] = []
  function layout(home: boolean, items: string[]) {
    labels = items
    root = home
    drawKey = ''
    const cols = home || items.length > 4 ? 3 : 2,
      rows = Math.ceil(items.length / cols)
    const width = (W - 76) / cols,
      height = home ? 185 : 116
    const h = 132 + height * rows + 28
    // WebGL allocates immutable storage on first upload. Reallocate only
    // when the number of rows changes, or the old page remains visible.
    if (c.canvas.height !== h) {
      panel.material.map!.dispose()
      c.canvas.height = h
    }
    panel.scale.y = (glassWidth * h) / W
    buttons = [
      { x: 38, y: 26, w: 120, h: 96, index: -2 },
      { x: W - 158, y: 26, w: 120, h: 96, index: -3 },
    ]
    items.forEach((_, i) => {
      const n = Math.min(cols, items.length - Math.floor(i / cols) * cols)
      buttons.push({
        x: 44 + ((i % cols) + (cols - n) * 0.5) * width,
        y: 128 + Math.floor(i / cols) * height,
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
    const edge = c.createLinearGradient(62, 14, W - 54, h)
    edge.addColorStop(0, '#ffffffed')
    edge.addColorStop(0.32, '#d3eeff5a')
    edge.addColorStop(0.66, '#ffedcc29')
    edge.addColorStop(1, '#fffffdb9')
    const tint = c.createLinearGradient(282, 14, 524, h)
    tint.addColorStop(0, night ? '#27364abd' : '#405869da')
    tint.addColorStop(0.58, night ? '#1b2b41cb' : '#243849dc')
    tint.addColorStop(1, night ? '#263244c6' : '#364754ca')
    c.save()
    c.shadowColor = 'rgba(6,19,32,.28)'
    c.shadowOffsetY = 7
    c.shadowBlur = 12
    rounded(c, { x: 22, y: 15, w: W - 44, h: h - 38, index: -1 }, 68, tint)
    c.restore()
    c.save()
    c.lineWidth = 4
    c.strokeStyle = edge
    c.globalAlpha = night ? 0.48 : 0.94
    c.stroke()
    c.restore()
    const ink = night ? '#e5ebfa' : '#f7fafc'
    text(c, title, W / 2, 76, 41, ink)
    for (const b of buttons) {
      const x = b.x + b.w * 0.5,
        y = b.y + b.h * 0.5,
        i = b.index,
        active = i === hover
      if (i < 0) {
        circle(c, x, y, 39, active ? '#ffffff4c' : '#d0f0ff12')
        if (i === -2) icon(c, root ? 'close' : 'back', x, y, ink)
        else {
          icon(c, 'mic', x, y, mic ? '#70f6cf' : ink, 0.96)
          if (!mic) {
            c.beginPath()
            c.moveTo(x - 15, y - 17)
            c.lineTo(x + 16, y + 17)
            c.strokeStyle = ink
            c.lineWidth = 3.5
            c.stroke()
          }
        }
        continue
      }
      rounded(c, b, root ? 46 : 41, active ? '#e6ffff48' : '#e4f7ff13')
      c.lineWidth = active ? 3 : 2
      c.strokeStyle = active ? '#e8ffffd2' : '#eafaff25'
      c.stroke()
      if (root) icon(c, labels[i] as keyof typeof icons, x, y - 29, active ? '#b2ffe7' : ink, 1.34)
      text(c, labels[i], x, y + (root ? 39 : 2), 40, ink, b.w - 24)
      if (offer && root && i === 1) circle(c, x + 58, y - 53, 9, '#ffdc9b')
    }
    glass.update()
  }
  function time(show: boolean, mic: boolean, offer: boolean, night: boolean) {
    dial.visible = show
    if (!show) return
    const stamp = Math.floor(Date.now() / 60000),
      key = [stamp, mic, offer, night].join('|')
    if (timeKey === key) return
    timeKey = key
    const now = new Date(),
      m = now.getMinutes(),
      hour = now.getHours() + m / 60
    const c = face.c
    c.clearRect(0, 0, 256, 256)
    circle(c, 128, 128, 128, night ? '#132031' : '#1d3344')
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
  function subtitle(value: string) {
    if (line === value) return
    caption.visible = !!value
    line = value
    if (!value) return
    const c = sub.c
    c.clearRect(0, 0, 1152, 182)
    rounded(c, { x: 30, y: 9, w: 1092, h: 164, index: 0 }, 54, '#142030ae')
    const chars = Array.from(value).slice(-42)
    const split = chars.length > 21 ? Math.ceil(chars.length / 2) : chars.length
    text(c, chars.slice(0, split).join(''), 576, split < chars.length ? 63 : 91, 46, 'white', 1010)
    if (split < chars.length) text(c, chars.slice(split).join(''), 576, 122, 46, 'white', 1010)
    sub.update()
  }
  return { panel, dial, caption, layout, hit, draw, time, subtitle }
}
