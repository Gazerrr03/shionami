import { BufferAttribute, Mesh, type Group, type WebGLRenderer } from 'three'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'

// Toggle topology only. All positions, materials, pivot references and
// animation targets stay in place, including meshes shared by ink and shadows.
export function levels(...groups: Group[]) {
  const meshes: (() => void)[] = []
  let light = false
  for (const group of groups)
    group.traverse((node) => {
      const alt = node.userData.lightIndex
      if (!(node instanceof Mesh) || !alt) return
      const geometry = node.geometry,
        full = geometry.index!
      let reduced: BufferAttribute | undefined
      meshes.push(() => {
        if (light && !reduced) {
          const data = Uint8Array.from(atob(alt.bytes), (c) => c.charCodeAt(0))
          const index =
            geometry.getAttribute('position').count < 65536
              ? new Uint16Array(alt.count)
              : new Uint32Array(alt.count)
          MeshoptDecoder.decodeIndexBuffer(
            new Uint8Array(index.buffer),
            alt.count,
            index.BYTES_PER_ELEMENT,
            data,
          )
          reduced = new BufferAttribute(index, 1)
        }
        geometry.setIndex(light ? reduced! : full)
      })
    })
  return (enabled: boolean) => {
    if (enabled === light) return
    light = enabled
    for (const update of meshes) update()
  }
}

// A short, local-only sample. Avoid allocations, timers or logging while in VR.
class Samples {
  private dt = new Float32Array(240)
  private count = 0
  private last = 0
  private calls = 0
  private triangles = 0
  reset() {
    this.count = 0
    this.last = 0
  }
  frame(t: number, renderer: WebGLRenderer) {
    const gap = t - this.last
    if (this.last > 0 && gap > 0 && gap < 1000) this.dt[this.count++ % this.dt.length] = gap
    this.last = t
    this.calls = renderer.info.render.calls
    this.triangles = renderer.info.render.triangles
  }
  report() {
    const values = this.dt.slice(0, Math.min(this.count, this.dt.length)).sort()
    if (values.length < 30) return ''
    const fps = (1000 * values.length) / values.reduce((a, b) => a + b, 0)
    const slow = values[Math.floor(0.95 * values.length)]
    return (
      '约 ' +
      Math.round(fps) +
      ' 帧/秒 · 95% 帧间隔在 ' +
      slow.toFixed(1) +
      ' 毫秒内 · 最近一帧 ' +
      this.calls +
      ' 次绘制，' +
      (this.triangles / 10000).toFixed(1) +
      ' 万个三角形'
    )
  }
}
export function display(
  renderer: WebGLRenderer,
  mobile: boolean,
  ink: Mesh[],
  resize: () => void,
  quality: (enabled: boolean) => void,
) {
  const flat = new Samples(),
    vr = new Samples()
  let light = /Quest/.test(navigator.userAgent)
  try {
    const saved = localStorage.getItem('shionami.light')
    if (saved !== null) light = saved === '1'
  } catch {}
  const apply = () => {
    // WebXR allocates its two views at session entry.
    if (!renderer.xr.isPresenting) renderer.xr.setFramebufferScaleFactor(light ? 0.72 : 0.9)
    for (const layer of ink) layer.visible = !light
    quality(light)
    flat.reset()
    resize()
  }
  renderer.xr.addEventListener('sessionstart', () => vr.reset())
  renderer.xr.addEventListener('sessionend', () => flat.reset())
  return {
    apply,
    get light() {
      return light
    },
    get pixelRatio() {
      return Math.min(devicePixelRatio, light ? 1 : mobile ? 1.5 : 1.85)
    },
    toggle() {
      light = !light
      try {
        localStorage.setItem('shionami.light', light ? '1' : '0')
      } catch {}
      apply()
    },
    frame(t: number) {
      ;(renderer.xr.isPresenting ? vr : flat).frame(t, renderer)
    },
    report() {
      const screen = flat.report(),
        last = vr.report()
      return [screen && '屏幕 ' + screen, last && '上次 VR ' + last].filter(Boolean).join('。')
    },
  }
}
