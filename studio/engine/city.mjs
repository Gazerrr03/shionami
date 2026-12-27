// Native city adapter for the existing viewport. Blobs store interleaved
// position/UV/pigment and an index block. Each visible kit gets one draw.
import * as T from 'three'
import { seating } from './city-cinema.mjs'
import { publicPaths } from './city-path.mjs'
import { buses } from './city-bus.mjs'
import { cityWalk, walkWithBins } from './city-walk.mjs'
import { ropeway, railway, withPlatforms, ferry } from './city-ride.mjs'
import { cityMotion } from './city-motion.mjs'
import { expressions } from './city-greetings.mjs'
import { sternWake } from './city-wake.mjs'
import { trafficGlass, millPool } from './city-mirrors.mjs'
import { springs, riverLife } from './city-springs.mjs'
import { hanabi } from './city-hanabi.mjs'
import { beacon } from './city-beacon.mjs'
import { lensPass } from './city-lens.mjs'
import { cityArt, skies } from './city-art.mjs'
import { cityAwareness } from './city-awareness.mjs'
import { soundscape } from './city-sound.mjs'
import { neighbours } from './city-life.mjs'
import { cityCompanion } from './city-companion.mjs'
import { cityUI } from './city-ui.mjs'

const axes = new T.Matrix4().makeRotationX(-Math.PI / 2)
const rotation = new T.Euler()
const scale = new T.Vector3()
function matrix(out, rec, [x, y, z, a, b, c] = [rec[1], rec[2], rec[3], 0, 0, rec[4]]) {
  // Blender XYZ Euler = Rz Ry Rx
  return out.makeRotationFromEuler(rotation.set(a, b, c, 'ZYX')).scale(scale.set(rec[5], rec[6], rec[7]))
    .setPosition(x, y, z).premultiply(axes)
}

function kitGeometry(spec, buffers, id) {
  const [pack, start, vertices, triangles, box] = spec
  const blob = buffers.get(pack)
  const end = start + vertices * 24
  if (end + triangles * 12 > blob.byteLength) throw Error('城镇缓存不完整，请重新生成 ' + pack)
  const info = new T.InterleavedBuffer(new Float32Array(blob, start, vertices * 6), 6)
  const rgb = new Uint8Array(vertices * 4)
  const input = new Uint32Array(blob, start, vertices * 6)
  const output = new Uint32Array(rgb.buffer)
  for (let i = 0; i < vertices; i++) output[i] = input[i * 6 + 5]
  if (id.endsWith('/far')) {
    for (let i = 3; i < rgb.length; i += 4) if (rgb[i] === 18) rgb[i] = 27
  }
  // The lower shopfront has two real bays on the facade. Its glass gets
  // an independent late alpha pass close to the eye, so the stock remains
  // visible and stems, gates, shoji and light boxes keep correct occlusion.
  const house = id.startsWith('house/home/')
  const portal = id.startsWith('door/civic-') || id==='panel/veranda' || id==='door/glass'
  const display = /^house\/(shop|civic|home)\/\d+\/shell$/.test(id)
  const shop = id.startsWith('rooms/store-') || id.startsWith('tenant/') || id.startsWith('case/')
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.InterleavedBufferAttribute(info, 3, 0))
  g.setAttribute('uv', new T.InterleavedBufferAttribute(info, 2, 3))
  g.setAttribute('pigment', new T.BufferAttribute(rgb, 4, true))
  g.setIndex(new T.BufferAttribute(new Uint32Array(blob, end, triangles * 3), 1))
  g.boundingBox = new T.Box3(new T.Vector3().fromArray(box), new T.Vector3().fromArray(box, 3))
  g.boundingSphere = g.boundingBox.getBoundingSphere(new T.Sphere())
  if (id.startsWith('tanabata/streamer')) {
    // Each strip is pinned to the same split bamboo hoop in local Z.
    for (let i=3;i<rgb.length;i+=4) rgb[i]=37
  }
  if (shop) {
    for (let i = 3; i < rgb.length; i += 4) rgb[i] += 64
  }
  const tank = id.startsWith('tide/oki/window-')
  if (id.startsWith('tide/oki/submerged-') || /^waterlife\/(fish|jelly)/.test(id)) {
    g.userData.tank = true
    const offset = id.startsWith('waterlife/fish') ? 64 : id.startsWith('waterlife/jelly') ? 128 : 0
    for (let i = 3; i < rgb.length; i += 4) rgb[i] += offset
  }
  const lantern = id === 'tide/beacon/lantern'
  const bells = id === 'windhall/porch' || id === 'ashiyu/chimes' || id === 'hiyori/bench'
  if (bells) {
    // The blue waves, cherry petals and fish are enamel, fixed to the glass.
    for (let i=3; i<rgb.length; i+=4) if (rgb[i]===21) rgb[i]=36
  }
  const cases = id.startsWith('tenant/')
  if (display || portal || tank || lantern || bells || cases) {
    const face = g.index.array, windows = []
    const xyz = info.array
    for (let i=0; i<face.length; i+=3) {
      const j = face[i]
      const tag = rgb[j*4+3]
      if (cases) {
        if (tag === 64+26) windows.push(j,face[i+1],face[i+2])
        continue
      }
      if (bells) {
        if (tag===26 && xyz[j*6+3] > 8) windows.push(j,face[i+1],face[i+2])
        continue
      }
      if (tag !== 18 && tag !== 23) continue
      if (lantern) {
        windows.push(j,face[i+1],face[i+2])
        continue
      }
      if (!display && !tank && !portal) continue
      if (!display && (Math.abs(xyz[face[i+1]*6+1]-xyz[j*6+1])>.01 ||
          Math.abs(xyz[face[i+2]*6+1]-xyz[j*6+1])>.01)) continue
      windows.push(j,face[i+1],face[i+2])
    }
    if (windows.length) {
      for (const j of new Set(windows)) rgb[j*4+3] += cases ? -62 : bells ? 9 : lantern ? 16 : house ? 20 : 10
      const glass = new T.BufferGeometry()
      glass.setIndex(windows)
      for (const attr of ['position','uv','pigment']) glass.setAttribute(attr,g.getAttribute(attr))
      glass.boundingBox = g.boundingBox
      glass.boundingSphere = g.boundingSphere
      g.userData.panes = glass
      g.userData.bells = bells
    }
  }
  return g
}

