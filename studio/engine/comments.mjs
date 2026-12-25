// Local workspace spatial comment store (.work/engine/comments/).
// Ephemeral HITL state: easy to create, inspect by Agent via CLI, compare Before/After, and delete.
import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, rmSync, unlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const COMMENTS_DIR = '.work/engine/comments'
const VALID_ID = /^c-\d{3,6}$/
const KINDS = new Set(['pov', 'point', 'polyline', 'box', 'object'])
const STATUSES = new Set(['open', 'pending-verify', 'resolved'])
const MAX_IMAGE_BYTES = 8 * 1024 * 1024

function fail(message, code = 'INVALID_COMMENT') {
  throw Object.assign(new Error(message), { code })
}

function parsePngDataUrl(dataUrl) {
  if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/png;base64,')) {
    fail('截图需要 data:image/png;base64 格式')
  }
  const bytes = Buffer.from(dataUrl.slice('data:image/png;base64,'.length), 'base64')
  if (bytes.length < 8 || bytes.length > MAX_IMAGE_BYTES) fail('截图尺寸超出范围')
  if (bytes[0] !== 0x89 || bytes[1] !== 0x50 || bytes[2] !== 0x4e || bytes[3] !== 0x47) {
    fail('无效的 PNG 数据')
  }
  return bytes
}

function finiteVec(arr, len = 3) {
  return Array.isArray(arr) && arr.length === len && arr.every(n => typeof n === 'number' && Number.isFinite(n))
}

