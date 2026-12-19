// Static file server shared by the clients that live beside the game.
//
// The desk pet and the phone template need the same four things: a MIME table,
// a mount list that cannot escape its own directory, a way to hand the game's
// TypeScript to a browser, and a listener that reports its own URL. This used
// to be two copies, and they had already drifted — the phone one never got the
// `/game/` mount, so its skirt solver silently 404'd. One copy now.
//
// Only the prefixes in `mounts`, the explicit `routes` and (optionally) the
// caller's `root` are reachable; everything else is a 404.
import { createServer } from 'node:http'
import { readFile, stat } from 'node:fs/promises'
import { extname, normalize, resolve, sep } from 'node:path'

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.wasm': 'application/wasm',
  '.woff2': 'font/woff2',
}

// Resolve `path` under `root`, or null when it would escape it.
export function inside(root, path) {
  const full = resolve(root, path)
  return full === root || full.startsWith(root + sep) ? full : null
}

function reply(res, status, type, body) {
  res.writeHead(status, {
    'Content-Type': type,
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
  })
  res.end(body)
}

const notFound = (res) => reply(res, 404, 'text/plain; charset=utf-8', 'not found')

export async function sendFile(res, file) {
  const info = await stat(file).catch(() => null)
  if (!info?.isFile()) return notFound(res)
  const body = await readFile(file)
  res.writeHead(200, {
    'Content-Type': MIME[extname(file)] || 'application/octet-stream',
    'Content-Length': body.length,
    'Cache-Control': 'no-store',
  })
  res.end(body)
}

// TypeScript in the browser: strip the annotations and cache by mtime+size.
// The module prints one ExperimentalWarning per process on first use; that is
// cheaper than rewriting a global to hide a single line of stderr.
let stripTypes = null
const stripped = new Map()

async function sendTypeScript(res, file) {
  if (!file.endsWith('.ts')) return notFound(res)
  const info = await stat(file).catch(() => null)
  if (!info?.isFile()) return notFound(res)
  const cached = stripped.get(file)
  if (cached && cached.mtime === info.mtimeMs && cached.size === info.size) {
    return reply(res, 200, 'text/javascript; charset=utf-8', cached.body)
  }
  stripTypes ??= (await import('node:module')).stripTypeScriptTypes
  const body = stripTypes(await readFile(file, 'utf8'), { mode: 'strip' })
  stripped.set(file, { mtime: info.mtimeMs, size: info.size, body })
  reply(res, 200, 'text/javascript; charset=utf-8', body)
}

export async function createStaticServer({
  index,
  root = null,
  mounts = [],
  routes = {},
  host = '127.0.0.1',
  port = 0,
} = {}) {
  if (!index) throw new Error('createStaticServer needs an index file')
  const table = mounts.map((mount) => ({
    ...mount,
    root: resolve(mount.root),
  }))

  async function handle(req, res) {
    try {
      const url = new URL(req.url, 'http://localhost')
      const path = decodeURIComponent(url.pathname)
      // A small escape hatch for the clients that need one or two dynamic
      // endpoints next to their static files (the pet's loopback chat proxy).
      const route = routes[path]
      if (route) return void (await route(req, res, url))
      if (path === '/favicon.ico') {
        res.writeHead(204)
        return void res.end()
      }
      if (path === '/' || path === '/index.html') return void (await sendFile(res, index))
      for (const mount of table) {
        if (!path.startsWith(mount.prefix)) continue
        let name = normalize(path.slice(mount.prefix.length))
        // A TypeScript mount answers `.js` so the page can import it like any
        // other module; nothing else is served from it.
        if (mount.typescript && name.endsWith('.js')) name = name.slice(0, -3) + '.ts'
        const full = inside(mount.root, name)
        if (!full) break
        return void (await (mount.typescript ? sendTypeScript(res, full) : sendFile(res, full)))
      }
      if (!root) return void notFound(res)
      // Relative to the client directory: keep the leading slash from escaping.
      const local = inside(root, normalize('.' + path))
      if (!local) return void reply(res, 403, 'text/plain; charset=utf-8', 'forbidden')
      return void (await sendFile(res, local))
    } catch (error) {
      reply(res, 500, 'text/plain; charset=utf-8', String(error?.message || error))
    }
  }

  const server = createServer(handle)
  return new Promise((resolvePromise, reject) => {
    server.once('error', reject)
    server.listen(port, host, () => {
      const actual = server.address().port
      resolvePromise({
        port: actual,
        url: `http://${host}:${actual}/`,
        async close() {
          await new Promise((done) => server.close(done))
        },
      })
    })
  })
}
