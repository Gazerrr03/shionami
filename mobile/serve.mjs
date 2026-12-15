// Static server for the phone interface template.
//
//   node mobile/serve.mjs            print the URL
//   node mobile/serve.mjs --open     also open it in Chrome
//
// No build step: the template is plain HTML/CSS/JS, three.js comes from the
// repository's node_modules, and the character is the same GLB the desk pet
// uses. Only the mounts below are readable from the network.
import { createServer } from 'node:http'
import { readFile, stat } from 'node:fs/promises'
import { dirname, extname, join, normalize, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFile } from 'node:child_process'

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

// Everything the page may fetch. The rig is mounted read-only so the phone
// interface and the desk pet share one copy of the binder.
const mounts = [
  ['/pet/renderer/', join(repo, 'pet', 'renderer')],
  ['/model/', join(repo, 'public', 'models', 'quest3')],
  ['/vendor/three/', join(repo, 'node_modules', 'three')],
]

function inside(root, path) {
  const full = resolve(root, path)
  return full === root || full.startsWith(root + sep) ? full : null
}

async function handle(request, response) {
  try {
    const url = new URL(request.url, 'http://mobile.local')
    const path = decodeURIComponent(url.pathname)
    if (path === '/favicon.ico') {
      response.writeHead(204)
      return response.end()
    }
    if (path === '/' || path === '/index.html') {
      return send(response, join(here, 'index.html'))
    }
    for (const [prefix, root] of mounts) {
      if (!path.startsWith(prefix)) continue
      const full = inside(root, normalize(path.slice(prefix.length)))
      if (!full) break
      return send(response, full)
    }
    // Relative to this directory: keep the leading slash from escaping it.
    const local = inside(here, normalize('.' + path))
    if (!local) {
      response.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' })
      return response.end('forbidden')
    }
    return send(response, local)
  } catch (error) {
    response.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' })
    response.end(String(error?.message || error))
  }
}

async function send(response, file) {
  const info = await stat(file).catch(() => null)
  if (!info?.isFile()) {
    response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' })
    return response.end('not found')
  }
  const body = await readFile(file)
  response.writeHead(200, {
    'Content-Type': mime[extname(file)] || 'application/octet-stream',
    'Content-Length': body.length,
    'Cache-Control': 'no-store',
  })
  response.end(body)
}

export function createMobileServer({ port = 0, host = '127.0.0.1' } = {}) {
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

export const mobileRoot = here

// Only run when invoked directly, so tests can import createMobileServer.
if (import.meta.url === `file://${process.argv[1]}`) {
  const flag = (name, fallback) => {
    const index = process.argv.indexOf('--' + name)
    return index > 0 ? process.argv[index + 1] : fallback
  }
  const port = Number(flag('port', process.env.MOBILE_PORT || 5180))
  const server = await createMobileServer({ port })
  console.log('手机界面：' + server.url)
  console.log('用浏览器的手机模拟看 390 × 844；桌面上会自动套一个竖屏外壳。')
  if (process.argv.includes('--open')) execFile('open', ['-a', 'Google Chrome', server.url], () => {})
  const stop = async () => {
    await server.close()
    process.exit(0)
  }
  process.on('SIGINT', stop)
  process.on('SIGTERM', stop)
}