export function commentStore(locate) {
  function ensureDir() {
    const dir = locate(COMMENTS_DIR + '/_init', true)
    const folder = join(dir, '..')
    mkdirSync(folder, { recursive: true })
    return folder
  }

  function listFiles() {
    const dir = locate(COMMENTS_DIR)
    if (!lstatSync(dir, { throwIfNoEntry: false })) return []
    return readdirSync(dir).filter(f => /^c-\d{3,6}\.json$/.test(f)).sort()
  }

  function readOne(id) {
    if (!VALID_ID.test(id)) fail('无效的批注 ID: ' + id, 'NOT_FOUND')
    const file = locate(COMMENTS_DIR + '/' + id + '.json')
    if (!existsSync(file)) fail('找不到批注 ' + id, 'NOT_FOUND')
    return JSON.parse(readFileSync(file, 'utf8'))
  }

  function list({ assetId, status } = {}) {
    const items = []
    for (const file of listFiles()) {
      try {
        const item = JSON.parse(readFileSync(locate(COMMENTS_DIR + '/' + file), 'utf8'))
        if (assetId && item.assetId !== assetId) continue
        if (status && status !== 'all' && item.status !== status) continue
        items.push(item)
      } catch { /* Ignore corrupted scratch file */ }
    }
    return items.sort((a, b) => a.number - b.number)
  }

  function nextNumber() {
    let max = 0
    for (const file of listFiles()) {
      const n = Number(file.slice(2, -5))
      if (Number.isInteger(n) && n > max) max = n
    }
    return max + 1
  }

  function saveImage(id, slot, dataUrl) {
    if (!dataUrl) return null
    const bytes = parsePngDataUrl(dataUrl)
    const rel = COMMENTS_DIR + '/' + id + '-' + slot + '.png'
    const dest = locate(rel, true)
    writeFileSync(dest, bytes)
    return rel
  }

  function create(input) {
    if (!input || typeof input !== 'object') fail('批注内容无效')
    const kind = input.kind ?? 'point'
    if (!KINDS.has(kind)) fail('不支持的批注类型 ' + kind)
    const text = typeof input.text === 'string' ? input.text.trim() : ''
    if (!text || text.length > 4000) fail('批注文字不能为空且不超过 4000 字')
    const assetId = typeof input.assetId === 'string' && input.assetId.trim() ? input.assetId.trim() : ''
    if (!assetId || assetId.length > 160 || assetId.includes('..')) fail('缺少关联资产路径')

    const cam = input.camera
    if (!cam || !finiteVec(cam.position, 3)) fail('缺少相机空间坐标')
    const spatial = input.spatial ?? {}
    if (!finiteVec(spatial.anchor, 3)) fail('缺少批注空间锚点坐标')

    ensureDir()
    const number = nextNumber()
    const id = 'c-' + String(number).padStart(3, '0')
    const before = saveImage(id, 'before', input.beforePng)
    const annotated = saveImage(id, 'annotated', input.annotatedPng)

    const record = {
      id,
      number,
      assetId,
      kind,
      status: 'open',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      text,
      viewMode: input.viewMode === 'game' ? 'game' : 'scene',
      camera: {
        position: cam.position.map(n => +n.toFixed(3)),
        target: finiteVec(cam.target, 3) ? cam.target.map(n => +n.toFixed(3)) : null,
        yaw: typeof cam.yaw === 'number' && Number.isFinite(cam.yaw) ? +cam.yaw.toFixed(5) : 0,
        pitch: typeof cam.pitch === 'number' && Number.isFinite(cam.pitch) ? +cam.pitch.toFixed(5) : 0,
        fov: typeof cam.fov === 'number' && Number.isFinite(cam.fov) ? +cam.fov.toFixed(1) : 69,
        aspectMode: ['desktop', 'mobile', 'vr'].includes(cam.aspectMode) ? cam.aspectMode : 'desktop',
      },
      spatial: {
        anchor: spatial.anchor.map(n => +n.toFixed(3)),
        elevation: typeof spatial.elevation === 'number' ? +spatial.elevation.toFixed(2) : +spatial.anchor[1].toFixed(2),
        slopePct: typeof spatial.slopePct === 'number' ? +spatial.slopePct.toFixed(1) : null,
        location: typeof spatial.location === 'string' ? spatial.location.slice(0, 80) : null,
        targetLayer: typeof spatial.targetLayer === 'string' ? spatial.targetLayer.slice(0, 40) : 'terrain',
        targetObject: typeof spatial.targetObject === 'string' ? spatial.targetObject.slice(0, 120) : null,
        polyline: Array.isArray(spatial.polyline)
          ? spatial.polyline.filter(p => finiteVec(p, 3)).slice(0, 256).map(p => p.map(n => +n.toFixed(2)))
          : null,
        polylineStats: spatial.polylineStats && typeof spatial.polylineStats === 'object' ? spatial.polylineStats : null,
        box: finiteVec(spatial.box, 4) ? spatial.box.map(n => +n.toFixed(2)) : null,
        boxStats: spatial.boxStats && typeof spatial.boxStats === 'object' ? spatial.boxStats : null,
      },
      screenshots: {
        before,
        annotated,
        after: null,
      },
      resolutionNote: null,
    }
    writeFileSync(locate(COMMENTS_DIR + '/' + id + '.json', true), JSON.stringify(record, null, 2) + '\n')
    return record
  }

  function update(id, patch = {}) {
    const record = readOne(id)
    if (typeof patch.text === 'string') {
      const t = patch.text.trim()
      if (!t || t.length > 4000) fail('批注文字不能为空且不超过 4000 字')
      record.text = t
    }
    if (patch.status !== undefined) {
      if (!STATUSES.has(patch.status)) fail('无效状态 ' + patch.status)
      record.status = patch.status
    }
    if (patch.resolutionNote !== undefined) {
      record.resolutionNote = patch.resolutionNote == null ? null : String(patch.resolutionNote).slice(0, 1000)
    }
    if (patch.afterPng) {
      record.screenshots.after = saveImage(id, 'after', patch.afterPng)
    }
    record.updatedAt = new Date().toISOString()
    writeFileSync(locate(COMMENTS_DIR + '/' + id + '.json', true), JSON.stringify(record, null, 2) + '\n')
    return record
  }

  function remove(id) {
    const record = readOne(id)
    for (const suffix of ['.json', '-before.png', '-annotated.png', '-after.png']) {
      const f = locate(COMMENTS_DIR + '/' + id + suffix)
      if (existsSync(f)) unlinkSync(f)
    }
    return { deleted: id, number: record.number }
  }

  function clear({ assetId, status } = {}) {
    const targets = list({ assetId, status })
    for (const item of targets) remove(item.id)
    if (!listFiles().length) {
      const dir = locate(COMMENTS_DIR)
      if (existsSync(dir)) rmSync(dir, { recursive: true, force: true })
    }
    return { deletedCount: targets.length }
  }

  function image(id, slot) {
    if (!VALID_ID.test(id) || !['before', 'annotated', 'after'].includes(slot)) return null
    const file = locate(COMMENTS_DIR + '/' + id + '-' + slot + '.png')
    if (!existsSync(file)) return null
    return { type: 'image/png', bytes: readFileSync(file) }
  }

  return { list, get: readOne, create, update, remove, clear, image }
}
