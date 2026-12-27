import * as T from 'three'
import { cinema } from './city-cinema.mjs'
import { keepsakes, houseViews } from './city-keepsakes.mjs'
import { album } from './city-album.mjs'
import { letters } from './city-letters.mjs'
import { skies } from './city-art.mjs'
import { streetEntry, parcelView } from './city-path.mjs'
import { entrance } from './city-walk.mjs'
import { scenePoint, timeLabel, routeIndex, followPath } from './city-routes.mjs'

import { matching, placeIndex } from './city-search.mjs'
import { lives, makeDay, destinations, chapters } from './city-days.mjs'

function el(host, tag, cls, text) {
  const item = document.createElement(tag)
  if (cls) item.className = cls
  if (text) item.textContent = text
  host.append(item)
  return item
}
function button(host, label, title, click, cls) {
  const b = el(host, 'button', cls, label)
  b.type = 'button'
  b.title = title
  b.onclick = () => { b.blur(); click() }
  return b
}

// A north-up street diagram, drawn from the actual weighted network, rather
// than Euclidean circles. Weather and traffic commands share the same scene.
function diagram(canvas, streets, index, trip, itinerary) {
  const ctx = canvas.getContext('2d')
  const w = canvas.width, h = canvas.height
  const { time } = index
  const points = streets.nodes
  const focus = trip.path[0]
  const path = itinerary ? itinerary.trips.flatMap(t => t.path) : trip.path
  const xx = path.map(p => p[0]), yy = path.map(p => p[2])
  const dx = Math.max(...xx) - Math.min(...xx), dz = Math.max(...yy) - Math.min(...yy)
  const scale = Math.min(w / Math.max(600, dx + 176), h / Math.max(316, dz + 122))
  const cx = w / 2 - (Math.min(...xx) + dx * .5) * scale
  const cy = h / 2 - (Math.min(...yy) + dz * .5) * scale
  const project = p => [cx + p[0] * scale, cy + p[2] * scale]
  const uv = points.map(n => project(scenePoint(n)))
  ctx.fillStyle = '#e7e8dd'
  ctx.fillRect(0, 0, w, h)
  ctx.lineCap = ctx.lineJoin = 'round'
  const classes = [[], [], []]
  for (const [a, b] of streets.links) {
    const t = Math.max(time[a], time[b])
    classes[t <= 300 ? 2 : t <= 600 ? 1 : 0].push([a, b])
  }
  for (let i = 0; i < 3; i++) {
    ctx.strokeStyle = ['#c6c9bd', '#8daf9f', '#438e8f'][i]
    ctx.lineWidth = [1.8, 3.3, 4][i]
    ctx.beginPath()
    for (const [a, b] of classes[i]) {
      ctx.moveTo(...uv[a])
      ctx.lineTo(...uv[b])
    }
    ctx.stroke()
  }
  ctx.fillStyle = '#457269'
  for (const [node, kind] of Object.values(streets.sites)) {
    if (kind === 'home') continue
    const [x, y] = uv[node]
    ctx.fillRect(x - 2.5, y - 2.5, 5, 5)
  }
  if (itinerary) {
    ctx.beginPath()
    for (const p of path) ctx.lineTo(...project(p))
    ctx.strokeStyle = '#ffedd2'
    ctx.lineWidth = 10
    ctx.stroke()
    ctx.strokeStyle = '#d79467'
    ctx.lineWidth = 6
    ctx.stroke()
    ctx.textAlign = 'center'
    ctx.font = 'bold 19px sans-serif'
    itinerary.trips.forEach((v, i) => {
      const [x, y] = project(v.path.at(-1))
      ctx.beginPath()
      ctx.arc(x, y, 14, 0, 2 * Math.PI)
      ctx.fillStyle = '#314f56'
      ctx.fill()
      ctx.fillStyle = 'white'
      ctx.fillText(String(i + 1), x, y + 6)
    })
    ctx.textAlign = 'start'
  }
  ctx.beginPath()
  for (const p of trip.path) ctx.lineTo(...project(p))
  ctx.strokeStyle = '#f8f8ee'
  ctx.lineWidth = 14
  ctx.stroke()
  ctx.strokeStyle = '#d55d32'
  ctx.lineWidth = 8
  ctx.stroke()
  for (const [p, color] of [[focus, '#143f4c'], [trip.path.at(-1), '#d55d32']]) {
    ctx.beginPath()
    ctx.arc(...project(p), 13, 0, 2 * Math.PI)
    ctx.fillStyle = color
    ctx.fill()
    ctx.lineWidth = 4.5
    ctx.strokeStyle = '#fdf8ef'
    ctx.stroke()
  }
  ctx.fillStyle = '#143f4c'
  ctx.font = 'bold 28px sans-serif'
  ctx.fillText('N ↑', w - 85, 49)
  ctx.fillRect(26, h - 31, 100 * scale, 4)
  ctx.font = '22px sans-serif'
  ctx.fillText('100 m', 28, h - 43)
}

