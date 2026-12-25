import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { compileTerrain } from './terrain.mjs'

// Survey solids are extrusions along an axis. Rebuild the profile rather than
// triangulating the bounding box used by the clearance checks.
export function solid(points) {
  const vertices = points.map(p => new T.Vector3(...p))
  const n = points.length / 2
  const direction = vertices[n].clone().sub(vertices[0])
  const depth = direction.length()
  direction.normalize()
  const u = Math.abs(direction.x) > 0.5 ? new T.Vector3(0, 0, 1) : new T.Vector3(1, 0, 0)
  const v = direction.clone().cross(u)
  const shape = new T.Shape(vertices.slice(0, n).map(p => new T.Vector2(p.dot(u), p.dot(v))))
  const bevel = Math.min(.005, depth * .08)
  const matrix = new T.Matrix4().makeBasis(u, v, direction)
  matrix.setPosition(direction.clone().multiplyScalar(vertices[0].dot(direction)))
  const geo = new T.ExtrudeGeometry(shape, { depth, bevelEnabled: points.length !== 8, bevelSegments: 1, bevelThickness: bevel, bevelSize: bevel })
  geo.applyMatrix4(matrix)
  const { position: p, normal, uv } = geo.attributes
  for (let i = 0; i < p.count; i++) {
    const horizontal = Math.abs(normal.getY(i)) > .7
    uv.setXY(i, Math.abs(normal.getX(i)) > .7 ? p.getZ(i) : p.getX(i), horizontal ? p.getZ(i) : p.getY(i))
  }
  return geo
}

