import { scene as homeScene } from '../game/scene.mjs'
import {
  BatchedMesh,
  BufferAttribute,
  BufferGeometry,
  Group,
  Matrix4,
  Mesh,
  Vector3,
  type Box3,
  type Scene,
  type Material,
  type TypedArrayConstructor,
} from 'three'
import layout from '../game/layout.json' with { type: 'json' }

// All fixed pieces of the house are authored in the same world coordinates.
// Keep geometry for picking intact. Only the visual copy is spatially grouped.
export function staticParts(house: Group) {
  const identity = new Matrix4()
  house.updateWorldMatrix(true, true)
  return house.children.filter(
    (n): n is Mesh =>
      n instanceof Mesh &&
      n.name !== homeScene.nodes.cup &&
      n.name !== homeScene.nodes.chime &&
      n.name !== homeScene.nodes.guitar &&
      n.children.length === 0 &&
      n.matrixWorld.equals(identity) &&
      !n.morphTargetInfluences &&
      !!n.geometry.index,
  )
}

const floor = layout.storey - 0.082
// Separate the furniture below eye level from fixtures hanging above it.
// Isolate pieces at floor height so they cannot keep a whole room alive.
const heights = [
  1.4,
  floor - 0.205,
  layout.storey + 0.02,
  layout.storey + 1.54,
  layout.kagurazaka.levels[2] + 0.02,
  layout.kagurazaka.levels[3] + 0.02,
]
function layer(y: number) {
  for (let i = 0; i < heights.length; i++) if (y < heights[i]) return i
  return heights.length
}

// Gather nearby triangles in one bucket. A triangle is never cut at a
// boundary. Its bounds include all three vertices and room for wind motion.
export function blocks(mesh: Mesh, size = 2.04) {
  const shape = mesh.geometry
  const index = shape.index!.array,
    p = shape.attributes.position.array
  const areas = new Map<number, number[]>()
  for (let i = 0; i < index.length; i += 3) {
    const a = index[i] * 3,
      b = index[i + 1] * 3,
      c = index[i + 2] * 3
    const x = (p[a] + p[b] + p[c]) / 3,
      y = (p[a + 1] + p[b + 1] + p[c + 1]) / 3,
      z = (p[a + 2] + p[b + 2] + p[c + 2]) / 3
    const d = Math.max(Math.abs(x), Math.abs(z))
    // Use coarse sectors on the horizon. Indoors, split at the two
    // floor levels to avoid sending the entire building for every angle.
    const key =
      d > 44
        ? 300000 + Math.round(Math.atan2(x, z) * 4)
        : d > 8
          ? 200000 + Math.round(x / 10) * 64 + Math.round(z / 9)
          : Math.floor(x / size) + 64 * Math.floor(z / size) + 4096 * layer(y)
    let ids = areas.get(key)
    if (!ids) {
      ids = []
      areas.set(key, ids)
    }
    ids.push(index[i], index[i + 1], index[i + 2])
  }
  const map = new Uint32Array(shape.attributes.position.count)
  const parts: BufferGeometry[] = []
  for (const ids of areas.values()) {
    const copy = new BufferGeometry()
    const source: number[] = []
    for (let i = 0; i < ids.length; i++) {
      const v = ids[i]
      if (!map[v]) map[v] = source.push(v)
      ids[i] = map[v] - 1
    }
    for (const [name, a] of Object.entries(shape.attributes)) {
      const stride = 'data' in a ? a.data.stride : a.itemSize
      const offset = 'offset' in a ? a.offset : 0
      const array = new (a.array.constructor as TypedArrayConstructor)(source.length * a.itemSize)
      let j = 0
      for (const v of source)
        for (let k = 0; k < a.itemSize; k++) array[j++] = a.array[v * stride + offset + k]
      copy.setAttribute(name, new BufferAttribute(array, a.itemSize, a.normalized))
    }
    for (const v of source) map[v] = 0
    copy.setIndex(ids)
    copy.computeBoundingSphere()
    copy.boundingSphere!.radius += 0.21
    parts.push(copy)
  }
  return parts
}

// Use the same solid floor plates as Blender. If every ray from the eyes to
// a block crosses a single plate, that block cannot be seen. Leave clearance
// at edges for stereo separation, camera motion and the swaying curtains.
// Rectangles are conservative, inset 22cm from each outer edge. Never
// cull across the spiral, even while one eye is directly over the void.
const plates = [
  [-4.58, 4.38, 0.358, 5.12],
  [-1.226, 0.332, -3.24, 3.42],
  [-4.58,.312,-1.8,3.42],

  [2.56, 4.345, -3.268, 3.395],
  [0.29, 4.31, -3.255, -1.853],
].map(([l, r, b, f]) => [l + 0.22, r - 0.22, b + 0.22, f - 0.22])
export function underFloor({ min, max }: Box3, eye: Vector3) {
  const above = eye.y > floor
  const gap = Math.abs(eye.y - floor)
  const near = (above ? floor - max.y : min.y - floor) - 0.04
  if (gap < 0.36 || near <= 0) return false
  const far = (above ? floor - min.y : max.y - floor) + 0.04
  // At the floor plane, interpolation along any of the rays lies in [a,b].
  const a = (gap - 0.17) / (gap - 0.17 + far)
  const b = (gap + 0.17) / (gap + 0.17 + near)
  const x0 = eye.x + (min.x - eye.x) * (min.x < eye.x ? b : a)
  const x1 = eye.x + (max.x - eye.x) * (max.x < eye.x ? a : b)
  const z0 = eye.z + (min.z - eye.z) * (min.z < eye.z ? b : a)
  const z1 = eye.z + (max.z - eye.z) * (max.z < eye.z ? a : b)
  for (const p of plates) if (x0 > p[0] && x1 < p[1] && z0 > p[2] && z1 < p[3]) return true
  return false
}

function scenery(house: Group, material: Material) {
  const grouped = staticParts(house).flatMap((m) => blocks(m))
  let vertices = 0,
    indices = 0
  for (const part of grouped) {
    vertices += part.attributes.position.count
    indices += part.index!.count
  }
  const batch = new BatchedMesh(grouped.length, vertices, indices, material)
  batch.sortObjects = false
  const boxes = grouped.map((part) => {
    part.computeBoundingBox()
    batch.addInstance(batch.addGeometry(part))
    return part.boundingBox!
  })
  return { batch, boxes }
}

export function blockDrawing(house: Group, material: Material, scene: Scene) {
  const parts = staticParts(house)
  if (parts.length === 0) return
  let group: ReturnType<typeof scenery> | undefined
  const last = new Vector3(Infinity, 0, 0)
  return {
    rebuild() {
      if (group) {
        scene.remove(group.batch)
        group.batch.dispose()
      }
      group = scenery(house, material)
      scene.add(group.batch)
      for (const node of parts) node.visible = false
      last.x = Infinity
    },
    view(eye: Vector3) {
      if (!group || eye.distanceToSquared(last) < 0.06 ** 2) return
      last.copy(eye)
      const { batch, boxes } = group
      for (let i = 0; i < boxes.length; i++) batch.setVisibleAt(i, !underFloor(boxes[i], eye))
    },
  }
}
