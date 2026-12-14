// This module is inserted by tests/quest-device.mjs into a separate build.
// Only coarse display counters leave the headset. No input, pose, user agent,
// audio, speech, screenshot or save is collected.
const standard = document.createElement('div')
standard.style.cssText =
  'position:fixed;bottom:18px;left:50%;transform:translateX(-50%);z-index:1000;padding:15px 22px;color:#fff;background:#101e31ed;text-align:center;font-size:15px;border-radius:18px;line-height:1.6;width:min(435px,90%);white-space:pre-line'
document.body.append(standard)
const note = document.createElement('span')
note.textContent = '潮间 · 画面检查　正在加载…'
standard.append(note)
const back = RETURN_TO_HOUSE
if (back) {
  const link = document.createElement('a')
  link.href = 'http://localhost:5174/'
  link.textContent = '直接进入小屋 →'
  link.style.cssText = 'display:block;color:#ffe3b2;padding:5px'
  standard.append(link)
}
const hasQuest = /Quest/i.test(navigator.userAgent)
let supports = false
navigator.xr
  ?.isSessionSupported('immersive-vr')
  .then((enabled) => {
    supports = enabled
  })
  .catch(() => {})
function publish(summary) {
  void fetch('/sample', {
    method: 'POST',
    headers: { 'X-Mate': '1' },
    body: JSON.stringify({ quest: hasQuest, supports, ...summary }),
  }).catch(() => {})
}
publish({ phase: 'opened' })
window.addEventListener('error', () => publish({ phase: 'error' }))
const gaps = []
let before = 0,
  headset = false,
  visibleFrames = 0,
  visible = 0,
  done = false
export function measure(t, renderer, light) {
  const xr = renderer.xr.isPresenting
  if (visibleFrames++ === 0) {
    note.textContent = '潮间 · 仅检查画面，麦克风和存档已关闭。\n可点右上角 VR 试戴，退出后查看结果。'
    renderer.domElement.addEventListener('webglcontextlost', () => publish({ phase: 'context-lost' }))
    publish({ phase: 'loaded', light })
  }
  const dt = t - before
  before = t
  if (document.hidden || dt <= 0 || dt > 500 || xr !== headset) {
    if (headset && !xr && back) location.replace('http://localhost:5174/')
    headset = xr
    gaps.length = 0
    return
  }
  if (!xr) visible += dt
  if (done) return
  gaps.push(dt)
  if (gaps.length < 140) return
  const sorted = gaps.splice(0).sort((a, b) => a - b)
  const fps = Math.round(((1000 * sorted.length) / sorted.reduce((a, b) => a + b, 0)) * 10) / 10
  const p95 = Math.round(sorted[Math.floor(sorted.length * 0.95)] * 10) / 10
  const s = renderer.xr.getSession()
  const { width, height } = renderer.domElement
  const { calls, triangles } = renderer.info.render
  publish({
    phase: xr ? 'immersive' : 'screen',
    light,
    width,
    height,
    fps,
    p95,
    calls,
    triangles,
    target: s?.frameRate ?? 0,
  })
  if (!xr) {
    const seconds = Math.max(0, Math.ceil((14500 - visible) / 1000))
    note.textContent =
      '画面检查　' +
      fps +
      ' 帧/秒  ·  ' +
      (supports ? '支持 VR' : '未检测到 VR') +
      '\n仅回传画面读数，麦克风和存档已关闭。' +
      (back ? ' ' + seconds + ' 秒后进屋。' : '')
    if (back && seconds === 0) {
      done = true
      location.replace('http://localhost:5174/')
    }
  }
}
