// Static file server for the desk pet renderer.
// Electron and the browser preview share this so the pet behaves identically
// in both. Three.js is served from the repository's node_modules so the pet
// directory stays small and there is no build step.
import { createServer } from 'node:http'
import { stripTypeScriptTypes } from 'node:module'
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
  // The game's own skirt solver is served straight from src/ with its types
  // stripped, so the pet and the room run literally the same code.
  ['/game/', join(repo, 'src', 'game')],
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
      // The game mount maps `.js` back to `.ts` so the page can import it like
      // any other module.
      let name = normalize(path.slice(prefix.length))
      if (prefix === '/game/' && name.endsWith('.js')) name = name.slice(0, -3) + '.ts'
      const full = inside(root, name)
      if (!full) break
      if (prefix === '/game/') return sendGame(res, full)
      return send(res, full)
    }
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' })
    res.end('not found')
  } catch (error) {
    res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' })
    res.end(String(error?.message || error))
  }
}

// stripTypeScriptTypes warns on every call. The warning is expected here, and
// printing it once per file in the pet's terminal is noise.
function stripQuietly(source) {
  const emit = process.emitWarning
  process.emitWarning = (warning, ...rest) => {
    const text = typeof warning === 'string' ? warning : warning?.message
    if (text?.includes('stripTypeScriptTypes is an experimental feature')) return
    return emit.call(process, warning, ...rest)
  }
  try {
    return stripTypeScriptTypes(source, { mode: 'strip' })
  } finally {
    process.emitWarning = emit
  }
}

// TypeScript in the browser: strip the annotations and cache by mtime. Only the
// game modules the pet actually needs are reachable, and only as .js.
const stripped = new Map()

async function sendGame(res, file) {
  if (!file.endsWith('.ts')) return notFound(res)
  const info = await stat(file).catch(() => null)
  if (!info?.isFile()) return notFound(res)
  const cached = stripped.get(file)
  if (cached && cached.mtime === info.mtimeMs) return write(res, cached.body)
  if (typeof stripTypeScriptTypes !== 'function') {
    res.writeHead(501, { 'Content-Type': 'text/plain; charset=utf-8' })
    return res.end('需要 Node 22.13 以上的 stripTypeScriptTypes')
  }
  const source = await readFile(file, 'utf8')
  const body = stripQuietly(source)
  stripped.set(file, { mtime: info.mtimeMs, body })
  write(res, body)
}

function write(res, body) {
  res.writeHead(200, {
    'Content-Type': 'text/javascript; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
  })
  res.end(body)
}

function notFound(res) {
  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' })
  res.end('not found')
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
