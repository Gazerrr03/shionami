import * as T from 'three'
import { dress } from './avatar.mjs'
import { gpu, resources } from './stream.mjs'
import { pipeline } from './pipeline.mjs'
import { backdrop, target } from './target.mjs'

// Use original faces for conversations and selection. The motion matrix and
// authored record must be the ones used in this frame, including sliding doors.
function picker(buffers, pass, material) {
  const probe = new T.Mesh(undefined, material),
    ball = new T.Sphere(),
    hit = new T.Vector3()
  const position = new T.BufferAttribute(buffers.positions, 3)
  return (ray, ground, limit) => {
    const info = pass.info
    if (!info) return
    const candidates = []
    for (let i = 0; i < info.size; i++) {
      const it = info.list[i],
        g = it.geo
      if (!g.triangles || it.l === 'water' || it.l === 'backdrop') continue
      if (ground && it.l !== 'terrain' && it.l !== 'roads') continue
      const m = it.pool,
        k = it.at,
        b = g.b
      const x = (b[0] + b[3]) / 2,
        y = (b[1] + b[4]) / 2,
        z = (b[2] + b[5]) / 2
      ball.center.set(
        m[k] * x + m[k + 1] * y + m[k + 2] * z + m[k + 3],
        m[k + 4] * x + m[k + 5] * y + m[k + 6] * z + m[k + 7],
        m[k + 8] * x + m[k + 9] * y + m[k + 10] * z + m[k + 11],
      )
      ball.radius = it.r + 0.002
      if (!ray.ray.intersectSphere(ball, hit)) continue
      const distance = ball.center.distanceTo(ray.ray.origin) - ball.radius
      if (distance <= ray.far) candidates.push({ it, distance })
    }
    candidates.sort((a, b) => a.distance - b.distance)
    const hits = []
    let best
    for (const { it, distance } of candidates) {
      if (best && best.distance < distance) break
      const g = it.geo
      if (!g.shape) {
        const geometry = (g.shape = new T.BufferGeometry())
        geometry.setAttribute('position', position)
        geometry.setIndex(new T.BufferAttribute(g.triangles, 1))
        geometry.boundingBox = new T.Box3(new T.Vector3().fromArray(g.b), new T.Vector3().fromArray(g.b, 3))
        geometry.boundingSphere = geometry.boundingBox.getBoundingSphere(new T.Sphere())
      }
      probe.geometry = g.shape
      probe.matrixWorld.set(...it.m, 0, 0, 0, 1)
      hits.length = 0
      probe.raycast(ray, hits)
      for (const h of hits)
        if (h.point.y <= limit && (!best || h.distance < best.distance))
          best = { ...h, part: pass.records[it.at / 12] }
    }
    return best
  }
}

export async function createVista(st, city, signal, revision) {
  const { renderer, canvas, scene } = st
  const gl = renderer.getContext(),
    managed = resources(gl)
  const read = async key => {
    const r = await fetch(city.assets + 'vr/' + key, { signal })
    if (!r.ok) throw Error('VR 地图文件不可用 ' + key)
    const data = await r.json()
    if (data.revision !== revision) throw Error('地图缓存版本不同')
    return data
  }
  const [index, tiles] = await Promise.all([read('index.json'), read('spans.json')])
  const mv = gl.getExtension('OVR_multiview2')
  let buffers, output, game, pass
  renderer.resetState()
  try {
    buffers = await gpu(gl, index, mv, managed.create, city, signal)
  } catch (error) {
    managed.dispose()
    throw error
  } finally {
    renderer.resetState()
  }
  const views = [0, 1].map(() => ({
    camera: null,
    cam: new T.Matrix4(),
    vpMat: new T.Matrix4(),
    proj: new T.Matrix4(),
    position: new T.Vector3(),
    vp: { x: 0, y: 0, width: 0, height: 0 },
  }))
  let present
  const pixels = new T.Vector2()
  city.packed = { positions: buffers.positions, geo: index.geo }
  canvas.dataset.renderer = 'vista'
  signal.addEventListener(
    'abort',
    () => {
      managed.dispose()
      output?.dispose()
    },
    { once: true },
  )
  return {
    async avatar(actor) {
      if (st.quality?.original) return
      try {
        await dress(actor, signal, canvas)
      } catch (error) {
        signal.throwIfAborted()
        console.warn('保留原角色精度', error)
      }
    },
    bind(settings) {
      game = settings
      present = backdrop(scene, views, signal, game.uniforms)
      pass = pipeline(gl, buffers, index, tiles, city, game, signal, st.quality?.name)
      this.pick = picker(buffers, pass, game.material)
    },
    draw(now, camera, feet, dt, stereo = false) {
      let cameras
      if (stereo) {
        renderer.xr.updateCamera(camera)
        cameras = renderer.xr.getCamera().cameras
      } else {
        renderer.getDrawingBufferSize(pixels)
        cameras = [camera]
      }
      const count = cameras.length
      if (!count) return
      const width = stereo ? cameras[0].viewport.z : pixels.x
      const height = stereo ? cameras[0].viewport.w : pixels.y
      if (!width || !height) return
      for (let i = 0; i < 2; i++) {
        const cam = cameras[i] || cameras[0],
          e = views[i]
        e.camera = cameras[i]
        e.cam.copy(cam.matrixWorld)
        e.position.setFromMatrixPosition(e.cam)
        e.proj.copy(cam.projectionMatrix)
        e.vpMat.multiplyMatrices(e.proj, cam.matrixWorldInverse)
        e.vp.width = width
        e.vp.height = height
        e.near = cam.near
        e.far = cam.far
      }
      const saved = renderer.getRenderTarget()
      const state = { feet, changed: game.changed }
      pass.step(now, state, views, game.paused ? 0 : dt, count)
      renderer.resetState()
      try {
        if (!output || output.width !== width || output.height !== height || output.count !== count) {
          output?.dispose()
          output = target(gl, width, height, count, count === 2 && buffers.shader.pair ? mv : null)
          present(output)
          canvas.dataset.vistaMode = output.pair ? 'multiview' : count === 2 ? 'stereo' : 'mono'
        }
        output.clear()
        this.stats = pass.render(views, state, now, output.pair, count, output.bind)
      } finally {
        gl.depthRange(0, 1)
        renderer.resetState()
        renderer.setRenderTarget(saved)
      }
    },
  }
}
