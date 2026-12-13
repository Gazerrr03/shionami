// A portable afternoon. Bake direct light into vertex colours here: generic
// GLB viewers have no access to the house's live WebXR shaders.
import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { MeshBVH } from 'three-mesh-bvh'
import { readFileSync } from 'node:fs'
import { document, write, colors } from './format.mjs'
import { locations } from '../../src/game/home.ts'
import { ground } from '../../src/game/walk.ts'

const direction = new T.Vector3(-0.445, 0.292, 0.847).normalize()
const { feet, partner } = locations.room
const align = new T.Matrix4()
  .makeRotationY(-Math.atan2(feet[0] - partner[0], feet[2] - partner[2]))
  .multiply(new T.Matrix4().makeTranslation(-partner[0], -partner[1], -partner[2]))
const p = new T.Vector3(),
  n = new T.Vector3()
function sunlight(meshes) {
  const geometry = mergeGeometries(
    meshes.map((g) => {
      const o = new T.BufferGeometry()
      return o.setAttribute('position', g.attributes.position).setIndex(g.index.clone())
    }),
  )
  const tree = new MeshBVH(geometry)
  const ray = new T.Ray(new T.Vector3(), direction)
  return (rgb, i, ao, id) => {
    const facing = n.dot(direction)
    const lit =
      facing > 0 &&
      !tree.raycastFirst(
        ray.set(ray.origin.copy(p).addScaledVector(n, 0.009), direction),
        T.DoubleSide,
        0.002,
        28,
      )
    const gain = lit ? Math.min(1, facing * 1.55 + 0.29) : 0
    const room = Math.abs(p.x) < 4.56 && p.z < 3.565 && p.z > -3.565
    const shade = (0.85 + n.y * 0.17) * (room ? 0.535 : 0.683) * T.MathUtils.clamp(ao, 0.29, 1)
    const light = [shade + 0.13 + 1.33 * gain, shade + 0.064 + 0.91 * gain, shade + 0.106 + 0.42 * gain]
    for (let j = 0; j < 3; j++)
      rgb[i * 3 + j] = Math.min(1, rgb[i * 3 + j] * (id === 4 ? 1.66 : light[j]))
  }
}

// The Rexclaw pack uses the upstairs walkable footprint, with gaps for the
// stairwell, walls and furniture. A shared index joins neighboring cells.
function navigation() {
  const verts = [],
    indices = [],
    used = new Map()
  const allowed = (x, z) => ground(x, z, 2.94) === 2.94
  function point(x, z) {
    const id = x * 1000 + z
    if (!used.has(id)) {
      used.set(id, verts.length / 3)
      verts.push(x * 0.12, 2.94, z * 0.12)
    }
    return used.get(id)
  }
  for (let x = -38; x < 38; x++)
    for (let z = -27; z < 41; z++) {
      const corners = [
        [x, z],
        [x, z + 1],
        [x + 1, z + 1],
        [x + 1, z],
      ]
      if (corners.every(([a, b]) => allowed(a * 0.12, b * 0.12))) {
        const [a, b, c, d] = corners.map((pair) => point(...pair))
        indices.push(a, b, c, a, c, d)
      }
    }
  return new T.BufferGeometry()
    .setAttribute('position', new T.Float32BufferAttribute(verts, 3))
    .setIndex(indices)
}

function sky() {
  const sphere = new T.SphereGeometry(137, 112, 68)
  for (let i = 0; i < sphere.attributes.position.count; i++) {
    p.fromBufferAttribute(sphere.attributes.position, i).normalize()
    const u = 0.5 + Math.atan2(-p.x, p.z) / Math.PI
    sphere.attributes.uv.setXY(
      i,
      1 - Math.abs(1 - Math.abs(u)),
      1 - T.MathUtils.clamp((Math.asin(p.y) + 0.019) / 1.13, 0, 0.998),
    )
  }
  return sphere
}

