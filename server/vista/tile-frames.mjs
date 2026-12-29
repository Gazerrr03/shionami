// The optional metric mesh list lives in world.json and participates in the map digest.
// Keep the 20-byte GPU record. For tile materials only, half2 stores the two non-major
// components of the plane normal, divided by the signed major component. Bits 4..6 of
// the material byte encode major axis + 4. The native KZ keeps ordinary, usable 2D UVs.
export function surfaceTag(tag) {
  return tag >= 64 && tag < 112 ? tag & 15 : tag
}

// Match NumPy's ties-to-even rule when splitting corners and storing IEEE half
// slopes. Keep the historical UV quantizer in cook.mjs unchanged for old packs.
function nearestEven(x) {
  const i = Math.floor(x)
  return x - i === 0.5 ? i + (i & 1) : Math.round(x)
}

function halfSlope(value) {
  const a = Math.abs(value)
  if (a < 5e-6) return 0
  const exponent = Math.max(-14, Math.floor(Math.log2(a)))
  const mantissa = nearestEven(a * 2 ** (10 - exponent))
  return (value < 0 ? 32768 : 0) | (((exponent + 14) << 10) + mantissa)
}

export function encodeTileFrames(v, indices, words) {
  const ink = new Uint8Array(v.buffer, v.byteOffset, v.byteLength)
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i] * 6, b = indices[i + 1] * 6, c = indices[i + 2] * 6
    const tag = ink[a * 4 + 23]
    if (!tag || tag >= 16 || tag !== ink[b * 4 + 23] || tag !== ink[c * 4 + 23]) continue

    const x = v[b] - v[a], y = v[b + 1] - v[a + 1], z = v[b + 2] - v[a + 2]
    const u = v[c] - v[a], w = v[c + 1] - v[a + 1], h = v[c + 2] - v[a + 2]
    const nx = y * h - z * w, ny = z * u - x * h, nz = x * w - y * u
    const length = Math.sqrt(nx * nx + ny * ny + nz * nz)
    if (length <= 2e-8) continue
    // Same tie-break and tiny-component cutoff as refine_components.frames.
    const X = nearestEven(Math.abs(nx / length) * 10000)
    const Y = nearestEven(Math.abs(ny / length) * 10000)
    const Z = nearestEven(Math.abs(nz / length) * 10000)
    const axis = X >= Y && X >= Z ? 0 : Y >= Z ? 1 : 2
    const divisor = axis === 0 ? nx : axis === 1 ? ny : nz
    const s = (axis === 0 ? ny : nx) / divisor
    const t = (axis === 2 ? ny : nz) / divisor
    const slopes = halfSlope(s) | (halfSlope(t) << 16)
    const frame = (4 + axis) << 4
    for (let corner = i; corner < i + 3; corner++) {
      const slot = 5 * indices[corner]
      const current = words[slot + 4] >>> 24
      if (current >= 64 && (current !== (tag | frame) || words[slot + 3] !== (slopes >>> 0)))
        throw Error('Metric tile corner shared by different projection planes')
      words[slot + 3] = slopes
      words[slot + 4] |= frame << 24
    }
  }
}