// The CLI uses the same geometry as the viewport to resolve what the camera is facing.
export function sightline(data, feet, eye, yaw, pitch) {
  const start = new T.Vector3(...feet)
  start.y += eye
  const direction = new T.Vector3(Math.cos(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.sin(yaw) * Math.cos(pitch))
  const ray = new T.Raycaster(start, direction, .035)
  const mat = new T.MeshBasicMaterial({ side: T.DoubleSide })
  let nearest = null
  for (const [index, part] of (data.solids ?? []).entries()) {
    const geometry = solid(part.points)
    const [hit] = ray.intersectObject(new T.Mesh(geometry, mat))
    if (hit && hit.distance < ray.far) {
      ray.far = hit.distance
      nearest = { index, name: part.name, material: part.material, metres: +hit.distance.toFixed(3) }
    }
    geometry.dispose()
  }
  mat.dispose()
  return nearest
}

function swatch(kind) {
  if (typeof document === 'undefined') return null
  const tile = document.createElement('canvas')
  tile.width = tile.height = 512
  const ctx = tile.getContext('2d')
  let seed = 131
  const rand = () => (seed = 16807 * seed % 2147483647) / 2147483647
  ctx.fillStyle = '#faf9f5'
  ctx.fillRect(0, 0, 512, 512)
  if (['stone', 'rock', 'masonry', 'paving', 'slate', 'tile', 'copper'].includes(kind)) {
    const size = kind === 'rock' ? 128 : ['slate', 'tile', 'copper'].includes(kind) ? 32 : 64
    ctx.fillStyle = '#c1bdb1'
    ctx.fillRect(0, 0, 512, 512)
    for (let y = 0; y < 512; y += size) for (let x = -(y / size % 2) * size; x < 512; x += size * 2) {
      const tint = 231 + rand() * 23
      ctx.fillStyle = 'rgb(' + tint + ',' + tint + ',' + (tint - 3) + ')'
      ctx.fillRect(x + 1, y + 1, size * 2 - 2, size - 2)
      ctx.fillStyle = '#fff9'
      ctx.fillRect(x + 1, y + 1, size * 2 - 2, 2)
    }
  } else if (['wood', 'green', 'plank', 'chestnut'].includes(kind)) {
    ctx.fillStyle = '#99927e'
    for (let i = 0; i < 512; i += 64) ctx.fillRect(i, 0, 2, 512)
    for (let i = 0; i < 360; i++) {
      ctx.fillStyle = 'rgba(64,40,28,' + rand() * .13 + ')'
      ctx.fillRect(rand() * 512, rand() * 640 - 160, rand() * 2, rand() * 180)
    }
  }
  const pixels = ctx.getImageData(0, 0, 512, 512)
  for (let i = 0; i < pixels.data.length; i += 4) {
    const d = rand() * 18 - 12
    for (let c = 0; c < 3; c++) pixels.data[i + c] += d
  }
  ctx.putImageData(pixels, 0, 0)
  const tex = new T.CanvasTexture(tile)
  tex.colorSpace = T.SRGBColorSpace
  tex.wrapS = tex.wrapT = T.RepeatWrapping
  tex.repeat.set(.5, .5)
  tex.anisotropy = 4
  return tex
}

export function daylight(scene, centre, size) {
  scene.background = new T.Color(0xc6e2e6)
  scene.fog = new T.FogExp2(0xd7e6e4, .0016)
  const sun = new T.DirectionalLight(0xfff0d8, 2.15)
  sun.position.copy(centre).add(new T.Vector3(-45, 72, 48).multiplyScalar(Math.max(1, size / 75)))
  sun.target.position.copy(centre)
  sun.castShadow = true
  const s = Math.max(24, size * 1.15)
  Object.assign(sun.shadow.camera, { left: -s, right: s, top: s, bottom: -s, near: 2, far: Math.max(320, size * 5) })
  sun.shadow.camera.updateProjectionMatrix()
  sun.shadow.mapSize.set(2048, 2048)
  sun.shadow.normalBias = .024
  sun.shadow.bias = -.0003
  sun.shadow.radius = 2
  scene.add(sun, sun.target, new T.HemisphereLight(0xe4f3ff, 0xd1ba98, 1.62))
  const sky = new T.Mesh(new T.SphereGeometry(1800, 32, 20), new T.ShaderMaterial({
    side: T.BackSide, depthWrite: false,
    vertexShader: `varying vec3 ray;
      void main(){ray=position;gl_Position=projectionMatrix*viewMatrix*vec4(position+cameraPosition,1.);}`,
    fragmentShader: `varying vec3 ray;
      void main(){
        vec3 d=normalize(ray);
        vec3 rgb=mix(vec3(.84,.90,.88),vec3(.16,.47,.69),smoothstep(-.035,.72,d.y));
        float glow=max(dot(d,normalize(vec3(-.68,.62,.48))),0.);
        gl_FragColor=vec4(rgb+vec3(1.,.82,.56)*(.28*pow(glow,14.)+pow(glow,650.)),1.);
        #include <colorspace_fragment>
      }`
  }))
  sky.frustumCulled = false
  scene.add(sky)
}

export function water(scene, level = 0) {
  const geometry = new T.PlaneGeometry(2600, 2600)
  geometry.rotateX(-Math.PI / 2)
  const sea = new T.Mesh(geometry, new T.ShaderMaterial({
    transparent: true,
    vertexShader: `varying vec3 pt;
      void main(){pt=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(pt,1.);}`,
    fragmentShader: `varying vec3 pt;
      void main(){
        vec3 dir=normalize(cameraPosition-pt);
        float far=length(cameraPosition-pt);
        vec2 p=pt.xz;
        float wave=sin(p.x*.65+sin(p.y*.95))+sin(p.y*2.8+sin(p.x*1.1))+.38*sin(p.y*6.5-p.x);
        float light=smoothstep(.7,2.25,wave);
        vec3 col=mix(vec3(.048,.29,.33),vec3(.32,.67,.71),pow(1.-max(0.,dir.y),3.6));
        float near=1.-smoothstep(12.,95.,far);
        col+=vec3(.52,.68,.66)*light*.17*near;
        gl_FragColor=vec4(mix(col,vec3(.79,.88,.87),smoothstep(60.,720.,far)),.91);
        #include <colorspace_fragment>
      }`
  }))
  sea.position.y = level
  sea.name = 'WaterSurface'
  scene.add(sea)
  return sea
}

// Build continuous heightfield mesh + 1m minor / 5m major contour lines.
export function buildHeightfield(terrain) {
  const { grid, seaLevel } = terrain
  const verts = [], colors = [], minor = [], major = []
  const seabed = new T.Color(0x8faea8)
  const sand = new T.Color(0xe6d2a8)
  const meadow = new T.Color(0x7ca274)
  const upland = new T.Color(0x5c845d)
  const cliff = new T.Color(0x9e9585)
  const skirt = new T.Color(0x7f776a)

  const pts = grid.map(row => row.map(v => new T.Vector3(...v)))
  function colorFor(v) {
    if (v.y < seaLevel - 0.1) return seabed.clone().lerp(sand, Math.max(0, (v.y - seaLevel + 4) / 4))
    const slope = terrain.slopePctAt(v.x, v.z)
    let base
    if (v.y < seaLevel + 1.9) {
      base = sand.clone().lerp(meadow, Math.max(0, (v.y - seaLevel - 0.4) / 1.5))
    } else if (v.y < 14) {
      base = meadow.clone().lerp(upland, (v.y - 1.9) / 12.1)
    } else {
      base = upland.clone().lerp(cliff, Math.min(0.45, (v.y - 14) / 22))
    }
    if (slope > 36) base.lerp(cliff, Math.min(0.88, (slope - 36) / 38))
    return base
  }

  function addTri(a, b, c, isSide = false) {
    for (const v of [a, b, c]) {
      verts.push(v.x, v.y, v.z)
      const col = isSide ? skirt : colorFor(v)
      colors.push(col.r, col.g, col.b)
    }
    if (isSide) return
    const minY = Math.min(a.y, b.y, c.y), maxY = Math.max(a.y, b.y, c.y)
    if (maxY < seaLevel) return
    const tri = [a, b, c]
    for (let level = Math.max(Math.ceil(seaLevel), Math.floor(minY) + 1); level <= maxY; level++) {
      const hits = []
      for (let k = 0; k < 3; k++) {
        const u = tri[k], w = tri[(k + 1) % 3]
        if ((u.y < level) === (w.y < level)) continue
        const hit = u.clone().lerp(w, (level - u.y) / (w.y - u.y))
        hit.y += 0.045
        hits.push(hit)
      }
      if (hits.length === 2) {
        if (level % 5 === 0) major.push(...hits)
        else minor.push(...hits)
      }
    }
  }

  function addSkirt(a, b) {
    const baseY = seaLevel - 5
    const fa = a.clone().setY(baseY), fb = b.clone().setY(baseY)
    addTri(a, b, fb, true)
    addTri(fb, fa, a, true)
  }

  for (let j = 0; j < pts.length; j++) {
    const row = pts[j]
    for (let i = 0; i < row.length; i++) {
      const a = row[i], b = row[i + 1], c = pts[j + 1]?.[i]
      if (b && c) {
        const d = pts[j + 1][i + 1]
        addTri(a, c, b)
        addTri(c, d, b)
      }
      if (b && (j === 0 || !c)) addSkirt(a, b)
      if (c && (i === 0 || !b)) addSkirt(a, c)
    }
  }

  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(verts, 3))
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  geo.computeVertexNormals()
  const mesh = new T.Mesh(geo, new T.MeshStandardMaterial({
    vertexColors: true, roughness: 0.92, metalness: 0.02, side: T.DoubleSide,
  }))
  mesh.name = 'NaturalTerrain'
  mesh.userData = { layer: 'terrain', label: '自然地形' }
  mesh.receiveShadow = true
  mesh.castShadow = true

  const contourGroup = new T.Group()
  contourGroup.name = 'Contours'
  if (minor.length) {
    contourGroup.add(new T.LineSegments(
      new T.BufferGeometry().setFromPoints(minor),
      new T.LineBasicMaterial({ color: 0x3b5842, transparent: true, opacity: 0.34 })
    ))
  }
  if (major.length) {
    contourGroup.add(new T.LineSegments(
      new T.BufferGeometry().setFromPoints(major),
      new T.LineBasicMaterial({ color: 0x1f3a2c, transparent: true, opacity: 0.72 })
    ))
  }
  return { mesh, contourGroup }
}

