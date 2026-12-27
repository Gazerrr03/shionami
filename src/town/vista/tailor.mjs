import { MeshoptSimplifier as simplify } from 'meshoptimizer/simplifier'

// Only the triangle list changes. All retained vertices still have their
// authored skin weights, UVs, morph deltas and material assignments.
self.onmessage = async ({ data }) => {
  try {
    await simplify.ready
    const result = data.map(({ points, indices, features, ratio }) => {
      const count = 3 * Math.floor((indices.length * ratio) / 3)
      const [out] = simplify.simplifyWithAttributes(
        indices,
        points,
        3,
        features,
        5,
        [0.06, 0.06, 0.06, 0.36, 0.36],
        null,
        count,
        0.035,
        ['Permissive', 'RegularizeLight'],
      )
      return out.length >= count * 0.95 && out.length < indices.length ? out : null
    })
    self.postMessage(
      { result },
      result.filter(Boolean).map(x => x.buffer),
    )
  } catch (err) {
    self.postMessage({ error: String(err) })
  }
}
