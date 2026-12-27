// Local, user-activated ambience. All sources live in the town's metre grid.
// On headphones, the nearest vehicle and shop stay in place as the player turns.
import { sample, pestle } from './city-motion.mjs'

const saturate = x => Math.max(0, Math.min(1, x))
const quiet = d => { const t = saturate(1 - d); return t*t*(3 - 2*t) }
const set = (param, v, now, time = .16) => param.setTargetAtTime(v, now, time)

// A droplet excites the same irregular ceramic modes at every impact.
// Use the Web Audio clock for decay tails, independent of the frame rate.
function waterDrop(context, filter, delay, pan, level, shape) {
  const t = context.currentTime + .014 + delay
  const p = context.createStereoPanner()
  p.pan.value = Math.min(.87, Math.max(-.87,pan))
  p.connect(filter)
  for (const [hz, power, tail] of [[1127,.131,1.28],[1973,.054,1.58],[3356,.036,.383],[5829,.019,.084],[534+shape*430,.112,.095]]) {
    const o = context.createOscillator()
    const g = context.createGain()
    const tone = hz*(1 + .007*shape)
    o.frequency.setValueAtTime(tone, t)
    if (tail<.12) o.frequency.exponentialRampToValueAtTime(tone*1.72, t+.039)
    g.gain.setValueAtTime(0,t)
    g.gain.linearRampToValueAtTime(level*power,t+.0023)
    g.gain.exponentialRampToValueAtTime(.000005,t+tail)
    o.connect(g).connect(p)
    o.start(t)
    o.stop(t+tail+.012)
  }
}

function mortar(context, filter, brightness, pan, level) {
  const t = context.currentTime + .008
  const point = context.createStereoPanner()
  point.pan.value = Math.min(.9, Math.max(-.9,pan))
  point.connect(filter)
  // Short attack, changing modes for chestnut, iron band and the heavier stone.
  for (const [freq, amp, duration] of [[94,.131,.318],[214,.172,.226],[571,.139,.142],
                                      [1443,.071,.108],[2368,.046,.097],[3279,.026,.03]]) {
    const ch = context.createOscillator(), v = context.createGain()
    const f = freq * brightness
    ch.frequency.setValueAtTime(f*1.25,t)
    ch.frequency.exponentialRampToValueAtTime(f,t+.01)
    v.gain.setValueAtTime(0,t)
    v.gain.linearRampToValueAtTime(amp*level,t+.002)
    v.gain.exponentialRampToValueAtTime(.000001,t+duration)
    ch.connect(v).connect(point)
    ch.start(t)
    ch.stop(t+duration+.004)
  }
}

