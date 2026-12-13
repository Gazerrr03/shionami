import { BufferGeometry, BufferAttribute, MathUtils, Mesh, MeshBasicMaterial, type Object3D } from 'three'

// Two small rising shapes in world space. Even at arm's length they retain
// their depth when the viewer leans left or right. One draw for both wisps.
const steps = 17,
  sides = 5,
  size = (steps + 1) * sides
export function steam() {
  const xyz = new BufferAttribute(new Float32Array(size * 2 * 3), 3)
  const tint = new BufferAttribute(new Float32Array(size * 2 * 4), 4)
  const faces: number[] = []
  for (let path = 0; path < 2; path++)
    for (let j = 0; j <= steps; j++) {
      const start = path * size + j * sides,
        u = j / steps
      for (let i = 0; i < sides; i++) {
        const a = start + i,
          b = start + ((i + 1) % sides)
        tint.setXYZW(a, 1, 0.924, 0.839, 0.138 * Math.sin(Math.PI * u) ** 0.71 * (1.21 - 0.79 * u))
        if (j < steps) faces.push(a, a + sides, b, b, a + sides, b + sides)
      }
    }
  const geometry = new BufferGeometry().setAttribute('position', xyz).setAttribute('color', tint)
  geometry.setIndex(faces)
  const material = new MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false })
  const mesh = new Mesh(geometry, material)
  mesh.frustumCulled = false
  mesh.visible = false
  function update(mug: Object3D, time: number, sip: number, enabled = true) {
    const amount = 1 - MathUtils.smoothstep(sip, 0.14, 0.88)
    mesh.visible = enabled && amount > 0.017
    if (!mesh.visible) return
    mesh.position.set(0, 0.111, 0).applyQuaternion(mug.quaternion).add(mug.position)
    for (let path = 0; path < 2; path++)
      for (let j = 0; j <= steps; j++) {
        const u = j / steps,
          wave = 2.28 * time - 7.66 * u + 3.8 * path
        const x = (path - 0.5) * 0.029 + u * (0.016 * Math.sin(wave) - 0.013)
        const z = (path - 0.5) * 0.009 + u * 0.012 * Math.cos(0.93 * wave)
        const r = (0.003 + 0.0045 * u) * (0.96 + 0.31 * Math.sin(9 * u - 3 * time + path)) * amount
        for (let i = 0; i < sides; i++) {
          const angle = (2 * Math.PI * i) / sides
          xyz.setXYZ(
            path * size + j * sides + i,
            x + r * Math.cos(angle),
            u * (0.139 - 0.029 * path) * amount,
            z + r * Math.sin(angle),
          )
        }
      }
    xyz.needsUpdate = true
  }
  return { mesh, update }
}
