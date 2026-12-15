import { Matrix4 } from 'three'
import { humanoid, vec } from './rig.mjs'
import { document, write, colors } from './format.mjs'

function fingerJoint(p, hand, bones) {
  const side = hand.name.slice(0, -4),
    s = side === 'left' ? 1 : -1
  const x = s * (p.x - hand.position.x),
    y = p.y - hand.position.y,
    z = p.z - hand.position.z
  if (x > 0.019 && z > 0.027 && y < -0.005 && x < 0.086) {
    return bones.get(side + 'Thumb' + (x > 0.065 ? 'Distal' : x > 0.047 ? 'Proximal' : 'Metacarpal'))
  }
  if (x < 0.064) return hand
  const finger = ['Index', 'Middle', 'Ring', 'Little'][
    Math.min(3, Math.max(0, Math.round((0.0264 - z) / 0.0173)))
  ]
  const key = side + finger
  for (const joint of ['Distal', 'Intermediate', 'Proximal']) {
    const b = bones.get(key + joint)
    if ((p.x - b.position.x) * s > -0.003) return b
  }
  return hand
}

export async function avatar(source) {
  const file = document()
  const { doc, scene, attr } = file
  const { bones, attachment, definition } = humanoid(source, file)
  const inverse = Array.from(
    bones.values(),
    (b) => new Matrix4().makeTranslation(b.position.clone().negate()).elements,
  ).flat()
  const skin = doc.createSkin('DeepSeek').setInverseBindMatrices(attr(new Float32Array(inverse), 'MAT4'))
  for (const b of bones.values()) skin.addJoint(b.node)
  skin.setSkeleton(bones.get('hips').node)
  const material = doc
    .createMaterial('Cel')
    .setMetallicFactor(0)
    .setRoughnessFactor(0.83)
    .setDoubleSided(true)
  const transforms = new Map()
  source.traverse((mesh) => {
    if (!mesh.isMesh) return
    const { bone, matrix } = attachment(mesh)
    const g = mesh.geometry,
      a = g.attributes,
      n = a.position.count
    const p = vec(),
      positions = new Float32Array(n * 3),
      normals = new Float32Array(n * 3)
    const joint = new Uint16Array(n * 4),
      weight = new Float32Array(n * 4)
    const rgb = colors(a.color)
    for (let i = 0; i < n; i++) {
      p.fromBufferAttribute(a.position, i)
        .applyMatrix4(matrix)
        .toArray(positions, 3 * i)
      const bind = bone.name.endsWith('Hand') ? fingerJoint(p, bone, bones) : bone
      joint[4 * i] = bind.index
      weight[4 * i] = 1
      p.fromBufferAttribute(a.normal, i)
        .transformDirection(matrix)
        .toArray(normals, 3 * i)
      const id = Math.round(a.uv.getX(i) * 32)
      const f = id === 10 || id === 11 ? 1 : p.y * 0.14 + 0.915
      for (let j = 0; j < 3; j++) rgb[i * 3 + j] = Math.min(1, rgb[i * 3 + j] * f)
    }
    const primitive = doc
      .createPrimitive()
      .setMaterial(material)
      .setAttribute('POSITION', attr(positions))
      .setAttribute('NORMAL', attr(normals))
      .setAttribute('COLOR_0', attr(rgb))
      .setAttribute('JOINTS_0', attr(joint, 'VEC4'))
      .setAttribute('WEIGHTS_0', attr(weight, 'VEC4'))
      .setIndices(attr(g.index.array, 'SCALAR'))
    const name = mesh.name,
      item = doc.createMesh(name).addPrimitive(primitive)
    const dict = mesh.morphTargetDictionary
    if (dict) {
      const labels = Object.keys(dict).sort((a, b) => dict[a] - dict[b])
      for (const [idx, m] of g.morphAttributes.position.entries()) {
        const deltas = new Float32Array(n * 3)
        for (let i = 0; i < n; i++)
          p.fromBufferAttribute(m, i)
            .applyQuaternion(bone.rotation)
            .toArray(deltas, i * 3)
        primitive.addTarget(doc.createPrimitiveTarget(labels[idx]).setAttribute('POSITION', attr(deltas)))
      }
      item.setWeights(labels.map(() => 0))
      transforms.set(name, dict)
    }
    scene.addChild(
      doc
        .createNode('Mesh_' + name)
        .setMesh(item)
        .setSkin(skin),
    )
  })
  await write('DeepSeek.vrm', doc, (json, index) => {
    const bind = (name, key, weight = 1) => ({
      node: index('Mesh_' + name),
      index: transforms.get(name)[key],
      weight,
    })
    const expression = (...morphTargetBinds) => ({ morphTargetBinds })
    const mouth = (key, v = 1) => bind('Voice', key, v)
    const eye = (side) => ['Lids', 'Iris', 'Liner'].map((n) => bind(n + side, 'blink'))
    const cheeks = ['L', 'R'].flatMap((s) =>
      ['Lids', 'Iris', 'Liner'].map((n) => bind(n + s, 'cheer', 0.36)),
    )
    const brow = (weight) => ['L', 'R'].map((s) => bind('Brow' + s, 'concern', weight))
    const preset = {
      aa: expression(mouth('aa')),
      ih: expression(mouth('aa', 0.27), mouth('smile', 0.44)),
      ee: expression(mouth('aa', 0.46), mouth('smile', 0.35)),
      oh: expression(mouth('oh')),
      ou: expression(mouth('oh', 0.67)),
      blink: expression(...eye('R'), ...eye('L')),
      blinkLeft: expression(...eye('R')),
      blinkRight: expression(...eye('L')),
      happy: expression(mouth('smile'), ...cheeks),
      relaxed: expression(mouth('smile', 0.43)),
      sad: expression(mouth('sad'), ...brow(1)),
      surprised: expression(mouth('oh', 0.55), bind('BrowR', 'lift'), bind('BrowL', 'lift')),
      angry: expression(mouth('sad', 0.85)),
    }
    const range = { inputMaxValue: 90, outputScale: 5 }
    json.extensionsUsed = ['KHR_materials_unlit', 'VRMC_vrm']
    json.materials[0].extensions = { KHR_materials_unlit: {} }
    json.extensions = {
      VRMC_vrm: {
        specVersion: '1.0',
        meta: {
          name: 'deepseek · 潮间',
          version: '1.0',
          authors: ['潮间'],
          licenseUrl: 'https://vrm.dev/licenses/1.0/',
        },
        humanoid: definition(index),
        expressions: { preset },
        lookAt: {
          offsetFromHeadBone: [0, 0.048, 0.083],
          type: 'bone',
          rangeMapHorizontalInner: range,
          rangeMapHorizontalOuter: range,
          rangeMapVerticalDown: range,
          rangeMapVerticalUp: range,
        },
      },
    }
  })
}
