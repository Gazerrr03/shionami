import { BufferAttribute, Vector3, Matrix4, Quaternion, MathUtils } from 'three'
const { smoothstep, smootherstep } = MathUtils
const v = (...args) => new Vector3(...args)
const sides = ['L', 'R']

function turnIndex(rig, s, amount) {
  const k = 'Index01' + s
  const axis = rig.bind['Middle01' + s].position
    .clone()
    .sub(rig.bind['Hand' + s].position)
    .normalize()
    .applyQuaternion(rig.bind[k].inverseAxes)
  rig.bones[k].quaternion.multiply(
    new Quaternion().setFromAxisAngle(axis, MathUtils.degToRad(15) * amount * (s === 'L' ? 1 : -1)),
  )
}

// A pose-space corrective for V6.1 only. Author the pad displacement in
// millimetres in the closed hand. Map back through each vertex's weighted
// skin transform once, so the correction travels with a moving wrist.
export function makeFist(rig, body, line) {
  const { bind } = rig
  function shapeFor(mesh) {
    const geo = mesh.geometry
    // Append after SupportBody so hand closure never changes garment support.
    if (!geo.morphTargetsRelative || mesh.morphTargetDictionary.SupportBody !== 0)
      throw Error('Body morphs changed, recheck fist calibration')
    const { position, skinIndex } = geo.attributes
    geo.morphAttributes.position.push(...sides.map((s) => {
      const pos = (key) => bind[key + s].position.clone()
      const origin = pos('Hand')
      const along = pos('Middle01').sub(origin).normalize()
      const inward = pos('Pinky01')
        .sub(pos('Index01'))
        .cross(along)
        .normalize()
        .multiplyScalar(s === 'L' ? 1 : -1)
      const across = along
        .clone()
        .cross(inward)
        .multiplyScalar(s === 'L' ? 1 : -1)
      const shape = new BufferAttribute(new Float32Array(position.count * 3), 3)
      shape.name = 'Fist' + s
      for (let i = 0; i < position.count; i++) {
        const k = mesh.skeleton.bones[skinIndex.getX(i)].name
        if (!k.endsWith(s) || !/^(Hand|Thumb|Pinky|Ring|Middle|Index)/.test(k)) continue
        const place = (p) => mesh.applyBoneTransform(i, p).applyMatrix4(mesh.matrixWorld)
        const point = place(v().fromBufferAttribute(position, i)).sub(origin).multiplyScalar(1000)
        const x = along.dot(point),
          y = across.dot(point),
          z = inward.dot(point)
        const pad = smoothstep(x, 17, 33) * (1 - smoothstep(x, 51, 70))
        const fold = smoothstep(z, 17, 32)
        const curled = 1 - smoothstep(x, 48, 76)
        const thumb = k.startsWith('Thumb')
        const [index, middle, ring, pinky] = s === 'L' ? [2.72, 4.33, 1.54, 5.4] : [0.82, 4.25, -0.42, 5.9]
        const close = MathUtils.lerp(
          MathUtils.lerp(index, middle, smoothstep(y, -18, -7)),
          MathUtils.lerp(ring, pinky, smoothstep(y, 24, 28)),
          smoothstep(y, 4, 13),
        )
        const dz = thumb
          ? -(s === 'L' ? 21.4 : 19.4) * smoothstep(z, 7, 61) - 7 * smoothstep(z, 52, 71)
          : 3.6 * pad * smoothstep(z, -2, 11) * (1 - fold) -
            (13.6 + close + 5 * smoothstep(y, 20, 32)) * fold * curled
        const a = place(v()),
          column = (d) => place(d).sub(a)
        const transform = new Matrix4().makeBasis(column(v(1, 0, 0)), column(v(0, 1, 0)), column(v(0, 0, 1)))
        const curl = thumb ? smootherstep(y, -16, -3) * smoothstep(z, 25, 56) : 0
        const delta = inward
          .clone()
          .multiplyScalar(0.001 * (dz - (s === 'L' ? 4 : 5) * curl))
          .addScaledVector(along, 0.009 * curl)
          .applyMatrix4(transform.invert())
        shape.setXYZ(i, delta.x, delta.y, delta.z)
      }
      return shape
    }))
    mesh.updateMorphTargets()
  }
  rig.apply({ values: { 'L.grip': 100, 'R.grip': 100 }, targets: {} })
  for (const s of sides) turnIndex(rig, s, 1)
  body.skeleton.bones[0].updateWorldMatrix(true, true)
  shapeFor(body)
  shapeFor(line)
  line.morphTargetInfluences = body.morphTargetInfluences
  return (s, grip) => {
    const factor = MathUtils.clamp((grip - 87) / 13, 0, 1) ** 2
    body.morphTargetInfluences[body.morphTargetDictionary['Fist' + s]] = factor
    if (factor) turnIndex(rig, s, factor)
  }
}
