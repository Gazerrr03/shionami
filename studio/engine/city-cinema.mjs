// Seating is sampled from the same instances that draw the slats, cushions
// and walls. No extra floor is added to the walk model.
import * as T from 'three'
import { eye } from './walk.mjs'
import { streetPiano } from './city-piano.mjs'

export function seating(world) {
  const hall = world.precincts.find(p => p.kind === 'cinema')
  const locals = world.instances.filter(v => v[8] === 'people' && v[0].endsWith('/seated'))
  const seats = []
  let house, premiere
  if (hall) {
    const [x, y, z] = hall.center, c = Math.cos(hall.yaw), s = Math.sin(hall.yaw)
    const point = (u, v, h) => [x+u*c-v*s, z+h, -y-u*s-v*c]
    // The white image is 16:9 within the wider stage proscenium of 星の座.
    house = { id: hall.id, name: hall.name, yaw: hall.yaw, center: point(1,18.771,5.554),
      destination: point(2.306, 5.769, 1.157), backdrop: point(1,18.814,5.554) }
  }
  for (const r of world.instances) {
    const [id,x,y,z,a,sx,sy,sz] = r
    const cinema = id === 'cinema/seat'
    const piano = id === 'shioji/stool'
    const tea = id.startsWith('ocha/') ? world.houses.find(h => h.id === r[9])?.name : null
    if (cinema ? !house : !tea && !piano && id !== 'prop/bench' && id !== 'shiomi/seat') continue
    const c = Math.cos(a), s = Math.sin(a)
    // Test the centre, then the outer ends, to avoid a seated reader.
    const options = cinema || piano || tea ? [0] : [0, .556, -.556]
    for (const b of options) {
      const u = b*sx, v = (cinema ? .089 : piano || tea ? 0 : -.122)*sy
      const px = x + u*c - v*s, pz = -y - u*s - v*c
      if (locals.some(q => Math.abs(z-q[3]) < 1.1 && (px-q[1])**2 + (pz+q[2])**2 < .503**2)) continue
      const raised = id.startsWith('ocha/zaisu-') ? .172 : .478
      const position = [px, z + raised*sz + .746 - eye, pz]
      const seat = { cinema, piano, tea, bath: id === 'shiomi/seat', position, a, sx, floor: z, x, y, record: r }
      if (cinema && Math.hypot(...house.destination.map((k,i) => k - [x,z,-y][i])) < .1) premiere = seat
      seats.push(seat)
      break
    }
  }
  let current, restore
  function near(p, record) {
    let best = Infinity, choice
    for (const q of seats) {
      if (record && record !== q.record) continue
      const x = p[0]-q.x, y = -p[2]-q.y
      const r = x*x + y*y
      if (r > 5.76 || r >= best || Math.abs(q.floor-p[1]) > .48) continue
      if (q.cinema) {
        if (r > 2.56) continue
      } else {
        const c = Math.cos(q.a), s = Math.sin(q.a)
        if (q.tea) {
          if (r > 2.52 || y*c-x*s > 1.16) continue
        } else if (q.piano) {
          if (r > 2.72 || y*c-x*s > .384) continue
        } else if (q.bath) {
          if (Math.abs(y*c-x*s) > 1.35 || Math.abs(x*c+y*s) > 1.368) continue
        } else if (y*c-x*s > .222 || Math.abs(x*c+y*s) > .92*q.sx+.82) continue
      }
      best = r
      choice = q
    }
    return choice
  }
  function take(seat, original, aspect) {
    current = seat
    restore = original
    const { position } = seat
    if (seat.piano) return { position, yaw: seat.a + Math.PI/2, pitch: -.573, fov: Math.min(98,Math.max(65,98/aspect)) }
    if (!seat.cinema) return { position, yaw: seat.a - Math.PI/2, pitch: seat.tea ? -.336 : seat.bath ? -.244 : -.045 }
    const target = house.center
    const d = Math.hypot(target[0]-position[0], target[1]-position[1]-eye, target[2]-position[2])
    const fov = 360/Math.PI * Math.atan(Math.max(6.53, 11.603/aspect) / d)
    return { position, target, fov: Math.max(39, Math.min(92, fov)) }
  }
  function leave() {
    if (!current) return
    current = null
    return restore
  }
  return { seats, house, premiere, take, leave, near, get current() { return current },
    get approach() { return current && restore?.position } }
}

