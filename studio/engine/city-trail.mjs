// City coordinates are Y-up. Every step uses the same ground, grade and
// collision queries as the player, including inside homes and on stairs.
const gap = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2])
const idle = { distance: 0, rise: 0, turning: false }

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

// Keep a breadcrumb trail for blind corners. A shortcut is allowed only
// after the same move succeeds. Never interpolate directly through a wall.
export function walkingPartner(walk, actor, start, viewer) {
  const path = [viewer.slice()]
  const position = actor.position
  position.fromArray(start)
  actor.rotation.y = Math.atan2(viewer[0]-start[0], viewer[2]-start[2])
  let speed = 0, waiting = true, aside
  let lastX = viewer[0], lastZ = viewer[2]
  return (dt, feet) => {
    const vx = feet[0]-lastX, vz = feet[2]-lastZ
    lastX = feet[0]
    lastZ = feet[2]
    if (waiting && gap(start, feet) > 1.1 && gap(viewer, feet) < .42) return idle
    waiting = false
    if (gap(path.at(-1), feet) >= .09 && path.length < 1024) path.push(feet.slice())
    const here = position.toArray()
    const distance = gap(here, feet)
    const direct = distance < 6 && clear(walk, here, feet)
    if (direct) { path.length = 1; path[0] = feet.slice() }
    else {
      while (path.length > 1 && gap(here, path[0]) < .08) path.shift()
      // Retain the bend until the far side of it can actually be reached.
      for (let i = Math.min(path.length - 1, 10); i > 0; i--) {
        if (clear(walk, here, path[i])) { path.splice(0, i); break }
      }
    }
    // Step out of an approaching player's line if the floor permits.
    // Try the nearer side first, then the other side of a narrow corridor.
    const stride = Math.hypot(vx, vz)
    if (!aside && direct && distance < 1.95 && stride > .001) {
      const x = here[0]-feet[0], z = here[2]-feet[2]
      const side = (z*vx - x*vz)/stride
      if (x*vx + z*vz > 0 && Math.abs(side) < .63) {
        const dir = side < 0 ? -1 : 1
        for (const offset of [dir*.82-side, -dir*.82-side]) {
          const p = walk.move(here, -vz/stride*offset, vx/stride*offset)
          if (Math.abs(p[1]-here[1]) < .16 && gap(here,p) >= Math.abs(offset)-.14 && clear(walk,p,feet)) {
            aside = p
            break
          }
        }
      }
    }
    if (aside) {
      const f = Math.min(1, 1.65*dt/Math.max(.001, gap(aside, here)))
      const next = walk.move(here, (aside[0]-here[0])*f, (aside[2]-here[2])*f)
      position.fromArray(next)
      if (gap(next,aside) < .01 || gap(next,here) < .0001) aside = undefined
      speed = 0
      return { distance: gap(next,here), rise: next[1]-here[1], turning: false }
    }
    const target = direct ? feet : path[0]
    const dx = target[0] - here[0], dz = target[2] - here[2]
    const length = Math.hypot(dx, dz)
    const left = length - (direct ? 1.85 : 0)
    if (left < .01 || dt <= 0) { speed = 0; return idle }
    const yaw = Math.atan2(dx, dz) - actor.rotation.y
    const turn = Math.atan2(Math.sin(yaw), Math.cos(yaw))
    actor.rotation.y += Math.max(-5*dt, Math.min(5*dt, turn))
    if (Math.abs(turn) > .72) { speed = 0; return { ...idle, turning: true } }
    const pace = Math.min(3.65, 1.16 + Math.max(0, distance - 2) * 1.48)
    speed += (pace - speed) * (1 - Math.exp(-9*dt))
    const f = Math.min(speed * dt, left) / length
    const next = walk.move(here, dx*f, dz*f)
    position.fromArray(next)
    return { distance: gap(here, next), rise: next[1]-here[1], turning: false }
  }
}
