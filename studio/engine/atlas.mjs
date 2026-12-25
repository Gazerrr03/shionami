// The aerial model uses the walk's local coordinates and survey, in metres.
// Only the pre-grading terrain, road markings and parcel diagrams are overlays.
import * as T from 'three'
import { slice } from './sections.mjs'

export const phases = [
  ['terrain', '地形', '原始地形与等高线 · 等高距 1 m'],
  ['roads', '路网', '街道、台阶与交通联系 · 绿线为道路中线'],
  ['plots', '地块', '按门槛标高分地 · 圆点标出入口'],
  ['shell', '毛坯', '基础、墙柱、楼板、楼梯与屋面'],
  ['furniture', '陈设', '工作位、家具与沿街细部'],
]

// Shared by the stepped lot plates and the street elevation keys.
export const levelColors = ['#d7914a', '#45a693', '#7c8fcd', '#d67967']

export function phaseLayers(index) {
  // Once walls are up, parcel outlines are available on demand.
  return Object.fromEntries(phases.map(([id], i) => [id, i <= index && (id !== 'plots' || index === i)]))
}

function lines(parent, segments, color) {
  const g = new T.BufferGeometry().setFromPoints(segments)
  const m = new T.LineBasicMaterial({ color })
  parent.add(new T.LineSegments(g, m))
}

export function naturalTerrain(rows) {
  const group = new T.Group(), verts = [], colors = [], contours = []
  if (!Array.isArray(rows) || !rows.length) return group
  const sand = new T.Color(0xe5cca0), hill = new T.Color(0x719774), rock = new T.Color(0xb49f82)
  const points = rows.map(row => row.map(v => new T.Vector3(...v)))
  function face(a, b, c, side = false) {
    for (const v of [a, b, c]) {
      verts.push(...v.toArray())
      const col = side ? rock : sand.clone().lerp(hill, Math.min(1, Math.max(0, (v.y - 3) / 12)))
      colors.push(...col.toArray())
    }
    if (side) return
    const triangle = [a, b, c]
    for (let y = Math.floor(Math.min(a.y, b.y, c.y)) + 1; y <= Math.max(a.y, b.y, c.y); y++) {
      const hits = []
      for (let i = 0; i < 3; i++) {
        const u = triangle[i], v = triangle[(i + 1) % 3]
        if ((u.y < y) === (v.y < y)) continue
        const hit = u.clone().lerp(v, (y - u.y) / (v.y - u.y))
        hit.y += .033
        hits.push(hit)
      }
      if (hits.length === 2) contours.push(...hits)
    }
  }
  function edge(a, b) {
    const floor = a.clone().setY(-1), end = b.clone().setY(-1)
    face(a, b, end, true); face(end, floor, a, true)
  }
  for (const [j, row] of points.entries()) {
    for (const [i, a] of row.entries()) {
      const b = row[i + 1], c = points[j + 1]?.[i]
      if (b && c) {
        const d = points[j + 1][i + 1]
        face(a, c, b); face(c, d, b)
      }
      if (b && (j === 0 || !c)) edge(a, b)
      if (c && (i === 0 || !b)) edge(a, c)
    }
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(verts, 3))
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  geo.computeVertexNormals()
  const mass = new T.Mesh(geo, new T.MeshStandardMaterial({ vertexColors: true, side: T.DoubleSide }))
  group.add(mass)
  lines(group, contours, 0x5b795e)
  return group
}

function marker(text, color) {
  const label = document.createElement('canvas')
  label.width = label.height = 96
  const ctx = label.getContext('2d')
  ctx.fillStyle = '#fffdf3'
  ctx.lineWidth = 5; ctx.strokeStyle = color
  ctx.beginPath(); ctx.arc(48, 48, 43, 0, Math.PI * 2); ctx.fill(); ctx.stroke()
  ctx.fillStyle = color; ctx.font = 'bold 46px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
  ctx.fillText(text, 48, 50)
  const map = new T.CanvasTexture(label)
  map.colorSpace = T.SRGBColorSpace
  const tag = new T.Sprite(new T.SpriteMaterial({ map, depthTest: false, depthWrite: false }))
  tag.renderOrder = 10
  tag.scale.setScalar(3.55)
  return tag
}

