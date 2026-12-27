import { captionLines } from './caption'

// Reuse the wrist texture. The same inset can hold a route, a short status
// or a conversation turn, with room below for deliberate button presses.
export function watchNote() {
  const canvas = document.createElement('canvas')
  canvas.width = 882
  return (value: string, record = false, map?: HTMLCanvasElement, rows = false) => {
    canvas.height = record || rows ? 222 : map ? map.height + 64 : 64
    const c = canvas.getContext('2d')!
    c.fillStyle = '#e5ffff'
    c.font = '500 36px system-ui, sans-serif'
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.shadowBlur = 8
    c.shadowColor = '#071b30'
    const lines = rows ? value.split('\n') : record ? captionLines(value.replace('\n','   '), text => c.measureText(text).width, 842) : [value]
    lines.forEach((s,i) => c.fillText(s, 441, 27 + i*50, 836))
    if (map) c.drawImage(map, 0, 55)
    return canvas
  }
}
