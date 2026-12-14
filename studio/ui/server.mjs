// Owner-only editor. The game and paired headsets only read the published JSON.
import { createServer } from 'node:http'
import { existsSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import { sameGlass, validGlass } from '../../src/ui/glassSettings.mjs'

function replace(file, contents) {
  const temporary = file + '.' + process.pid + '.tmp'
  try {
    writeFileSync(temporary, contents, { flag: 'wx' })
    renameSync(temporary, file)
  } finally {
    rmSync(temporary, { force: true })
  }
}

export function glassEditor({ html, script }, root = process.cwd()) {
  const source = resolve(root, 'public/vr-glass.json')
  const live = resolve(root, 'dist/vr-glass.json')
  const current = () => {
    const value = JSON.parse(readFileSync(source, 'utf8'))
    if (!validGlass(value)) throw Error('Invalid glass settings')
    return value
  }
  return createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader('Content-Security-Policy',
      "default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; img-src data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'")
    const { host, origin } = req.headers
    const send = (code, value = {}) => {
      res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' })
      res.end(JSON.stringify(value))
    }
    const address = '127.0.0.1:' + req.socket.localPort
    if (host !== address || (origin && origin !== 'http://' + address)) return send(403)
    if (req.method === 'GET' && (req.url === '/' || req.url === '/preview.js')) {
      const page = req.url === '/'
      res.writeHead(200, { 'Content-Type': (page ? 'text/html' : 'text/javascript') + '; charset=utf-8' })
      return res.end(page ? html : script)
    }
    if (req.url !== '/api/glass') return send(404)
    if (req.headers['x-vr-ui'] !== '1') return send(403)
    try {
      if (req.method === 'GET') return send(200, current())
      if (req.method !== 'PUT') return send(405)
      if (origin !== 'http://' + address || req.headers['content-type'] !== 'application/json') return send(403)
      const chunks = []
      let bytes = 0
      for await (const chunk of req) {
        bytes += chunk.length
        if (bytes > 1024) return send(413)
        chunks.push(chunk)
      }
      let body
      try { body = JSON.parse(Buffer.concat(chunks).toString()) } catch { return send(400) }
      if (!validGlass(body?.next) || !validGlass(body?.previous)) return send(400)
      // Check for another tab's edits after reading the whole request. No
      // asynchronous work between this check and the two atomic replacements.
      const old = current()
      if (!sameGlass(old, body.previous)) return send(409, old)
      const text = JSON.stringify(body.next) + '\n'
      const built = existsSync(resolve(root, 'dist/index.html'))
      const before = readFileSync(source)
      replace(source, text)
      try {
        if (built) replace(live, text)
      } catch (error) {
        replace(source, before)
        throw error
      }
      return send(200, { settings: body.next, built })
    } catch {
      return send(500)
    }
  })
}

if (resolve(process.argv[1] || '') === fileURLToPath(import.meta.url)) {
  const { previewAssets } = await import('./build.mjs')
  const server = glassEditor(await previewAssets())
  server.listen(5192, '127.0.0.1', () => console.log('潮间 VR 组件库  http://127.0.0.1:5192/'))
}