function parcels(data) {
  const group = new T.Group()
  const signs = []
  const border = new T.LineBasicMaterial({ color: 0xfff5d6 })
  const pin = new T.SphereGeometry(.23, 12, 8)
  const brass = new T.MeshBasicMaterial({ color: 0xb84318 })
  const bands = data.bands ?? []
  const homes = data.homes ?? []
  for (const b of homes) {
    const [x, z, X, Z] = b.bounds
    const level = Math.max(0, bands.slice(0, 4).findIndex(s => s.y === b.y))
    const color = levelColors[level % levelColors.length]
    const tile = new T.Mesh(new T.BoxGeometry(X - x, .22, Z - z), new T.MeshStandardMaterial({
      color, roughness: 1, transparent: true, opacity: .81,
    }))
    tile.position.set((x + X) / 2, b.y + .16, (z + Z) / 2)
    group.add(tile)
    const outline = new T.LineSegments(new T.EdgesGeometry(tile.geometry), border)
    outline.position.copy(tile.position)
    group.add(outline)
    for (const [dx, dy, dz] of b.doors ?? []) {
      const dot = new T.Mesh(pin, brass)
      dot.position.set(dx, dy + .35, dz)
      group.add(dot)
    }
    const [dx, , dz] = b.doors?.[0] ?? [(x + X) / 2, b.y, (z + Z) / 2]
    const tag = marker(String(b.number ?? '').padStart(2, '0'), '#20453b')
    const tx = b.surveyed || !b.direction ? (dx + (X + x) / 2) / 2 : dx + 1.84 * b.direction
    let tz = b.surveyed || !b.direction ? (z + Z) / 2 : dz
    for (const upper of homes) {
      const [l, t, r, u] = upper.bounds
      if (upper.y <= b.y || tx < l || tx > r || tz < t || tz > u) continue
      if (Z - u >= 3.5) tz = (Z + u) / 2
      else if (t - z >= 3.5) tz = (z + t) / 2
    }
    tag.position.set(tx, b.y + .62, tz)
    tag.userData.level = b.y
    group.add(tag)
    signs.push(tag)
  }
  return { group, signs }
}

// Trace road centre lines and stair treads across elevation levels.
export function streets(data) {
  const coords = []
  const add = (x, y, z, X, Y, Z, r = .115) => {
    const dx = z === Z ? 0 : r, dz = z === Z ? r : 0
    const a = [x - dx, y + .06, z - dz], b = [x + dx, y + .06, z + dz]
    const c = [X - dx, Y + .06, Z - dz], d = [X + dx, Y + .06, Z + dz]
    coords.push(...a, ...c, ...b, ...c, ...d, ...b)
  }
  function stairs(parts, y, z) {
    let last = y
    const treads = parts.map(s => {
      const xs = s.points.map(p => p[0]), x = Math.min(...xs)
      const top = Math.max(...s.points.map(p => p[1]))
      return { x, top, end: Math.max(...xs) }
    })
    for (const { x, top, end } of treads.sort((a, b) => a.x - b.x)) {
      if (last !== top) add(x - .008, last, z, x - .008, top, z)
      add(x, top, z, end, top, z)
      last = top
    }
  }
  const bands = data.bands ?? []
  for (const { axis: x, y, start, stop } of bands) add(x, y, start, x, y, stop, .18)
  for (const [i, j, z, , name] of data.cross ?? []) {
    const a = bands[i], b = bands[j]
    if (!a || !b) continue
    add(a.axis, a.y, z, a.end, a.y, z)
    stairs((data.solids ?? []).filter(p => p.floor === name && p.group === 'street'), a.y, z)
    add(b.x, b.y, z, b.axis, b.y, z)
  }
  const group = new T.Group()
  if (coords.length) {
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(coords, 3))
    group.add(new T.Mesh(g, new T.MeshBasicMaterial({ color: 0x106d5c, side: T.DoubleSide })))
  }
  return group
}

