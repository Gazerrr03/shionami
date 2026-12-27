import {
  Float32BufferAttribute,
  MathUtils,
  Vector3,
  type Object3D,
  type Raycaster,
  type SkinnedMesh,
} from 'three'
import type { DeepSeek } from './deepseek.ts'

export type Zone =
  | 'crown'
  | 'fin'
  | 'curl'
  | 'cheek'
  | 'shoulder'
  | 'sleeve'
  | 'hand'
  | 'apron'
  | 'skirt'
  | 'chest'
  | 'hip'
  | 'leg'
  | 'tail'

export type Hit = { zone: Zone; side: number; point: Vector3; mesh: SkinnedMesh; index: number }
export const grabbable = (zone: Zone) => zone === 'apron' || zone === 'skirt'
// Keep the surface for fingertip placement and hugs, without a separate reaction.
export const contactOnly = (zone: Zone) => zone === 'chest' || zone === 'hip'
const v = new Vector3(),
  rest = new Vector3()
const normal = new Vector3()
const { smoothstep, damp, clamp } = MathUtils

// Label in the bind pose. A raised cuff is still a cuff, even at face height.
function region(mesh: SkinnedMesh, i: number) {
  const { skinIndex, skinWeight, position } = mesh.geometry.attributes
  let slot = 0
  for (let k = 1; k < 4; k++) if (skinWeight.getComponent(i, k) > skinWeight.getComponent(i, slot)) slot = k
  const joint = skinIndex.getComponent(i, slot)
  const bone = mesh.skeleton.bones[joint]
  const { x, y, z } = rest.fromBufferAttribute(position, i)
  const name = bone.name
  const slotName = (mesh.parent && mesh.parent.name && /^(Skirt|Shoulder)/.test(mesh.parent.name)
    ? mesh.parent.name
    : mesh.name)
  let zone: Zone
  if (slotName === 'Tail') zone = 'tail'
  else if (slotName === 'Face') zone = 'cheek'
  else if (slotName === 'Locks' || slotName === 'Headband') zone = 'crown'
  else if (slotName === 'Hairstyle')
    zone = name.startsWith('Fin') ? 'fin' : name.startsWith('Curl') ? 'curl' : 'crown'
  else if (/^(Hand|Index|Middle|Ring|Pinky|Thumb)/.test(name)) zone = 'hand'
  else if (/^(Foot|Toe|Shin|Thigh)/.test(name)) zone = 'leg'
  else if (/^(Shoulder|UpperArm)/.test(name) && y > 1.218) zone = 'shoulder'
  else if (/^(Shoulder|UpperArm|Forearm|Twist)/.test(name)) zone = 'sleeve'
  else if (y > 1.125) zone = Math.abs(x) > 0.11 && y > 1.233 ? 'shoulder' : 'chest'
  else if (y > 0.915 && z > 0.033) zone = 'apron'
  else if (y > 0.78 && z < -0.018) zone = 'hip'
  else zone = 'skirt'
  return { zone, side: x < 0 ? -1 : 1, bone, joint }
}

// Draw the pad just clear of a shallow contact. Do not move the tracked
// position used for gestures. A deeply occluded finger cannot pull the mesh.
export function padOffset(hit: Hit, tip: Vector3, radius: number, out: Vector3) {
  const { mesh, index, point } = hit
  const { bone, joint } = region(mesh, index)
  normal
    .fromBufferAttribute(mesh.geometry.attributes.normal, index)
    .transformDirection(mesh.bindMatrix)
    .transformDirection(mesh.skeleton.boneInverses[joint])
    .transformDirection(bone.matrixWorld)
  const depth = v.subVectors(tip, point).dot(normal)
  const strength = 1 - smoothstep(v.length(), 0.014, 0.024)
  return out.copy(normal).multiplyScalar(strength * clamp(radius - depth, 0, 0.012))
}

type Cell = { bone: Object3D; center: Vector3; mesh: SkinnedMesh; indices: number[] }

