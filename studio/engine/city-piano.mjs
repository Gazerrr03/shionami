// 田村音楽教室. No recorded song or automatic performance. A sound starts
// only when a person touches one of the actual keys or uses the lower row.
import { Raycaster, Vector2 } from 'three'

const fingering = ['KeyZ','KeyS','KeyX','KeyD','KeyC','KeyV','KeyG','KeyB','KeyH','KeyN','KeyJ','KeyM','Comma']
const syllables = ['C','C♯','D','E♭','E','F','F♯','G','A♭','A','B♭','B']
const name = n => syllables[n % 12] + (Math.floor(n / 12) - 1)

// The registration of the real mesh is at the back of the key. Intersect
// the raised tops first. The narrow spaces belong to the adjacent keys.
export function keybed(world) {
  const keyboard = []
  for (const [id,x,y,z,a,,,,,,tag] of world.instances) {
    if (!tag?.startsWith('piano-')) continue
    const accidental = id === 'shioji/black'
    keyboard.push({ note: Number(tag.slice(6)), x, y,
      top: z + (accidental ? .024 : 0), c: Math.cos(a), s: Math.sin(a),
      span: accidental ? .0073 : .01182, depth: accidental ? .099 : .177 })
  }
  keyboard.sort((u, v) => v.top - u.top)
  return function hit({ origin, direction }) {
    if (direction.y > -.001) return
    for (const key of keyboard) {
      const d = (key.top - origin.y) / direction.y
      if (d <= 0) continue
      const x = origin.x + d * direction.x - key.x
      const y = -origin.z - d * direction.z - key.y
      const offset = y*key.c - x*key.s
      if (offset >= -key.depth && offset <= .001 && Math.abs(x*key.c+y*key.s) <= key.span) return key.note
    }
  }
}

// A damped pair of lightly detuned strings plus short upper partials. No
// network or samples. The context is created at the first actual strike.
function soundboard() {
  const ctx = new AudioContext({ latencyHint: 'interactive' })
  const mix = ctx.createDynamicsCompressor()
  mix.threshold.value = -15
  mix.ratio.value = 3
  mix.attack.value = .003
  mix.release.value = .156
  mix.connect(ctx.destination)
  const voices = new Set()
  function hit(note, velocity) {
    if (ctx.state === 'suspended') ctx.resume().catch(() => {})
    if (voices.size >= 28) voices.values().next().value.stop()
    const start = ctx.currentTime, base = 440 * 2 ** ((note - 69) / 12)
    const duration = 1.3 + 7.3 / (1 + base/480)
    const pan = ctx.createStereoPanner()
    pan.pan.value = (note - 64) * .008
    pan.connect(mix)
    const gate = ctx.createGain()
    gate.gain.value = 1
    gate.connect(pan)
    const voice = { note, stop() {
      if (!voices.delete(voice)) return
      const now = ctx.currentTime
      gate.gain.setTargetAtTime(0, now, .042)
      for (const node of strings) node.stop(now + .21)
    } }
    const strings = []
    for (const [ratio, magnitude, tail] of [[1,1,1],[1.00143,.55,.78],[2.00088,.61,.52],
      [3.0037,.268,.327],[4.009,.098,.211],[5.018,.15,.11],[7.045,.067,.089],[9.09,.034,.04]]) {
      if (ratio * base >= ctx.sampleRate*.46) break
      const string = ctx.createOscillator(), body = ctx.createGain()
      string.frequency.value = base*ratio
      const peak = .103 * magnitude * velocity * (ratio>1.5 ? velocity : 1)
      const time = Math.min(.009, .003 + 1/base)
      body.gain.setValueAtTime(0,start)
      body.gain.linearRampToValueAtTime(peak,start + time)
      body.gain.exponentialRampToValueAtTime(peak*.536, start + .065)
      body.gain.exponentialRampToValueAtTime(.00001,start + .078 + duration*tail)
      if (!strings.length) string.onended = () => {
        voices.delete(voice)
        gate.disconnect()
        pan.disconnect()
      }
      string.connect(body).connect(gate)
      string.start(start)
      string.stop(start + .096 + duration*tail)
      strings.push(string)
    }
    voices.add(voice)
    return voice.stop
  }
  return { hit, close: () => ctx.close().catch(() => {}) }
}

