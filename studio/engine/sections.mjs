// Cut exported prisms along an axis to produce accurate plans, sections and section caps.
export function slice(points, axis, at) {
  const n = points.length / 2, face = points.slice(0, n)
  const along = points[0].findIndex((v, i) => Math.abs(v - points[n][i]) > .00001)
  const project = ([x, y, z]) => axis === 2 ? [x, -y] : [x, z]
  if (along === axis) {
    const a = points[0][axis], b = points[n][axis]
    return at >= Math.min(a, b) && at < Math.max(a, b) ? [face.map(project)] : []
  }
  const other = 3 - along - axis, hits = []
  for (const [i, p] of face.entries()) {
    const q = face[(i + 1) % n]
    if ((p[axis] > at) === (q[axis] > at)) continue
    hits.push(p[other] + (at - p[axis]) * (q[other] - p[other]) / (q[axis] - p[axis]))
  }
  hits.sort((a, b) => a - b)
  const point = (end, v) => {
    const p = [...points[end]]
    p[other] = v
    return project(p)
  }
  const rings = []
  for (let i = 0; i < hits.length - 1; i += 2) {
    const a = hits[i], b = hits[i + 1]
    rings.push([point(0, a), point(0, b), point(n, b), point(n, a)])
  }
  return rings
}

function ink(parent, tag, attrs, txt) {
  const e = document.createElementNS('http://www.w3.org/2000/svg', tag)
  for (const [key, v] of Object.entries(attrs)) e.setAttribute(key, v)
  if (txt != null) e.textContent = txt
  parent.append(e)
  return e
}
const box = (p, x, y, w, h, fill) => ink(p, 'rect', { x, y, width: w, height: h, fill })
const line = (p, x1, y1, x2, y2, stroke, width, dash = 'none') => ink(p, 'line', { x1, y1, x2, y2, stroke, 'stroke-width': width, 'stroke-dasharray': dash })
const text = (p, x, y, txt, size, fill = '#35564b') => ink(p, 'text', { x, y, fill, 'font-size': size, 'text-anchor': 'middle' }, txt)
const label = b => String(b.number ?? '').padStart(2, '0')
const green = '#166959', clay = '#b65332'
const key = b => b.surveyed ? label(b) : b.id

function boundsOf(data) {
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity
  for (const b of data.homes ?? []) {
    const [l, t, r, u] = b.bounds
    x0 = Math.min(x0, l); x1 = Math.max(x1, r); z0 = Math.min(z0, t); z1 = Math.max(z1, u)
  }
  for (const s of data.bands ?? []) {
    x0 = Math.min(x0, s.x); x1 = Math.max(x1, s.end); z0 = Math.min(z0, s.start); z1 = Math.max(z1, s.stop)
  }
  if (!Number.isFinite(x0)) return [-10, -10, 20, 20]
  return [x0 - 8, z0 - 8, x1 - x0 + 16, z1 - z0 + 16]
}

export function streetPlan(parent, data, active, select) {
  const [vx, vz, vw, vh] = boundsOf(data)
  const svg = ink(parent, 'svg', { viewBox: [vx, vz, vw, vh].join(' '), role: 'group', 'aria-label': '街区总平面，选择地块查看剖面' })
  box(svg, vx, vz, vw, vh, '#d9e1cf')
  for (const s of data.bands ?? []) box(svg, s.x, s.start, s.end - s.x, s.stop - s.start, '#fffdf2')
  for (const [i, j, z, w] of data.cross ?? []) {
    const a = data.bands[i], b = data.bands[j], width = b.x - a.end
    box(svg, a.end, z - w / 2, width, w, '#fffdf2')
    if (a.y !== b.y) for (let step = 1; step < 20; step++) {
      const x = a.end + step * width / 20
      line(svg, x, z - w / 2, x, z + w / 2, '#b0aea0', .11)
    }
  }
  for (const b of [...(data.homes ?? []).filter(h => h !== active), active].filter(Boolean)) {
    const [x, z, X, Z] = b.bounds
    const plot = box(svg, x, z, X - x, Z - z, b === active ? '#95c5ae' : b.y > 10 ? '#e4c6a0' : '#ceae90')
    plot.setAttribute('stroke', b === active ? green : '#967c65')
    plot.setAttribute('stroke-width', b === active ? .3 : .12)
  }
  if (data.publicRoute?.length) {
    ink(svg, 'polyline', { points: data.publicRoute.map(p => p.join(',')).join(' '), fill: 'none', stroke: green, 'stroke-width': .34, 'stroke-linejoin': 'round' })
  }
  if (active?.doors?.length) {
    const cut = active.doors[0][2]
    line(svg, vx, cut, vx + vw, cut, clay, .29, '1,.48')
  }
  for (const b of data.homes ?? []) {
    const [x, , z] = b.doors?.[0] ?? [(b.bounds[0] + b.bounds[2]) / 2, b.y, (b.bounds[1] + b.bounds[3]) / 2]
    const [l, t, r, u] = b.bounds
    const cx = b.surveyed || !b.direction ? (x + (l + r) / 2) / 2 : x + 1.82 * b.direction
    const cz = b.surveyed || !b.direction ? (t + u) / 2 : z
    const g = ink(svg, 'g', { role: 'button', tabindex: 0, 'aria-label': label(b) + ' ' + b.label, 'aria-pressed': b === active })
    ink(g, 'title', {}, label(b) + ' ' + b.label + (b.street ? ' · ' + b.street : ''))
    ink(g, 'circle', { cx, cy: cz, r: 2.28, fill: b === active ? green : '#fffdf3', stroke: green, 'stroke-width': .14 })
    text(g, cx, cz + .84, label(b), 2.52, b === active ? 'white' : green)
    g.onclick = () => select(b)
    g.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); select(b, true) } }
  }
  text(svg, vx + 4, vz + 5, '北 ↑', 2.4)
  line(svg, vx + 2, vz + vh - 4, vx + 12, vz + vh - 4, green, .4)
  text(svg, vx + 7, vz + vh - 5.5, '10 m', 2.4)
}

