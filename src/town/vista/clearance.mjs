// World coordinates for a certified card. Each comes from two adjacent
// vertical triangles in one unmirrored static kit, at its selected level.
export function certify(it, draw, data) {
  const a = new Float64Array((data.length * 10) / 8),
    k = it.at,
    m = it.pool
  for (let j = 0, p = 0; j < data.length; j += 8, p += 10) {
    const axis = data[j],
      u = 1 - axis,
      scale = Math.hypot(m[k + axis], m[k + 8 + axis]),
      wide = Math.hypot(m[k + u], m[k + 8 + u])
    const x = m[k + axis] * data[j + 1] + m[k + u] * data[j + 2] + m[k + 3]
    const z = m[k + 8 + axis] * data[j + 1] + m[k + 8 + u] * data[j + 2] + m[k + 11]
    a[p] = x
    a[p + 1] = m[k + 7] + m[k + 6] * data[j + 3]
    a[p + 2] = z
    a[p + 3] = (data[j + 6] * m[k + axis]) / scale
    a[p + 4] = (data[j + 6] * m[k + 8 + axis]) / scale
    a[p + 5] = wide * data[j + 4] - 0.024
    a[p + 6] = m[k + 6] * data[j + 5] - 0.024
    a[p + 7] = data[j + 7]
    a[p + 8] = a[p + 5] * a[p + 6]
    a[p + 9] = j / 8
  }
  draw.cards = a
}

// Evaluate both current frusta, including asymmetric projections. This is
// separate from the less frequent broad query. Only colour instances are
// compacted. There is no latency, previous-frame depth, or readback.
import { Frustum, Vector3 } from 'three'
export function clearance() {
  const left = new Frustum(),
    right = new Frustum(),
    eye = new Vector3()
  const clips = new Float64Array(96 * 8)
  let guard = 0,
    count = 0,
    skipped = 0,
    behind = 0
  function begin(eyes, panels) {
    left.setFromProjectionMatrix(eyes[0].vpMat)
    right.setFromProjectionMatrix(eyes[1].vpMat)
    eye.copy(eyes[0].position).lerp(eyes[1].position, 0.5)
    guard = eye.distanceTo(eyes[0].position) + 0.017
    count = 0
    skipped = 0
    behind = 0
    for (let j = 0; j < panels.length; j++) {
      const a = panels[j]
      for (let p = 0; p < a.length; p += 10) {
        const dx = eye.x - a[p],
          dy = eye.y - a[p + 1],
          dz = eye.z - a[p + 2]
        const r2 = dx * dx + dy * dy + dz * dz
        if (r2 > 4900 || r2 * 0.0028 > a[p + 8]) continue
        let nx = a[p + 3],
          nz = a[p + 4],
          d = dx * nx + dz * nz
        const tag = a[p + 7]
        // A glass back or an opening can discard, even with a valid hull.
        if (tag === 28 && Math.abs(d) < 14.6 + guard) continue
        if ((tag === 18 || tag === 23) && d < 0 && d > -16.1 - guard) continue
        if (d < 0) {
          nx = -nx
          nz = -nz
          d = -d
        }
        if (d < 1 + guard || d * d < r2 * 0.13) continue
        const h = dx * nz - dz * nx
        clips[count++] = nx
        clips[count++] = nz
        clips[count++] = d
        clips[count++] = h
        clips[count++] = dy
        clips[count++] = a[p + 5]
        clips[count++] = a[p + 6]
        clips[count++] = d - guard
        if (count === clips.length) return
      }
    }
  }
  function outside(f, x, y, z, r) {
    for (let i = 0; i < 6; i++) {
      const p = f.planes[i],
        n = p.normal
      if (n.x * x + n.y * y + n.z * z + p.constant < -r) return true
    }
    return false
  }
  // Test the support radius along each plane normal in local coordinates.
  // The shader displaces tag 21 by at most .049 m on local X. An extra
  // millimetre accounts for rounded bounds, plus .015 m in world space.
  function outsideBox(f,x,y,z,m,k,dx,dy,dz) {
    for (const plane of f.planes) {
      const n = plane.normal
      const d = n.x*x + n.y*y + n.z*z + plane.constant
      if (d >= -.015) continue
      const r = dx*Math.abs(n.x*m[k] + n.y*m[k+4] + n.z*m[k+8]) +
        dy*Math.abs(n.x*m[k+1] + n.y*m[k+5] + n.z*m[k+9]) +
        dz*Math.abs(n.x*m[k+2] + n.y*m[k+6] + n.z*m[k+10])
      if (d+r < -.015) return true
    }
    return false
  }
  function hidden(it, foliage = false) {
    const a = it.geo.b,
      m = it.pool,
      k = it.at
    const u = (a[0] + a[3]) * 0.5,
      v = (a[1] + a[4]) * 0.5,
      w = (a[2] + a[5]) * 0.5
    const x = m[k] * u + m[k + 1] * v + m[k + 2] * w + m[k + 3]
    const y = m[k + 4] * u + m[k + 5] * v + m[k + 6] * w + m[k + 7]
    const z = m[k + 8] * u + m[k + 9] * v + m[k + 10] * w + m[k + 11]
    if (foliage) {
      const dx = (a[3]-a[0])*.5+.050, dy = (a[4]-a[1])*.5+.001, dz = (a[5]-a[2])*.5+.001
      if (outsideBox(left,x,y,z,m,k,dx,dy,dz) && outsideBox(right,x,y,z,m,k,dx,dy,dz)) {
        skipped++
        return true
      }
      return false // Never apply wall occlusion to vegetation.
    }
    const radius = it.r + 0.015
    if (outside(left, x, y, z, radius) && outside(right, x, y, z, radius)) {
      skipped++
      return true
    }
    const dx = x - eye.x,
      dy = y - eye.y,
      dz = z - eye.z
    for (let i = 0; i < count; i += 8) {
      const nx = clips[i],
        nz = clips[i + 1],
        d = clips[i + 2],
        f = -(dx * nx + dz * nz)
      if (f <= d + radius + 0.08) continue
      // Enclose every ray from either eye to the complete current sphere.
      // t is monotone in both endpoint depths. Check both endpoints
      // of its interval. The support guards include float/raster error.
      const lo = clips[i + 7] / (f + radius - guard),
        hi = (d + guard) / (f - radius + guard)
      const slack = guard + radius * hi
      const h = dx * nz - dz * nx,
        b = clips[i + 3]
      if (Math.max(Math.abs(b + lo * h), Math.abs(b + hi * h)) + slack >= clips[i + 5]) continue
      const c = clips[i + 4]
      if (Math.max(Math.abs(c + lo * dy), Math.abs(c + hi * dy)) + slack >= clips[i + 6]) continue
      behind++
      return true
    }
    return false
  }
  return {
    begin,
    hidden,
    get clipped() {
      return skipped
    },
    get screened() {
      return behind
    },
    get panels() {
      return count / 8
    },
  }
}
