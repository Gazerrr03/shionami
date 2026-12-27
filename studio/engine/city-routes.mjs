// Door-to-door graph, with asymmetric entrances represented by real waypoints.
// Costs come from the survey and include the crossing and slope penalties.
export const scenePoint = ([x, y, z]) => [x, z, -y]
export function routeIndex(streets) {
  const { nodes, links, sites } = streets
  const adjacency = nodes.map(() => [])
  for (const [a, b, length, seconds] of links) {
    adjacency[a].push([b, length, seconds])
    adjacency[b].push([a, length, seconds])
  }
  return function from(homeId) {
    const approach = typeof homeId === 'string' ? null : homeId
    const start = approach?.node ?? sites[homeId][0]
    const time = new Float64Array(nodes.length).fill(Infinity)
    const distance = new Float64Array(nodes.length)
    const prev = new Int32Array(nodes.length).fill(-1)
    time[start] = approach?.seconds ?? 0
    distance[start] = approach?.metres ?? 0
    const heap = [[time[start], start]]
    while (heap.length) {
      const [visited, a] = heap[0]
      const tail = heap.pop()
      let j = 0
      while (2 * j + 1 < heap.length) {
        const l = 2 * j + 1, r = l + 1
        const pick = r < heap.length && heap[r][0] < heap[l][0] ? r : l
        if (heap[pick][0] >= tail[0]) break
        heap[j] = heap[pick]
        j = pick
      }
      if (heap.length) heap[j] = tail
      if (visited > time[a]) continue
      for (const [b, length, seconds] of adjacency[a]) {
        const t = time[a] + seconds
        if (t >= time[b]) continue
        time[b] = t
        prev[b] = a
        distance[b] = distance[a] + length
        let k = heap.length
        while (k > 0) {
          const p = (k - 1) >> 1
          if (heap[p][0] <= t) break
          heap[k] = heap[p]
          k = p
        }
        heap[k] = [t, b]
      }
    }
    function route(to) {
      const [end, kind, label] = sites[to]
      const path = []
      if (!Number.isFinite(time[end])) throw Error('路线已断开')
      for (let i = end; i !== -1; i = prev[i]) path.push(scenePoint(nodes[i]))
      path.reverse()
      if (approach) path.unshift(...approach.path.slice(0,-1))
      return { id: to, kind, label, path, metres: distance[end], seconds: time[end] }
    }
    return { route, time, distance }
  }
}

export function timeLabel(t) {
  const s = Math.round(t)
  return Math.floor(s / 60) + '′' + String(s % 60).padStart(2, '0') + '″'
}

export function followPath(path, walk, look) {
  const first = path[0]
  let feet = [first[0], walk.ground(first[0], first[2], first[1]) ?? first[1], first[2]]
  let next = 1
  let yaw, turn, incline = -.1
  const left = new Float64Array(path.length)
  const length = (p, q) => Math.hypot(p[0] - q[0], p[2] - q[2])
  for (let i = path.length - 2; i >= 0; i--) left[i] = left[i + 1] + length(path[i], path[i + 1])
  return (dt, speed = 2.77) => {
    let budget = dt * speed
    while (next < path.length) {
      const dest = path[next]
      const d = length(feet, dest)
      if (d < .001) { next++; continue }
      if (budget <= .0001) break
      const u = Math.min(1, budget / d)
      const p = walk.move(feet, u * (dest[0] - feet[0]), u * (dest[2] - feet[2]))
      if (length(p, feet) < .00001 && d > .004) return { feet, yaw, stopped: true, remaining: d + left[next] }
      feet = p
      budget -= d * u
    }
    const remaining = next === path.length ? 0 : length(feet, path[next]) + left[next]
    if (remaining > .03) {
      let aim = next
      while (aim < path.length - 1 && remaining - left[aim] < 1.8) aim++
      if (look?.grade) {
        const slope = Math.atan2(path[aim][1] - feet[1], Math.max(1.35, length(feet, path[aim])))
        incline += (slope*.76 - .092 - incline) * (1 - Math.exp(-dt*4.2))
      }
      const goal = Math.atan2(feet[2] - path[aim][2], path[aim][0] - feet[0])
      const da = goal - (yaw ?? goal)
      yaw = (yaw ?? goal) + Math.atan2(Math.sin(da), Math.cos(da)) * (1 - Math.exp(-dt * 7.7))
    }
    let pitch = look?.grade ? incline : undefined
    if (look && remaining < 3.4) {
      turn ??= yaw ?? look.yaw
      const angle = look.yaw - turn
      const u = 1 - Math.min(1, remaining / 3.4)
      const ease = u*u*(3 - 2*u)
      yaw = turn + Math.atan2(Math.sin(angle), Math.cos(angle))*ease
      pitch = incline + (look.pitch - incline)*ease
    }
    return { feet, yaw, pitch, remaining, stopped: next === path.length }
  }
}