// A large, sharp title on the actual screen before the reel starts. The
// seat and the large player share a single media element and clock.
function intermission() {
  const paper = document.createElement('canvas')
  paper.width = 2048
  paper.height = 1152
  const ink = paper.getContext('2d')
  const gilt = '#e7bd80', pearl = '#fff2d0'
  const paint = ink.createRadialGradient(1024,444,77,1024,500,1129)
  paint.addColorStop(0,'#184b60')
  paint.addColorStop(1,'#081c33')
  ink.fillStyle = paint
  ink.fillRect(0,0,2048,1152)
  ink.translate(1024,576)
  ink.strokeStyle = gilt
  for (const b of [68,83]) {
    ink.lineWidth = b===68 ? 4 : 1.4
    ink.strokeRect(-1024+b,-576+b,2048-b*2,1152-b*2)
  }
  function star(x,y,size) {
    ink.beginPath()
    for (let i=0;i<=8;i++) {
      const a = Math.PI*i/4, r = i%2 ? size*.263 : size
      ink.lineTo(x+Math.cos(a)*r,y+Math.sin(a)*r*1.233)
    }
    ink.fillStyle=gilt
    ink.fill()
  }
  for (const s of [-1,1]) {
    for (const f of [-1,1]) {
      star(s*854,f*399,22)
      for (let j=0;j<5;j++) {
        const span = 147-24*j
        ink.lineWidth = 2.5
        ink.beginPath()
        for (let i=0;i<=64;i++) {
          const a = i/64*Math.PI/2
          ink.lineTo(s*(941-span*Math.cos(a)),f*(493-span*Math.sin(a)))
        }
        ink.stroke()
      }
    }
    for (let j=0;j<3;j++) star(s*(667+j*73),-(j%2)*71,14+j*3)
  }
  ink.save()
  ink.translate(0,-306)
  ink.strokeStyle=gilt
  ink.lineWidth=8
  ink.beginPath()
  ink.arc(0,0,91,2.739,6.685)
  ink.stroke()
  ink.beginPath()
  ink.arc(0,-30,23,0,Math.PI*2)
  ink.fillStyle=pearl
  ink.fill()
  for (let k=0;k<3;k++) {
    ink.beginPath()
    for (let i=-40;i<=40;i++) ink.lineTo((2.23-k*.311)*i,22+k*24+10*Math.cos(i*.116))
    ink.stroke()
  }
  ink.restore()
  ink.textBaseline='middle'
  ink.textAlign='center'
  function track(text,y,size,advance,color,style) {
    ink.fillStyle=color
    ink.font='500 '+size+'px '+style
    Array.from(text).forEach((c,i)=>ink.fillText(c,(i-(text.length-1)*.5)*advance,y))
  }
  const mincho = '"Hiragino Mincho ProN","Songti SC",serif'
  track('風待町',-13,231,324,pearl,mincho)
  track('KAZEMACHI',189,59,88,gilt,'Baskerville,Georgia,serif')
  for (const f of [-1,1]) {
    ink.fillRect(f*507-116,187,232,3)
    star(f*659,189,8)
  }
  track('星の座',369,51,83,pearl,mincho)
  const tex = new T.CanvasTexture(paper)
  tex.colorSpace = T.SRGBColorSpace
  tex.anisotropy = 4
  return tex
}

