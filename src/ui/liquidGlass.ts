import * as T from 'three'
import { surface } from './surface.ts'
import { defaultGlass, validGlass } from './glassSettings.mjs'
import optics from './liquidGlass.glsl?raw'

type Environment = {
  renderer: T.WebGLRenderer
  scene: T.Scene
  rig: T.Group
  camera: T.PerspectiveCamera
  night: { value: number }
}

type Pane = {
  mesh: ReturnType<typeof surface>['mesh']
  projection: T.Matrix4
  light: T.Vector2
  height: number
}

// A single soft image of the room for every visible pane and both eyes.
// Project each pane into its own part of this image, not into another UI.
// The canvas carrying the type and the hit targets never gets distorted.
export function liquidGlass({ renderer, scene, rig, camera, night }: Environment) {
  const backdrop = new T.WebGLRenderTarget(160, 96, {
    generateMipmaps: true,
    minFilter: T.LinearMipmapLinearFilter,
  })
  backdrop.texture.name = 'LiquidGlassBackdrop'
  const panes: Pane[] = []
  const view = new T.PerspectiveCamera()
  const rotation = new T.Quaternion(), point = new T.Vector3()
  const bounds = new T.Box2(), corner = new T.Vector2()
  let sampled = -Infinity
  const settings = new T.Vector3()
  function tune({ transparency, blur, highlight }: typeof defaultGlass) {
    settings.set(transparency, blur, highlight).multiplyScalar(.01)
  }
  tune(defaultGlass)

  function panel(name: string, w: number, h: number, metres: number, kind: 'controls' | 'reading') {
    const sheet = surface(name, w, h, metres)
    const { mesh } = sheet
    // A caption can shrink from the lower left without reallocating its
    // canvas. By default the glass fills the sheet, including on resize.
    const extent = new T.Vector2()
    const projection = new T.Matrix4(), light = new T.Vector2()
    panes.push({ mesh, projection, light, height: 0 })
    mesh.material.onBeforeCompile = (shader) => {
      shader.uniforms.room = { value: backdrop.texture }
      shader.uniforms.glassStyle = { value: settings }
      shader.uniforms.glassProjection = { value: projection }
      shader.uniforms.extent = { value: extent }
      shader.uniforms.reading = { value: Number(kind === 'reading') }
      shader.uniforms.angle = { value: light }
      shader.uniforms.night = night
      shader.fragmentShader = optics + shader.fragmentShader.replace(
        '#include <map_fragment>',
        'diffuseColor = glass(map, vMapUv);',
      )
    }
    return { ...sheet, extent }
  }

  function reset() {
    sampled = -Infinity
  }

  function update(eyes: T.Vector3, orientation: T.QuaternionLike, seconds: number) {
    let visible = false, moved = false
    for (const pane of panes) {
      const { mesh, light } = pane
      if (!mesh.visible) {
        pane.height = 0
        continue
      }
      visible = true
      if (mesh.scale.y !== pane.height) reset()
      pane.height = mesh.scale.y
      if (mesh.parent === camera) {
        // The renderer updates the XR camera *after* input. Use this
        // frame's pose for the reflection, without moving the text.
        point.set(0, 0, -1).applyQuaternion(orientation)
        light.set(.14 - point.x * .16, -.08 - point.y * .19)
      } else {
        mesh.worldToLocal(point.copy(eyes)).multiply(mesh.scale)
        const x = point.x / Math.max(.015, point.z) + mesh.quaternion.y
        const y = point.y / Math.max(.015, point.z) - mesh.quaternion.x
        moved ||= Math.abs(light.x - x) + Math.abs(light.y - y) > .001
        light.set(x, y)
      }
    }
    if (!visible) return reset()
    rotation.copy(orientation).premultiply(rig.quaternion)
    const steady = !moved && view.position.distanceToSquared(eyes) < .008 ** 2 &&
      Math.abs(view.quaternion.dot(rotation)) > .99998
    if (seconds - sampled < (steady ? .25 : .09)) return
    view.position.copy(eyes)
    view.quaternion.copy(rotation)
    view.updateMatrixWorld()
    bounds.makeEmpty()
    // Crop the camera to the union of the visible panes. Use the actual
    // near plane so a face *closer* than a head-locked caption is included.
    for (const { mesh, projection } of panes) {
      if (!mesh.visible) continue
      if (mesh.parent === camera) {
        mesh.updateMatrix()
        projection.copy(mesh.matrix)
      } else {
        projection.multiplyMatrices(view.matrixWorldInverse, mesh.matrixWorld)
      }
      for (let x = -.5; x <= .5; x++) for (let y = -.5; y <= .5; y++) {
        point.set(x, y, 0).applyMatrix4(projection)
        if (point.z < -.015)
          bounds.expandByPoint(corner.set(point.x, point.y).divideScalar(-point.z).clampScalar(-1.5, 1.5))
      }
    }
    if (bounds.isEmpty()) return
    const { min, max } = bounds.expandByScalar(.025)
    const { near, far } = camera
    view.projectionMatrix.makePerspective(min.x * near, max.x * near, max.y * near, min.y * near, near, far)
    view.projectionMatrixInverse.copy(view.projectionMatrix).invert()
    for (const pane of panes) if (pane.mesh.visible) pane.projection.premultiply(view.projectionMatrix)
    const target = renderer.getRenderTarget(), enabled = renderer.xr.enabled, shown = rig.visible
    try {
      rig.visible = false
      renderer.xr.enabled = false
      renderer.setRenderTarget(backdrop)
      renderer.render(scene, view)
      sampled = seconds
    } finally {
      renderer.setRenderTarget(target)
      renderer.xr.enabled = enabled
      rig.visible = shown
    }
  }
  return { panel, update, reset, tune }
}

export type LiquidGlass = ReturnType<typeof liquidGlass>

export function syncWristGlass(xr: T.WebXRManager, glass: LiquidGlass) {
  // Use the game origin on both USB and Wi-Fi. No Studio connection or
  // scene reload is needed. A missed read keeps the last working values.
  xr.addEventListener('sessionstart', () => {
    const session = xr.getSession()!
    const controller = new AbortController()
    let timer: number, loading = false
    async function syncGlass() {
      if (loading || controller.signal.aborted || session.visibilityState !== 'visible') return
      clearTimeout(timer)
      loading = true
      try {
        const res = await fetch('/vr-glass.json', {
          cache: 'no-store',
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(4000)]),
        })
        if (res.ok) {
          const settings = await res.json()
          if (validGlass(settings) && !controller.signal.aborted) glass.tune(settings)
        }
      } catch {} finally {
        loading = false
        if (!controller.signal.aborted) timer = window.setTimeout(syncGlass, 1500)
      }
    }
    session.addEventListener('visibilitychange', syncGlass)
    session.addEventListener('end', () => {
      clearTimeout(timer)
      controller.abort()
      session.removeEventListener('visibilitychange', syncGlass)
    }, { once: true })
    void syncGlass()
  })
}