// One sparse set of surface samples for near-field XR. Cull entire cells in
// bone space, then skin only nearby samples with their original four weights.
export class DeepSeekSurface {
  readonly meshes: SkinnedMesh[]
  private cells: Cell[] = []
  constructor(actor: DeepSeek) {
    const slots = new Set(['Body', 'Face', 'Hairstyle', 'Tail', 'Bodice', 'Sleeves', 'Skirt', 'Hosiery', 'Shoes', 'Dress', 'Locks', 'Headband'])
    const found: SkinnedMesh[] = []
    actor.traverse((node) => {
      const mesh = node as SkinnedMesh
      if (!mesh.isSkinnedMesh) return
      const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material
      if (mat && 'transparent' in mat && mat.transparent) return
      if (slots.has(mesh.name) || (mesh.parent && slots.has(mesh.parent.name))) found.push(mesh)
    })
    this.meshes = found
  }
  private index() {
    for (const mesh of this.meshes) {
      const pos = mesh.geometry.attributes.position
      const cells = new Map<number, Cell>(),
        seen = new Set<number>()
      const key = (p: Vector3, size: number) =>
        Math.floor(p.x / size) + 256 * Math.floor(p.z / size) + 65536 * Math.floor(p.y / size)
      for (let i = 0; i < pos.count; i++) {
        const grid = key(v.fromBufferAttribute(pos, i), 0.012)
        if (seen.has(grid)) continue
        seen.add(grid)
        const { bone, joint } = region(mesh, i)
        const id = key(v, 0.064) + 16777216 * joint
        let cell = cells.get(id)
        if (!cell) {
          const center = v.clone().divideScalar(0.064).floor().addScalar(0.5).multiplyScalar(0.064)
          center.applyMatrix4(mesh.bindMatrix).applyMatrix4(mesh.skeleton.boneInverses[joint])
          cell = { bone, center, mesh, indices: [] }
          cells.set(id, cell)
          this.cells.push(cell)
        }
        cell.indices.push(i)
      }
    }
  }
  near(point: Vector3, radius = 0.024): Hit | undefined {
    if (!this.cells.length) this.index()
    let best = radius * radius,
      index = -1,
      found: SkinnedMesh | undefined
    const margin = (0.094 + radius) ** 2
    for (const cell of this.cells) {
      if (v.copy(cell.center).applyMatrix4(cell.bone.matrixWorld).distanceToSquared(point) > margin) continue
      for (const i of cell.indices) {
        const d = cell.mesh
          .getVertexPosition(i, v)
          .applyMatrix4(cell.mesh.matrixWorld)
          .distanceToSquared(point)
        if (d < best) {
          best = d
          found = cell.mesh
          index = i
        }
      }
    }
    if (!found) return
    const { zone, side } = region(found, index)
    return {
      mesh: found,
      index,
      point: found.getVertexPosition(index, new Vector3()).applyMatrix4(found.matrixWorld),
      zone,
      side,
    }
  }
  // A screen click or a controller ray is infrequent. Resolve the foremost
  // real triangle, never a sphere through hair, a sleeve, or the wall.
  pick(ray: Raycaster, wall: number): Hit | undefined {
    // Three keeps the sphere from the first raycast. In this rig Body
    // includes the hands: the next pose can put a palm outside that sphere.
    // Refresh at pick time only. Keep the exact triangle and wall tests.
    for (const mesh of this.meshes) {
      if (mesh.name !== 'Body' && mesh.parent?.name !== 'Body') continue
      mesh.computeBoundingSphere()
      if (mesh.boundingBox) mesh.computeBoundingBox()
    }
    const hit = ray.intersectObjects(this.meshes, false)[0]
    if (!hit?.face || hit.distance > Math.min(2.45, wall + 0.006)) return
    const mesh = hit.object as SkinnedMesh
    let index = hit.face.a,
      best = Infinity
    for (const id of [hit.face.a, hit.face.b, hit.face.c]) {
      const d = mesh.getVertexPosition(id, v).applyMatrix4(mesh.matrixWorld).distanceToSquared(hit.point)
      if (d < best) {
        best = d
        index = id
      }
    }
    const { zone, side } = region(mesh, index)
    return { mesh, index, zone, side, point: hit.point }
  }
}

// A grab is a reversible local fabric displacement, before skinning. Apply
// exactly the same field to the colour mesh and its ink shell. No leg, hand,
// hair or body joints are pulled. Only the active patch is uploaded.
type Patch = {
  pos: Float32BufferAttribute
  color?: Float32BufferAttribute
  ids: number[]
  base: number[]
  weights: number[]
  tint: number[]
  shadow: number[]
}

function editable(mesh: SkinnedMesh, key: 'position' | 'color') {
  const src = mesh.geometry.attributes[key]
  if (src instanceof Float32BufferAttribute) return src
  const copy = new Float32BufferAttribute(new Float32Array(3 * src.count), 3)
  for (let i = 0; i < src.count; i++) copy.setXYZ(i, src.getX(i), src.getY(i), src.getZ(i))
  mesh.geometry.setAttribute(key, copy)
  return copy
}

