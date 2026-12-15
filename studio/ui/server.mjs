// Compatibility wrapper. VR glass editing now lives inside the unified Mate Console (port 5190 / #vr-ui).
import { createServer } from 'node:http'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import { handleGlassApi } from '../../server/vr-glass.mjs'

export function glassEditor({ html, script }, root = process.cwd()) {
  return createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; img-src data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
    )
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
    return handleGlassApi(req, res, { root, host: address, send })
  })
}

if (resolve(process.argv[1] || '') === fileURLToPath(import.meta.url)) {
  const { createConsoleServer } = await import('../../server/mate-console.mjs')
  const port = Number(process.env.MATE_CONSOLE_PORT || 5190)
  const server = createConsoleServer()
  server.once('error', (err) => {
    console.error(
      err.code === 'EADDRINUSE'
        ? `Mate 控制台已在运行，请直接打开 http://localhost:${port}/#vr-ui`
        : '启动控制台失败。',
    )
    process.exitCode = 1
  })
  server.listen(port, '127.0.0.1', () => {
    console.log('潮间 · Mate 控制台（VR 界面）  http://localhost:' + server.address().port + '/#vr-ui')
  })
}
