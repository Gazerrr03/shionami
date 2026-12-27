// Port of studio/kazemachi/motion.py. Bind once to each rigid part and
// sample each actor's route once per tick, irrespective of the joint count.
const { sin, cos, PI, atan2, hypot, acos, min, max } = Math
const tau = 2 * PI

function checksum(name) {
  let bits = -1
  for (const byte of new TextEncoder().encode(name)) {
    bits ^= byte
    for (let i = 0; i < 8; i++) bits = (bits >>> 1) ^ ((bits & 1) ? 0xedb88320 : 0)
  }
  return (~bits) >>> 0
}

export function sample(path, seconds, target = []) {
  const period = path.at(-1)[0]
  const time = seconds - Math.floor(seconds / period) * period
  let lo = 0, hi = path.length - 1
  while (lo + 1 < hi) {
    const k = (lo + hi) >> 1
    if (path[k][0] <= time) lo = k
    else hi = k
  }
  const a = path[lo], b = path[hi]
  const u = (time - a[0]) / max(.000001, b[0] - a[0])
  for (let i = 1; i < a.length; i++) target[i - 1] = a[i] + u * (b[i] - a[i])
  return target
}

export function swell(t, speed) {
  const f = .26 + .74 * min(1, speed*.24)
  return [f*.077*sin(t*1.543), f*.009*sin(.736*t), f*.008*sin(.973*t)]
}

// The chest shot wheel turns at 10 r/min. Four pegs lift a follower to
// the edge of its tongue; after release the pestle falls under gravity.
const release = acos(.216/.299)
const stroke = .299*sin(release)
const drop = Math.sqrt(2*stroke/9.81)
const strike = release*3/PI + drop
export function pestle(t, index) {
  const cycle = t + .75*index
  const elapsed = cycle - 1.5*Math.floor(cycle/1.5)
  const falling = elapsed - release*3/PI
  const height = falling < 0 ? .299*sin(elapsed*PI/3) : max(0, stroke - 4.905*falling*falling)
  return { height, count: Math.floor((cycle-strike)/1.5) }
}

import { elevators } from './city-elevator.mjs'