export function atlas(scene, data) {
  const plots = parcels(data)
  const terrain = naturalTerrain(data.hillside), axes = streets(data)
  const group = new T.Group(), cut = new T.Group()
  group.add(terrain, axes, plots.group, cut)
  scene.add(group)
  return { group, terrain, axes, plots, cut }
}

// Fill the ends of solids cut by the section plane.
export function sectionCaps(cut, data, level, layers) {
  for (const mesh of cut.children) {
    mesh.geometry.dispose()
    mesh.material.dispose()
  }
  cut.clear()
  if (!Number.isFinite(level)) return
  const colors = { terrain: 0xbac4ac, roads: 0xb8b1a3, shell: 0x5c7069, furniture: 0xa07453 }
  const points = [], colorsAtVertex = []
  for (const p of data.solids ?? []) {
    if (!layers[p.layer]) continue
    const color = new T.Color(colors[p.layer] ?? 0x5c7069)
    for (const ring of slice(p.points, 1, level)) {
      const path = ring.map(([x, z]) => new T.Vector2(x, z))
      for (const tri of T.ShapeUtils.triangulateShape(path, [])) for (const i of tri) {
        points.push(path[i].x, level - .004, path[i].y)
        colorsAtVertex.push(color.r, color.g, color.b)
      }
    }
  }
  if (!points.length) return
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(points, 3))
  geometry.setAttribute('color', new T.Float32BufferAttribute(colorsAtVertex, 3))
  cut.add(new T.Mesh(geometry, new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide })))
}

// Fit all lots or solids across changing aspect ratios, keeping space for the UI.
export function fitView(data, camera, top = false, height = 720) {
  const points = []
  for (const b of data.homes ?? []) {
    const [l, t, r, u] = b.bounds
    for (const x of [l, r]) for (const z of [t, u]) for (const y of [0, b.y + 5]) {
      points.push(new T.Vector3(x, y, z))
    }
  }
  if (!points.length) {
    for (const item of data.solids ?? []) {
      for (const p of item.points) points.push(new T.Vector3(...p))
    }
  }
  if (!points.length) points.push(new T.Vector3(-5, 0, -5), new T.Vector3(5, 5, 5))
  const centre = new T.Box3().setFromPoints(points).getCenter(new T.Vector3())
  const dir = new T.Vector3(-1, top ? 10000 : .86, top ? 0 : .18).normalize()
  const right = new T.Vector3().crossVectors(camera.up, dir).normalize()
  const up = new T.Vector3().crossVectors(dir, right)
  const tan = Math.tan(T.MathUtils.degToRad(camera.fov / 2))
  const padding = Math.min(.45, Math.max(.15, 180 / height))
  const w = height * camera.aspect
  const left = tan * camera.aspect * .9
  const rightEdge = tan * camera.aspect * (w >= 510 ? Math.min(.9, 1 - 248 / w) : .9)
  let distance = 0, minX = Infinity, maxX = -Infinity
  for (const v of points) {
    v.sub(centre)
    const depth = dir.dot(v), x = right.dot(v)
    distance = Math.max(distance, depth + Math.abs(up.dot(v)) / (tan * (1 - padding)))
    minX = Math.min(minX, x - depth * left)
    maxX = Math.max(maxX, x + depth * rightEdge)
  }
  distance = Math.max(distance, (maxX - minX) / (left + rightEdge))
  centre.addScaledVector(right, T.MathUtils.clamp(0, maxX - distance * rightEdge, minX + distance * left))
  return { centre, position: dir.multiplyScalar(distance).add(centre) }
}

export function pickSite(ray, groups, maxY, landings) {
  // Raycaster includes invisible children, so send only active solid surfaces.
  // Ignore signs, lines, foliage and the sky. Pick below the horizontal section.
  const meshes = groups.filter(g => g.visible).flatMap(g => g.children.filter(m => m.visible && m.isMesh))
  const hit = ray.intersectObjects(meshes, false).find(h => h.point.y <= maxY && h.point.y >= 0)
  if (!hit) return null
  const { x, z } = hit.point
  return { point: hit.point, options: landings(x, z, maxY) }
}
