// Atomic storage and HTTP handler for shared motion assets (public/motions.json + dist/motions.json)
// and read-only inspection of the authored expression library (src/game/expressions.json).
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  COMMON_BONES,
  MOTION_CATEGORIES,
  MOTION_EXPRESSIONS,
  MOTION_KINDS,
  MOTION_STATUSES,
  MOTION_SURFACES,
  MOTION_ZONES,
  MotionError,
  VR_POSTURES,
  validateMotionLibrary as validateLibrary,
} from '../shared/motions.js'
import { publicSelection } from './project.mjs'

export function validateMotionLibrary(data) {
  return validateLibrary(data, publicSelection.avatar.url)
}

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const hash = (text) => createHash('sha256').update(text).digest('hex').slice(0, 16)

function resolveAsset(root, rel) {
  const candidate = resolve(root, rel)
  if (existsSync(candidate)) return candidate
  return resolve(repoRoot, rel)
}

function replace(file, contents) {
  const temporary = file + '.' + process.pid + '.' + Math.random().toString(36).slice(2, 8) + '.tmp'
  try {
    writeFileSync(temporary, contents, { flag: 'wx' })
    renameSync(temporary, file)
  } finally {
    rmSync(temporary, { force: true })
  }
}

export function motionMeta() {
  return {
    kinds: MOTION_KINDS,
    categories: MOTION_CATEGORIES,
    statuses: MOTION_STATUSES,
    surfaces: MOTION_SURFACES,
    postures: VR_POSTURES,
    expressions: MOTION_EXPRESSIONS,
    zones: MOTION_ZONES,
    bones: COMMON_BONES,
  }
}

export function readMotions(root = process.cwd()) {
  const source = resolveAsset(root, 'public/motions.json')
  const raw = readFileSync(source, 'utf8')
  // The plain JSON keeps a usable link for offline asset inspectors.
  // Only the selected mate determines what the live player loads. Keep the
  // strict model check on incoming edits from a stale or different console.
  const stored = JSON.parse(raw)
  const library = validateMotionLibrary({ ...stored, model: publicSelection.avatar.url })
  return {
    library,
    revision: hash(raw),
    meta: motionMeta(),
  }
}

export function saveMotions(root, nextLibrary, expectedRevision) {
  const source = resolve(root, 'public/motions.json')
  const live = resolve(root, 'dist/motions.json')
  const currentFile = resolveAsset(root, 'public/motions.json')
  if (typeof expectedRevision !== 'string' || !expectedRevision.trim()) {
    throw new MotionError('缺少动作库版本，请重新载入后再保存。')
  }
  if (!existsSync(currentFile)) throw new MotionError('动作库文件已移除，请恢复后再保存。')
  const before = readFileSync(currentFile, 'utf8')
  if (hash(before) !== expectedRevision) {
    return { conflict: true, current: readMotions(root) }
  }
  const library = validateMotionLibrary(nextLibrary)
  const text = JSON.stringify(library, null, 2) + '\n'
  const built = existsSync(resolve(root, 'dist/index.html'))
  mkdirSync(dirname(source), { recursive: true })
  replace(source, text)
  try {
    if (built) replace(live, text)
  } catch (error) {
    if (currentFile === source) replace(source, before)
    else rmSync(source, { force: true })
    throw error
  }
  return {
    conflict: false,
    library,
    revision: hash(text),
    built,
    meta: motionMeta(),
  }
}

export function readExpressions(root = process.cwd()) {
  const source = resolveAsset(root, 'src/game/expressions.json')
  let skills = []
  if (existsSync(source)) {
    const parsed = JSON.parse(readFileSync(source, 'utf8'))
    if (Array.isArray(parsed.skills)) skills = parsed.skills
  }
  return {
    presets: MOTION_EXPRESSIONS,
    skills,
  }
}

export { MotionError }