function water() {
  const plane = new T.PlaneGeometry(256, 256, 120, 128).rotateX(-Math.PI / 2).translate(0, -2.28, 0)
  const tint = []
  for (let i = 0; i < plane.attributes.position.count; i++) {
    p.fromBufferAttribute(plane.attributes.position, i)
    const sparkle = 0.18 * Math.pow(Math.sin(p.z * 1.13 - p.x * 0.36), 14) + 0.04 * Math.sin(p.z)
    const path = Math.exp(-Math.abs(p.x + p.z * 0.488) * 0.194)
    tint.push(
      0.103 + sparkle + path * 0.602,
      0.241 + sparkle + path * 0.324,
      0.35 + sparkle + path * 0.118,
    )
  }
  return plane.setAttribute('color', new T.Float32BufferAttribute(tint, 3))
}
export async function home(source) {
  const { doc, scene, attr } = document()
  const flat = doc.createMaterial('Pigment').setDoubleSided(true)
  const invisible = doc.createMaterial('Walkable').setBaseColorFactor([0, 0, 0, 0]).setAlphaMode('BLEND')
  function picture(id) {
    const tex = doc
      .createTexture(id)
      .setImage(readFileSync('studio/art/' + id + '.png'))
      .setMimeType('image/png')
    return doc.createMaterial(id).setDoubleSided(true).setBaseColorTexture(tex)
  }
  const album = picture('sleeves'),
    sunset = picture('komorebi')
  const meshes = []
  source.traverse((o) => {
    if (o.isMesh) meshes.push(o.geometry.clone().applyMatrix4(o.matrixWorld))
  })
  const light = sunlight(meshes)
  function add(g, name, material, paint = false) {
    const { position, normal, color, uv } = g.attributes
    const rgb = color ? colors(color) : null
    const plain = [],
      art = []
    if (paint) {
      for (let i = 0; i < position.count; i++) {
        if (uv.getX(i) > 1) continue
        p.fromBufferAttribute(position, i)
        n.fromBufferAttribute(normal, i).normalize()
        light(rgb, i, uv.getY(i), Math.round(uv.getX(i) * 32))
      }
      const ids = g.index.array
      for (let j = 0; j < ids.length; j += 3) {
        const set = uv.getX(ids[j]) > 1 ? art : plain
        set.push(ids[j], ids[j + 1], ids[j + 2])
      }
    }
    g.applyMatrix4(align)
    const pos = attr(position.array)
    const mesh = doc.createMesh(name)
    const faces = (indices, mat) => {
      const prim = doc
        .createPrimitive()
        .setMaterial(mat)
        .setAttribute('POSITION', pos)
        .setIndices(attr(indices, 'SCALAR'))
      if (mat === sunset || mat === album) prim.setAttribute('TEXCOORD_0', attr(uv.array, 'VEC2'))
      else if (rgb)
        prim.setAttribute(
          'COLOR_0',
          attr(Uint8Array.from(rgb, (c) => Math.round(T.MathUtils.clamp(c, 0, 1) * 255))).setNormalized(
            true,
          ),
        )
      mesh.addPrimitive(prim)
    }
    faces(art.length ? new Uint32Array(plain) : g.index.array, material)
    if (art.length) faces(new Uint32Array(art), album)
    scene.addChild(doc.createNode(name).setMesh(mesh))
  }
  let i = 0
  source.traverse((o) => {
    if (o.isMesh) add(meshes[i++], o.name, flat, true)
  })
  add(navigation(), 'Shionami-navmesh', invisible)
  add(water(), 'Bay', flat)
  add(sky(), 'Sky', sunset)
  await write('Shionami.glb', doc, (json) => {
    json.extensionsUsed = ['KHR_materials_unlit']
    for (const mat of json.materials) mat.extensions = { KHR_materials_unlit: {} }
    for (const sampler of json.samplers ?? []) sampler.wrapS = 10497
  })
}
