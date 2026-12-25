import { Vector3, type SkinnedMesh } from 'three'
import { digits, digitNames, sides } from './body-profile.ts'
import type { BodyRig } from './body-rig.ts'

export type ContactMark = { id: string; label: string; mesh: SkinnedMesh; index: number; area: string }
const vec = (x = 0, y = 0, z = 0) => new Vector3(x, y, z)

// Pick actual surface samples in bind space once. After posing, read the same
// vertices with all skin influences, including palm and finger articulation.
export function surfaceMarks(rig: BodyRig, body: SkinnedMesh, tail: SkinnedMesh, shoes?: SkinnedMesh) {
  const out: ContactMark[] = []
  function scanner(mesh: SkinnedMesh) {
    const { position, skinIndex, skinWeight } = mesh.geometry.attributes
    const points = Array.from({ length: position.count }, (_, i) => vec().fromBufferAttribute(position, i))
    const catalog = new Map<string, number[]>()
    for (let i = 0; i < position.count; i++)
      for (let j = 0; j < 4; j++) {
        if (skinWeight.getComponent(i, j) < 0.18) continue
        const bone = mesh.skeleton.bones[skinIndex.getComponent(i, j)].name
        if (!catalog.has(bone)) catalog.set(bone, [])
        catalog.get(bone)!.push(i)
      }
    return function sample(
      id: string,
      label: string,
      area: string,
      bones: string[],
      target: Vector3,
      furthest?: Vector3,
    ) {
      let best = Infinity,
        index = -1
      for (const bone of bones)
        for (const i of catalog.get(bone) ?? []) {
          const diff = points[i].clone().sub(target)
          const score = furthest ? -diff.dot(furthest) : diff.lengthSq()
          if (score < best) {
            best = score
            index = i
          }
        }
      if (index < 0) throw Error('No surface for ' + id)
      out.push({ id, label, mesh, index, area })
      return points[index]
    }
  }
  const select = scanner(body),
    fluke = scanner(tail)
  const shoeMesh = shoes ?? (body.parent?.getObjectByName('Shoes') as SkinnedMesh | undefined)
  const footSelect = shoeMesh?.isSkinnedMesh ? scanner(shoeMesh) : select
  const bone = (id: string) => rig.bind[id].position.clone()
  for (const s of sides) {
    const sign = s === 'L' ? 1 : -1,
      prefix = s === 'L' ? '左' : '右'
    const longitudinal = bone('Middle01' + s)
      .sub(bone('Hand' + s))
      .normalize()
    const palmNormal = bone('Pinky01' + s)
      .sub(bone('Index01' + s))
      .cross(longitudinal)
      .normalize()
      .multiplyScalar(sign)
    for (const [i, d] of digits.entries()) {
      const name = d + '03' + s
      const dir = vec(0, 1).applyQuaternion(rig.bind[name].inverseAxes.clone().invert())
      const tip = select(d + 'Tip' + s, prefix + digitNames[i] + '尖', 'hand', [name], bone(name), dir)
      select(
        d + 'Pad' + s,
        prefix + digitNames[i] + '指腹',
        'hand',
        [name],
        tip.clone().addScaledVector(dir, -0.009).addScaledVector(palmNormal, 0.008),
      )
    }
    const palm = [...digits.slice(1).map((k) => k + 'Palm' + s), 'Hand' + s]
    select(
      'Palm' + s,
      prefix + '掌心',
      'hand',
      palm,
      bone('Hand' + s)
        .lerp(bone('Middle01' + s), 0.58)
        .addScaledVector(palmNormal, 0.016),
    )
    select(
      'Ulnar' + s,
      prefix + '掌缘',
      'hand',
      palm,
      bone('Hand' + s)
        .lerp(bone('Pinky01' + s), 0.73)
        .addScaledVector(vec(sign, 0.7, -1), 0.008),
    )
    select(
      'Elbow' + s,
      prefix + '肘部',
      'arm',
      ['UpperArm' + s, 'Forearm' + s],
      bone('Forearm' + s).add(vec(0, 0, -0.045)),
    )
    select(
      'Acromion' + s,
      prefix + '肩部',
      'arm',
      ['Shoulder' + s, 'UpperArm' + s],
      bone('UpperArm' + s).add(vec(0, 0.055, 0)),
    )
    select('Knee' + s, prefix + '膝前', 'leg', ['Thigh' + s, 'Shin' + s], bone('Shin' + s).add(vec(0, 0, 0.048)))
    const foot = ['Foot' + s, 'Toe' + s],
      ankle = bone('Foot' + s)
    const ground = vec(ankle.x, 0, ankle.z)
    footSelect('Heel' + s, prefix + '鞋跟', 'foot', foot, ground.clone().add(vec(0, -0.012, -0.027)))
    footSelect('BallIn' + s, prefix + '前掌内侧', 'foot', foot, ground.clone().add(vec(-sign * 0.046, -0.035, 0.103)))
    footSelect('BallOut' + s, prefix + '前掌外侧', 'foot', foot, ground.clone().add(vec(sign * 0.025, -0.035, 0.103)))
    footSelect('Front' + s, prefix + '鞋尖', 'foot', foot, ground, Z)
    fluke('Tip' + s, prefix + '鳍尖', 'tail', ['Fluke' + s, 'Tail4'], vec(), vec(sign))
  }
  select('Back', '背部', 'torso', ['Chest', 'Spine'], bone('Chest').add(vec(0, 0, -0.11)))
  select('Hip', '髋后', 'torso', ['Hips'], bone('Hips').add(vec(0, 0, -0.085)))
  fluke('TailBase', '尾根', 'tail', ['Tail1', 'Hips'], bone('Tail1'))
  return out
}
const Z = vec(0, 0, 1)
export function contactPosition(mark: ContactMark, out = new Vector3()) {
  mark.mesh.getVertexPosition(mark.index, out)
  return out.applyMatrix4(mark.mesh.matrixWorld)
}