export function soundscape(world, walk, motion, camera, signal, assets = '/kazemachi/') {
  let context, ready, output, filter, data, cues, audible = false
  const beds = new Map()
  const engines = [...motion.actors.values()].filter(a => /^(service-|windbus-)/.test(a.id))
  const tram = motion.actors.get('shiosai-106')
  const liner = world.rides?.find(r => r.id === 'okinose')
  const launch = liner && motion.actors.get(liner.driver)
  const chimes = world.instances.filter(a => a[10].startsWith('chime-')).map(a => a.slice(1, 4))
  const wharves = world.precincts.filter(p => ['station', 'fish', 'square', 'matsuri'].includes(p.kind)).map(p => p.front)
  const coast = (tram?.points ?? []).filter((s, i) => i % 18 === 0).map(p => [p[1], p[2] - 12, 0])
  if (liner) for (const stop of liner.stops) coast.push(stop.exit)
  if (liner?.hike) {
    for (const leg of liner.hike) {
      for (const [x,y,z] of leg.path.filter((_,j) => j%12===0)) {
        if (z < 10) coast.push([x,y,0])
      }
    }
    chimes.push([-34,-551.683,4.51])
  }
  for (const bus of engines.filter(a => a.id === 'windbus-0')) {
    for (let i = 0; i < bus.points.length; i += 23) {
      const [t, x, y, z] = bus.points[i]
      coast.push([x + 18, y - 30, Math.max(0, z - 12)])
    }
  }
  const wheel = world.instances.find(a => a[10] === 'suisha')?.slice(1,4)
  const stamper = world.instances.filter(a => a[10].startsWith('usu-')).map(a => ({
    position: a.slice(1,4), index: Number(a[10].slice(4)), tick: null,
  }))
  const water = world.shiomi?.resonator
  let nextDrop = 0, drops = 0
  let thunder, listening = 0
  let lastFeet, lastStep = 0, phase = 0, foot = 0, lastMix = -1
  function volume() {
    if (context && output) set(output.gain, audible && !document.hidden ? .84 : 0, context.currentTime, .12)
  }
  document.addEventListener('visibilitychange', volume, { signal })
  signal.addEventListener('abort', () => {
    audible = false
    if (context) void context.close()
  }, { once: true })

  async function init() {
    const get = async name => {
      const r = await fetch(assets + 'umioto.' + name, { signal })
      if (!r.ok) throw Error('环境声文件不可用')
      return name === 'json' ? r.json() : r.arrayBuffer()
    }
    const [sheet, bytes] = await Promise.all([get('json'), get('wav')])
    data = await context.decodeAudioData(bytes)
    signal.throwIfAborted()
    cues = sheet
    output = context.createGain()
    output.gain.value = 0
    const dynamics = context.createDynamicsCompressor()
    dynamics.threshold.value = -10
    dynamics.ratio.value = 4
    dynamics.knee.value = 4
    dynamics.attack.value = .005
    dynamics.release.value = .22
    output.connect(dynamics).connect(context.destination)
    filter = context.createBiquadFilter()
    filter.type = 'lowpass'
    filter.Q.value = -.5
    filter.connect(output)
    for (const [name, [start, end, loop]] of Object.entries(sheet)) {
      if (!loop) continue
      const src = context.createBufferSource()
      src.buffer = data
      src.loopStart = start
      src.loopEnd = end
      src.loop = true
      const gain = context.createGain()
      gain.gain.value = 0
      const pan = context.createStereoPanner()
      src.connect(gain).connect(pan).connect(filter)
      src.start(0, start)
      beds.set(name, { src, gain: gain.gain, pan: pan.pan })
    }
  }
  async function toggle() {
    context ??= new AudioContext({ latencyHint: 'interactive', sampleRate: 48000 })
    await context.resume()
    try {
      await (ready ??= init())
    } catch (err) {
      ready = null
      throw err
    }
    audible = !audible
    volume()
    lastFeet = null
    return audible
  }
  function step(feet, now, inside) {
    const delta = lastFeet ? Math.hypot(...feet.map((x, i) => x - lastFeet[i])) : 0
    lastFeet = feet.slice()
    if (delta < .001 || delta > 2) return
    phase += delta
    if (phase < .848 || now - lastStep < .211) return
    phase = 0
    lastStep = now
    foot++
    const [a, b] = cues['step' + ((foot * 3) % 7)]
    const src = context.createBufferSource()
    src.buffer = data
    src.playbackRate.value = (inside ? .823 : .99) + .061*Math.sin(foot * 13.88)
    const volume = context.createGain()
    volume.gain.value = inside ? .269 : .344
    const pan = context.createStereoPanner()
    pan.pan.value = foot % 2 ? .113 : -.113
    src.connect(pan).connect(volume).connect(output)
    src.start(0, a, b - a)
  }

  // The visual clock supplies the arrival time at the current listener.
  // A small, reusable mono buffer provides a distant report with two
  // hillside reflections. Filter and pan use the same room as the waves.
  function report(x,y,z,radius,lift) {
    if (!audible || document.hidden || !listening || !filter) return
    const dx=x-camera.position.x, dy=y-camera.position.y, dz=z-camera.position.z
    const d=Math.hypot(dx,dy,dz)
    if(d>1330)return
    const level=listening*quiet(d/1330)*Math.min(1.28,radius/78)*Math.min(1.14,424/Math.max(1,d))
    const right=camera.matrixWorld.elements
    const pan=context.createStereoPanner()
    pan.pan.value=Math.max(-.88,Math.min(.88,(dx*right[0]+dz*right[2])/Math.max(d,1)))
    pan.connect(filter)
    const t=context.currentTime+.009
    const gain=context.createGain()
    gain.connect(pan)
    if(lift){
      const whine=context.createOscillator()
      const hz=601+radius*3.44
      whine.frequency.setValueAtTime(hz,t)
      whine.frequency.exponentialRampToValueAtTime(hz*1.74,t+.423)
      whine.frequency.exponentialRampToValueAtTime(hz*.47,t+1.43)
      gain.gain.setValueAtTime(0,t)
      gain.gain.linearRampToValueAtTime(.0081*level,t+.288)
      gain.gain.exponentialRampToValueAtTime(.00001,t+1.46)
      whine.connect(gain)
      whine.start(t)
      whine.stop(t+1.49)
      return
    }
    if(!thunder){
      const hz=context.sampleRate
      thunder=context.createBuffer(1,Math.ceil(hz*2.6),hz)
      const samples=thunder.getChannelData(0)
      let seed=4103
      for(const [delay,vol] of [[0,.97],[.186,.32],[.411,.223]]){
        let fog=0, wind=0, smoke=0
        for(let i=0, j=Math.round(hz*delay);j<samples.length;i++,j++){
          const t=i/hz
          seed=(Math.imul(seed,1664525)+1013904223)>>>0
          const v=seed/2147483648-1
          wind+=.147*(v-wind)
          fog+=.026*(wind-fog)
          smoke+=.0066*(fog-smoke)
          const thud=.492*Math.sin(294*t+5.81*(1-Math.exp(-29*t)))*Math.exp(-8.21*t)
          const crack=(v*.218+wind*1.063)*Math.exp(-41*t)
          const echo=(fog-smoke)*1.762*Math.exp(-2.762*t)+smoke*3.742*Math.exp(-1.996*t)
          samples[j]+=vol*Math.min(1,t*663)*(thud+crack+echo)
        }
      }
    }
    const rumble=context.createBufferSource()
    rumble.buffer=thunder
    rumble.playbackRate.value=1.26-radius*.00387
    gain.gain.value=.49*level
    rumble.connect(gain)
    rumble.start(t)
  }

  function update(game, feet, weather, riding, paused, trainClock, time) {
    if (!audible || document.hidden) return
    const now = context.currentTime
    const here = camera.position
    const insideTower = game && liner?.hike && Math.hypot(feet[0]-33,feet[2]-596) < 3.08
    const insideSchool = game && liner && Math.abs(feet[0]-86)<17.95 && feet[2]>556.28 && feet[2]<565.24
    const indoors = game && !riding && (insideTower || insideSchool || walk.address(feet[0], feet[2]))
    if (game && !riding) step(feet, now, indoors)
    else lastFeet = null
    for (const arm of stamper) {
      const tick = pestle(time,arm.index).count
      if (game && !paused && (!riding || riding==='seat') && arm.tick != null && tick === arm.tick+1) {
        const [x,y,z] = arm.position
        const d = Math.hypot(here.x-x, here.z+y, here.y-z)
        if (d < 23) {
          const right = camera.matrixWorld.elements
          const pan = ((x-here.x)*right[0] - (y+here.z)*right[2])/Math.max(1.4,d)
          const level = .743*quiet(d/23)/(1+d*.135)
          mortar(context,filter,arm.index === 0 ? .963 : 1.175,pan,level)
        }
      }
      arm.tick = tick
    }
    if (now - lastMix < .073) return
    lastMix = now
    const right = camera.matrixWorld.elements
    const find = (items, pose = p => p) => {
      let d = Infinity, pan = 0
      for (const item of items) {
        const p = pose(item)
        if (!p) continue
        const x = p[0] - here.x, y = -p[1] - here.z, h = p[2] - here.y
        const r = Math.hypot(x, y, h * .77)
        if (r >= d) continue
        d = r
        pan = (x*right[0] + y*right[2]) / Math.max(3., d)
      }
      return { d, pan }
    }
    const coastSide = find(coast), train = find(tram ? [tram.pose] : [])
    const bell = find(chimes), market = find(wharves), engine = find(engines, a => a.pose)
    const twilight = weather === 'indigo' || weather === 'night'
    const scale = riding === 'cinema' ? 0 : game ? (indoors ? .33 : riding ? .49 : 1) : .14
    listening = paused ? 0 : scale
    set(filter.frequency, indoors ? 1520 : riding ? 4220 : 12700, now)
    const blend = (name, level, pan = 0, speed = 1) => {
      const b = beds.get(name)
      set(b.gain, scale * level, now, .212)
      set(b.pan, Math.min(.9, Math.max(-.9, pan)), now)
      set(b.src.playbackRate, speed, now, .168)
    }
    const deck = riding === 'ferry'
    const ferry = find(launch ? [launch.pose] : [])
    const power = paused ? 0 : saturate((launch?.pose[5] || 0) / 7.2)
    const sea = deck ? 1 : quiet(coastSide.d / 117)
    const mill = find(wheel ? [wheel] : [])
    if (mill.d < 29) blend('shore', .366*quiet(mill.d/29), mill.pan*.685, 1.588)
    else blend('shore', deck ? .49+.11*power : .41*sea, deck ? 0 : coastSide.pan*.41, deck ? .836+.214*power : 1)
    blend('garden', (.19 - .11*sea) * (twilight ? .67 : 1))
    blend('summer', (twilight ? .182 : .013)*(1 - sea*.82))
    blend('gulls', sea * (twilight ? .021 : .083), coastSide.pan*.4)
    blend('market', .32*quiet(market.d/42) * (twilight ? .45 : 1), market.pan*.46)
    // Keep the engine rumble below the surf from the observation deck.
    const marine = deck || (ferry.d < engine.d && ferry.d < 46)
    if (marine) blend('bus', (deck ? .23 : .14*quiet(ferry.d/46))*(.31+.69*power), deck ? 0 : ferry.pan*.52, .52+.21*power)
    else blend('bus', (riding === 'bus' ? .63 : .31)*quiet(engine.d/37) * (paused ? .38 : 1), riding === 'bus' ? 0 : engine.pan*.88)
    if (water && !paused && game && !riding && now > nextDrop) {
      const bowl = find([water])
      if (bowl.d < 10.) {
        const shape = .5+.5*Math.sin(++drops*8.7831)
        const level = quiet(bowl.d/10)*.446
        waterDrop(context,filter,0,bowl.pan,level,shape)
        if (shape > .772) waterDrop(context,filter,.213+.115*shape,bowl.pan,level*.32,.43)
        nextDrop = now+.825+1.132*shape
      }
    }
    blend('chime', .204*quiet(bell.d/26), bell.pan*.78, here.z>510 ? .483 : 1)
    const t = tram && trainClock != null ? trainClock + tram.offset : 0
    const speed = tram && !paused ? saturate(Math.abs(sample(tram.points, t+.12)[4] - tram.pose[4]) / .9) : 0
    const onboard = riding === 'rail'
    blend('train', (onboard ? .94 : .49) * quiet(train.d/63) * speed, onboard ? 0 : train.pan*.84, .59 + .41*speed)
    blend('crossing', (onboard ? .034 : .161)*quiet(train.d/42)*speed, train.pan*.38)
  }
  return { toggle, update, report }
}
