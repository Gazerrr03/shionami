import { scene as homeScene } from '../game/scene.mjs'
import * as T from 'three'

const west = new T.Vector3(-0.445, 0.292, 0.847).normalize()
function lightMap(size: number, extent: number, distance: number) {
  const target = new T.WebGLRenderTarget(size, size)
  target.depthTexture = new T.DepthTexture(size, size)
  const camera = new T.OrthographicCamera(-extent, extent, extent, -extent, 0.08, distance * 2)
  const scene = new T.Scene()
  scene.overrideMaterial = new T.MeshBasicMaterial({ colorWrite: false, side: T.DoubleSide })
  const matrix = new T.Matrix4()
  function render(renderer: T.WebGLRenderer, center: T.Vector3) {
    camera.position.copy(west).multiplyScalar(distance).add(center)
    camera.lookAt(center)
    const enabled = renderer.xr.enabled,
      prior = renderer.getRenderTarget()
    try {
      renderer.xr.enabled = false
      renderer.setRenderTarget(target)
      renderer.render(scene, camera)
      matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    } finally {
      renderer.setRenderTarget(prior)
      renderer.xr.enabled = enabled
    }
  }
  return { scene, render, matrix, map: target.depthTexture }
}

// The building is static. One depth pass covers the whole garden for both eyes.
export function sunset(renderer: T.WebGLRenderer, house: T.Group, actor: T.Group, mobile: boolean) {
  const size = Math.min(renderer.capabilities.maxTextureSize, mobile ? 2048 : 4096)
  const home = lightMap(size, 9, 22)
  home.scene.add(house)
  home.render(renderer, new T.Vector3(0, 4.53, 0.7))
  home.scene.overrideMaterial!.dispose()
  home.scene.remove(house)

  // Only silhouettes cast shadows. Reuse mesh buffers without rendering eyes,
  // lashes, material layers or line art. The small map serves both eyes.
  const sizeMoving = mobile ? 256 : 512
  const moving = lightMap(sizeMoving, 1.12, 7)
  const center = new T.Vector3(),
    native = actor.getObjectByName('DeepSeek')!
  const pairs = new Map<T.Mesh, T.Mesh>()
  function cast(source: T.Mesh) {
    // Skinned copies share live bones with the main pass.
    const mesh = source.clone(false)
    mesh.material = moving.scene.overrideMaterial!
    mesh.morphTargetInfluences = source.morphTargetInfluences
    mesh.matrixAutoUpdate = false
    moving.scene.add(mesh)
    pairs.set(source, mesh)
  }
  const guitar = house.getObjectByName(homeScene.nodes.guitar)
  function bindAvatar() {
    for (const shadow of pairs.values()) moving.scene.remove(shadow)
    pairs.clear()
    actor.traverse((source) => {
      if (!(source instanceof T.Mesh)) return
      const mat = Array.isArray(source.material) ? source.material[0] : source.material
      if (mat && 'transparent' in mat && mat.transparent) return
      const slot = source.parent?.name ?? ''
      if (/^(Hairstyle|Body|Tail|Face|Bodice|Sleeves|Skirt|Hosiery|Shoes|Dress|Locks)$/.test(source.name) ||
          /^(Skirt|Shoulder_lace|Shoulder lace)$/.test(slot))
        cast(source)
    })
    if (guitar instanceof T.Mesh) cast(guitar)
  }
  bindAvatar()
  const uniforms = {
    sunMatrix: { value: home.matrix },
    shadowMapStill: { value: home.map },
    mapStep: { value: 1 / size },
    castMatrix: { value: moving.matrix },
    castMap: { value: moving.map },
    castStep: { value: 1 / sizeMoving },
  }
  let at = -1
  function update(time: number, night: number) {
    if (night > 0.996 || !native.visible) {
      uniforms.castStep.value = 0
      return
    }
    if (time - at < (mobile ? 1 / 24 : 1 / 36)) return
    uniforms.castStep.value = 1 / sizeMoving
    at = time
    actor.updateMatrixWorld(true)
    guitar?.updateWorldMatrix(true, false)
    for (const [source, mesh] of pairs) {
      mesh.matrix.copy(source.matrixWorld)
      mesh.matrixWorldNeedsUpdate = true
    }
    center.copy(actor.position)
    center.y += 0.892
    moving.render(renderer, center)
  }
  return { uniforms, update, bindAvatar }
}
