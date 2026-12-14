import * as T from 'three'

// Textures are uploaded only after the ink changes.
export function surface(name: string, w: number, h: number, width: number) {
  const map = document.createElement('canvas')
  map.width = w
  map.height = h
  const c = map.getContext('2d')!
  const texture = new T.CanvasTexture(map)
  texture.colorSpace = T.SRGBColorSpace
  texture.anisotropy = 2
  const mesh = new T.Mesh(
    new T.PlaneGeometry(1, 1),
    new T.MeshBasicMaterial({
      transparent: true,
      depthWrite: false,
      toneMapped: false,
      map: texture,
    }),
  )
  mesh.name = name
  mesh.visible = false
  mesh.scale.set(width, (width * h) / w, 1)
  mesh.renderOrder = 91
  return {
    c,
    mesh,
    // Resizing a previously uploaded canvas requires new WebGL storage.
    resizeHeight(pixels: number) {
      if (map.height === pixels) return
      texture.dispose()
      map.height = pixels
      mesh.scale.y = width * pixels / w
    },
    update() {
      texture.needsUpdate = true
    },
  }
}
