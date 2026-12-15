import { restArm } from '../../src/game/arms.ts'
import { Quaternion, Vector3, Matrix4 } from 'three'
const X = new Vector3(1, 0, 0),
  Y = new Vector3(0, 1, 0),
  Z = new Vector3(0, 0, 1)
export const vec = (...v) => new Vector3(...v)
export const spin = (axis, angle) => new Quaternion().setFromAxisAngle([X, Y, Z][axis], angle)
export const turn = (a, b) =>
  new Quaternion().setFromUnitVectors(a.clone().normalize(), b.clone().normalize())

// The home rig rests with its arms down. VRM uses a +Z forward T-pose.
// A segment's rest rotation maps its original vertices into that T-pose.
export function humanoid(source, { scene, doc }, animation = false) {
  const bones = new Map(),
    parts = new Map()
  const root = doc.createNode('DeepSeek')
  scene.addChild(root)
  const add = (name, parent, part, offset, rotation = new Quaternion()) => {
    const base = bones.get(parent)
    const object = part && source.getObjectByName(part)
    const local = offset ?? object.position.clone()
    const position = local.clone().add(base?.position ?? vec())
    const node = doc.createNode(name).setTranslation(local.toArray())
    ;(base?.node ?? root).addChild(node)
    const bone = { name, node, position, rotation, index: bones.size, object }
    bones.set(name, bone)
    if (part) parts.set(part, bone)
    return bone
  }
  add('hips', null, 'Hips')
  add('spine', 'hips', 'Spine')
  add('chest', 'spine', 'Chest')
  add('neck', 'chest', 'Neck')
  add('head', 'neck', 'Head')
  for (const s of [-1, 1]) {
    const side = s > 0 ? 'left' : 'right',
      id = s > 0 ? 'R' : 'L'
    const upper = source.getObjectByName('Lower' + id).position
    const lower = source.getObjectByName('Hand' + id).position
    const [arm, forearm, palm] = restArm(s, upper, lower)
    add(side + 'UpperLeg', 'hips', 'Thigh' + id)
    add(side + 'LowerLeg', side + 'UpperLeg', 'Calf' + id)
    add(side + 'Foot', side + 'LowerLeg', 'Shoe' + id)
    add(side + 'Shoulder', 'chest', null, vec(s * 0.086, 0.154, 0))
    add(side + 'UpperArm', side + 'Shoulder', 'Upper' + id, vec(0.093 * s, 0, 0), arm)
    add(side + 'LowerArm', side + 'UpperArm', 'Lower' + id, vec(s * upper.length(), 0, 0), forearm)
    add(side + 'Hand', side + 'LowerArm', 'Hand' + id, vec(s * lower.length(), 0, 0), palm)
    if (!animation) {
      add(side + 'Eye', 'head', 'Iris' + id, vec(0.042 * s, 0.048, 0.079))
      for (const [finger, len] of Object.entries({
        Index: 0.066,
        Middle: 0.077,
        Ring: 0.07,
        Little: 0.054,
      })) {
        const i = ['Index', 'Middle', 'Ring', 'Little'].indexOf(finger)
        const base = side + finger
        add(base + 'Proximal', side + 'Hand', null, vec(s * 0.066, 0, 0.0264 - 0.0173 * i))
        add(base + 'Intermediate', base + 'Proximal', null, vec(s * len * 0.48, -0.003, 0))
        add(base + 'Distal', base + 'Intermediate', null, vec(s * len * 0.319, -0.005, 0))
      }
      add(side + 'ThumbMetacarpal', side + 'Hand', null, vec(s * 0.02, -0.004, 0.025))
      add(side + 'ThumbProximal', side + 'ThumbMetacarpal', null, vec(s * 0.028, -0.016, 0.016))
      add(side + 'ThumbDistal', side + 'ThumbProximal', null, vec(s * 0.018, -0.012, 0.007))
    }
  }
  function attachment(mesh) {
    let at = mesh
    while (at && !parts.has(at.name)) at = at.parent
    if (!at) throw Error('No bone for ' + mesh.name)
    const bone = parts.get(at.name)
    const pivot = at.getWorldPosition(vec())
    const origin = mesh.getWorldPosition(vec()).sub(pivot).applyQuaternion(bone.rotation)
    origin.add(bone.name.endsWith('Eye') ? pivot : bone.position)
    const matrix = new Matrix4().compose(origin, bone.rotation, vec(1, 1, 1))
    return { bone, matrix }
  }
  const definition = (index) => ({
    humanBones: Object.fromEntries(Array.from(bones.keys(), (name) => [name, { node: index(name) }])),
  })
  return { bones, parts, attachment, definition }
}
