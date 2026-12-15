// Static file server for the desk pet renderer.
// Electron and the browser preview share this so the pet behaves identically
// in both. Three.js is served from the repository's node_modules so the pet
// directory stays small and there is no build step.
import { createServer } from 'node:http'
import { readFile, stat } from 'node:fs/promises'
import { dirname, extname, join, normalize, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const repo = resolve(here, '..')

const mime = {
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

// Only these prefixes are readable. Anything else is a 404 so a stray path
// cannot reach the rest of the repository.
const mounts = [
  ['/renderer/', join(here, 'renderer')],
  ['/assets/', join(here, 'assets')],
  ['/test/', join(here, 'test')],
  // The character lives with the game's other Quest 3 assets. Serving it from
  // there keeps one copy of the 16 MB GLB in the repository.
  ['/model/', join(repo, 'public', 'models', 'quest3')],
  ['/vendor/three/', join(repo, 'node_modules', 'three')],
]

function inside(root, path) {
  const full = resolve(root, path)
  return full === root || full.startsWith(root + sep) ? full : null
}

async function handle(req, res) {
  try {
    const url = new URL(req.url, 'http://pet.local')
    const path = decodeURIComponent(url.pathname)
    if (path === '/favicon.ico') {
      res.writeHead(204)
      return res.end()
    }
    if (path === '/' || path === '/index.html') {
      return send(res, join(here, 'renderer', 'index.html'))
    }
    for (const [prefix, root] of [...mounts, ...extraMounts]) {
      if (!path.startsWith(prefix)) continue
      const full = inside(root, normalize(path.slice(prefix.length)))
      if (!full) break
      return send(res, full)
    }
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' })
    res.end('not found')
  } catch (error) {
    res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' })
    res.end(String(error?.message || error))
  }
}

async function send(res, file) {
  const info = await stat(file).catch(() => null)
  if (!info?.isFile()) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' })
    return res.end('not found')
  }
  const body = await readFile(file)
  res.writeHead(200, {
    'Content-Type': mime[extname(file)] || 'application/octet-stream',
    'Content-Length': body.length,
    'Cache-Control': 'no-store',
  })
  res.end(body)
}

let extraMounts = []

export function createPetServer({ port = 0, host = '127.0.0.1', voiceDir = null } = {}) {
  // The voice cache lives in the app's user data dir, not in the repository.
  extraMounts = voiceDir ? [['/voice/', voiceDir]] : []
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

export const petRoot = here