const columns = {
  terrain: 'terrain water backdrop coast woods thicket',
  roads: 'roads street transit transport tram',
  parcels: 'trees medium treeFar outline garden petals',
  shell: 'shell trim far landmark doors sign',
  covers: 'covers ridge',
  furniture: 'furniture props craft',
  detail: 'detail walkers people flags birds boats',
  contours: '',
}
const owners = Object.fromEntries(Object.entries(columns).flatMap(([name, list]) => list.split(' ').map(l => [l, name])))
// Ranges use the bind pivot, identical for all LODs of a house or tree.
// A high viewpoint therefore has the lowest cost per building.
const ranges = {
  far: [163], shell: [0, 163], covers: [0, 163], trim: [0, 93], ridge: [0, 51],
  doors: [0, 163], sign: [0, 69], furniture: [0, 24], props: [0, 44],
  trees: [0, 20], medium: [20, 73], treeFar: [73, 255], outline: [255],
  woods: [0, 180], thicket: [180], garden: [0, 68], petals: [0, 28],
  people: [0, 64], walkers: [0, 87], flags: [0, 154], birds: [0, 422],
  transport: [0, 143], transit: [0, 285], tram: [0, 550], craft: [0, 134],
  detail: [0, 102], street: [0, 149],
}
const expanded = new Set(['terrain', 'roads', 'landmark', 'backdrop', 'water', 'coast', 'detail', 'craft', 'street', 'boats'])
const noShadow = new Set(['water', 'petals', 'backdrop', 'coast', 'birds', 'thicket', 'outline'])
const houseParts = new Set(['far', 'covers', 'shell', 'doors', 'trim', 'ridge'])
const v3 = new T.Vector3()
function prepare(world, buffers, art, motion, groups, wake) {
  const batches = new Map(), geometry = new Map()
  const add = (rec, layer, id) => {
    const key = layer + '|' + id
    let group = batches.get(key)
    if (!group) {
      const rig = world.expressionRigs?.[id]
      // The crowd and the bus may share a face. Keep instance buffers distinct.
      const source = rig ? key : id
      if (!geometry.has(source)) geometry.set(source, kitGeometry(world.meshes[id], buffers, id))
      const g = geometry.get(source)
      const [lo = 0, hi = Infinity] = id==='panel/veranda' ? ranges.doors : id.startsWith('roji/') ? [0, 44] : ranges[layer] ?? []
      const surveyed = expanded.has(layer) || (rec[1]===0 && rec[2]===0 && rec[3]===0 && !rec[10])
      const extra = surveyed ? g.boundingSphere.radius : 0
      group = { id, layer, g, rig, items: [], visible: [], moving: !!rig,
        surveyed, min: lo ** 2, max: (hi + extra) ** 2, shell: houseParts.has(layer) }
      batches.set(key, group)
    }
    const m = matrix(new T.Matrix4(), rec)
    const s = group.g.boundingSphere.clone().applyMatrix4(m)
    const animate = motion.bind(rec)
    group.moving ||= !!animate
    group.items.push({ rec, m, s, animate, center: group.surveyed ? s.center : new T.Vector3(rec[1], rec[3], -rec[2]) })
  }
  for (const rec of world.instances) {
    if (wake && rec[10] === 'liner#wake') continue
    const layer = rec[8], id = rec[0]
    if (layer === 'woods' && id.startsWith('copse/')) {
      const simple = id+'/outline'
      add(rec, 'thicket', world.meshes[simple] ? simple : id)
      add(rec, 'woods', id)
    } else {
      add(rec, layer, id)
      if (layer === 'treeFar' || layer === 'woods') {
        const outline = id.slice(0, id.lastIndexOf('/')) + '/outline'
        add(rec, layer === 'woods' ? 'thicket' : 'outline', outline)
      }
    }
  }
  for (const group of batches.values()) {
    const { id, layer, g, items } = group
    if (group.rig) group.poses = expressions(g,group.rig,items)
    const shader = group.rig ? art.resident : id === 'shioji/roof' ? art.canopy : g.userData.tank ? art.tank : id.endsWith('/pool-surface') ? art.surface : art.material
    const mesh = new T.InstancedMesh(g, shader, items.length)
    mesh.name = id
    mesh.userData = { layer: owners[layer], label: id }
    mesh.visible = mesh.frustumCulled = mesh.matrixAutoUpdate = false
    mesh.receiveShadow = true
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    if (layer === 'shell' || layer === 'landmark') mesh.customDepthMaterial = art.windowDepth
    groups[owners[layer]].add(mesh)
    if (g.userData.panes) {
      const glass = group.glass = new T.InstancedMesh(g.userData.panes, art.glass, items.length)
      // Hang the translucent shells in front of the glazed shop bay.
      if (g.userData.bells) glass.renderOrder = 2
      glass.name = id + '/show-window'
      glass.userData = mesh.userData
      glass.visible = glass.frustumCulled = glass.matrixAutoUpdate = false
      glass.instanceMatrix.setUsage(T.DynamicDrawUsage)
      mesh.parent.add(glass)
    }
    group.mesh = mesh
  }
  return Array.from(batches.values())
}

