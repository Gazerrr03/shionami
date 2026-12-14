// A temporary graphics build for a USB-connected Quest. It cannot reach
// the owner service. It serves no private files and starts no model or mic.
import { build } from 'vite'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { createReadStream, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { resolve, extname, sep } from 'node:path'
import { forward } from '../scripts/quest.mjs'

const test = process.argv.includes('--desktop')
const back = process.argv.includes('--home')
const views = process.argv.includes('--views')
const root = resolve('.work/graphics-check')
const host = 'localhost:5175',
  origin = 'http://' + host
const result = {
  scope: views
    ? 'Isolated fixed WebGL views. Coarse colour and draw counts only. No VR session or frame rate.'
    : 'Isolated game, no speech or language model. Render loop frame intervals, not compositor timing.',
  samples: [],
}
const activity = views
  ? ['room', 'studio', 'garden', 'deck', 'coast', 'night', 'error', 'done']
  : ['opened', 'loaded', 'error', 'context-lost', 'screen', 'immersive']
const data = {
  version: 1,
  cleared: 1,
  saved: [],
  mate: { name: 'mate' },
  recent: [],
  paired: true,
  model: null,
  story: 'beach',
  speech: false,
}
let attached = false,
  finished = false
const destination =
  (test ? '.work/graphics-' : 'output/qa/quest-') +
  (views ? 'views' : test ? 'check' : 'device') +
  '.json'
if (!test && existsSync(destination)) {
  const old = JSON.parse(readFileSync(destination))
  if (old.samples.some((v) => v.phase === 'immersive'))
    throw Error('A VR result exists. Move it before starting a new check.')
}
mkdirSync('output/qa', { recursive: true })
await build({
  define: { RETURN_TO_HOUSE: JSON.stringify(back) },
  logLevel: 'error',
  build: { outDir: root, emptyOutDir: true },
  plugins: [
    {
      name: 'measure-only-in-the-test',
      enforce: 'pre',
      transform(code, id) {
        if (id.endsWith('/src/main.ts')) {
          if (views) {
            const loop = '\n  renderer.setAnimationLoop(draw)\n}'
            if (!code.includes(loop)) throw Error('Missing drawing loop')
            return (
              "import {inspectViews} from '/tests/browser/views.mjs'\n" +
              code.replace(loop, '\n  await inspectViews(world, player, draw)\n}')
            )
          }
          const mark = 'world.screen.frame(ms)'
          if (!code.includes(mark)) throw Error('Missing measurement point')
          return (
            "import {measure} from '/tests/browser/measure.mjs'\n" +
            code.replace(mark, mark + '\n    measure(ms,renderer,world.screen.light)')
          )
        }
      },
    },
  ],
})
const types = {
  '.js': 'text/javascript',
  '.html': 'text/html',
  '.css': 'text/css',
  '.webp': 'image/webp',
  '.glb': 'model/gltf-binary',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.mp3': 'audio/mpeg',
  '.webmanifest': 'application/manifest+json',
}
const server = createServer(async (req, res) => {
  const reject = () => res.writeHead(404).end()
  if (req.headers.host !== host || (req.headers.origin && req.headers.origin !== origin)) return reject()
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('Permissions-Policy', 'camera=(),microphone=(),xr-spatial-tracking=(self)')
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; object-src 'none'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; worker-src 'self' blob:",
  )
  res.setHeader('Referrer-Policy', 'no-referrer')
  if (req.headers['x-mate'] === '1') {
    res.setHeader('Content-Type', 'application/json')
    if (req.url === '/api/state') return res.end(JSON.stringify(data))
    if (req.url === '/api/changes') return setTimeout(() => res.end('{"version":1}'), 8000).unref()
    if (req.url === '/api/event') return res.end('{}')
    if (req.url !== '/sample' || req.method !== 'POST' || req.headers.origin !== origin) return reject()
    try {
      let body = ''
      for await (const chunk of req) {
        body += chunk
        if (body.length > 512) return reject()
      }
      const input = JSON.parse(body)
      if (!activity.includes(input.phase) || (!test && !attached)) return reject()
      const row = {
        phase: input.phase,
        quest: input.quest === true,
        supports: input.supports === true,
        light: input.light === true,
      }
      for (const k of [
        'width',
        'height',
        'fps',
        'p95',
        'calls',
        'triangles',
        'target',
        'colours',
        'glError',
      ]) {
        if (Number.isFinite(input[k]) && input[k] >= 0 && input[k] < 1e7) row[k] = input[k]
      }
      if (result.samples.length < 400) {
        result.samples.push(row)
        writeFileSync(destination, JSON.stringify(result, null, 2) + '\n')
        console.log('Display', JSON.stringify(row))
      }
      return res.end('{}')
    } catch {
      return reject()
    }
  }
  if (req.method !== 'GET' || !/^\/[a-zA-Z0-9_./-]*$/.test(req.url) || req.url.includes('..'))
    return reject()
  const path = resolve(root, '.' + (req.url === '/' ? '/index.html' : req.url))
  const mime = types[extname(path)]
  if (!path.startsWith(root + sep) || !mime || !existsSync(path) || !statSync(path).isFile())
    return reject()
  res.setHeader('Content-Type', mime + (extname(path) === '.html' ? ';charset=utf-8' : ''))
  createReadStream(path)
    .on('error', () => res.destroy())
    .pipe(res)
})
server.listen(5175, '127.0.0.1')
await once(server, 'listening')
const detach = test ? null : forward(undefined, console.log, 'check')
attached = !!detach
const end = () => {
  if (finished) return
  finished = true
  detach?.()
  server.close()
  server.closeAllConnections()
}
if (!test && !attached) {
  end()
  process.exitCode = 1
} else {
  console.log('Graphics check ready', origin)
  for (const sig of ['SIGINT', 'SIGHUP', 'SIGTERM']) process.on(sig, end)
  process.once('exit', end)
  setTimeout(end, 15 * 60 * 1000).unref()
}
