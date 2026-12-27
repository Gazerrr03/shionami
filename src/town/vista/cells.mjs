// The complete city remains resident. Only the small JS wrappers for recently
// visited cells are cached. A miss does no network IO and has no async steps.
export function cells(meta, keys, values, revision) {
  const { count, refs, words, strings, undefinedId } = meta
  if (meta.revision !== revision || keys.length !== 3 * count + refs || values.length !== words)
    throw Error('City navigation mismatch')
  if (undefinedId != null) strings[undefinedId] = undefined
  const map = new Map(),
    cache = new Map()
  for (let i = 0; i < 3 * count; i += 3) map.set(keys[i], i)
  return {
    get(key) {
      const old = cache.get(key)
      if (old) return old
      const k = map.get(key)
      if (k === undefined) return
      const a = keys[k + 1],
        n = keys[k + 2],
        bin = new Array(n)
      for (let j = 0; j < n; j++) {
        const i = keys[a + j]
        bin[j] = {
          id: strings[values[i]],
          zone: strings[values[i + 1]],
          floor: !!values[i + 2],
          base: values[i + 3],
          top: values[i + 4],
          x0: values[i + 5],
          x1: values[i + 6],
          z0: values[i + 7],
          z1: values[i + 8],
          ring: values.subarray(i + 10, i + 10 + values[i + 9]),
        }
      }
      if (cache.size >= 128) cache.delete(cache.keys().next().value)
      cache.set(key, bin)
      return bin
    },
  }
}
export async function navigation(read, revision) {
  const [meta, keys, faces] = await Promise.all([
    read('vr/walk-index.json').then(r => r.json()),
    read('vr/walk-cells.bin').then(r => r.arrayBuffer()),
    read('vr/walk-faces.bin').then(r => r.arrayBuffer()),
  ])
  return cells(meta, new Int32Array(keys), new Float64Array(faces), revision)
}
