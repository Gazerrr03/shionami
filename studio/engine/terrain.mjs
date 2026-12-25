// Continuous natural terrain heightfield generator & spatial sampling queries.
// Pure math (no Three.js import here) so both Node CLI and WebGL viewport share exact elevations.

export function defaultBlankTerrainSpec() {
  return {
    id: 'blank-terrain',
    name: '空白自然地形 · 沙盒',
    version: 1,
    sizeM: [240, 240],
    cellM: 3,
    seaLevel: 0,
    // Declarative landforms so a local Agent can sculpt topography via clean JSON edits.
    landforms: [
      { kind: 'slope', axis: [0.22, -0.975], offset: -48, grade: 0.16, min: -6.5, max: 32 },
      { kind: 'cove', center: [-10, 56], radius: 58, depth: 4.8 },
      { kind: 'headland', center: [-74, 28], radius: 52, height: 13.5 },
      { kind: 'ridge', from: [-85, -75], to: [88, -48], radius: 58, height: 11.5 },
      { kind: 'valley', from: [-8, 32], to: [60, -72], radius: 26, depth: 4.6 },
      { kind: 'knoll', center: [72, 14], radius: 46, height: 8.5 },
    ],
    detail: { amplitude: 1.25, scale: 34, seed: 42 },
    // Empty urban layers ready to grow as the user drops spatial pins and collaborates with Agent.
    roads: [],
    parcels: [],
    homes: [],
    solids: [],
    views: [
      { id: 'beach', label: '海湾浅滩', position: [-8, 1.8, 12], target: [-6, 3, 45] },
      { id: 'bluff', label: '西侧海岬', position: [-60, 12.0, 24], target: [-6, 2, 46] },
      { id: 'valley', label: '缓坡谷口', position: [14, 3.7, 0], target: [48, 14, -46] },
      { id: 'ridge', label: '北脊高地', position: [14, 29.1, -60], target: [-8, 2, 40] },
    ],
  }
}

function smoothstep(t) {
  const c = Math.max(0, Math.min(1, t))
  return c * c * (3 - 2 * c)
}

function segDist(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az
  const len2 = dx * dx + dz * dz
  const t = len2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / len2)) : 0
  return Math.hypot(px - (ax + t * dx), pz - (az + t * dz))
}

// Deterministic multi-harmonic trigonometric relief (smooth, differentiable, zero external deps).
function reliefNoise(x, z, scale, seed) {
  const s = scale || 34
  const p = (seed || 1) * 0.731
  const a = Math.sin(x / s + p) * Math.cos(z / (s * 1.13) - p)
  const b = 0.5 * Math.sin((x * 0.8 + z * 0.6) / (s * 0.53) + p * 2.1)
  const c = 0.25 * Math.cos((x * 0.5 - z * 0.86) / (s * 0.29) - p * 1.4)
  return (a + b + c) / 1.75
}

export function evaluateHeight(spec, x, z) {
  let h = 0
  for (const f of spec.landforms ?? []) {
    if (f.kind === 'slope') {
      const [ax, az] = f.axis ?? [0, -1]
      const len = Math.hypot(ax, az) || 1
      const proj = (x * ax + z * az) / len - (f.offset ?? 0)
      const raw = proj * (f.grade ?? 0.12)
      h += Math.max(f.min ?? -10, Math.min(f.max ?? 50, raw))
    } else if (f.kind === 'cove') {
      const d = Math.hypot(x - f.center[0], z - f.center[1])
      if (d < f.radius) h -= f.depth * (1 - smoothstep(d / f.radius))
    } else if (f.kind === 'headland' || f.kind === 'knoll') {
      const d = Math.hypot(x - f.center[0], z - f.center[1])
      if (d < f.radius) h += f.height * (1 - smoothstep(d / f.radius))
    } else if (f.kind === 'ridge') {
      const d = segDist(x, z, f.from[0], f.from[1], f.to[0], f.to[1])
      if (d < f.radius) h += f.height * (1 - smoothstep(d / f.radius))
    } else if (f.kind === 'valley') {
      const d = segDist(x, z, f.from[0], f.from[1], f.to[0], f.to[1])
      if (d < f.radius) h -= f.depth * (1 - smoothstep(d / f.radius))
    }
  }
  const detail = spec.detail
  if (detail?.amplitude) {
    // Attenuate micro-relief near shoreline so beaches stay smooth.
    const shoreFactor = smoothstep((h + 1.5) / 5.5)
    h += detail.amplitude * shoreFactor * reliefNoise(x, z, detail.scale, detail.seed)
  }
  for (const mod of spec.grading ?? []) {
    // Optional Agent-authored grading pads or road cuts: { center:[x,z], radius, elevation, blend }
    const d = Math.hypot(x - mod.center[0], z - mod.center[1])
    const outer = (mod.radius ?? 6) + (mod.blend ?? 6)
    if (d < outer) {
      const w = d <= mod.radius ? 1 : 1 - smoothstep((d - mod.radius) / Math.max(0.5, mod.blend ?? 6))
      h = h * (1 - w) + mod.elevation * w
    }
  }
  return +h.toFixed(4)
}

