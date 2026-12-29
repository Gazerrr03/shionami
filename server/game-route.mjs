// Real game HTTP route handler, extracted from server/start.mjs so tests can
// exercise production routing on ephemeral loopback ports without booting the
// whole process or its eager console startup.
import { createReadStream, existsSync, statSync } from 'node:fs'
import { extname, resolve, sep } from 'node:path'
import { publicSelection, workspace } from './project.mjs'
import { publishedAvatar } from './avatar.mjs'
import { liveBridge } from './mate-console.mjs'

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

// consoleInfo is a synchronous read-only supplier for the already-created
// console URL (or null). It must never start a listener; the explicit
// /console navigation route keeps its own lazy openConsole() call.
export function createGameRoute({
  root,
  hosts,
  remote = false,
  vite = null,
  scheme = remote ? 'https' : 'http',
  town = null,
  links = null,
  // Lazy resolver for the API route. server/start.mjs assigns `route` only
  // after the loopback server starts listening, so a direct apiRoute value
  // (or a getter destructured as `apiRoute`) would be read once here and
  // frozen to null. Read the final route on every request instead.
  getApiRoute = null,
  openConsole = null,
  consoleInfo = () => null,
  preview = false,
  withTown = false,
  configPath,
}) {
  return (req, res) => {
    const fail = (n) => {
      res.writeHead(n)
      res.end()
    }
    // Resolve the production API handler lazily at its use sites below.
    // getApiRoute is a zero-arg resolver (start.mjs passes an arrow returning
    // the `route` assigned on listening); never capture its value during
    // factory construction or on unrelated static/console requests.
    const hostAllowed = typeof hosts === 'function' ? hosts(req.headers.host) : hosts.includes(req.headers.host)
    if (!hostAllowed) return fail(403)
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
      const apiRoute = typeof getApiRoute === 'function' ? getApiRoute() : null
      if (remote || preview || !apiRoute) return fail(404)
      return liveBridge(req, res, apiRoute.inspectDesire)
    }
    if (path === '/console' || path === '/console/') {
      // Explicit editor navigation only. Read-only status discovery must use
      // /api/console-status below and must never land here.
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
    // Read-only console metadata for studio/engine status discovery. It only
    // reports a console that the game already created (including an ephemeral
    // fallback port); it never calls openConsole() or starts a listener.
    if (path === '/api/console-status') {
      // Local-engine metadata only. Reject paired USB/LAN remotes and preview
      // before any X-Mate check so the endpoint is indistinguishable from a
      // missing route and never leaks the local console port or workspace.
      if (remote || preview) return fail(404)
      if (req.headers['x-mate'] !== '1') return fail(403)
      if (req.method !== 'GET' && req.method !== 'HEAD') return fail(405)
      res.setHeader('Cache-Control', 'no-store')
      const consoleUrl = consoleInfo()
      const payload = {
        consoleUrl,
        consoleOnline: Boolean(consoleUrl),
        workspace: workspace(configPath),
      }
      if (req.method === 'HEAD') {
        res.writeHead(200, {
          'Content-Type': 'application/json; charset=utf-8',
          'X-Mate-Workspace': payload.workspace,
        })
        return res.end()
      }
      res.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'X-Mate-Workspace': payload.workspace,
      })
      return res.end(JSON.stringify(payload))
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
        if (!remote && !preview) {
          res.setHeader('X-Shionami-Town', '1')
          res.setHeader('X-Mate-Workspace', workspace(configPath))
          res.setHeader('X-Shionami-Mode', withTown ? 'town' : vite ? 'dev' : 'game')
        }
        return res.end('shionami')
      }
      const apiRoute = typeof getApiRoute === 'function' ? getApiRoute() : null
      if (typeof apiRoute !== 'function') return fail(404)
      return apiRoute(req, res, path, !!remote)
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
