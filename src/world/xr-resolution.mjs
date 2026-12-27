// Uniform density in both eyes. Quest's fixed foveation can decimate the
// upper rows of the projection layer even when the GPU log reports Fov=0.
// Keep this preference separate from mesh LOD, shadows and flat-canvas DPR.
const key = 'shionami.xr.resolution'

export function eyeResolution(query, reduced, storage = globalThis) {
  const preset = query.get('quality')
  const fixed = preset === 'fast' || preset === 'pc'
  let full = preset !== 'fast'
  if (!fixed) {
    try { full = storage.localStorage.getItem(key) !== 'reduced' } catch {}
  }
  return {
    fixed,
    get scale() { return full ? 1 : reduced },
    toggle() {
      if (fixed) return
      full = !full
      try { storage.localStorage.setItem(key, full ? 'full' : 'reduced') } catch {}
    },
  }
}

// Three caches these for setSession(), which otherwise starts the first
// projection layer at maximum foveation. Do this on every entry, including
// when the user switches resolution after leaving VR.
export function configureEyes(xr, resolution) {
  xr.setFoveation(0)
  xr.setFramebufferScaleFactor(resolution.scale)
}
