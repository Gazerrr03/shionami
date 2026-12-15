// Atomic storage and HTTP handler for VR liquid-glass settings (public/vr-glass.json + dist/vr-glass.json).
import { existsSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { sameGlass, validGlass } from '../src/ui/glassSettings.mjs'

function replace(file, contents) {
  const temporary = file + '.' + process.pid + '.' + Math.random().toString(36).slice(2, 8) + '.tmp'
  try {
    writeFileSync(temporary, contents, { flag: 'wx' })
    renameSync(temporary, file)
  } finally {
    rmSync(temporary, { force: true })
  }
}

export function readGlass(root = process.cwd()) {
  const source = resolve(root, 'public/vr-glass.json')
  const value = JSON.parse(readFileSync(source, 'utf8'))
  if (!validGlass(value)) throw Error('Invalid glass settings')
  return value
}

export function saveGlass(root, previous, next) {
  const source = resolve(root, 'public/vr-glass.json')
  const live = resolve(root, 'dist/vr-glass.json')
  const old = readGlass(root)
  if (!sameGlass(old, previous)) return { conflict: true, current: old }
  const text = JSON.stringify(next) + '\n'
  const built = existsSync(resolve(root, 'dist/index.html'))
  const before = readFileSync(source)
  replace(source, text)
  try {
    if (built) replace(live, text)
  } catch (error) {
    replace(source, before)
    throw error
  }
  return { conflict: false, settings: next, built }
}

export async function handleGlassApi(req, res, { root = process.cwd(), host, send }) {
  try {
    if (req.method === 'GET') return send(200, readGlass(root))
    if (req.method !== 'PUT') return send(405, {})
    if (
      req.headers.origin !== 'http://' + host ||
      !/^application\/json(?:;|$)/i.test(req.headers['content-type'] || '')
    )
      return send(403, {})
    const chunks = []
    let bytes = 0
    for await (const chunk of req) {
      bytes += chunk.length
      if (bytes > 1024) return send(413, {})
      chunks.push(chunk)
    }
    let body
    try {
      body = JSON.parse(Buffer.concat(chunks).toString('utf8'))
    } catch {
      return send(400, {})
    }
    if (!validGlass(body?.next) || !validGlass(body?.previous)) return send(400, {})
    const result = saveGlass(root, body.previous, body.next)
    if (result.conflict) return send(409, result.current)
    return send(200, { settings: result.settings, built: result.built })
  } catch {
    return send(500, { error: '无法读取或保存 VR 玻璃配置。' })
  }
}
