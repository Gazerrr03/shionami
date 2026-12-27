import * as T from 'three'

export function downloadPhoto(blob: Blob | null, name: string) {
  if (!blob) return
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = name + '-' + new Date().toISOString().replace(/[:.]/g, '-') + '.jpg'
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 30000)
}

// Render a centred mono photograph, without a controller, caption or stereo seam.
export function snapshot(renderer: T.WebGLRenderer, scene: T.Scene, rig: T.Group, camera: T.PerspectiveCamera, name: string) {
  const prior = renderer.getRenderTarget()
  const enabled = renderer.xr.enabled, shown = rig.visible
  const out = document.createElement('canvas')
  const w = out.width = 1920, h = out.height = 1080
  const target = new T.WebGLRenderTarget(w,h,{ colorSpace: T.SRGBColorSpace })
  const lens = new T.PerspectiveCamera(69, w/h, camera.near, camera.far)
  lens.position.copy(camera.position)
  lens.quaternion.copy(camera.quaternion)
  try {
    renderer.xr.enabled = false
    rig.visible = false
    renderer.setRenderTarget(target)
    renderer.render(scene,lens)
    const pixels = new Uint8Array(w*h*4)
    renderer.readRenderTargetPixels(target,0,0,w,h,pixels)
    const c = out.getContext('2d')!
    const data = c.createImageData(w,h)
    for (let row=0; row<h; row++) data.data.set(pixels.subarray(row*w*4,(row+1)*w*4),(h-1-row)*w*4)
    c.putImageData(data,0,0)
    out.toBlob(blob => downloadPhoto(blob, name), 'image/jpeg',.96)
  } finally {
    renderer.setRenderTarget(prior)
    rig.visible = shown
    renderer.xr.enabled = enabled
    target.dispose()
  }
}
