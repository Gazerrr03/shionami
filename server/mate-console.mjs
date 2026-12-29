// A separate loopback origin. Never register these routes with the paired game server.
import { existsSync, readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { dirname, normalize, resolve, sep } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { stripTypeScriptTypes } from 'node:module'
import { mateNameHint, validMateName } from '../src/game/mate.mjs'
import { localFiles, publicSelection, workspace } from './project.mjs'
import { probeConsole, runningGame } from './launch-check.mjs'
import { scene } from '../src/game/scene.mjs'
import { createJournal } from './agent.mjs'
import { prepareTurn, scriptedReply } from './mate-context.mjs'
import { ordinaryConfig } from './desire.mjs'
import {
  ConfigError,
  defaultMateConfig,
  mateConfigPath,
  readMateConfig,
  saveMateConfig,
  skillCatalog,
  spPresets,
  validateConfig,
} from './mate-config.mjs'
import {
  ByokError,
  byokConfigPath,
  byokPresets,
  maskByok,
  readByokConfig,
  saveByokConfig,
  testByokProfile,
} from './byok.mjs'
import { handleGlassApi } from './vr-glass.mjs'
import { MotionError, readExpressions, readMotions, saveMotions } from './motions.mjs'

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const threeRoot = resolve(repoRoot, 'node_modules/three')

const assets = new Map([
  ['/', ['index.html', 'text/html']],
  ['/app.mjs', ['app.mjs', 'text/javascript']],
  ['/live.mjs', ['live.mjs', 'text/javascript']],
  ['/motion.mjs', ['motion.mjs', 'text/javascript']],
  ['/motion-stage.mjs', ['motion-stage.mjs', 'text/javascript']],
  ['/game/performance.mjs', ['../src/game/performance.mjs', 'text/javascript']],
  ['/desire.mjs', ['../src/game/desire.mjs', 'text/javascript']],
  ['/style.css', ['style.css', 'text/css']],
  ['/tide.svg', ['tide.svg', 'image/svg+xml']],
])

const sharedModules = new Set([
  'rig.js',
  'presentation-rig.js',
  'character-rig.js',
  'expressions.js',
  'motions.js',
])
const gameModules = new Set([
  'deepseek-face',
  'deepseek-performance',
  'fin-observation',
  'part-arbitration',
  'deepseek-eyes',
  'deepseek-mouth',
  'deepseek-weight',
  'deepseek-skirt',
])

function rewriteThreeImports(code) {
  return code
    .replaceAll("from 'three'", "from '/vendor/three/build/three.module.js'")
    .replaceAll('from "three"', 'from "/vendor/three/build/three.module.js"')
    .replaceAll("from 'three/addons/", "from '/vendor/three/examples/jsm/")
    .replaceAll('from "three/addons/', 'from "/vendor/three/examples/jsm/')
}

function inside(base, rel) {
  const full = resolve(base, normalize(rel))
  return full === base || full.startsWith(base + sep) ? full : null
}

async function body(req, limit = 65536) {
  const chunks = []
  let size = 0
  for await (const part of req) {
    size += part.length
    if (size > limit) throw new ConfigError('内容过长。')
    chunks.push(part)
  }
  try {
    const data = JSON.parse(Buffer.concat(chunks).toString('utf8'))
    if (data && typeof data === 'object' && !Array.isArray(data)) return data
  } catch {}
  throw new ConfigError('需要 JSON 对象。')
}

function preview(data, state) {
  const config = ordinaryConfig(validateConfig(data.config))
  const { text, place = 'room', language = 'zh' } = data.input ?? {}
  if (typeof text !== 'string' || !text.trim() || text.length > 400)
    throw new ConfigError('请输入 1 至 400 个字的测试对话。')
  if (
    typeof place !== 'string' || !Object.hasOwn(scene.locations, place) ||
    !['zh', 'ja'].includes(language)
  )
    throw new ConfigError('地点或语言无效。')
  const input = { text: text.trim(), place, language }
  if (data.input.motion === true) input.body = { version: 1, free: true, adult: false }
  if (data.name) {
    const name = validMateName(data.name)
    if (!name) throw new ConfigError(mateNameHint)
    state.mate.name = name
  }
  if (data.useSaved !== true) state.saved = []
  // The live game's unsaved conversation stays in its own process.
  if (data.example === true) {
    state.recent.push({ user: '周末终于有空了。', text: '那就好好放松一下吧。', mood: 'smile' })
  }
  const scripted = scriptedReply(input, state, [], config)
  if (scripted) return { source: scripted.source, reply: scripted.matched.text }
  const { tools, ...result } = prepareTurn(input, state, config)
  return {
    source: 'model',
    ...result,
    tools: tools.map(({ name, label, required }) => ({ name, label, required })),
  }
}

// A separately launched editor also talks to the game on loopback. Verify
// the checkout and exclude browser-originated calls on the game listener.
export async function liveBridge(req, res, inspect) {
  if (req.headers.origin || req.headers['sec-fetch-site'] ||
      req.headers['x-mate-workspace'] !== workspace(mateConfigPath) ||
      !['GET', 'PUT'].includes(req.method)) {
    res.writeHead(403).end()
    return
  }
  try {
    const result = inspect(req.method === 'PUT' ? await body(req) : undefined)
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
    res.end(JSON.stringify(result))
  } catch { res.writeHead(400).end() }
}

async function localGame(configPath, update) {
  try {
    const result = await fetch('http://127.0.0.1:' + Number(process.env.PORT || 5173) + '/mate-live', {
      headers: { 'X-Mate-Workspace': workspace(configPath) },
      method: update ? 'PUT' : 'GET',
      body: update ? JSON.stringify(update) : undefined,
      signal: AbortSignal.timeout(1500), redirect: 'error',
    })
    if (result.ok) return await result.json()
  } catch {}
  return { offline: true, sessions: [] }
}

export function createConsoleServer({
  configPath = mateConfigPath,
  inspect = (update) => localGame(configPath, update),
  statePath = localFiles.journal,
  byokPath = configPath === mateConfigPath ? byokConfigPath : dirname(configPath) + '/byok.json',
  root = process.cwd(),
  vrAssets,
} = {}) {
  const snapshot = () => createJournal(statePath).snapshot()
  let vrBundle
  async function loadVrScript() {
    if (vrAssets) {
      const resolved = typeof vrAssets === 'function' ? await vrAssets() : await vrAssets
      return resolved.script
    }
    vrBundle ??= import('../studio/ui/build.mjs')
      .then((m) => m.previewAssets())
      .catch((err) => {
        vrBundle = undefined
        throw err
      })
    return (await vrBundle).script
  }
  return createServer(async (req, res) => {
    const send = (code, value) => {
      res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' })
      res.end(JSON.stringify(value))
    }
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; img-src 'self' data: blob:; connect-src 'self' blob:; base-uri 'none'; object-src 'none'; frame-ancestors 'none'; form-action 'none'",
    )
    const { host, origin } = req.headers
    const port = req.socket.localPort
    if (
      !['127.0.0.1:' + port, 'localhost:' + port].includes(host) ||
      (origin && origin !== 'http://' + host)
    )
      return send(403, {})
    const path = req.url.split('?')[0]
    try {
      if (req.method === 'GET' && assets.has(path)) {
        const [file, type] = assets.get(path)
        const data = readFileSync(new URL('../mate-console/' + file, import.meta.url))
        res.writeHead(200, { 'Content-Type': type + '; charset=utf-8' })
        return res.end(data)
      }
      if (req.method === 'GET' && path === '/vr-ui/preview.js') {
        const script = await loadVrScript()
        res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8' })
        return res.end(script)
      }
      if (req.method === 'GET' && path.startsWith('/shared/')) {
        const name = path.slice('/shared/'.length)
        if (!sharedModules.has(name)) return send(404, {})
        const code = rewriteThreeImports(readFileSync(resolve(repoRoot, 'shared', name), 'utf8'))
        res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8' })
        return res.end(code)
      }
      if (req.method === 'GET' && path.startsWith('/game/')) {
        const name = path.slice('/game/'.length)
        const base = name.replace(/\.(?:js|ts)$/, '')
        if (!gameModules.has(base) || !/\.(?:js|ts)$/.test(name)) return send(404, {})
        const tsFile = resolve(repoRoot, 'src/game', base + '.ts')
        const code = rewriteThreeImports(stripTypeScriptTypes(readFileSync(tsFile, 'utf8'), { mode: 'strip' }))
        res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8' })
        return res.end(code)
      }
      if (req.method === 'GET' && path.startsWith('/vendor/three/')) {
        const rel = path.slice('/vendor/three/'.length)
        if (!rel.endsWith('.js')) return send(404, {})
        const full = inside(threeRoot, rel)
        if (!full || !existsSync(full)) return send(404, {})
        const code = rewriteThreeImports(readFileSync(full, 'utf8'))
        res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8' })
        return res.end(code)
      }
      if (req.method === 'GET' && path === publicSelection.avatar.url) {
        const candidate = resolve(root, publicSelection.avatar.url.slice(1))
        const file = existsSync(candidate) ? candidate : resolve(repoRoot, publicSelection.avatar.url.slice(1))
        if (!existsSync(file)) return send(404, {})
        const data = readFileSync(file)
        res.writeHead(200, { 'Content-Type': 'model/gltf-binary', 'Content-Length': data.length })
        return res.end(data)
      }
      if (req.headers['x-mate-console'] !== '1' || req.headers['sec-fetch-site'] === 'cross-site')
        return send(403, {})
      if (req.method === 'GET' && path === '/api/health') {
        res.setHeader('X-Mate-Workspace', workspace(configPath))
        return send(200, { service: 'mate-console' })
      }
      if (req.method === 'GET' && path === '/api/game')
        return send(200, { connected: Boolean(await runningGame(configPath)) })
      if (path === '/api/glass') return handleGlassApi(req, res, { root, host, send })
      if (path === '/api/motions' && req.method === 'GET') return send(200, readMotions(root))
      if (path === '/api/expressions' && req.method === 'GET') return send(200, readExpressions(root))
      if (path === '/api/desire' && req.method === 'GET') return send(200, await inspect())
      if (req.method === 'GET' && path === '/api/config') {
        const { mate, story } = snapshot()
        return send(200, {
          ...readMateConfig(configPath),
          defaults: defaultMateConfig,
          presets: spPresets,
          catalog: skillCatalog,
          mateName: mate.name,
          story,
        })
      }
      if (req.method === 'GET' && path === '/api/byok') {
        return send(200, {
          ...maskByok(readByokConfig(byokPath)),
          presets: byokPresets,
        })
      }
      if (!/^application\/json(?:;|$)/i.test(req.headers['content-type'] || '')) return send(415, {})
      if (path === '/api/desire' && req.method === 'PUT') {
        const result = await inspect(await body(req))
        return send(result.offline ? 503 : result.error ? 409 : 200, result)
      }
      if (req.method === 'PUT' && path === '/api/byok') {
        const request = await body(req)
        const saved = saveByokConfig(request, byokPath)
        return send(200, maskByok(saved))
      }
      if (req.method === 'POST' && path === '/api/byok/test') {
        const request = await body(req)
        return send(200, await testByokProfile(request, byokPath))
      }
      if (req.method === 'POST' && path === '/api/preview') {
        const request = await body(req)
        const state = snapshot()
        const mateName = state.mate.name
        return send(200, { mateName, ...preview(request, state) })
      }
      if (req.method === 'PUT' && path === '/api/motions') {
        const { library, revision } = await body(req, 524288)
        const result = saveMotions(root, library, revision)
        if (result.conflict)
          return send(409, { error: '另一处已更新动作库。请刷新后再保存。', current: result.current })
        return send(200, result)
      }
      if (req.method === 'PUT' && path === '/api/config') {
        const { config, revision } = await body(req)
        const result = saveMateConfig(config, revision, configPath)
        if (!result) return send(409, { error: '另一处已更新配置。请先复制要保留的草稿，再重新载入。' })
        return send(200, result)
      }
      send(404, {})
    } catch (error) {
      if (error instanceof ConfigError || error instanceof ByokError || error instanceof MotionError)
        return send(400, { error: error.message })
      send(500, { error: '无法访问本机配置或存档，请检查文件格式和权限。' })
    }
  })
}