function display(st, city, signal, callbacks) {
  const { scene, camera, renderer, canvas } = st
  const { world, buffers, textures } = city
  const groups = Object.fromEntries(Object.keys(columns).map(k => [k, new T.Group()]))
  groups.contours.visible = false
  scene.add(...Object.values(groups))
  const motion = cityMotion(world, !!st.vista)
  const lift = ropeway(world), train = railway(world), bus = buses(world, city.streets)
  const seats = seating(world), boat = ferry(world)
  if (bus) for (const line of bus.lines) for (const stop of line.stops) {
    const info = city.streets.sites[stop.id]
    // Keep the original graph node, show both the line and the local stop name.
    info[2] = line.name + ' · ' + stop.name + ' 巴士站'
  }
  const locals = neighbours(world, city.streets, motion)
  const audio = soundscape(world, city.walk, motion, camera, signal, city.assets)
  let weather = 'azur'
  const art = cityArt(st, world, textures, signal, city.walk, motion)
  if (!st.vista) lensPass(st,signal,art.material.uniforms,() => !!seats.current?.cinema)
  const festival = world.meshes['matsuri/boardwalk'] && hanabi(st, groups.detail, art.material.uniforms, audio, signal)
  const steam = springs(world, groups.detail, art.material.uniforms, signal)
  const brook = riverLife(st, world.seseragi, groups.detail, art.material.uniforms, signal)
  const sweep = beacon(world,groups.shell,art.material.uniforms,signal)
  const wake = sternWake(boat,world,groups.detail,art,signal)
  const batches = st.vista ? [] : prepare(world, buffers, art, motion, groups, wake)
  const stereo = st.vista && {
    motion: { bind:motion.bind, hasWake:!!wake }, material:art.material, uniforms:art.material.uniforms,
    hidden:rec => !!locals.current && locals.owners.get(rec) === locals.current,
    get time() { return time }, get weather() { return weather }, get paused() { return paused },
  }
  if (stereo) st.vista.bind(stereo)
  const reflections = trafficGlass(renderer,art,batches,signal)
  const pool = millPool(renderer,art,batches,signal,world.seseragi)
  const frustum = new T.Frustum(), view = new T.Matrix4()
  const nullFeet = [0, 3000, 0]
  let paused = false, force = true, time = 0, elapsed = 0, movingDoor = false
  const partner = callbacks.companion && cityCompanion(st, city.walk, callbacks.companion, signal,
    callbacks.face, art.material.uniforms, () => { force = true }, {
      snapshot: cityAwareness(city), sky: () => skies[weather][0], seated: () => !!seats.current,
      hit: ray => pick(ray, false, Infinity),
    })
  const ui = cityUI(st, city, signal, {
    partner,
    ...callbacks,
    lift, train, bus, boat, audio, locals, seats, festival, keys: motion.keys, cars: motion.cars, spot,
    get time() { return time },
    align(dt) {
      const instant = paused ? time : time + elapsed + dt
      motion.update(instant, lift?.time, train?.time, bus?.clocks, boat?.time)
      return locals.follow(instant)
    },
    get paused() { return paused },
    weather(key) { weather = key; motion.setTime(key, time); art.weather(key); force = true },
    pause() { force = true; return paused = !paused },
    invalidate() { force = true },
  })
  function update(dt, dirty, game, feet, focus) {
    elapsed += dt
    const reset = force || dirty
    if (reset) camera.updateMatrixWorld()
    const room = seats.current?.cinema
    const dimming = art.dim(ui.dim, dt, room)
    const riding = room ? 'cinema' : boat?.active ? 'ferry' : train?.active ? 'rail' : lift?.active ? 'lift' : bus?.active ? 'bus'
      : seats.current || locals.current?.seated ? 'seat' : ''
    audio.update(game, feet, weather, riding, paused, train?.time, time)
    // A seat lowers the player's virtual eye and occupies solid geometry.
    // Keep the partner at the last walkable approach without ending the mic,
    // replacing the chat session or trying to pathfind through the seat.
    const pauseHere = riding === 'seat' && seats.approach
    const companionFeet = partner?.update(paused ? 0 : dt, pauseHere || feet,
      game && (!riding || !!pauseHere) && !locals.current && !motion.cars.active)
    if (stereo) {
      stereo.companion = companionFeet
      stereo.changed = force || stereo.resident !== locals.current
      stereo.resident = locals.current
    }
    // The auditorium is enclosed. On a still view only the film needs refresh.
    if (room && !reset) {
      if (!paused) time += elapsed
      elapsed = 0
      return ui.projecting || dimming
    }
    if (!reset && ((paused && !movingDoor) || elapsed < 1 / 62)) return false
    movingDoor = false
    if (!paused) time += elapsed
    const delta = elapsed
    elapsed = 0
    motion.update(time, lift?.time, train?.time, bus?.clocks, boat?.time)
    if (reset) {
      frustum.setFromProjectionMatrix(view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))
      ui.update(game, feet, focus)
    }
    art.update(time, game, focus, force, groups.contours.visible)
    festival?.update(time)
    steam?.(camera)
    brook?.(camera)
    sweep?.()
    wake?.(camera)
    if (stereo) {
      force = false
      return true
    }
    const eye = camera.position
    const close = !groups.covers.visible && groups.shell.visible
    for (const group of batches) {
      if (!reset && !group.moving) continue
      const { mesh, g, items, min, max, layer, visible } = group
      let count = 0, glazing = 0, cast = false
      const cut = close && group.shell
      const high = cut && layer !== 'far' && layer !== 'ridge' ? 318 ** 2 : max
      const low = cut && layer === 'far' ? 318 ** 2 : min
      if (mesh.parent.visible) {
        for (const it of items) {
          const { animate, rec, m, s } = it
          if (room && rec[9] !== seats.house.id && it.center.distanceToSquared(eye) > (s.radius+32) ** 2) continue
          if (locals.current && locals.owners.get(rec) === locals.current) continue
          const p = animate?.center
          const center = p ? v3.set(p[0], p[2], -p[1]) : it.center
          const d = eye.distanceToSquared(center)
          if (d < low || d >= high) continue
          if (animate) {
            matrix(m, rec, animate(time, game ? feet : nullFeet, delta, companionFeet))
            if (animate.moving) movingDoor = true
            s.copy(g.boundingSphere).applyMatrix4(m)
          }
          const near = d < 32 * 32 || (s.radius > 5 && d < (s.radius + 16) ** 2)
          if (!near && !frustum.intersectsSphere(s)) continue
          if (!game || near || d < (s.radius + 57) ** 2) cast = true
          if (group.glass && (layer === 'landmark' || d < 25**2)) group.glass.setMatrixAt(glazing++, m)
          if (it.gesture) it.gesture(group.poses, count, time, m, eye, city.walk.address)
          mesh.setMatrixAt(count, m)
          visible[count++] = it
        }
      }
      if (group.glass) {
        const glass = group.glass
        glass.visible = glazing > 0
        glass.count = glazing
        if (glazing) {
          glass.instanceMatrix.clearUpdateRanges()
          glass.instanceMatrix.addUpdateRange(0, glazing*16)
          glass.instanceMatrix.needsUpdate = true
        }
      }
      visible.length = count
      mesh.visible = count > 0
      mesh.count = count
      if (count) {
        mesh.castShadow = cast && !noShadow.has(layer) && mesh.material !== art.canopy
        if (group.poses) {
          group.poses.clearUpdateRanges()
          group.poses.addUpdateRange(0,count*4)
          group.poses.needsUpdate = true
        }
        mesh.instanceMatrix.clearUpdateRanges()
        mesh.instanceMatrix.addUpdateRange(0, count * 16)
        mesh.instanceMatrix.needsUpdate = true
        mesh.boundingSphere = null
      }
    }
    if (game && !renderer.xr.isPresenting) {
      reflections?.(eye,frustum,time,force)
      pool?.(camera,frustum,time,force)
    } else {
      art.material.uniforms.mirrorCenter.value.w = 0
      art.material.uniforms.poolLevel.value = -1000
    }
    force = false
    return true
  }

  // Intersect sorted, transformed bounding spheres first. A mouse hover over the
  // harbour should never ray-test every leaf of the surrounding forest.
  const probe = new T.Mesh(undefined, art.material)
  const target = new T.Vector3()
  function pick(raycaster, groundOnly, limit) {
    if (st.vista) return st.vista.pick(raycaster, groundOnly, limit)
    const targets = []
    for (const { visible, mesh, layer } of batches) {
      if (!mesh.visible || layer === 'water' || layer === 'backdrop') continue
      if (groundOnly && layer !== 'terrain' && layer !== 'roads') continue
      for (const it of visible) {
        if (raycaster.ray.intersectSphere(it.s, target)) {
          const distance = Math.max(0, raycaster.ray.origin.distanceTo(it.s.center) - it.s.radius)
          if (distance <= raycaster.far) targets.push({ it, mesh, distance })
        }
      }
    }
    targets.sort((a, b) => a.distance - b.distance)
    const hits = []
    let best
    for (const { it, mesh, distance } of targets) {
      if (best && distance > best.distance) break
      probe.geometry = mesh.geometry
      probe.matrixWorld.copy(it.m)
      hits.length = 0
      probe.raycast(raycaster, hits)
      for (const h of hits) {
        if (h.point.y <= limit && (!best || h.distance < best.distance)) best = { ...h, object: mesh, part: it.rec }
      }
    }
    return best
  }
  // A visit begins with someone in the street, not a schematic marker.
  // Confirm the line of sight so a person behind a wall cannot be selected.
  const gaze = new T.Raycaster()
  function spot() {
    const choices = []
    for (const person of locals.people) {
      if (!person.home) continue
      const point = new T.Vector3(...person.location(time).point)
      const distance = camera.position.distanceTo(point)
      if (distance > 23 || distance < .07) continue
      const clip = point.clone().project(camera)
      if (Math.abs(clip.x) > .95 || Math.abs(clip.y) > .96 || clip.z > 1 || clip.z < -1) continue
      const offset = Math.hypot(clip.x, clip.y*.72)
      choices.push({ person, point, distance, score: distance + offset*15 })
    }
    for (const { person, point, distance } of choices.sort((a,b) => a.score-b.score).slice(0,6)) {
      gaze.set(camera.position, point.sub(camera.position).normalize())
      gaze.far = distance + .22
      const hit = pick(gaze, false, Infinity)
      if (!hit || hit.distance >= distance - .146 || locals.owners.get(hit.part) === person) return person
    }
  }
  let calls, triangles
  function afterRender() {
    const info = renderer.info.render
    // Keep inspection data out of the game view while exposing it in the DOM.
    const raw = st.vista?.stats
    const submissions = info.calls + (raw?.draws || 0), faces = info.triangles + (raw?.triangles || 0)
    if (calls !== submissions) canvas.dataset.draws = String(calls = submissions)
    if (triangles !== faces) canvas.dataset.triangles = String(triangles = faces)
    if (raw) {
      canvas.dataset.streetTriangles = String(raw.triangles)
      canvas.dataset.streetShadow = String(raw.shadowTris)
    }
  }
  return { ui, partner, groups, update, pick, afterRender, follow: ui.follow, disembark: ui.disembark,
    get together() { return partner?.walking },
    get riding() { return boat?.active ? '風待丸 · ' + boat.deck : lift?.active ? '雲路' : train?.active ? '汐風電鉄' : bus?.name ?? locals.current?.home?.name
      ?? (seats.current?.cinema ? '星の座' : seats.current?.piano ? '街角钢琴' : seats.current ? '休息中' : null) } }
}