export function compileTerrain(spec) {
  const [width, depth] = spec.sizeM ?? [240, 240]
  const cell = spec.cellM ?? 3
  const seaLevel = spec.seaLevel ?? 0
  const halfW = width / 2, halfD = depth / 2
  const cols = Math.round(width / cell) + 1
  const rows = Math.round(depth / cell) + 1

  function inBounds(x, z) {
    return x >= -halfW && x <= halfW && z >= -halfD && z <= halfD
  }

  function heightAt(x, z) {
    if (!inBounds(x, z)) return null
    return evaluateHeight(spec, x, z)
  }

  function normalAt(x, z) {
    const eps = 0.5
    const hL = evaluateHeight(spec, Math.max(-halfW, x - eps), z)
    const hR = evaluateHeight(spec, Math.min(halfW, x + eps), z)
    const hD = evaluateHeight(spec, x, Math.max(-halfD, z - eps))
    const hU = evaluateHeight(spec, x, Math.min(halfD, z + eps))
    const nx = -(hR - hL) / (2 * eps)
    const nz = -(hU - hD) / (2 * eps)
    const len = Math.hypot(nx, 1, nz)
    return [nx / len, 1 / len, nz / len]
  }

  function slopePctAt(x, z) {
    const [, ny] = normalAt(x, z)
    const cos = Math.max(0.01, Math.min(1, ny))
    return +(Math.tan(Math.acos(cos)) * 100).toFixed(1)
  }

  function zoneName(x, z) {
    const h = heightAt(x, z)
    if (h == null) return '界外'
    if (h < seaLevel) return '近海水域'
    const s = slopePctAt(x, z)
    if (h < seaLevel + 2.2) return s > 38 ? '礁石岸线' : '海湾浅滩'
    if (s > 48) return '陡崖山坡'
    if (h >= 18) return '北脊高地'
    if (h >= 9) return '山腰缓坡'
    return '近岸坡地'
  }

  // Build grid rows for 3D terrain mesh & contours
  const grid = []
  let minElev = Infinity, maxElev = -Infinity, landCells = 0
  for (let j = 0; j < rows; j++) {
    const z = -halfD + j * cell
    const row = []
    for (let i = 0; i < cols; i++) {
      const x = -halfW + i * cell
      const y = evaluateHeight(spec, x, z)
      minElev = Math.min(minElev, y)
      maxElev = Math.max(maxElev, y)
      if (y >= seaLevel) landCells++
      row.push([x, y, z])
    }
    grid.push(row)
  }

  function samplePolyline(pts) {
    if (!Array.isArray(pts) || pts.length < 2) return null
    let lengthM = 0, maxSlopePct = 0, weightedSlope = 0
    const draped = pts.map(([x, , z]) => [
      +x.toFixed(2),
      +(heightAt(x, z) ?? evaluateHeight(spec, x, z)).toFixed(2),
      +z.toFixed(2),
    ])
    for (let i = 1; i < draped.length; i++) {
      const [ax, ay, az] = draped[i - 1], [bx, by, bz] = draped[i]
      const run = Math.hypot(bx - ax, bz - az)
      if (run < 0.01) continue
      const segSlope = Math.abs(by - ay) / run * 100
      lengthM += run
      weightedSlope += segSlope * run
      maxSlopePct = Math.max(maxSlopePct, segSlope)
    }
    return {
      points: draped,
      stats: {
        pointCount: draped.length,
        lengthM: +lengthM.toFixed(1),
        startElevM: draped[0][1],
        endElevM: draped.at(-1)[1],
        netClimbM: +(draped.at(-1)[1] - draped[0][1]).toFixed(2),
        avgSlopePct: lengthM > 0 ? +(weightedSlope / lengthM).toFixed(1) : 0,
        maxSlopePct: +maxSlopePct.toFixed(1),
      },
    }
  }

  function sampleBox(x0, z0, x1, z1) {
    const minX = +Math.min(x0, x1).toFixed(2), maxX = +Math.max(x0, x1).toFixed(2)
    const minZ = +Math.min(z0, z1).toFixed(2), maxZ = +Math.max(z0, z1).toFixed(2)
    const step = Math.max(2, Math.min(cell, Math.max(maxX - minX, maxZ - minZ) / 8))
    let lo = Infinity, hi = -Infinity, slopeSum = 0, count = 0, dryCount = 0
    for (let z = minZ; z <= maxZ + 0.001; z += step) {
      for (let x = minX; x <= maxX + 0.001; x += step) {
        const y = evaluateHeight(spec, x, z)
        lo = Math.min(lo, y); hi = Math.max(hi, y)
        slopeSum += slopePctAt(x, z)
        if (y >= seaLevel) dryCount++
        count++
      }
    }
    return {
      bounds: [minX, minZ, maxX, maxZ],
      stats: {
        widthM: +(maxX - minX).toFixed(1),
        depthM: +(maxZ - minZ).toFixed(1),
        areaM2: +((maxX - minX) * (maxZ - minZ)).toFixed(0),
        minElevM: +lo.toFixed(2),
        maxElevM: +hi.toFixed(2),
        avgSlopePct: count ? +(slopeSum / count).toFixed(1) : 0,
        landRatio: count ? +(dryCount / count).toFixed(2) : 0,
      },
    }
  }

  // Ensure preset views sit cleanly on actual ground elevation.
  const views = (spec.views ?? []).map(v => {
    const [x, , z] = v.position
    const y = Math.max(seaLevel + 0.05, evaluateHeight(spec, x, z))
    return { ...v, position: [+x.toFixed(2), +y.toFixed(2), +z.toFixed(2)] }
  })

  return {
    width, depth, cell, seaLevel, halfW, halfD,
    grid,
    summary: {
      sizeM: [width, depth],
      cellM: cell,
      seaLevel,
      minElevM: +minElev.toFixed(2),
      maxElevM: +maxElev.toFixed(2),
      landRatio: +(landCells / (rows * cols)).toFixed(2),
    },
    views,
    inBounds, heightAt, normalAt, slopePctAt, zoneName,
    samplePolyline, sampleBox,
  }
}