// A game owns its listener until exit. If the standalone editor already owns
// the port, recheck it on navigation so closing it doesn't leave a dead link.
export function gameConsole(options = {}) {
  const {
    port = Number(process.env.MATE_CONSOLE_PORT || 5190),
    allowEphemeralFallback = true,
    configPath,
  } = typeof options === 'number' ? { port: options } : options
  let owned, pending, activeServer
  // Read-only snapshot for status endpoints. Never starts the console and
  // never waits on a pending start, so a HEAD /api/console-status cannot
  // trigger a listener.
  const currentUrl = () => owned ?? null
  async function start() {
    const server = createConsoleServer(configPath ? { configPath } : {})
    activeServer = server
    async function listen(target) {
      server.listen(target, '127.0.0.1')
      await once(server, 'listening')
      owned = 'http://localhost:' + server.address().port + '/'
      return owned
    }
    try {
      return await listen(port)
    } catch (err) {
      if (err.code !== 'EADDRINUSE') throw err
      // Another checkout or an unrelated app must never receive this link.
      const editor = await probeConsole(port, configPath)
      if (editor) return editor
      // A separately launched editor cannot be discovered through the game's
      // /console redirect. Fail with an actionable port instead of creating an
      // invisible ephemeral instance. The game itself retains the fallback.
      if (!allowEphemeralFallback) {
        throw Error('默认控制台端口 ' + port + ' 已被其他应用占用。请设置 MATE_CONSOLE_PORT=<空闲端口> 后重试；若它是本工程控制台，会被自动复用。')
      }
      return listen(0)
    }
  }
  const getEditor = () => {
    if (owned) return Promise.resolve(owned)
    pending ??= start().finally(() => {
      pending = undefined
    })
    return pending
  }
  getEditor.stop = async () => {
    if (!activeServer) return
    await new Promise(resolve => activeServer.close(() => resolve()))
    activeServer = null
    owned = undefined
  }
  getEditor.currentUrl = currentUrl
  return getEditor
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const server = createConsoleServer()
  server.once('error', (err) => {
    console.error(
      err.code === 'EADDRINUSE' ? '控制台端口已占用，请检查是否已经启动。' : '启动控制台失败。',
    )
    process.exitCode = 1
  })
  server.listen(Number(process.env.MATE_CONSOLE_PORT || 5190), '127.0.0.1', () => {
    const hash = process.argv.includes('--vr-ui') ? '#vr-ui' : ''
    console.log('潮间 · Mate 控制台  http://localhost:' + server.address().port + '/' + hash)
  })
}