// Film and ambient mix never compete. Open the local print only on a deliberate
// click. The same media clock can be viewed on the physical screen or enlarged.
export function cinema({ assets = '/kazemachi/', st, signal, seats, world, keys, tools, el, button, sit, invalidate }) {
  const { house, premiere } = seats
  const { scene, overlayLayer: host, canvas } = st
  const prompt = button(host, 'E　坐一会儿', '坐下，按 E 回到刚才的位置', () => sit(candidate), 'townSit')
  prompt.hidden = true
  const ticket = premiere && button(tools, '星の座', 'K　坐进老电影院', visit)
  const projection = el(host, 'div', 'townProjection')
  projection.hidden = true
  const video = el(projection, 'video')
  video.playsInline = true
  video.preload = 'none'
  video.volume = .7
  video.setAttribute('aria-label', '風待町　放映版')
  const close = button(projection, '回到座位', '回到场内继续观看', () => theatre(false))
  const strip = el(host, 'div', 'townTrip townScreen')
  strip.hidden = true
  const title = el(strip, 'span', '', '星の座')
  const play = button(strip, '放映', '空格　放映或暂停', toggle, 'townNext')
  const expand = button(strip, '全幅', '原画幅观看，可拖动进度', () => theatre(true))
  const stand = button(strip, '起身', 'E　回到原来的位置', () => sit())
  play.hidden = expand.hidden = true
  const keyboard = streetPiano({ st, world, keys, title, signal, invalidate })
  let candidate, ready = false, loading = false, mounted = false
  let frame, mask, movie, programme
  function panel(center, w, h, map) {
    const surface = new T.MeshBasicMaterial({ color: map ? 0xffffff : 0x0b0c11, map, toneMapped: false })
    const rect = new T.Mesh(new T.PlaneGeometry(w, h), surface)
    rect.position.fromArray(center)
    rect.rotation.y = house.yaw
    scene.add(rect)
    return rect
  }
  function focus() { if (!signal.aborted) canvas.focus() }
  function theatre(large) {
    projection.hidden = !large
    video.controls = large
    if (!large) focus()
    invalidate()
  }
  function reset() {
    mounted = false
    keyboard?.leave()
    play.textContent = '放映'
    if (ticket) ticket.textContent = '星の座'
    strip.hidden = true
    projection.hidden = true
    if (frame) {
      for (const rect of [frame,mask]) {
        scene.remove(rect)
        rect.geometry.dispose()
        rect.material.dispose()
      }
      programme?.dispose()
      movie?.dispose()
      frame = mask = movie = programme = null
    }
    if (video.hasAttribute('src')) {
      video.pause()
      video.removeAttribute('src')
      video.load()
    }
    invalidate()
  }
  async function check() {
    if (ready || loading) return
    loading = true
    try {
      const response = await fetch(assets + 'now.json', { signal })
      ready = response.ok && (await response.json()).showing
      if (mounted && seats.current?.cinema) label()
    } catch { /* Seats remain usable away from the editing workspace. */ }
    finally { loading = false }
  }
  function label() {
    const film = seats.current?.cinema
    if (seats.current?.piano) return keyboard.enter()
    title.textContent = film ? (ready ? '星の座　·　風待町' : '星の座　·　场内参观') : seats.current?.tea ? seats.current.tea + '　·　窗边茶席' : seats.current?.bath ? '硝子の湯　·　拖动环顾' : 'ひと休み　·　拖动环顾'
    play.hidden = expand.hidden = !ready || !film
  }
  function open() {
    mounted = true
    prompt.hidden = true
    strip.hidden = false
    if (seats.current.cinema) {
      ticket.textContent = '离场'
      programme = intermission()
      frame = panel(house.center, 15.472, 8.703, programme)
      mask = panel(house.backdrop, 21.619, 8.826, null)
      check()
    }
    label()
  }
  function visit() {
    if (premiere) sit(seats.current?.cinema ? undefined : premiere)
  }
  function install() {
    if (movie || !frame) return
    video.src = assets + 'Kazemachi.mp4'
    video.preload = 'auto'
    movie = new T.VideoTexture(video)
    movie.colorSpace = T.SRGBColorSpace
    invalidate()
  }
  async function toggle() {
    if (!ready || !seats.current?.cinema) return
    install()
    focus()
    if (!video.paused) { video.pause(); return }
    try { await video.play() }
    catch { if (mounted && video.hasAttribute('src')) title.textContent = '请点全幅，用播放器开始放映' }
  }
  function refresh() {
    if (!mounted) return
    if (frame) {
      const next = !movie || video.readyState < 2 || video.ended ? programme : movie
      if (frame.material.map !== next) {
        frame.material.map = next
        frame.material.needsUpdate = true
      }
    }
    play.textContent = video.ended ? '重映' : video.paused ? '放映' : '暂停'
    invalidate()
  }
  video.addEventListener('error', () => {
    if (mounted && video.hasAttribute('src')) title.textContent = '当前浏览器无法读取影片'
  }, { signal })
  for (const event of ['loadeddata','play','pause','ended','seeked']) video.addEventListener(event, refresh, { signal })
  expand.onclick = () => {
    install()
    theatre(true)
    if (video.paused) toggle()
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden && !video.paused) video.pause() }, { signal })
  signal.addEventListener('abort', reset, { once: true })
  function update(enabled, feet) {
    candidate = enabled && !mounted ? seats.near(feet) : null
    prompt.hidden = !candidate
    if (candidate) prompt.textContent = candidate.cinema ? 'E　入座' : candidate.piano ? 'E　弹街角钢琴' : candidate.tea ? 'E　窗边喝茶' : candidate.bath ? 'E　泡脚看海' : 'E　坐一会儿'
  }
  return { open, reset, update, visit, toggle,
    key() { if (mounted || candidate) sit(mounted ? null : candidate) },
    minimize() { if (!projection.hidden) { close.click(); return true } return false },
    get enlarged() { return !projection.hidden },
    get dim() { return !!(mounted && movie && frame?.material.map === movie) },
    get playing() { return mounted && !video.paused && !video.ended },
  }
}