export function streetPiano({ st, world, keys, title, signal, invalidate }) {
  if (!world.instances.some(r => r[0] === 'shioji/stool')) return
  const { canvas, camera } = st
  const hit = keybed(world), ray = new Raycaster(), pos = new Vector2()
  const contacts = new Map(), dampers = new Map(), pointers = new Set()
  let active = false, sustain = false, instrument, first = 60, silent = false
  function display() {
    const sounding = [...contacts.values()].map(name).join(' ')
    title.textContent = (silent ? '静音' : sounding || name(first)) +
      (sustain ? '　延音' : '') + '　·　白键 ZXCVBNM,　黑键 SDGHJ　　← → 八度　空格延音'
    title.title = '点琴键或沿键盘滑动，按 E 起身'
    invalidate()
  }
  function press(source, note, velocity = .875) {
    if (contacts.get(source) === note) return
    release(source)
    if (note == null || note < 21 || note > 108) return
    contacts.set(source,note)
    keys[note] = 1
    dampers.get(note)?.()
    try {
      instrument ??= soundboard()
      dampers.set(note,instrument.hit(note,velocity))
    } catch { silent = true }
    display()
  }
  function release(source) {
    if (!contacts.has(source)) return
    const note = contacts.get(source)
    contacts.delete(source)
    if (![...contacts.values()].includes(note)) {
      keys[note] = 0
      if (!sustain) {
        dampers.get(note)?.()
        dampers.delete(note)
      }
    }
    display()
  }
  function lift() {
    sustain = false
    for (const [n,stop] of dampers) if (!keys[n]) { stop(); dampers.delete(n) }
    display()
  }
  function hush() {
    if (!active) return
    contacts.clear()
    pointers.clear()
    keys.fill(0)
    lift()
  }
  function catchKey(e) {
    if (!active || e.ctrlKey || e.metaKey || e.altKey || e.target?.matches?.('input,textarea,select,[contenteditable]')) return
    const i = fingering.indexOf(e.code)
    if (i < 0 && !['Space','ArrowRight','ArrowLeft'].includes(e.code)) return
    if (e.code==='Space' && e.target?.matches?.('button')) return
    e.preventDefault()
    e.stopImmediatePropagation()
    if (e.repeat) return
    if (i >= 0) press(e.code,first+i,e.shiftKey ? 1.16 : .85)
    else if (e.code==='Space') { sustain = true; display() }
    else {
      first = Math.max(24,Math.min(96,first + (e.code==='ArrowRight' ? 12 : -12)))
      display()
    }
  }
  function touch(e) {
    const rect = canvas.getBoundingClientRect()
    pos.set((e.clientX-rect.left)*2/rect.width-1,1-(e.clientY-rect.top)*2/rect.height)
    ray.setFromCamera(pos,camera)
    return hit(ray.ray)
  }
  function slide(e) {
    if (!pointers.has(e.pointerId)) return
    e.stopImmediatePropagation()
    press(e.pointerId,touch(e),.67 + .4*e.pressure)
  }
  function end(e) {
    if (pointers.delete(e.pointerId)) release(e.pointerId)
  }
  canvas.addEventListener('pointerdown', e => {
    if (!active || e.button || touch(e) == null) return
    e.preventDefault()
    canvas.focus()
    canvas.setPointerCapture(e.pointerId)
    pointers.add(e.pointerId)
    slide(e)
  }, { signal, capture: true })
  canvas.addEventListener('pointermove', slide, { signal, capture: true })
  for (const event of ['pointerup','pointercancel','lostpointercapture']) canvas.addEventListener(event, end, { signal })
  window.addEventListener('keydown', catchKey, { signal, capture: true })
  window.addEventListener('keyup', e => {
    if (!active) return
    if (e.code==='Space') lift()
    else release(e.code)
  }, { signal, capture: true })
  window.addEventListener('blur',hush,{ signal })
  document.addEventListener('visibilitychange',() => { if (document.hidden) hush() },{ signal })
  signal.addEventListener('abort',() => { hush(); instrument?.close() },{ once: true })
  return {
    enter() { active = true; display() },
    leave() {
      if (!active) return
      hush()
      active = false
      title.title = ''
    },
  }
}