// Render declarative draped roads (data.roads) and parcels (data.parcels) when present.
function buildDeclarativeLayers(groups, data, terrain) {
  for (const road of data.roads ?? []) {
    const pts = (road.points ?? []).map(([x, y, z]) =>
      new T.Vector3(x, (terrain ? terrain.heightAt(x, z) ?? y : y) + 0.08, z)
    )
    if (pts.length < 2) continue
    const width = (road.width ?? 3.2) / 2
    const verts = []
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1]
      const dir = b.clone().sub(a).setY(0).normalize()
      const side = new T.Vector3(-dir.z, 0, dir.x).multiplyScalar(width)
      const aL = a.clone().add(side), aR = a.clone().sub(side)
      const bL = b.clone().add(side), bR = b.clone().sub(side)
      verts.push(...aL.toArray(), ...bL.toArray(), ...aR.toArray(), ...aR.toArray(), ...bL.toArray(), ...bR.toArray())
    }
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(verts, 3))
    g.computeVertexNormals()
    const mesh = new T.Mesh(g, new T.MeshStandardMaterial({ color: 0xe9e1ce, roughness: 0.9, side: T.DoubleSide }))
    mesh.name = road.name || road.id || 'Road'
    mesh.userData = { layer: 'roads', label: mesh.name, objectId: road.id }
    mesh.receiveShadow = true
    groups.roads.add(mesh)
  }

  for (const parcel of data.parcels ?? []) {
    const ring = parcel.polygon ?? []
    if (ring.length < 3) continue
    const y = parcel.elevation ?? (terrain ? terrain.heightAt(ring[0][0], ring[0][1]) ?? 1 : 1)
    const shape = new T.Shape(ring.map(([x, z]) => new T.Vector2(x, -z)))
    const g = new T.ExtrudeGeometry(shape, { depth: 0.22, bevelEnabled: false })
    g.rotateX(-Math.PI / 2)
    g.translate(0, y + 0.08, 0)
    const mesh = new T.Mesh(g, new T.MeshStandardMaterial({
      color: 0xd7914a, roughness: 0.95, transparent: true, opacity: 0.78, side: T.DoubleSide,
    }))
    mesh.name = parcel.name || parcel.id || 'Parcel'
    mesh.userData = { layer: 'parcels', label: mesh.name, objectId: parcel.id }
    groups.parcels.add(mesh)
  }
}

