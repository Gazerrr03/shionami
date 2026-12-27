// Single-household server. Loopback by default. --lan adds paired HTTPS.
import { createServer as http } from 'node:http'
import { townAssets } from './town-assets.mjs'
import { devices } from './devices.mjs'
import { createReadStream, existsSync, statSync, mkdirSync } from 'node:fs'
import { extname, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { publicSelection } from './project.mjs'
import { publishedAvatar } from './avatar.mjs'
import { api } from './api.mjs'
import { gameConsole, liveBridge } from './mate-console.mjs'

const mime = {
  '.mp3': 'audio/mpeg',
  '.webmanifest': 'application/manifest+json',
  '.txt': 'text/plain; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.html': 'text/html',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.glb': 'model/gltf-binary',
  '.woff2': 'font/woff2',
  '.png': 'image/png',
  '.json': 'application/json',
}
const localPort = Number(process.env.PORT || 5173)
const lan = process.argv.includes('--lan')
const preview = process.argv.includes('--preview')
const openConsole = preview ? null : gameConsole()
const withTown = process.argv.includes('--with-town')
const root = withTown ? fileURLToPath(new URL('../dist', import.meta.url))
  : resolve(preview && process.argv.includes('--staged') ? '.work/dist-check' : 'dist')
if (preview) mkdirSync('.work', { recursive: true, mode: 0o700 })
const town = process.argv.includes('--staged') ? null : townAssets()
const links = devices(serve, preview)
let route

function serve(hosts, remote, vite, scheme = remote ? 'https' : 'http') {
  return (req, res) => {
    const fail = (n) => {
      res.writeHead(n)
      res.end()
    }
    if (!hosts.includes(req.headers.host)) return fail(403)
    const origin = scheme + '://' + req.headers.host
    if (req.headers.origin && req.headers.origin !== origin) return fail(403)
    let path
    try {
      const url = new URL(req.url, origin)
      if (url.origin !== origin || !req.url.startsWith('/')) return fail(400)
      path = url.pathname
    } catch {
      return fail(400)
    }
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader('X-Frame-Options', 'DENY')
    res.setHeader('Permissions-Policy', 'camera=(),microphone=(self),xr-spatial-tracking=(self)')
    if (path === '/mate-live') {
      if (remote || preview || !route) return fail(404)
      return liveBridge(req, res, route.inspectDesire)
    }
    if (path === '/console' || path === '/console/') {
      if (remote || !openConsole) return fail(404)
      if (!['GET', 'HEAD'].includes(req.method)) return fail(405)
      res.setHeader('Cache-Control', 'no-store')
      return openConsole().then((url) => {
        res.writeHead(302, { Location: url })
        res.end()
      }).catch(() => {
        res.writeHead(503, { 'Content-Type': 'text/plain; charset=utf-8' })
        res.end('Mate 控制台未能启动，请检查本机端口设置后重试。')
      })
    }
    // Same /api/ pairing cookie as chat. Media elements cannot attach X-Mate.
    if (path.startsWith('/api/town/')) {
      if (remote && !remote(req, res, path)) return
      if (!town) return fail(404)
      return town(req, res, path.slice('/api/town/'.length))
    }
    if (path.startsWith('/api/')) {
      if (req.headers['x-mate'] !== '1') return fail(403)
      res.setHeader('Cache-Control', 'no-store')
      if (remote && !remote(req, res, path)) return
      if (town && (path === '/api/health' || path === '/api/devices')) res.setHeader('X-Shionami-Map', 'kazemachi')
      if (path === '/api/devices') return links.route(req, res)
      if (path === '/api/health') {
        if (!remote && !preview) res.setHeader('X-Shionami-Town', '1')
        return res.end('shionami')
      }
      return route(req, res, path, !!remote)
    }
    if (path === publicSelection.avatar.url && !(preview && process.argv.includes('--staged')))
      return publishedAvatar.serve(req, res).catch(() => res.destroy())
    if (vite) return vite.middlewares(req, res)
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; connect-src 'self' blob: data:; worker-src 'self' blob:",
    )
    if (req.method !== 'GET' && req.method !== 'HEAD') return fail(405)
    const file = resolve(root, '.' + (path === '/' ? '/index.html' : path))
    const type = mime[extname(file)]
    // Finder may add a hidden metadata file even after a clean build.
    if (!type || path.split('/').some((name) => name.startsWith('.'))) return fail(404)
    if (!file.startsWith(root + sep) || !existsSync(file) || !statSync(file).isFile()) return fail(404)
    res.setHeader('Content-Type', type)
    res.setHeader(
      'Cache-Control',
      path.startsWith('/assets/') && !path.endsWith('.glb') ? 'public, max-age=31536000, immutable' : 'no-cache',
    )
    res.setHeader('Content-Length', statSync(file).size)
    createReadStream(file)
      .on('error', () => res.destroy())
      .pipe(res)
  }
}
const vite = process.argv.includes('--dev')
  ? await (
      await import('vite')
    ).createServer({
      server: { middlewareMode: true, hmr: false },
    })
  : null
if (!vite && !withTown && !existsSync(resolve(root, 'index.html'))) throw Error('请先运行 npm run build')
const local = http(serve(['127.0.0.1:' + localPort, 'localhost:' + localPort], false, vite))
local.once('error', (e) => {
  console.error(
    e.code === 'EADDRINUSE' ? '本地端口已占用，请检查潮间是否已经打开。' : '无法启动本机服务。',
  )
  process.exit(1)
})
local.listen(localPort, '127.0.0.1', async () => {
  route = api({
    statePath: preview ? '.work/test-notes-' + localPort + '.json' : undefined,
    config: preview && process.argv.includes('--graphics-only') ? null : undefined,
  })
  console.log('潮间  http://127.0.0.1:' + localPort)
  if (town) console.log('風待町  http://127.0.0.1:' + localPort + '/?town=1')
  if (openConsole && !withTown) {
    openConsole()
      .then((url) => console.log('Mate 控制台  ' + url))
      .catch(() => console.warn('Mate 控制台启动失败，可以在设置中重试。'))
  }
  if (lan) await links.toggle(true).catch(() => console.warn('局域网未打开，请检查 Wi-Fi 和 8443 端口。'))
})
for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.once(sig, () => process.exit())
