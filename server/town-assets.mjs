// Player-only, read-only surface. No editor endpoints, project browsing or arbitrary paths.
import { createReadStream, readFileSync, realpathSync, statSync } from 'node:fs'
import { installed, entries } from './vista/manifest.mjs'
import { resolve, extname } from 'node:path'

const types = {
  '.bin': 'application/octet-stream', '.kz': 'application/octet-stream', '.json': 'application/json',
  '.png': 'image/png', '.wav': 'audio/wav', '.mp4': 'video/mp4',
}

function file(path) {
  try {
    if (realpathSync(path) !== path) return
    const s = statSync(path)
    if (s.isFile() && s.size) return { path, size: s.size }
  } catch { /* Map, movie and environmental audio are optional installations. */ }
}

export function townAssets(root = process.cwd()) {
  const dir = resolve(root, '.work/kaze/town')
  const files = new Map()
  try {
    const index = file(resolve(dir, 'world.json'))
    if (!index) return null
    const { meshes } = JSON.parse(readFileSync(index.path, 'utf8'))
    const kits = new Set(Object.values(meshes).map(m => m[0] + '.kz'))
    if (!kits.size || [...kits].some(k => !/^[a-z0-9_-]+\.kz$/i.test(k))) return null
    for (const name of ['world.json', 'streets.json', 'navigation.json', 'sora.png', 'yoizora.png',
      'surfaces.png', 'lettering.png', 'ripples.png', ...kits]) {
      const entry = file(resolve(dir, name))
      if (!entry) return null
      files.set(name, entry)
    }
  } catch { return null }
  const vista = installed(dir)
  if (vista) {
    for (const name of entries) files.set('vr/' + name, file(resolve(vista.dir, name)))
  }
  for (const name of ['umioto.json', 'umioto.wav']) {
    files.set(name, file(resolve(root, 'studio/kazemachi/art', name)))
  }
  files.set('Kazemachi.mp4', file(resolve(root, 'output/showcase/Kazemachi.mp4')))
  return function send(req, res, name) {
    const fail = code => { res.writeHead(code); res.end() }
    if (!['GET', 'HEAD'].includes(req.method)) return fail(405)
    res.setHeader('Cache-Control', 'private, no-cache')
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
    if (name === 'now.json') {
      res.setHeader('Content-Type', types['.json'])
      return res.end(JSON.stringify({ showing: !!files.get('Kazemachi.mp4'), vista: vista?.revision }))
    }
    const entry = files.get(name)
    if (!entry || file(entry.path)?.size !== entry.size) return fail(404)
    const { path, size } = entry
    let start = 0, end = size - 1
    res.setHeader('Content-Type', types[extname(name)])
    if (name.endsWith('.mp4')) {
      res.setHeader('Accept-Ranges', 'bytes')
      if (req.headers.range) {
        const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range)
        if (!m || (!m[1] && !m[2])) return fail(416)
        start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]))
        if (m[1] && m[2]) end = Math.min(end, Number(m[2]))
        if (start > end) {
          res.setHeader('Content-Range', 'bytes */' + size)
          return fail(416)
        }
        res.statusCode = 206
        res.setHeader('Content-Range', 'bytes ' + start + '-' + end + '/' + size)
      }
    }
    res.setHeader('Content-Length', end - start + 1)
    if (req.method === 'HEAD') return res.end()
    const stream = createReadStream(path, { start, end })
    res.once('close', () => stream.destroy())
    stream.on('error', () => res.destroy()).pipe(res)
  }
}