function skyline(scene, data) {
  const meshes = []
  for (const [h, ring] of data.skyline ?? []) {
    const outline = new T.Shape(ring.map(([x, z]) => new T.Vector2(x, -z)))
    const g = new T.ExtrudeGeometry(outline, { depth: h, bevelEnabled: false })
    g.rotateX(-Math.PI / 2)
    meshes.push(g)
  }
  if (meshes.length) {
    scene.add(new T.Mesh(mergeGeometries(meshes), new T.MeshLambertMaterial({ color: 0xb8bba8 })))
    for (const g of meshes) g.dispose()
  }
}

export function buildSpace(scene, data) {
  const hasHeightfield = Array.isArray(data.landforms) || Array.isArray(data.sizeM)
  const terrain = hasHeightfield ? compileTerrain(data) : null

  const groups = {}
  for (const key of ['terrain', 'contours', 'roads', 'parcels', 'shell', 'covers', 'furniture', 'detail', 'trim', 'context']) {
    groups[key] = new T.Group()
    groups[key].name = key
    scene.add(groups[key])
  }

  let centre = new T.Vector3(0, 6, 0), size = 95
  if (terrain) {
    const { mesh, contourGroup } = buildHeightfield(terrain)
    groups.terrain.add(mesh)
    groups.contours.add(contourGroup)
    size = Math.max(terrain.width, terrain.depth) * 0.55
    centre = new T.Vector3(0, (terrain.summary.maxElevM + terrain.seaLevel) * 0.35, 0)
  } else {
    const box = new T.Box3()
    for (const item of data.solids ?? []) for (const p of item.points) box.expandByPoint(new T.Vector3(...p))
    if (!box.isEmpty()) {
      centre = box.getCenter(new T.Vector3())
      size = Math.max(24, box.getSize(new T.Vector3()).length() * .55)
    }
  }

  daylight(scene, centre, size)
  const sea = data.waterLevel !== null ? water(scene, terrain ? terrain.seaLevel : (data.waterLevel ?? 0)) : null
  if (sea) groups.terrain.add(sea)

  buildDeclarativeLayers(groups, data, terrain)
  skyline(groups.context, data)

  const batches = new Map(), materials = new Map()
  for (const [idx, item] of (data.solids ?? []).entries()) {
    const group = item.cover ? 'covers' : (groups[item.layer] ? item.layer : 'shell')
    const key = item.material ?? 'stone'
    const id = group + '/' + key
    if (!batches.has(id)) batches.set(id, { group, key, geometries: [], names: [] })
    batches.get(id).geometries.push(solid(item.points))
    batches.get(id).names.push(item.name || ('Solid-' + idx))
  }
  for (const { group, key, geometries, names } of batches.values()) {
    const glass = key === 'glass'
    const colorHex = data.colors?.[key] ?? 'c9c3b6'
    if (!materials.has(key)) materials.set(key, new T.MeshStandardMaterial({
      color: '#' + colorHex, map: glass ? null : swatch(key), side: T.DoubleSide,
      transparent: glass, opacity: glass ? .3 : 1, roughness: glass ? .28 : .93,
    }))
    const mesh = new T.Mesh(mergeGeometries(geometries), materials.get(key))
    for (const geo of geometries) geo.dispose()
    mesh.castShadow = !glass
    mesh.receiveShadow = true
    mesh.name = names[0]
    mesh.userData = { layer: group === 'covers' ? 'shell' : group, label: group }
    groups[group].add(mesh)
  }
  return { groups, terrain }
}