// Merge pending writes, even when the outline is hidden in light mode.
function upload(attr: Float32BufferAttribute, ids: number[]) {
  const prior = attr.updateRanges[0]
  const start = Math.min(prior?.start ?? Infinity, ids[0] * 3)
  const end = Math.max(prior ? prior.start + prior.count : 0, (ids[ids.length - 1] + 1) * 3)
  attr.clearUpdateRanges()
  attr.addUpdateRange(start, end - start)
  attr.needsUpdate = true
}
export class ClothFold {
  private patches: Patch[] = []
  private normal = new Vector3()
  private delta = new Vector3()
  private target = new Vector3()
  private tangent = new Vector3()
  get offset() {
    return this.delta.length()
  }
  grab(hit: Hit) {
    this.reset()
    const center = new Vector3().fromBufferAttribute(hit.mesh.geometry.attributes.position, hit.index)
    this.normal.set(center.x, 0, center.z).normalize()
    this.tangent.set(this.normal.z, 0, -this.normal.x)
    const root = hit.mesh.parent?.name === 'Skirt' ? hit.mesh.parent.parent! : hit.mesh.parent!
    const outline = root.getObjectByName('Skirt_|_Line') ?? root.getObjectByName('Body_|_Line')
    for (const mesh of [hit.mesh, outline as SkinnedMesh]) {
      if (!mesh) continue
      const pos = editable(mesh, 'position')
      const color = mesh.geometry.attributes.color ? editable(mesh, 'color') : undefined
      const ids: number[] = [],
        base: number[] = [],
        weights: number[] = []
      const tint: number[] = [],
        shadow: number[] = []
      for (let i = 0; i < pos.count; i++) {
        const d = v.fromBufferAttribute(pos, i).distanceTo(center)
        if (d >= 0.105 || v.y > 1.13) continue
        const { zone } = region(mesh, i)
        if (!grabbable(zone)) continue
        ids.push(i)
        base.push(v.x, v.y, v.z)
        const w = (1 - smoothstep(d, 0, 0.105)) * (1 - smoothstep(v.y, 1.074, 1.13))
        weights.push(w)
        if (color) {
          // The dress is painted/unlit. Shade the underside of the raised
          // ridge and its two creases without changing the baked drape.
          const below = center.y - v.y
          const across = Math.abs(v.sub(center).dot(this.tangent))
          const crease = 1 - smoothstep(Math.abs(across - 0.52 * Math.abs(below) - 0.012), 0, 0.019)
          shadow.push(w * (0.22 * smoothstep(below, -0.008, 0.022) + 0.18 * crease - 0.07))
          tint.push(color.getX(i), color.getY(i), color.getZ(i))
        }
      }
      if (ids.length) this.patches.push({ pos, color, ids, base, weights, tint, shadow })
    }
  }
  update(dt: number, pull?: Vector3) {
    if (!this.patches.length) return
    this.target.setScalar(0)
    if (pull) {
      // Positive normal only. Lateral travel never moves a fold inside the lining.
      this.target
        .copy(this.normal)
        .multiplyScalar(clamp(0.011 + 0.66 * pull.dot(this.normal), 0.009, 0.029))
        .addScaledVector(this.tangent, clamp(0.36 * pull.dot(this.tangent), -0.011, 0.011))
      this.target.y = clamp(0.005 + pull.y * 0.47, -0.004, 0.017)
    }
    this.delta.lerp(this.target, damp(0, 1, pull ? 24 : 16, dt))
    if (!pull && this.offset < 0.0001) this.reset()
    else this.apply()
  }
  private apply() {
    const { x, y, z } = this.delta
    const amount = smoothstep(this.offset, 0, 0.021)
    for (const { pos, color, ids, base, weights, tint, shadow } of this.patches) {
      for (let i = 0, j = 0; i < ids.length; i++, j += 3) {
        const w = weights[i]
        pos.setXYZ(ids[i], base[j] + x * w, base[j + 1] + y * w, base[j + 2] + z * w)
        if (color) {
          const shade = shadow[i] * amount
          color.setXYZ(
            ids[i],
            tint[j] * (1 - shade),
            tint[j + 1] * (1 - 0.91 * shade),
            tint[j + 2] * (1 - 0.73 * shade),
          )
        }
      }
      upload(pos, ids)
      if (color) upload(color, ids)
    }
  }
  reset() {
    this.delta.setScalar(0)
    this.apply()
    this.patches.length = 0
  }
}