export function cityMotion(world, compact = false) {
  const cars = elevators(world)
  // Build a common opening centre once. Both mirrored veranda leaves
  // observe the exact same approach, irrespective of their own pivots.
  const pairs = new Map()
  for (const [id,x,y,z,,,,,,lot] of world.instances ?? []) {
    if (id !== 'panel/veranda') continue
    const key = lot+'@'+z
    const first = pairs.get(key)
    pairs.set(key, first ? [(first[0]+x)/2,(first[1]+y)/2] : [x,y])
  }
  // Keep the public route for sound and ride timetables. The VR sampler
  // shares one tightly packed, double precision table per distinct path.
  const routes=new Map()
  function bindPath(name){
   if(routes.has(name))return routes.get(name)
   const rows=world.routes[name], n=rows.length, stride=rows[0].length
   const data=new Float64Array(n*stride)
   for(let j=0;j<n;j++){
    if(rows[j].length!==stride)throw Error('Mixed route dimensions')
    data.set(rows[j],j*stride)
   }
   const path={data,stride,last:(n-1)*stride}
   routes.set(name,path)
   return path
  }
  function sampleRoute(p,seconds,out){
   const d=p.data,k=p.stride,period=d[p.last]
   const time=seconds-Math.floor(seconds/period)*period
   let i=0,j=p.last/k
   while(i+1<j){
    const m=(i+j)>>1
    if(d[m*k]<=time)i=m
    else j=m
   }
   i*=k;j*=k
   const u=(time-d[i])/max(.000001,d[j]-d[i])
   for(let h=1;h<k;h++)out[h-1]=d[i+h]+u*(d[j+h]-d[i+h])
  }
  const actors = new Map(world.actors.map(a => [a.id, { ...a, points: world.routes[a.path], pose: [] }]))
  const roster = Array.from(actors.values())
  if (compact) for (const actor of roster) actor.curve = bindPath(actor.path)
  // All public clocks read the same time. Changing light resets only the
  // time on their hands, never the position of a walker or a ship in transit.
  // One bit per physical key. The player, pointer and repeated strikes
  // share the same lever, even if the street clock has been paused.
  const keys = new Uint8Array(128)
  let clock = 36556
  function setTime(key, t) {
    const day = { morning: 20236, azur: 36556, hikari: 54141, apricot: 64711, indigo: 67541, night: 76263 }
    if (Object.hasOwn(day,key)) clock = day[key] - t
  }
  function update(t, cableTime = t, railTime = t, clocks, sailing = t) {
    for (let i = 0; i < roster.length; i++) {
      const a = roster[i]
      const at = a.kind === 'cable' ? cableTime : a.kind === 'rail' ? railTime
        : a.path === 'ferry' ? sailing : clocks?.get(a.path) ?? t
      a.clock = at
      if (a.curve) sampleRoute(a.curve, at + a.offset, a.pose)
      else sample(a.points, at + a.offset, a.pose)
    }
  }
  // A bound pose is consumed immediately by the compact draw list. Never
  // share actor centres, and retain the allocating API for other clients.
  const scratch = new Float64Array(6)
  function putPose(x,y,z,a,b,c) {
    if (!compact) return [x,y,z,a,b,c]
    scratch[0]=x; scratch[1]=y; scratch[2]=z
    scratch[3]=a; scratch[4]=b; scratch[5]=c
    return scratch
  }
  function bind(record) {
    const [, x, y, z, a, sx, , , , , tag] = record
    if (!tag) return null
    const [who, joint = ''] = tag.split('#')
    const actor = actors.get(who)
    if (!actor) {
      if (who === 'liftcar' || who === 'landing') return cars.bind(record)
      if (tag.startsWith('piano-')) {
        const note = Number(tag.slice(6))
        const travel = record[0] === 'shioji/ivory' ? .064 : .082
        return () => putPose(x, y, z, travel * keys[note], 0, a)
      }
      if (who === 'partition') {
        const travel = Number(joint)
        const pair = record[0] === 'panel/veranda' && pairs.get(record[9]+'@'+z)
        const [cx,cy] = pair || [x,y]
        const width = (pair ? .766 : .458)*sx
        const depth = pair ? 1.39 : 1.10
        const c=cos(a), s=sin(a)
        let openness=0, held=false
        const approach = (p, margin) => {
          if (Math.abs(p[1]-z) >= .53) return Infinity
          const u = p[0]-cx, v = -p[2]-cy
          return Math.abs(u*c+v*s) < width+.264+margin ? Math.abs(v*c-u*s) : Infinity
        }
        const panel=(t,feet,dt,partner)=>{
          const margin=held ? .17 : 0
          const away = min(approach(feet, margin), partner ? approach(partner, margin) : Infinity)
          held=away<depth+margin
          // Do not let a fast step or a freshly loaded doorway put the
          // player inside the leaf before the first animation tick.
          openness=held ? min(1,max(openness+dt*8.5,(.94-away)/.61)) : max(0,openness-dt*3.8)
          panel.moving=openness>0 && openness<1
          const q=travel*openness*openness*(3-2*openness)
          return putPose(x+q*c,y+q*s,z,0,0,a)
        }
        return panel
      }
      if (who === 'slide') {
        const reach = record[0].startsWith('tachibana/') ? 1.32 : 2.37
        let open = 0
        const approach = p => {
          const dx = p[0]-x, dy = -p[2]-y
          return Math.abs(p[1]-z)<.75 && Math.hypot(dx,dy)<reach+(open>0 ? .12 : 0)
            ? Math.abs(dy*cos(a)-dx*sin(a)) : Infinity
        }
        const slider = (t, feet, dt, partner) => {
          const away = min(approach(feet), partner ? approach(partner) : Infinity)
          const near = away < Infinity
          open=near ? min(1,max(open+dt*5.3,(1.29-away)/.95)) : max(0,open-dt*2)
          slider.moving=open>0 && open<1
          const q = (joint === 'right' ? -1 : 1) * sx * 1.54 * open * open * (3 - 2 * open)
          return putPose(x - q * cos(a), y - q * sin(a), z, 0, 0, a)
        }
        return slider
      }
      if (who === 'yuki') {
        // The patient perks up when a visitor stops beside the scale.
        let attention = 0, gaze = 0
        return (t, feet, dt) => {
          const dx = feet[0]-x, dy = -feet[2]-y
          const f = dx*sin(a) - dy*cos(a), side = dx*cos(a) + dy*sin(a)
          const interested = f > 0 && hypot(dx,dy) < 3 && z-feet[1] > .4 && z-feet[1] < 1.8
          const weight = 1 - Math.exp(-5.3*dt)
          attention += weight * (Number(interested) - attention)
          if (joint === 'tail') return putPose(x, y, z, sin(8.4*t)*(.036+.14*attention),
            sin(9.3*t)*(.08+.21*attention), a+.065*sin(7.4*t))
          const yaw = interested ? min(.47,max(-.47,atan2(side,f))) : .16*sin(1.71*t)
          gaze += weight * (yaw - gaze)
          return putPose(x, y, z, -.101*attention + .042*sin(2.99*t), .13*sin(1.37*t)*attention, a+gaze)
        }
      }
      if (who.startsWith('drum-')) {
        const phase = Number(who.slice(5)) * 2.399963
        // Reversing tumble, with a gentle stop before changing direction.
        return t => putPose(x, y, z, 0, phase + 6.38*sin(.44*t+phase), a)
      }
      if (who === 'suisha') return t => putPose(x, y, z, -PI*t/3, 0, a)
      if (who.startsWith('usu-')) {
        const i = Number(who.slice(4))
        return t => putPose(x, y, z + pestle(t,i).height, 0, 0, a)
      }
      if (who === 'fresnel') return t => putPose(x, y, z, 0, 0, a + tau*t/24)
      if (who.startsWith('kazaguruma-')) {
        // A gust crosses the display. Integrate angular speed analytically
        // to keep the rotation continuous through variable frame rates.
        const i = Number(who.slice(11))
        const phase = i*.708, drag = 1.6 + .58 * sin(i * 1.74)
        return t => {
          const theta = phase + drag * (1.37*t + 1.22*sin(.86*t - phase*.383) + .23*sin(t+phase))
          return putPose(x, y, z, 0, theta, a)
        }
      }
      if (who.startsWith('clock-')) {
        const turn = tau / [43200, 3600, 60][Number(who.slice(6))]
        return t => putPose(x, y, z, 0, (clock + t) * turn, a)
      }
      if (who.startsWith('sakura-')) {
        const id = Number(who.slice(7)), phase = id * .618034 % 1
        const period = 6.46 + 2.18 * sin(id * 6.155)
        return t => {
          const lap = (t / period + phase) % 1
          const h = 5.17 * (1 - lap)
          const u = t * 1.47 + id * 9.355
          const curl = sin(u * 1.262)
          return putPose(x + lap * 1.926 + .319 * sin(u), y + .313 * cos(u) + .878 * lap, z + h - .16 + .097 * curl,
            1.24 * curl, 1.44 * cos(u), a + u * 1.211)
        }
      }
      if (who === 'bibliophile') return t => {
        const u = max(0, min(1, (sin((t - 9.473) * .869) + .177) * 1.637)), v = u * u * (3 - 2 * u)
        return putPose(x, y, z, .536 - .193 * v + .019 * cos(3.4 * t), -.117 * v, a + .051 * sin(t * 1.69) + .957 * v)
      }
      if (who.startsWith('neko-')) {
        const phase = Number(who.slice(5)) * 1.357
        const sway = [3, 6, 7].includes(Number(who.slice(5))) ? .171 : .694
        return t => {
          const u = t * 1.36 + phase
          if (joint === 'tail') return putPose(x, y, z, .073 + .072 * sin(u * 1.19), .152 * sin(u + .41), a + sway * sin(u))
          if (who === 'neko-3') {
            const f = max(0, min(1, (sin((t - 8.957) * .869) + .18) * 1.626)), v = f * f * (3 - 2 * f)
            return putPose(x, y, z, -.128 - .453 * v + .058 * sin(u), .087 * sin(u * .873), a - .977 * v + .101 * cos(u * .73))
          }
          const nod = .5 + .5 * cos(.726 * u)
          return putPose(x, y, z, -.108 + .048 * sin(u), .117 * nod * sin(u * .873), a + .314 * sin(u * .41))
        }
      }
      if (tag.startsWith('chime-')) {
        const phase = checksum(who) % 575 * .071
        return t => {
          const u = 4.81 * t + phase, wind = .46 + .26 * sin(.72 * t) + .18 * cos(1.639 * t + phase * .113)
          return putPose(x, y, z, -.17 * wind + .109 * wind * sin(u * .756), .252 * wind * cos(u), a + .452 * sin(u * .433))
        }
      }
      if (tag.startsWith('koi-')) {
        const phase = checksum(who) % 541 * .095
        return t => {
          const u = 1.786 * t + phase
          return putPose(x, y, z, .141 * sin(u * .738), .107 * sin(u + .321), a + .114 * sin(u * .927))
        }
      }
      if (tag.startsWith('bob-')) {
        const phase = checksum(who) % 257 * .159
        return t => {
          const u = .84 * t + phase
          return putPose(x, y, z + .083 * sin(u) + .019 * sin(2.461 * u + .13),
            .016 * sin(u + .67), .014 * sin(1.17 * u), a + .009 * sin(u * .52))
        }
      }
      return null
    }
    const { kind, base: [ox, oy, oz, oa], score, offset, pose } = actor
    const ix = (x - ox) * cos(oa) + (y - oy) * sin(oa)
    const iy = (y - oy) * cos(oa) - (x - ox) * sin(oa)
    const iz = z - oz, angle = a - oa
    const leg = /^(thigh|shin|shoe)/.test(joint)
    const left = joint.endsWith('l')
    const cycle = actor.points.at(-1)[5]
    const length = cycle / max(1, Math.round(cycle / (1.232 * score)))
    const animate = t => {
      const px=pose[0], py=pose[1], pz=pose[2], turn=pose[3], travel=pose[4], bend=pose[5]
      let dx = ix, dy = iy, dz = iz, rx = 0, ry = 0, heading = turn + angle
      if (kind === 'walk') {
        const stride = travel / length + (left ? .5 : 0)
        const u = stride - Math.floor(stride)
        const phase = u * tau
        const grade = bend || 0
        const bounce = .0295 - .019 * cos(phase * 2) - Math.abs(grade) * .173
        dx += .019 * score * sin(travel / length * tau)
        dz += bounce * score
        if (leg) {
          const y = length / score * (u < .5 ? (u - .25) : .25 * cos((u - .5) * tau))
          const h = .096 - y * grade + (u >= .5 ? .084 * sin(phase) ** 2 : 0)
          const v = .852 + bounce - h
          const L = hypot(y, v), A = .426, B = .402
          const tilt = atan2(y, v)
          const thigh = tilt - acos(max(-1, min(1, (L * L + A * A - B * B) / (2 * L * A))))
          if (joint.startsWith('thigh')) rx = thigh
          if (joint.startsWith('shin')) {
            dy += A * score * sin(thigh)
            dz += A * score * (1 - cos(thigh))
            rx = tilt + acos(max(-1, min(1, (L * L + B * B - A * A) / (2 * L * B))))
          }
          if (joint.startsWith('shoe')) {
            dy += y * score
            dz = h * score
            rx = -grade + (u > .5 ? .176 * sin(phase * 2) : 0)
          }
        }
        if (joint === 'pleats') {
          rx = -.049 + .043 * sin(phase * 2 + .26)
          ry = .036 * sin(phase)
          heading += .063 * cos(phase)
        }
        if (joint.startsWith('arm')) rx = .316 * cos(phase - .139) + .016
        if (joint === 'head') {
          heading += .113 * sin(t * .861 + offset)
          rx = .019 * sin(phase * 2 + .3) + .036 * sin(.691 * t + offset * .397)
          ry = .019 * cos(phase + .5)
        }
      } else if (kind === 'gull') {
        dz += .236 * sin(t * 1.286 + offset * .635)
        rx = joint
          ? (joint === 'wingl' ? -1 : 1) * (.102 + .557 * sin(t * 7.916 + offset) * (.55 + .45 * sin(t * 1.852 + offset * .441)))
          : .093 * sin(t * .977 + offset)
      } else if (kind === 'road' || kind === 'rail') {
        if (kind === 'rail') {
          dy += .5 * bend * (joint === 'wheel' ? ix * ix : 4.125 ** 2)
          if (joint === 'wheel') heading += bend * ix
        }
        if (joint === 'wheel') ry = travel / score
        if (joint === 'step') dz += .014 * sin(travel * 1.548)
      } else if (kind === 'incline') {
        dx = ix * cos(bend) - iz * sin(bend)
        dz = ix * sin(bend) + iz * cos(bend)
        ry = -bend * cos(angle)
        rx = -bend * sin(angle)
        if (joint === 'wheel') ry += travel / score
      } else if (kind === 'swim' && joint.startsWith('flipper')) {
        const side = joint.endsWith('-1') ? -1 : 1
        const phase = t*1.942 + offset
        rx = side * (.167+.407*Math.sin(phase))
        heading += .175*side*Math.cos(phase-.593)
      } else if (kind === 'ship' && who === 'liner' && bend != null) {
        if (joint === 'wake') {
          // The wave train shortens below harbour speed. Below dead slow
          // sink the last traces of foam into the sea by the mooring.
          dz = -.042 - .31*max(0,1-bend*.38)
        } else {
          const wave = swell(actor.clock, bend)
          dz += wave[0]
          rx = wave[1]
          ry = wave[2]
        }
      } else if (kind === 'ship') {
        dz += .077 * sin(t * 1.543)
        rx = .009 * sin(.736 * t)
        ry = .008 * sin(.973 * t)
      }
      return putPose(px + cos(turn) * dx - sin(turn) * dy, py + sin(turn) * dx + cos(turn) * dy, pz + dz, rx, ry, heading)
    }
    animate.center = pose
    return animate
  }
  return { update, bind, actors, setTime, keys, cars }
}