function waymarks(scene, trip) {
  // Small, evenly spaced marks. Keep the street visible between them and
  // leave them depth-tested, so they never shine through the walls.
  const geo = new T.CylinderGeometry(.096, .096, .02, 8)
  const paint = new T.MeshBasicMaterial({ color: 0xff9943 })
  const points = []
  let next = .27
  for (let i = 1; i < trip.path.length; i++) {
    const a = new T.Vector3(...trip.path[i - 1]), b = new T.Vector3(...trip.path[i])
    const length = a.distanceTo(b)
    for (; next < length; next += 1.47) points.push(a.clone().lerp(b, next / length))
    next -= length
  }
  const run = new T.InstancedMesh(geo, paint, points.length)
  const m = new T.Matrix4()
  points.forEach((p, i) => run.setMatrixAt(i, m.makeTranslation(p.x, p.y + .105, p.z)))
  scene.add(run)
  return () => { scene.remove(run); run.dispose(); geo.dispose(); paint.dispose() }
}

export function cityUI(st, city, signal, ctl) {
  const { overlayLayer: host, canvas, frameWrap, scene } = st
  const { walk, world, streets } = city
  const options = new URLSearchParams(location.search)
  const { lift, train, bus, boat, locals, seats } = ctl
  const cars = ctl.cars
  const carMenu = el(host, 'div', 'townTrip townCar')
  carMenu.hidden = true
  const carFloor = el(carMenu, 'span')
  const carKeys = Array.from({length:4},(_,i)=>button(carMenu, (i+1)+'F', '乘电梯', ()=>{
    if(cars.start(i,position)) { carMenu.hidden=true; canvas.focus(); ctl.invalidate() }
  }))
  const aboard = () => lift?.active || train?.active || bus?.active || boat?.active
  const around = routeIndex(streets)
  const placeNames = placeIndex(world,streets)
  const houses = new Map(world.houses.map(h => [h.id, h]))
  const homes = new Map(streets.homes.map(h => [h.id, h]))
  const skyKeys = Object.keys(skies)
  let weather = skyKeys.includes(options.get('sky')) ? options.get('sky') : 'azur'
  let selected, trip, index, guide, erase, service = 'fresh', position, localIndex, localPlaces
  const tools = el(host, 'div', 'townTools')
  const drop = el(tools, 'select', 'townView')
  drop.title = '快速前往城镇视点'
  drop.setAttribute('aria-label', drop.title)
  el(drop, 'option', '', '風待町').value = ''
  ctl.partner?.mount(button, tools, options)
  const homesAlbum=houseViews(world,walk)
  const views=[...walk.views,...homesAlbum]
  for (const v of views) el(drop, 'option', '', v.label).value = v.id
  drop.onchange = () => {
    const view = views.find(v => v.id === drop.value)
    drop.value = ''
    drop.blur()
    if (view) { endTrip(); position = view.position; ctl.jump(view); canvas.focus() }
  }
  const directory = button(tools, '生活圈', 'M　从任一住户出发', show)
  if (host.classList.contains('playerLayer')) directory.title = 'Shift + M　从任一住户出发'
  const watch = button(tools, '街坊', 'N　从眼前一位街坊的视角看城镇', () => visit())
  const post = letters({host,world,el,button,canvas})
  const cats = world.neighbours?.length ? album({
    host, tools, canvas, camera: st.camera, post, places: world.neighbours,
    el, button, close: hide, jump: ctl.jump, end: endTrip, signal,
  }) : null
  const travel = (lift || train || bus || boat) && button(tools, '乘车', 'V　巴士、电车、缆车与联络船　R　缆车　F　联络船', transport)
  const ticket = el(host, 'div', 'townDirectory townTicket')
  ticket.hidden = true
  const railhead = el(ticket, 'header')
  el(railhead, 'b', '', '風待町　きっぷ')
  button(railhead, '×', '收起车票', hide)
  // Keep bus and train visible together for transfers. The same selectors
  // work for a four-stop tram or a longer loop through the hills.
  function fare(vehicle, title) {
    const isBus = vehicle === bus
    const section = el(ticket, 'section', isBus ? 'townBus' : 'townTram')
    const headline = el(section, 'div', 'townTransit')
    el(headline, 'b', '', title)
    let line = train
    const selector = isBus && el(headline, 'select')
    if (isBus) {
      selector.title = '巴士路线'
      for (const choice of bus.lines) el(selector, 'option', '', choice.name)
      selector.onchange = () => choose(bus.lines[selector.selectedIndex], 0)
    }
    const stations = el(section, 'div', 'townLine')
    const row = el(section, 'div', 'townStations')
    const from = el(row, 'select')
    button(row, '⇄', '对调方向', () => {
      const first = from.selectedIndex
      from.selectedIndex = to.selectedIndex
      to.selectedIndex = first
      refresh()
    })
    const to = el(row, 'select')
    from.title = isBus ? '巴士上车站' : '上车站'
    to.title = isBus ? '巴士下车站' : '下车站'
    const time = el(row, 'span')
    button(row, isBus ? '乘巴士' : '靠窗坐', isBus ? '从站牌旁的车窗看街区' : '在电车的海侧窗边启程',
      () => board(vehicle, line, from.selectedIndex, to.selectedIndex), 'townGo')
    const note = el(section, 'small')
    from.onchange = () => refresh(from)
    to.onchange = () => refresh(to)
    function opposite(i) { return i * 2 < line.stops.length ? line.stops.length - 1 : 0 }
    function refresh(changed) {
      if (from.selectedIndex === to.selectedIndex) {
        const other = changed === to ? from : to
        other.selectedIndex = opposite(from.selectedIndex)
      }
      const a = from.selectedIndex, b = to.selectedIndex
      const side = a < b ? 'east' : 'west'
      const sec = isBus ? bus.schedule(line, a, b).seconds : line.stops[b][side].arrive - line.stops[a][side].leave + 1.26
      time.textContent = timeLabel(sec)
      for (const [i, stop] of Array.from(stations.children).entries()) {
        stop.classList.toggle('origin', i === a)
        stop.classList.toggle('arrival', i === b)
      }
    }
    function choose(route, origin) {
      line = route
      if (isBus) selector.selectedIndex = bus.lines.indexOf(line)
      stations.replaceChildren()
      from.replaceChildren()
      to.replaceChildren()
      for (const [i, stop] of line.stops.entries()) {
        const item = button(stations, stop.name, '从' + stop.name + '上车', () => { from.selectedIndex = i; refresh() })
        item.dataset.number = String(i+1).padStart(2,'0')
        el(from, 'option', '', stop.name)
        el(to, 'option', '', stop.name)
      }
      note.textContent = isBus ? line.description : '途中停站。拖动环顾，按住 Shift 加速，可直接到站。'
      from.selectedIndex = origin
      to.selectedIndex = opposite(origin)
      refresh()
    }
    return choose
  }
  const tramFare = train && fare(train, '汐風電鉄　·　海岸线')
  const busFare = bus && fare(bus, '町営バス')
  const skyway = el(ticket, 'footer')
  const tramway = el(skyway, 'b')
  if (lift) button(skyway, '搭缆车', 'R　搭乘雲路缆车', () => board(lift), 'townGo')
  const marine = boat && el(ticket, 'footer')
  const sailing = boat && el(marine, 'b')
  if (boat) button(marine, '搭船', 'F　搭乘風待丸', () => board(boat), 'townGo')
  const tour = boat && button(marine, '逛分校', '从岛上码头走进海洋教室', () => excursion(0))
  const trail = boat?.hike.length ? button(marine, '走灯塔线', '从码头或附近的路标继续环岛步行',
    () => excursion(boat.resume(position), true)) : null
  const screen = cinema({ assets: city.assets, st, signal, seats, world, keys: ctl.keys, tools, el, button, sit, invalidate: ctl.invalidate })
  const sun = button(tools, skies[weather][0], 'T　切换时间', changeSky)
  ctl.weather(weather)
  const viewing = ctl.festival && button(tools, '花火', 'Y　在海湾上空放花火。选白砂海岸的观海席看全景。', lightShow)
  let returnSky
  function lightShow() {
    const enable = !ctl.festival.live
    if (enable && weather !== 'night' && weather !== 'indigo') {
      returnSky = weather
      weather = 'night'
    } else if (!enable && returnSky) {
      weather = returnSky
      returnSky = undefined
    }
    sun.textContent = skies[weather][0]
    ctl.weather(weather)
    ctl.festival.set(enable, ctl.time)
    viewing.setAttribute('aria-pressed', String(enable))
    ctl.invalidate()
  }
  if (viewing) {
    viewing.setAttribute('aria-pressed', 'false')
    if (options.get('hanabi') === '1') lightShow()
  }
  const sound = button(tools, '听海', 'O　开关环境声和脚步声', async () => {
    sound.disabled = true
    sound.textContent = '…'
    try {
      const active = await ctl.audio.toggle()
      sound.setAttribute('aria-pressed', String(active))
      sound.textContent = active ? '静音' : '听海'
      ctl.invalidate()
      canvas.focus()
    } catch {
      sound.textContent = '重试'
      sound.title = '请检查环境声文件和浏览器音频权限'
    } finally { sound.disabled = false }
  })
  sound.setAttribute('aria-pressed', 'false')
  const pause = button(tools, '暂停', '暂停或继续车船和行人', () => { pause.textContent = ctl.pause() ? '继续' : '暂停' })
  const enter = button(tools, '沉浸', 'H　切换沉浸漫游', toggle)
  const notice = el(host, 'div', 'townTrip')
  notice.hidden = true
  const status = el(notice, 'span')
  const nextLeg = button(notice, '下一站', '从这里继续走下一段', () => startLeg(active + 1), 'townNext')
  const stepIn = button(notice, '进屋', '前往这扇门后的玄关', () => {
    if (boat?.active) return deck()
    if (trip.kind === 'ferry') return board(boat)
    if (trip.kind === 'island') return excursion(trip.stage+1, trip.hike)
    if (trip.kind === 'bus' || trip.kind === 'platform') return transport()
    if (streets.halls.has(trip.id)) return followAisle()
    enterDoor(trip.id)
  })
  nextLeg.hidden = stepIn.hidden = true
  const fork = button(notice, '走灯塔线', '沿海崖登上灯塔，再绕过外海和东浜回到码头',
    () => excursion(0, true), 'townNext')
  fork.hidden = true
  const stop = button(notice, '结束', '结束路线', () => boat?.active ? dockFerry() : endTrip())
  const shelfGaze = new T.Vector3()
  const shelf = world.keepsakes && keepsakes({ host, city, around, recall, jump: ctl.jump, el, button,
    leave() { hide(); endTrip() },
    follow(walk) { endTrip(); trip = walk; begin(trip.path) },
  })
  const menu = el(host, 'div', 'townDirectory')
  menu.hidden = true
  const heading = el(menu, 'header')
  el(heading, 'b', '', '風待町　散步手帖')
  const atlas = el(heading, 'a', 'townAtlas', '步行图册 ↗')
  atlas.hidden = true
  atlas.title = '从这户人家打开地图、街景和山海剖面'
  let requested = false
  button(heading, '×', '收起手帖', hide)
  const choices = el(menu, 'div', 'townHomes')
  const district = el(choices, 'select')
  district.title = '街区'
  const address = el(choices, 'select')
  address.title = '住址与职业'
  for (const name of new Set(streets.homes.map(h => h.town))) el(district, 'option', '', name)
  button(choices, '换一家', '随机选择一户', () => select(streets.homes[Math.floor(Math.random() * streets.homes.length)]))
  let onStreet = false, tab = 'near', itinerary, active = 0, places, goal, progress = false
  const tabs = el(menu, 'nav', 'townTabs')
  const buttons = ['near', 'day', 'all'].map((key, i) =>
    button(tabs, ['5 · 10 分钟', '住户的一天', '全町索引'][i], '切换散步方式', () => {
      tab = key
      draw()
    }))
  const scheme = el(menu, 'canvas', 'townPlan')
  scheme.width = 970
  scheme.height = 513
  const legend = el(menu, 'div', 'townKey')
  el(legend, 'span', '', '5 分钟内')
  el(legend, 'span', '', '10 分钟内')
  el(legend, 'span', '', '选定路线')
  const chapter = el(menu, 'div', 'townSearch')
  const section = el(chapter, 'select')
  section.title = '设施类型'
  el(section, 'option', '', '全部地点').value = ''
  for (const title of chapters) el(section, 'option', '', title)
  const search = el(chapter, 'input')
  search.type = 'search'
  search.autocomplete = 'off'
  search.placeholder = '町内店名、设施或地番'
  search.setAttribute('aria-label', '搜索全町')
  const locate = button(chapter, '从这里', '以脚下的位置为起点', () => {
    if (localIndex) {
      localIndex = localPlaces = null
    } else {
      if (!onStreet) {
        explanation.textContent = '双击可站立的地面，再从那里开始走。'
        return
      }
      const origin = streetEntry(walk, streets, position)
      if (!origin) {
        if (lift && position[1] > 90 && lift.near(position) === 1) return board(lift)
        explanation.textContent = '这里的步道暂未接通，请走到附近的街道再试。'
        return
      }
      localIndex = around(origin)
      localPlaces = destinations(streets, localIndex)
    }
    draw()
  })
  const story = el(menu, 'div', 'townStory')
  const list = el(menu, 'div', 'townList')
  const explanation = el(menu, 'small', '', '从家门口起算，按每秒 1.19 米估计，含坡道、楼梯和过街耗时。')
  explanation.title = '导览可加速，实际操控时间随走法变化'
  const commands = el(menu, 'footer')
  function enterDoor(id) {
    const home = houses.get(id)
    if (!home) return
    const p = entrance(home, 0, -3.62)
    const aim = entrance(home, .41, -1.2)
    aim[1] += 1.21
    hide()
    if (!progress) endTrip()
    stepIn.hidden = true
    ctl.jump({ position: p, target: aim })
  }
  button(commands, '进屋看看', '前往所选住户的玄关', () => {
    endTrip()
    enterDoor(selected.id)
  })
  const frame = button(commands, '看街区', '从上空查看选中路线', () => {
    hide()
    endTrip()
    const path = tab === 'day' ? itinerary.trips.flatMap(t => t.path) : trip.path
    erase = waymarks(scene, { path })
    const box = new T.Box3().setFromPoints(path.map(p => new T.Vector3(...p)))
    ctl.scene(box.getCenter(new T.Vector3()).toArray(), Math.max(46, box.getSize(new T.Vector3()).length() * 1.65))
    notice.hidden = false
    status.textContent = tab === 'day' ? itinerary.title + '　·　往返 ' + timeLabel(itinerary.total)
      : (tab === 'all' && localIndex ? '你的位置' : selected.name) + '　→　' + trip.label
  })
  const shortcut = button(commands, '到目的地', '直达选中路线的终点', () => {
    hide()
    endTrip()
    const home = houses.get(trip.id)
    const destination = trip.path.at(-1)
    const anchor = world.precincts.find(item => item.id === trip.id)
    const aim = home ? entrance(home, 0, 0) : anchor ? scenePoint(anchor.center) : [...(trip.path.at(-2) ?? destination)]
    aim[1] += 1.47
    ctl.jump({ position: destination, target: aim })
    progress = tab === 'day'
    arrive()
  })
  const go = button(commands, '跟着走', '从选中一段的起点步行，按 WASD 接管', () => startLeg(active), 'townGo')

  function startLeg(which) {
    hide()
    endTrip()
    progress = tab === 'day'
    if (progress) {
      active = which
      trip = itinerary.trips[which]
    }
    begin(trip.path)
  }
  function followAisle() {
    const hall = streets.halls.get(trip.id)
    if (trip.outside) {
      trip = trip.outside
      begin(hall.slice().reverse())
      return
    }
    const { label, action, look } = streets.visits.get(trip.id)
    trip = { id: trip.id, label, kind: trip.kind, what: action, outside: trip, path: hall }
    begin(hall, look)
  }
  function begin(path, look) {
    nextLeg.hidden = stepIn.hidden = true
    erase = waymarks(scene, { path })
    guide = followPath(path, walk, look)
    const pose = guide(0)
    ctl.jump({ position: pose.feet, yaw: pose.yaw, pitch: -.1 })
    notice.hidden = false
    status.textContent = '前往 ' + trip.label
    canvas.focus()
  }
  function arrive() {
    notice.hidden = false
    guide = null
    erase?.()
    erase = null
    if (trip.kind === 'island' || trip.kind === 'ferry') {
      const next = trip.kind === 'island' && (trip.hike ? boat.hike : boat.legs)[trip.stage+1]
      fork.hidden = !(trip.kind === 'island' && !trip.hike && boat.hike.length && (trip.stage === -1 || !next))
      stepIn.hidden = false
      stepIn.textContent = next ? next.action : trip.kind === 'island' ? '搭船回町' : '搭船'
      stepIn.title = next ? '跟着走到' + next.label : 'F　搭乘風待丸'
      status.textContent = '抵达 ' + trip.label
      status.title = status.textContent
      ctl.invalidate()
      return
    }
    const vehicle = trip.kind === 'bus' || trip.kind === 'platform'
    const hall = streets.visits.get(trip.id)
    stepIn.hidden = !houses.has(trip.id) && !vehicle && !hall
    stepIn.textContent = vehicle ? '换乘' : trip.outside ? '回入口' : hall ? hall.action : '进屋'
    stepIn.title = vehicle ? '查看离这里最近的线路' : hall ? (trip.outside ? '沿原路走回入口' : '沿走道前往' + hall.title) : '前往这扇门后的玄关'
    nextLeg.hidden = !!trip.outside || !progress || active + 1 >= itinerary.trips.length
    if (!nextLeg.hidden) nextLeg.title = '从 ' + trip.label + ' 继续前往 ' + itinerary.trips[active + 1].label
    status.textContent = trip.memento ? trip.label + '　·　' + trip.owner + '的「' + trip.memento + '」'
      : progress && trip.note ? trip.label + '　·　' + trip.note : '抵达 ' + trip.label
    status.title = status.textContent
    ctl.invalidate()
  }

  function select(h) {
    selected = h
    atlas.href = '/kazemachi/atlas.html#home=' + encodeURIComponent(h.id)
    if (!requested) {
      requested = true
      fetch(city.assets + 'now.json', { signal }).then(r => r.ok && r.json()).then(info => {
        atlas.hidden = !info?.atlas
      }).catch(() => { requested = false })
    }
    district.value = h.town
    address.replaceChildren()
    for (const v of streets.homes) {
      if (v.town === h.town) el(address, 'option', '', v.name + ' · ' + lives[v.activity][0] + '　' + v.id).value = v.id
    }
    address.value = h.id
    localIndex = localPlaces = null
    index = around(h.id)
    places = destinations(streets, index)
    itinerary = null
    active = 0
    goal = null
    draw()
  }
  function draw() {
    const scroll = list.scrollTop
    const daily = tab === 'day', any = tab === 'all'
    const current = any && localIndex
    const origin = current || index
    locate.textContent = current ? '从住址' : onStreet && position?.[1] > 90 ? '搭缆车下山' : '从这里'
    locate.setAttribute('aria-pressed', String(!!current))
    buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(['near', 'day', 'all'][i] === tab)))
    story.hidden = !daily
    chapter.hidden = !any
    list.classList.toggle('townPlaces', any)
    list.replaceChildren()
    trip = undefined
    let highlight
    function row(dest, current, title, choose) {
      const line = button(list, '', dest.label + ' · ' + timeLabel(dest.seconds), () => { choose(); draw() })
      line.classList.toggle('chosen', current)
      line.setAttribute('aria-pressed', String(current))
      el(line, 'span', '', title)
      el(line, 'strong', '', dest.label)
      el(line, 'span', '', Math.round(dest.metres) + ' m')
      el(line, 'b', '', timeLabel(dest.seconds))
      if (current) highlight = line
    }
    if (any) {
      const match = search.value.trim().normalize('NFKC').toLowerCase()
      const found = match && new Set(matching(placeNames,match).map(p => p.id))
      const filtered = (current ? localPlaces : places).filter(p =>
        (!section.value || section.value === p.section) && (p.query.includes(match) || found?.has(p.id)))
      if (!filtered.some(p => p.id === goal)) goal = filtered[0]?.id
      if (goal) trip = origin.route(goal)
      for (const place of filtered) {
        const dest = origin.route(place.id)
        row(dest, dest.id === goal, houses.get(dest.id)?.district ?? place.section, () => { goal = dest.id })
      }
      if (!filtered.length) el(list, 'small', '', '没有符合的地点，试试切换类型或清空搜索。')
    } else if (daily) {
      itinerary ??= makeDay(selected, streets, around, index)
      trip = itinerary.trips[active]
      story.replaceChildren()
      const details = el(story, 'div', 'townPerson')
      el(details, 'b', '', itinerary.title + '　·　往返 ' + timeLabel(itinerary.total))
      const member = locals.address.get(selected.id)
      if (member) button(details, '本人视角', '看看这位街坊此刻身在何处', () => visit(member))
      else button(details, '从家出发', '进入家中', () => enterDoor(selected.id))
      el(story, 'span', '', trip.note)
      itinerary.trips.forEach((dest, i) => {
        row(dest, i === active, (i + 1) + '　' + dest.what, () => { active = i })
      })
    } else {
      for (const [id, category] of Object.entries(streets.coverage)) {
        const dest = index.route(selected[id][0])
        if (service === id) trip = dest
        row(dest, id === service, category.label, () => { service = id })
      }
    }
    for (const b of [frame, shortcut, go]) b.disabled = !trip
    go.textContent = daily ? (active ? '走这一段' : '开始一天') : '跟着走'
    explanation.textContent = daily ? trip.from + ' → ' + trip.label + '　·　步行用时不含停留'
      : any ? list.childElementCount * Number(!!trip) + (current ? ' 个地点，按从当前位置出发的步行时间排列。' : ' 个地点，按从家门口出发的步行时间排列。')
        : '从家门口起算，按每秒 1.19 米估计，含坡道、楼梯和过街耗时。'
    const hall = trip && streets.visits.get(trip.id)
    if (hall && any) explanation.textContent = '抵达后选「' + hall.action + '」，可步行至' + hall.title + '。'
    const fallback = { path: [scenePoint(selected.front)] }
    diagram(scheme, streets, origin, trip ?? fallback, daily ? itinerary : null)
    list.scrollTop = scroll
    if (highlight && any && !menu.hidden) {
      const row = highlight.getBoundingClientRect(), box = list.getBoundingClientRect()
      if (row.top < box.top || row.bottom > box.bottom) list.scrollTop += row.top - box.top
    }
  }
  search.oninput = section.onchange = () => { goal = null; draw() }
  district.onchange = () => select(streets.homes.find(h => h.town === district.value))
  address.onchange = () => select(homes.get(address.value))
  function hide() {
    if (post?.active) post.close()
    ticket.hidden = true
    menu.hidden = true
    if (cats) cats.book.hidden = true
    canvas.focus()
  }
  function show(preferDay = false) {
    if (!menu.hidden) return hide()
    const resident = locals.current
    if (resident || preferDay === true) tab = 'day'
    hide()
    endTrip()
    const p = position ?? walk.views[0].position
    const near = walk.address(p[0], p[2])
    let h = resident?.home ?? homes.get(near?.id)
    if (!h) {
      let d = Infinity
      for (const a of streets.homes) {
        const n = (p[0] - a.front[0]) ** 2 + (p[2] + a.front[1]) ** 2
        if (n < d) { h = a; d = n }
      }
    }
    select(h)
    menu.hidden = false
  }
  function recall() {
    const look = st.camera.getWorldDirection(new T.Vector3())
    return onStreet && position ? {
      position: [...position], yaw: Math.atan2(-look.z, look.x), pitch: Math.asin(look.y), fov: st.camera.fov,
    } : { ...walk.views[0], fov: 69 }
  }
  function sit(seat) {
    hide()
    endTrip()
    if (!seat) return
    const view = seats.take(seat, recall(), st.camera.aspect)
    screen.open()
    ctl.jump(view)
    canvas.focus()
  }
  function visit(member) {
    if (locals.current || aboard()) return endTrip()
    const person = member ?? (onStreet && ctl.spot())
    if (!person) {
      if (!menu.hidden) hide()
      show(true)
      return
    }
    hide()
    endTrip()
    ctl.jump(locals.watch(person, recall(), ctl.time))
    watch.textContent = '返回'
    stop.textContent = '返回'
    stop.title = 'N　回到原来的位置'
    status.textContent = person.home.name + '　·　' + lives[person.home.activity][0] + '　·　拖动环顾　M 看这家的一天'
    notice.hidden = false
    canvas.focus()
  }
  function deck() {
    if (!boat?.active) return
    ctl.jump(boat.changeDeck())
    deckButton()
    canvas.focus()
  }
  function deckButton() {
    stepIn.hidden = false
    stepIn.textContent = boat.deck === '船头' ? '去后甲板' : '去船头'
    stepIn.title = 'E　切换船头与后甲板'
  }
  function excursion(stage, hike = false) {
    const leg = (hike ? boat.hike : boat.legs)[stage]
    if (!leg) return board(boat)
    hide()
    endTrip()
    trip = leg
    begin(trip.path, trip.look)
  }
  function dockFerry() {
    const landing = disembark()
    ctl.jump(landing)
    position = landing.position
    if (boat.near(position)) {
      trip = { kind: 'island', label: '沖の島', stage: -1, path: [position] }
      arrive()
    }
    canvas.focus()
  }
  function transport() {
    if (boat?.active) return dockFerry()
    if (aboard()) return endTrip()
    if (!ticket.hidden) return hide()
    hide()
    endTrip()
    const p = position ?? walk.views[0].position
    if (train) tramFare(train, train.near(p))
    if (bus) {
      const { line, from } = bus.near(p)
      busFare(line, from)
    }
    if (lift) tramway.textContent = '雲路　·　往 ' + lift.line.stops[1 - lift.near(p)].name
    if (boat) {
      const i = boat.near(p)
      const q = boat.line.calls[i]
      sailing.textContent = '風待丸　·　往 ' + boat.line.stops[1-i].name + '　' + timeLabel(q.end-q.leave+1.61)
      tour.hidden = !i
      if (trail) trail.hidden = !i
    }
    ticket.hidden = false
  }
  function board(vehicle, line, from, to) {
    if (!vehicle) return
    if (boat?.active) return dockFerry()
    if (aboard()) return endTrip()
    hide()
    endTrip()
    if (ctl.paused) { ctl.pause(); pause.textContent = '暂停' }
    const p = position ?? walk.views[0].position
    ctl.jump(vehicle === train ? train.board(from, to) : vehicle === bus ? bus.board(line, from, to) : vehicle.board(p))
    stop.textContent = '直接到站'
    stop.title = 'V　到站下车'
    travel.textContent = '下车'
    if (boat?.active) {
      stop.textContent = '直接靠岸'
      stop.title = 'F　到港下船'
      travel.textContent = '下船'
      deckButton()
    }
    notice.hidden = false
    canvas.focus()
  }
  function disembark() {
    if (seats.current) screen.reset()
    const landing = lift?.land() ?? train?.land() ?? bus?.land() ?? boat?.land() ?? locals.leave() ?? seats.leave()
    if (landing) {
      if (travel) travel.textContent = '乘车'
      watch.textContent = '街坊'
      stop.textContent = '结束'
      stop.title = '结束路线'
      nextLeg.hidden = stepIn.hidden = true
      notice.hidden = true
      ctl.invalidate()
    }
    return landing
  }
  function endTrip() {
    if (post?.active) post.close()
    shelf?.close()
    cats?.clear()
    const landing = disembark()
    if (landing) ctl.jump(landing)
    guide = null
    fork.hidden = true
    progress = false
    status.title = ''
    nextLeg.hidden = stepIn.hidden = true
    erase?.()
    erase = null
    notice.hidden = true
    ctl.invalidate()
  }
  function changeSky() {
    weather = skyKeys[(skyKeys.indexOf(weather) + 1) % skyKeys.length]
    returnSky = undefined
    if (ctl.festival?.live && weather !== 'night' && weather !== 'indigo') return lightShow()
    sun.textContent = skies[weather][0]
    ctl.weather(weather)
  }
  const dock = frameWrap.parentNode
  const theater = el(document.body, 'dialog', 'townTheater')
  function toggle() {
    if (st.player) return
    if (theater.open) {
      dock.append(frameWrap)
      theater.close()
      enter.textContent = '沉浸'
    } else {
      theater.append(frameWrap)
      theater.showModal()
      enter.textContent = '工作台'
    }
    canvas.focus()
    st.size()
  }
  theater.addEventListener('cancel', e => {
    e.preventDefault()
    if (screen.minimize()) return
    if (post?.active) return post.close()
    if (shelf?.active) return shelf.close(true)
    if (!menu.hidden || !ticket.hidden || (cats && !cats.book.hidden)) hide()
    else if (seats.current) endTrip()
    else toggle()
  })
  function takeOver() {
    if (shelf?.active) shelf.close()
    if (!guide) return
    guide = null
    status.textContent = '沿橘色路标前往 ' + trip.label
  }
  canvas.addEventListener('pointerdown', takeOver, { signal })
  window.addEventListener('keydown', e => {
    if (e.ctrlKey || e.altKey || e.metaKey || e.repeat || e.target.matches('input,textarea,select,[contenteditable]')) return
    if (document.querySelector('dialog[open]:not(.townTheater)')) return
    if (cars.active) return
    if (screen.enlarged) {
      if (e.code === 'Escape') { e.preventDefault(); screen.minimize() }
      return
    }
    if (host.classList.contains('townPhoto') && e.code !== 'KeyP') host.classList.remove('townPhoto')
    if (e.code === 'KeyQ' && ctl.partner) ctl.partner.wave()
    else if (e.code === 'KeyC' && st.player && ctl.partner) ctl.partner.call()
    else if (e.code === 'KeyK') screen.visit()
    else if (e.code === 'KeyE' && boat?.active) deck()
    else if (e.code === 'KeyE') screen.key()
    else if (e.code === 'KeyF' && boat && onStreet) board(boat)
    else if (e.code === 'KeyI' && post?.toggle()) { /* postcard desk */ }
    else if (e.code === 'KeyI' && shelf) {
      if (!menu.hidden && selected) shelf.open(houses.get(selected.id))
      else shelf.toggle()
    }
    else if (e.code === 'Space' && seats.current?.cinema) screen.toggle()
    else if (e.code === 'KeyM' && st.showMap && !e.shiftKey) st.showMap()
    else if (e.code === 'KeyM') show()
    else if (e.code === 'KeyN') visit()
    else if (e.code === 'KeyJ') cats?.show()
    else if (e.code === 'KeyT') changeSky()
    else if (e.code === 'KeyY' && viewing) lightShow()
    else if (e.code === 'KeyR') board(lift)
    else if (e.code === 'KeyV') transport()
    else if (e.code === 'KeyO') sound.click()
    else if (e.code === 'KeyH') toggle()
    else if (e.code === 'KeyP') host.classList.toggle('townPhoto')
    else if (e.code === 'Escape' && !theater.open) {
      if (shelf?.active) shelf.close(true)
      else hide()
    }
    else if (/^Key[WASDG]$|^Arrow/.test(e.code)) takeOver()
    else return
    if (!e.code.startsWith('Arrow')) e.preventDefault()
  }, { signal })
  signal.addEventListener('abort', () => {
    if (theater.open) theater.close()
    theater.remove()
  }, { once: true })
  if (st.player) {
    enter.hidden = true
    frame.hidden = true
  } else if (options.has('walk')) toggle()
  let premiere = options.get('seat') === 'hoshinoza'
  let sailingNow = boat && !premiere && !options.has('parcel') && options.has('ferry')
  let hikingNow = boat?.hike.length && !sailingNow && !premiere && !options.has('parcel') && options.has('hike')
  const start = options.get('parcel'), goalId = options.get('to')
  let walkIn
  if (!premiere && start !== goalId && Object.hasOwn(streets.sites, start) && Object.hasOwn(streets.sites, goalId)) {
    const origin = around(start)
    if (Number.isFinite(origin.time[streets.sites[goalId][0]])) walkIn = origin.route(goalId)
  }
  let arrival = walkIn || (!premiere && (homesAlbum.find(v=>v.id===options.get('interior')) || parcelView(world, streets, walk, start)))
  return {
    get sky() { return skies[weather][0] },
    get destination() { return trip && (guide || erase) ? trip.label : '' },
    get ambience() { return sound.getAttribute('aria-pressed') === 'true' },
    toggleAmbience() { sound.click() },
    placeNames,
    routeOrigin(feet) {
      const entry = streetEntry(walk, streets, feet)
      return entry && around(entry)
    },
    mark(route) {
      endTrip()
      trip = route
      erase = waymarks(scene, route)
      notice.hidden = false
      status.textContent = '沿橘色路标前往 ' + route.label
      ctl.invalidate()
    },
    changeSky, show, hide, takeOver, transport, endTrip,
    get seated() { return seats.current },
    canPoint(feet) {
      return !!seats.near(feet) || !!shelf?.inReach(feet)
    },
    pointed(feet, hit) {
      if (!hit?.part || !onStreet || seats.current || aboard() || locals.current) return
      const seat = seats.near(feet, hit.part)
      if (seat) return { key: seat, label: '坐下', changeSeat: true, run: () => sit(seat) }
      const memory = shelf?.pointed(feet, hit)
      if (memory) return { key: memory, label: '查看', run: () => memory.label + '　' + memory.note }
    },
    update(game, feet, focus) {
      onStreet = game
      position = game ? feet : focus.toArray()
      cats?.update(game, feet)
      if (arrival && game) {
        const entry = arrival
        arrival = null
        requestAnimationFrame(() => {
          if (signal.aborted) return
          const id = options.get('parcel')
          if (walkIn) {
            trip = walkIn
            walkIn = null
            begin(trip.path)
          } else if (options.has('shelf') && world.keepsakes?.[id]) shelf.open(houses.get(id))
          else if (options.has('visit') && streets.visits.has(id)) {
            const [node, kind, label] = streets.sites[id]
            trip = { id, kind, label, path: [scenePoint(streets.nodes[node])] }
            followAisle()
          } else ctl.jump(entry)
        })
      }
      if (sailingNow && game) {
        sailingNow = false
        requestAnimationFrame(() => { if (!signal.aborted) board(boat) })
      }
      if (hikingNow && game) {
        hikingNow = false
        requestAnimationFrame(() => { if (!signal.aborted) excursion(boat.resume(feet), true) })
      }
      if (premiere && game) {
        premiere = false
        requestAnimationFrame(() => { if (!signal.aborted) screen.visit() })
      }
      const atLeisure = game && !locals.current && !guide && !aboard() &&
        menu.hidden && ticket.hidden && (!cats || cats.book.hidden)
      const shaft=game&&cars.sense(feet)
      carMenu.hidden=!shaft||!atLeisure||!!seats.current
      if(!carMenu.hidden){
        carFloor.textContent='电梯 · '+(shaft.level+1)+'F'
        carKeys.forEach((b,i)=>{b.hidden=i>=shaft.count||i===shaft.level})
      }
      post?.update(atLeisure && !seats.current && !shelf?.active, feet)
      screen.update(atLeisure && !shelf?.active && !post?.active, feet)
      shelf?.update(atLeisure && !seats.current && notice.hidden, feet, st.camera.getWorldDirection(shelfGaze))
      if (!game) takeOver()
      if (game && erase && !guide && trip) {
        const q = trip.path.at(-1)
        if (Math.hypot(feet[0] - q[0], feet[1] - q[1], feet[2] - q[2]) < 1.26) arrive()
      }
    },
    disembark,
    get projecting() { return screen.playing && !screen.enlarged },
    get dim() { return screen.dim },
    follow(dt, game, fast) {
      const elapsed = ctl.paused ? 0 : dt
      if (cars.active && game) return cars.tick(elapsed)
      const cablePose = lift?.tick(elapsed, fast)
      const trainPose = train?.tick(elapsed, fast)
      const busPose = bus?.tick(elapsed, fast)
      const ferryPose = boat?.tick(elapsed, fast)
      const ride = cablePose ?? trainPose ?? busPose ?? ferryPose
      if (ride && game) {
        if (!ride.seconds) {
          if (ferryPose) dockFerry()
          else ctl.jump(disembark())
          return
        }
        const label = (ride.label ?? ride.stop.name) + '　' + Math.ceil(ride.seconds) + ' 秒　·　拖动环顾　Shift 加速'
        if (status.textContent !== label) status.textContent = label
        return ride
      }
      if (seats.current && game) return { feet: seats.current.position, cabin: true, stationary: true }
      if (locals.current && game) return ctl.align(dt)
      if (!guide || !game || dt <= 0) return
      const pose = guide(dt, fast ? 5.31 : 2.36)
      if (pose.stopped) {
        guide = null
        if (pose.remaining < .1) arrive()
        else status.textContent = '请继续步行至 ' + trip.label
      } else {
        const text = (progress ? trip.what + '　·　' : '') + trip.label + '　' + Math.ceil(pose.remaining) + ' m　·　WASD 接管'
        if (text !== status.textContent) status.textContent = text
      }
      return pose
    },
  }
}
