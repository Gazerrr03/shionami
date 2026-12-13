import { PerspectiveCamera, Frustum, Matrix4, Vector3 } from 'three'
import { source } from '../scripts/rex/format.mjs'
import { levels } from '../src/world/display.ts'
import { locations } from '../src/game/home.ts'
import { writeFileSync, mkdirSync } from 'node:fs'
// Estimate building submissions across 24 headings from every starting point.
// This is a single camera, no character, no shadow pass and no hardware timing.
const angles = [44, 92],
  data = { unit: 'visible meshes and submitted triangles per view', samplesPerPlace: 24 }
const house = await source('house')
const change = levels(house)
for (const light of [false, true]) {
  change(light)
  let total = 0,
    models = 0
  house.traverse((m) => {
    if (m.isMesh) {
      total += m.geometry.index.count / 3
      models++
    }
  })
  console.log(models, total)
  for (const fov of angles) {
    const camera = new PerspectiveCamera(fov, fov === 44 ? 1.65 : 1, 0.035, 300)
    let path = {}
    for (const [id, { feet, partner }] of Object.entries(locations)) {
      let c = 0,
        t = 0,
        count = 0
      camera.position.set(...feet)
      camera.position.y += 1.58
      for (let i = 0; i < 24; i++) {
        camera.lookAt(new Vector3(...partner).add(new Vector3(0, 1.31, 0)))
        camera.rotateOnWorldAxis(new Vector3(0, 1, 0), (i * Math.PI) / 12)
        camera.updateMatrixWorld(true)
        const frustum = new Frustum().setFromProjectionMatrix(
          new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
        )
        house.traverse((m) => {
          if (m.isMesh && frustum.intersectsObject(m)) {
            c++
            t += m.geometry.index.count / 3
          }
        })
        count++
      }
      path[id] = [+(c / count).toFixed(1), Math.round(t / count)]
    }
    console.log(fov, path)
    data[(light ? 'light' : 'high') + fov] = path
  }
}
mkdirSync('output/qa', { recursive: true })
writeFileSync('output/qa/geometry.json', JSON.stringify(data, null, 2) + '\n')