export function sheets(parent, data, b) {
  const [x, y, z] = b.doors[0]
  const [vx, , vw] = boundsOf(data)
  const section = ink(parent, 'svg', { viewBox: [vx, -22, vw, 25].join(' '), role: 'img', 'aria-label': b.label + '门口横剖面' })
  box(section, vx, 0, vw, 3, '#bddbda')
  for (const band of (data.bands ?? []).slice(0, 4)) {
    line(section, vx + 4, -band.y, vx + vw - 2, -band.y, '#9caea5', .11, '.53,.53')
    text(section, vx + 2, -band.y + .54, band.y.toFixed(2), 1.8)
  }
  const focus = key(b)
  for (const part of data.solids ?? []) {
    for (const ring of slice(part.points, 2, z)) {
      ink(section, 'polygon', {
        points: ring.join(' '),
        fill: part.group === focus ? green : '#b3ae9e',
        stroke: part.group === focus ? '#185b4d' : '#7d837a',
        'stroke-width': .05,
      })
    }
  }
  line(section, x, -y, x, -y - 1.61, clay, .29)
  ink(section, 'circle', { cx: x, cy: -y - 1.6, r: .45, fill: clay })
  text(section, x, -y - 2.65, label(b), 1.9, clay)
  const [l, t, r, u] = b.bounds, w = Math.max(r - l + 4, (u - t + 1.5) * 1.38), h = w / 1.38
  const plan = ink(parent, 'svg', { viewBox: [(r + l - w) / 2, (t + u - h) / 2, w, h].join(' '), role: 'img', 'aria-label': b.label + '入口层平面' })
  const local = (data.solids ?? []).filter(p => p.group === focus || p.floor === b.label)
  for (const part of local) {
    const top = Math.max(...part.points.map(p => p[1]))
    if (top < y - 1.2 || top > y + 1.1) continue
    const floor = part.floor || part.layer === 'roads' || /floor|terrace|landing/i.test(part.name)
    if (!floor && part.layer !== 'furniture' && !(b.things ?? []).includes(part.name)) continue
    for (const ring of slice(part.points, 1, top - .01)) {
      ink(plan, 'polygon', {
        points: ring.join(' '),
        fill: floor ? '#eee5cf' : '#' + (data.colors?.[part.material] ?? 'a07453'),
        stroke: floor ? '#bcae96' : '#8a6c54',
        'stroke-width': .028,
      })
    }
  }
  for (const part of local) for (const ring of slice(part.points, 1, y + 1.18)) {
    ink(plan, 'polygon', { points: ring.join(' '), fill: part.material === 'glass' ? '#8dcacb' : green })
  }
  line(plan, (l + r - w) / 2, z, (l + r + w) / 2, z, clay, .043, '.22,.18')
  for (const [a, h0, c] of b.doors ?? []) if (Math.abs(h0 - y) < .2) ink(plan, 'circle', { cx: a, cy: c, r: .19, fill: clay })
}
