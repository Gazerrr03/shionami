// The GPU uses global indices into interleaved 20-byte vertices. Picking and
// the wrist model need only level zero and XYZ. Keep the float bit patterns,
// including signed zeros. Release vertex pages as the index stream advances.
const shift = 17, size = 1 << shift, mask = size - 1

export function selectionStream(index) {
  const pages = [], signs = new Set()
  const ranges = Object.values(index.geo).sort((a,b)=>a.level[0][0]-b.level[0][0])
  let next = 0, released = 0, ids
  let table = new Uint32Array(0), unique = new Uint32Array(0)

  function vertices(start, words) {
    for (let i = 0, v = start; i < words.length; i += 5, v++) {
      const page = pages[v >>> shift] ??= new Uint32Array(size * 3)
      const k = (v & mask) * 3
      page[k] = words[i]
      page[k+1] = words[i+1]
      page[k+2] = words[i+2]
      if ((words[i+4] >>> 24) === 39) signs.add(v)
    }
  }

  function remap(g) {
    let first = Infinity, last = -1
    for (let i=0; i<ids.length; i++) {
      first = Math.min(first,ids[i])
      last = Math.max(last,ids[i])
    }
    if (last >= index.vertices) throw Error('地图拾取索引越界')
    const capacity = Math.min(ids.length,last-first+1)
    const slots = 2 ** Math.ceil(Math.log2(Math.max(2,capacity*1.5)))
    if (table.length < slots) table = new Uint32Array(slots)
    else table.fill(0,0,slots)
    if (unique.length < capacity*3) unique = new Uint32Array(capacity*3)
    let n = 0, safe = true
    for (let i=0; i<ids.length; i++) {
      const v = ids[i], page = pages[v >>> shift], j = (v & mask)*3
      if (signs.has(v)) safe = false
      const x = page[j], y = page[j+1], z = page[j+2]
      const h = Math.imul(x,73856093) ^ Math.imul(y,19349663) ^ Math.imul(z,83492791)
      let slot = (h ^ (h >>> 16)) & (slots-1)
      while (table[slot]) {
        const k = (table[slot]-1)*3
        if (unique[k]===x && unique[k+1]===y && unique[k+2]===z) break
        slot = (slot+1) & (slots-1)
      }
      if (!table[slot]) {
        unique[n*3] = x
        unique[n*3+1] = y
        unique[n*3+2] = z
        table[slot] = ++n
      }
      ids[i] = table[slot]-1
    }
    const xyz = g.positions = new Float32Array(unique.slice(0,n*3).buffer)
    g.triangles = n <= 65535 ? new Uint16Array(ids) : ids
    // Only permit tight foliage bounds if this mesh fits the declared box
    // and uses no distance-dependent sign deformation (shader tag 39).
    const b = g.b
    for (let i=0; safe && i<xyz.length; i+=3)
      safe = xyz[i]>=b[0]-.001 && xyz[i]<=b[3]+.001 &&
        xyz[i+1]>=b[1]-.001 && xyz[i+1]<=b[4]+.001 && xyz[i+2]>=b[2]-.001 && xyz[i+2]<=b[5]+.001
    g.tight = safe
    // cook.mjs writes disjoint vertex ranges in the same order as the
    // corresponding index ranges. The last page may contain the next mesh.
    if (last >= 0) while (released < (last >>> shift)) pages[released++] = null
  }

  function indices(start, words) {
    const end = start + words.byteLength
    while (next < ranges.length) {
      const g = ranges[next], [lo,count] = g.level[0], hi = lo+count*4
      if (lo >= end && count) break
      const a = Math.max(start,lo), b = Math.min(end,hi)
      ids ??= new Uint32Array(count)
      if (a < b) ids.set(words.subarray((a-start)/4,(b-start)/4),(a-lo)/4)
      if (hi > end) break
      remap(g)
      ids = undefined
      next++
    }
  }
  return { vertices,indices,finish() {
    if (next !== ranges.length) throw Error('地图拾取数据不完整')
  }}
}
