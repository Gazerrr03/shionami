// City coordinates are Y-up. Every step uses the same ground, grade and
// collision queries as the player, including inside homes and on stairs.
const gap = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2])

function clear(walk, a, b) {
  const end = walk.move(a, b[0] - a[0], b[2] - a[2])
  return gap(end, b) < .002 && Math.abs(end[1] - b[1]) < .08
}

// Reject spots on the other side of a railing, wall, or storey. Prefer a
// little extra room for the skirt. At a narrow landing wait for more space.
export function meetingSpot(walk, feet, forward) {
  const azimuth = Math.atan2(forward.z, forward.x)
  for (const angle of [.24, -.24, 0, .47, -.47, .83, -.83, 1.36, -1.36, Math.PI]) {
    const c = Math.cos(azimuth + angle), s = Math.sin(azimuth + angle)
    for (const d of [2.52, 2.05, 1.57, 1.15]) {
      const p = walk.move(feet, c*d, s*d)
      if (gap(feet, p) < d - .04 || Math.abs(p[1]-feet[1]) > .32 || !clear(walk, p, feet)) continue
      if ([.20, -.20].every(r => walk.ground(p[0] - r*s, p[2] + r*c, p[1]) != null)) return p
    }
  }
}

// Only navigation differs from the house. Gait owns the trip to a fixed
// destination and Motion can take it over for a specific invitation.
export function walkingPartner(walk, actor, start, viewer, gait) {
  const trail = [viewer.slice()]
  const position = actor.position
  position.fromArray(start)
  actor.rotation.y = Math.atan2(viewer[0]-start[0], viewer[2]-start[2])
  const visible = (a,b) => gap(a,b) < 14 && clear(walk,a,b)
  let anchor = viewer.slice(), previous = viewer.slice()
  const history = [{time:0, point:viewer.slice()}]
  let time = 0, rest = 0, auto = false, yielding = false, stay = false
  let walkOrigin = viewer.slice(), walking = false

  // Keep checked corners from the player's own route. A direct invitation
  // from the wrist or a motion plan can use the same turns as the walk.
  function routeTo(from, to, radius) {
    const points = []
    let here = from, first = 0
    while (!visible(here, to)) {
      let i = Math.min(trail.length - 1, first + 32)
      while (i >= first && !visible(here, trail[i])) i--
      if (i < first) return null
      here = trail[i]
      points.push(here)
      first = i + 1
    }
    const distance = gap(here, to)
    if (distance > radius) {
      const scale = 1 - radius / distance
      const dx = (to[0]-here[0])*scale, dz = (to[2]-here[2])*scale
      const goal = walk.move(here, dx, dz)
      if (Math.hypot(goal[0]-here[0]-dx, goal[2]-here[2]-dz) > .002) return null
      points.push(goal)
    }
    return points.filter((point,i) => gap(i ? points[i-1] : from, point) > .002)
  }
  gait.navigation = { routeTo, move: walk.move, clearLine: visible }

  // Yield only to a sustained walk on an intersecting course. A single
  // headset sample, a lean or looking at her from close up cannot do this.
  function pass(here, feet, dx, dz) {
    const side = (here[2]-feet[2])*dx - (here[0]-feet[0])*dz
    if (Math.abs(side) >= .63 || (here[0]-feet[0])*dx + (here[2]-feet[2])*dz < .75) return false
    const dir = side < 0 ? -1 : 1
    for (const offset of [dir*.86-side, -dir*.86-side]) {
      const p = walk.move(here, -dz*offset, dx*offset)
      if (Math.abs(p[1]-here[1]) < .16 && gap(here,p) >= Math.abs(offset)-.14 &&
          visible(here,p) && visible(p,feet)) {
        gait.proceed([p], 1.35, true)
        return true
      }
    }
    return false
  }

  function update(dt, feet, engaged = false) {
    if (dt <= 0) return
    const here = position.toArray()
    const distance = gap(here, feet)
    if (gap(trail.at(-1),feet) >= .13) {
      if (visible(here,feet)) trail.length = 0
      if (trail.length < 1024) trail.push(feet.slice())
    }
    if (gap(previous,feet) > .075) {
      previous = feet.slice()
      rest = 0
    } else rest += dt
    // The same displacement gate is used for reporting "walking" to chat.
    if (rest >= .31) {
      walking = false
      walkOrigin = feet.slice()
    } else if (gap(walkOrigin,feet) > .36) walking = true
    time += dt
    if (time - history.at(-1).time >= .065) history.push({time,point:feet.slice()})
    while (history.length > 1 && time - history[1].time > .46) history.shift()
    const {point:sample, time:then} = history[0]
    const stride = gap(sample, feet)
    const speed = stride / (time - then)
    const approaching = stride >= .64 && time - then > .18 && rest < .08 &&
      distance < Math.min(2.18, .14 + speed*.86)
    const dx = feet[0]-sample[0], dz = feet[2]-sample[2]
    if (yielding && !gait.moving) yielding = false
    if (stay || engaged || yielding || (!auto && gait.moving)) {
      anchor = feet.slice()
      return
    }
    if (approaching && visible(here,feet) && pass(here,feet,dx/stride,dz/stride)) {
      yielding = true
      auto = false
      anchor = feet.slice()
      return
    }
    const moved = gap(anchor,feet)
    if (!auto) {
      if (moved < .72) return
      if (distance < 3.05 && (moved < 1.05 || visible(here,feet))) return
    } else if (moved < .68 && (rest < .22 || moved < .13)) {
      if (!gait.moving) auto = false
      return
    }
    // Plan a stretch, never a per-frame correction towards the eyes. Keep
    // the last target through small changes in tracked position.
    const route = routeTo(here, feet, 1.85)
    anchor = feet.slice()
    if (!route) return
    const pace = Math.min(2.8, 1.38 + Math.max(0,distance-3)*.55)
    if (route.length || auto) gait.proceed(route, pace)
    auto = route.length > 0
  }
  return {
    update,
    get walking() { return walking },
    get waiting() { return stay },
    wait(feet) {
      stay = !stay
      if (stay || auto || yielding) gait.stop()
      auto = yielding = false
      anchor = (stay ? feet : position.toArray()).slice()
    },
    call(feet) {
      if (!gait.invite(feet)) return false
      auto = yielding = false
      anchor = feet.slice()
      return true
    },
  }
}