export async function loadCity(host, signal, assets = '/kazemachi/', compact = false) {
  const progress = document.createElement('div')
  progress.className = 'cityLoading'
  progress.textContent = '風待町　·　正在读取街区和地形'
  host.append(progress)
  try {
    const get = async name => {
      const r = await fetch(assets + name, { signal })
      if (!r.ok) throw Error('无法读取城市组件 ' + name)
      return r
    }
    const json = key => get(key + '.json').then(r => r.json())
    const [world, streets, navigation] = await Promise.all([
      json('world'), json('streets'), compact ? compact(get) : json('navigation'),
    ])
    signal.throwIfAborted()
    const buffers = new Map(), textures = {}
    const kits = new Set(Object.values(world.meshes).map(m => m[0] + '.kz'))
    const queue = [...(compact ? [] : kits),
      'sora.png', 'yoizora.png', 'surfaces.png', 'lettering.png', 'ripples.png']
    const total = queue.length
    let done = 0
    async function worker() {
      for (let next; (next = queue.shift());) {
        const r = await get(next)
        const id = next.split('.')[0]
        if (next.endsWith('.png')) {
          const image = await createImageBitmap(await r.blob(), { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' })
          const t = new T.Texture(image)
          t.name = id
          t.colorSpace = T.SRGBColorSpace
          t.wrapS = T.RepeatWrapping
          t.wrapT = (id === 'sora' || id === 'yoizora') ? T.ClampToEdgeWrapping : T.RepeatWrapping
          t.anisotropy = id === 'lettering' ? 8 : 2
          t.needsUpdate = true
          textures[id] = t
        } else buffers.set(id, await r.arrayBuffer())
        progress.textContent = '風待町　·　装配街区　' + ++done + ' / ' + total
      }
    }
    await Promise.all([worker(), worker(), worker()])
    signal.throwIfAborted()
    progress.textContent = '風待町　·　正在连接巷道、楼梯和住户'
    const walk = compact ? walkWithBins(world, navigation) : cityWalk(world, navigation)
    return { world, assets, streets: publicPaths(world, withPlatforms(world, streets)), buffers, textures, walk,
      attach(st, callbacks) { return display(st, this, signal, callbacks) } }
  } finally {
    progress.remove()
  }
}
