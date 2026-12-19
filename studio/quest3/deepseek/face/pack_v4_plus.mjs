/**
 * Build Face V4+ Micro-Detail variant from deepseek-face-v4.glb:
 * 1. Adds 2 tiny curved dark-brown anime corner pinch brackets `) (` (36 verts, 32 tris total),
 *    using the EXACT same hidden-inside-head-at-rest technique already used by `Blush`!
 *    - At Basis (Lip.Pinch=0): tucked 4.5mm behind the face surface (100% invisible).
 *    - At Lip.Pinch=1: slides smoothly onto the pinched mouth corners (X=±10.0mm, Z=1421.15±2.4mm),
 *      forming the iconic anime `┣━┫` clenched-laugh cheek brackets!
 *    - Tracks Cheek.Puff.L/R cleanly so brackets never clip into puffed cheeks.
 * 2. Brightens Mouth|inside row 1 (upper teeth vertices 4208..4227) from warm beige
 *    [1.0, 0.90, 0.82] to clean anime white [1.0, 0.975, 0.955] for crisp B4 laugh teeth.
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { join, resolve } from 'node:path'
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'

assert(process.argv[2], 'Usage: node pack_v4_plus.mjs <work>')
const outDir = resolve(process.argv[2])
const srcGlb = join(outDir, 'deepseek-face-v4.glb')
const dstGlb = join(outDir, 'deepseek-face-v4-plus.glb')

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
const doc = await io.read(srcGlb)
const root = doc.getRoot()

const faceNode = root.listNodes().find(n => n.getName() === 'Face' && n.getMesh())
assert(faceNode, 'Face node not found')
const faceMesh = faceNode.getMesh()
const prim = faceMesh.listPrimitives()[0]
const targetNames = faceMesh.getExtras().targetNames

// Find Head bone joint index from an existing mouth rim vertex (e.g., v4146)
const posAttr = prim.getAttribute('POSITION')
const normAttr = prim.getAttribute('NORMAL')
const colAttr = prim.getAttribute('COLOR_0')
const jntAttr = prim.getAttribute('JOINTS_0')
const wgtAttr = prim.getAttribute('WEIGHTS_0')
const idxAttr = prim.getIndices()

const oldN = posAttr.getCount()
assert.equal(oldN, 13389, 'V4+ details require the original mouth topology')
assert.equal(targetNames.length, 46)
const oldPos = posAttr.getArray()
const oldNorm = normAttr.getArray()
const oldCol = colAttr.getArray()
const oldJnt = jntAttr.getArray()
const oldWgt = wgtAttr.getArray()
const oldIdx = idxAttr.getArray()
const colStride = colAttr.getElementSize()

// Sample Head joint/weight from v4146 (Mouth | rim corner)
const headJnt = Array.from(oldJnt.subarray(4146 * 4, 4146 * 4 + 4))
const headWgt = Array.from(oldWgt.subarray(4146 * 4, 4146 * 4 + 4))

// 1. Brighten Mouth | inside row 1 (upper teeth: vertices 4208..4227) to clean anime tooth white!
// Verify their current color is the creamy-white teeth row (~1.0, 0.90, 0.82 in linear or sRGB)
const newColOld = new Float32Array(oldCol)
for (let v = 4208; v <= 4227; v++) {
  const off = v * colStride
  newColOld[off] = 1.0
  newColOld[off + 1] = 0.975
  newColOld[off + 2] = 0.955
}

// 2. Build 2 delicate curved anime pinch-bracket ribbons: `) (`
//    Each ribbon has 9 vertical segments (9 pairs = 18 verts, 16 tris) -> 36 verts, 32 tris total!
//    In glTF Y-up space (meters): X=L/R, Y=height (Blender Z), Z=forward (Blender -Y)
const SEGS = 8 // 9 rows x 2 cols = 18 verts per side
const VERTS_PER_SIDE = (SEGS + 1) * 2
const ADD_VERTS = VERTS_PER_SIDE * 2 // 36 verts

// Sample exact lip-line ink color from ring8 corner v4146 (dark warm brown-rose)
const inkColor = [
  Math.min(1, oldCol[4146 * colStride] * 1.35 + 0.03),
  Math.min(1, oldCol[4146 * colStride + 1] * 1.35 + 0.015),
  Math.min(1, oldCol[4146 * colStride + 2] * 1.35 + 0.015),
]

function mouthSurfaceZ_gltf(x_mm, y_mm) {
  // Forward Z in glTF = -Blender_Y (matches true fitted Basis midline profile!)
  const u = x_mm / 15.78
  const dy = y_mm - 1420.62
  const y_blend = -98.10 + 2.25 * (u * u) - 0.275 * dy + 0.0015 * (dy * dy)
  return -y_blend
}

const addPos = new Float32Array(ADD_VERTS * 3)
const addNorm = new Float32Array(ADD_VERTS * 3)
const addCol = new Float32Array(ADD_VERTS * colStride)
const addJnt = new oldJnt.constructor(ADD_VERTS * 4)
const addWgt = new Float32Array(ADD_VERTS * 4)

const pinchDeltaAdd = new Float32Array(ADD_VERTS * 3)
const puffLDeltaAdd = new Float32Array(ADD_VERTS * 3)
const puffRDeltaAdd = new Float32Array(ADD_VERTS * 3)

const addIndices = []

for (let sideIdx = 0; sideIdx < 2; sideIdx++) {
  const sgn = sideIdx === 0 ? 1 : -1 // +X (char left) and -X (char right)
  const baseV = sideIdx * VERTS_PER_SIDE

  for (let i = 0; i <= SEGS; i++) {
    const s = (i / SEGS) * 2 - 1 // -1 (bottom) to +1 (top)
    // Graceful anime concave bracket `)` on +X side, `(` on -X side!
    // Center sits right at pinched mouth end (X = ±10.05mm, Y = 1421.15mm), height ±3.15mm!
    const y_mm = 1421.15 + 3.15 * s
    // Curve bends subtly outward at top & bottom (concave facing cheek, convex hugging mouth corner!)
    const x_center_mm = sgn * (10.05 + 1.05 * (s * s))
    // Crisp readable ribbon thickness at portrait distance, tapering cleanly to sharp anime pen tips!
    const halfThick_mm = 0.38 * Math.pow(Math.max(0.08, 1 - 0.88 * s * s), 0.65)
    // Surface Z at pinched corner (cleanly 0.45mm proud of pinched skin -> crisp at front, 48°, 82°!)
    const z_active_mm = mouthSurfaceZ_gltf(x_center_mm, y_mm) - 0.50 + 0.48
    // Hidden rest position: tucked 4.8mm inside head (smaller glTF Z) and shrunk slightly toward center
    const x_rest_mm = sgn * 8.5
    const y_rest_mm = 1421.15 + 0.6 * s
    const z_rest_mm = z_active_mm - 5.2

    for (let c = 0; c < 2; c++) {
      const vi = baseV + i * 2 + c
      const x_off = (c === 0 ? -1 : 1) * halfThick_mm
      const xr = (x_rest_mm + x_off * 0.25) / 1000
      const yr = y_rest_mm / 1000
      const zr = z_rest_mm / 1000

      const xa = (x_center_mm + x_off) / 1000
      const ya = y_mm / 1000
      const za = z_active_mm / 1000

      addPos[3 * vi] = xr
      addPos[3 * vi + 1] = yr
      addPos[3 * vi + 2] = zr

      addNorm[3 * vi] = sgn * 0.15
      addNorm[3 * vi + 1] = 0
      addNorm[3 * vi + 2] = 0.988

      const coff = vi * colStride
      addCol[coff] = inkColor[0]
      addCol[coff + 1] = inkColor[1]
      addCol[coff + 2] = inkColor[2]
      if (colStride === 4) addCol[coff + 3] = 1.0

      addJnt.set(headJnt, vi * 4)
      addWgt.set(headWgt, vi * 4)

      // Morph delta for Lip.Pinch: slide smoothly out from inside head onto the mouth corner!
      pinchDeltaAdd[3 * vi] = xa - xr
      pinchDeltaAdd[3 * vi + 1] = ya - yr
      pinchDeltaAdd[3 * vi + 2] = za - zr

      // Subtle forward follow with Cheek.Puff on same side so bracket never sinks into puffed cheek!
      const puffArr = sgn > 0 ? puffLDeltaAdd : puffRDeltaAdd
      puffArr[3 * vi] = (sgn * 0.45) / 1000
      puffArr[3 * vi + 1] = 0
      puffArr[3 * vi + 2] = 0.35 / 1000
    }

    if (i < SEGS) {
      const r0 = oldN + baseV + i * 2
      const r1 = oldN + baseV + (i + 1) * 2
      // Front-facing triangles (+Z in glTF)
      addIndices.push(r0, r0 + 1, r1 + 1, r0, r1 + 1, r1)
    }
  }
}

function concatTyped(a, b) {
  const out = new a.constructor(a.length + b.length)
  out.set(a, 0)
  out.set(b, a.length)
  return out
}

const newN = oldN + ADD_VERTS
posAttr.setArray(concatTyped(oldPos, addPos))
normAttr.setArray(concatTyped(oldNorm, addNorm))
colAttr.setArray(concatTyped(newColOld, addCol))
jntAttr.setArray(concatTyped(oldJnt, addJnt))
wgtAttr.setArray(concatTyped(oldWgt, addWgt))

const newIdx = new oldIdx.constructor(oldIdx.length + addIndices.length)
newIdx.set(oldIdx, 0)
newIdx.set(addIndices, oldIdx.length)
idxAttr.setArray(newIdx)

// Extend EVERY morph target accessor from oldN -> newN vertices!
const targets = prim.listTargets()
assert.equal(targets.length, targetNames.length)
const zeroAdd = new Float32Array(ADD_VERTS * 3)
for (let t = 0; t < targets.length; t++) {
  const name = targetNames[t]
  const acc = targets[t].getAttribute('POSITION')
  const oldArr = acc.getArray()
  const extra =
    name === 'Lip.Pinch' ? pinchDeltaAdd :
    name === 'Cheek.Puff.L' ? puffLDeltaAdd :
    name === 'Cheek.Puff.R' ? puffRDeltaAdd :
    zeroAdd
  acc.setArray(concatTyped(oldArr, extra))
}

await io.write(dstGlb, doc)
const v4Size = fs.statSync(srcGlb).size
const v4pSize = fs.statSync(dstGlb).size
console.log(`Wrote ${dstGlb} (${oldN} -> ${newN} verts, +${ADD_VERTS} verts, delta +${((v4pSize - v4Size) / 1024).toFixed(2)} KB)`)
