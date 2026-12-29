// All network tests bind ephemeral loopback ports. No browser, ADB or model.
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import test from 'node:test'
import { buildRequired, choices, launchBuildPlan, parseLaunch, stale, targetGameAddress } from '../server/launch.mjs'
import { asrReady, consolePortPlan, gameAddress, gameEditor, nonEmptyFile, probeConsole, probeGame } from '../server/launch-check.mjs'
import { createConsoleServer, gameConsole } from '../server/mate-console.mjs'
import { createGameRoute } from '../server/game-route.mjs'
import { localFiles, workspace } from '../server/project.mjs'
import { createRuntimeBridge } from '../studio/engine/runtime-bridge.mjs'

async function listen(t, server) {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => {
    server.closeAllConnections()
    server.close()
  })
  return server.address().port
}

test('both platforms share launch targets, with tools only where installed', () => {
  for (const win of [false, true]) {
    for (const engine of [false, true]) {
      const menu = choices(win, engine).map(([arg]) => arg)
      assert.equal(menu[0], '--game')
      assert.equal(menu.includes('--pcvr'), win)
      assert.equal(menu.includes('--engine'), engine)
      for (const mode of [...menu, '--vr-ui']) {
        assert.deepEqual(parseLaunch(['--no-open', mode, '--skip-models'], win, engine),
          { mode, open: false, models: false, lan: false })
      }
    }
  }
  assert.equal(parseLaunch([]).mode, '--game')
  assert.equal(parseLaunch(['--dev', '--lan']).lan, true)
  assert.equal(parseLaunch(['--dev']).models, false)
  assert.throws(() => parseLaunch(['--engine'], true, false), /制作包/)
  assert.throws(() => parseLaunch(['--pcvr'], false), /Windows/)
  for (const invalid of [['--home', '--pcvr'], ['--pcvr', '--quest'], ['--console', '--game'],
    ['--engine', '--lan'], ['--quest', '--lan'], ['--preview'], ['--graphics-only'], ['--staged']])
    assert.throws(() => parseLaunch(invalid, true, true))
  for (const invalid of [-1, 0, 5174, 5175, 65536, 'invalid']) assert.throws(() => gameAddress(invalid))
})

test('stale() notices directory-only deletions and renames', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'shionami-stale-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  mkdirSync(join(root, 'dist'), { recursive: true })
  mkdirSync(join(root, 'src', 'nested'), { recursive: true })
  const distIndex = join(root, 'dist/index.html')
  const remaining = join(root, 'src/nested/remaining.mjs')
  writeFileSync(distIndex, '<html></html>')
  writeFileSync(remaining, 'export const old = true\n')
  const old = new Date(Date.now() - 5000)
  utimesSync(join(root, 'src/nested'), old, old)
  utimesSync(join(root, 'src'), old, old)
  utimesSync(distIndex, old, old)
  utimesSync(remaining, old, old)
  // Establish a clean build before changing only the directory entry.
  assert.equal(stale(root), false)
  const removed = join(root, 'src/nested/deleted.mjs')
  writeFileSync(removed, 'export const removed = true\n')
  utimesSync(removed, old, old)
  rmSync(removed)
  const now = new Date()
  utimesSync(join(root, 'src/nested'), now, now)
  assert.equal(stale(root), true)
})

test('device builds are ensured when reusing a dev service with LAN or Quest', () => {
  assert.equal(buildRequired({ dev: true, lan: true, reusedGame: true, dirty: true, distPresent: true }), true)
  assert.equal(buildRequired({ dev: true, lan: true, reusedGame: true, dirty: false, distPresent: false }), true)
  assert.equal(buildRequired({ dev: true, quest: true, reusedGame: true, dirty: false, distPresent: true }), false)
  assert.equal(buildRequired({ dev: true, quest: true, reusedGame: true, dirty: true, distPresent: true }), true)
  assert.equal(buildRequired({ dev: true, reusedGame: true, dirty: true, distPresent: false }), false)
  assert.equal(buildRequired({ dev: false, reusedGame: true, dirty: false, distPresent: false }), false)
  assert.equal(buildRequired({ dev: false, lan: true, reusedGame: true, dirty: false, distPresent: true }), false)
  assert.equal(buildRequired({ dirty: true, distPresent: true }), true)
  assert.equal(buildRequired({ dirty: false, distPresent: false }), true)
})

test('launch branch plan builds for reused dev LAN, new dev LAN and Quest, but not plain dev', () => {
  const cases = [
    [{ mode: '--dev', lan: true, hasGame: true, dirty: true, distPresent: true }, true],
    [{ mode: '--dev', lan: true, hasGame: false, dirty: true, distPresent: true }, true],
    [{ mode: '--quest', hasGame: false, dirty: true, distPresent: true }, true],
    [{ mode: '--dev', hasGame: false, dirty: true, distPresent: true }, false],
  ]
  for (const [input, expected] of cases) {
    const plan = launchBuildPlan(input)
    assert.equal(plan.build, expected, JSON.stringify(input))
  }
})

test('plain PCVR restores on-demand builds when reusing an existing build or game', () => {
  // Review regression: reused PCVR game + dirty build must still rebuild dist/.
  const cases = [
    [{ mode: '--pcvr', hasGame: true, dirty: true, distPresent: true }, true],
    [{ mode: '--pcvr', hasGame: true, dirty: false, distPresent: true }, false],
    [{ mode: '--pcvr', hasGame: false, dirty: true, distPresent: false }, true],
    [{ mode: '--pcvr', hasGame: false, dirty: false, distPresent: false }, true],
    [{ mode: '--pcvr', hasGame: true, dirty: false, distPresent: false }, true],
    // LAN/Quest/desktop-dev policies stay intact.
    [{ mode: '--pcvr', lan: true, hasGame: true, dirty: false, distPresent: true }, false],
    [{ mode: '--quest', hasGame: true, dirty: false, distPresent: true }, false],
    [{ mode: '--dev', hasGame: true, dirty: true, distPresent: true }, false],
  ]
  for (const [input, expected] of cases) {
    const plan = launchBuildPlan(input)
    assert.equal(plan.build, expected, JSON.stringify(input))
  }
  // The pure helper must honor the explicit pcvr flag independently too.
  assert.equal(buildRequired({ pcvr: true, reusedGame: true, dirty: true, distPresent: true }), true)
  assert.equal(buildRequired({ pcvr: true, reusedGame: true, dirty: false, distPresent: true }), false)
})

test('editors tolerate invalid PORT while game launch still validates it', () => {
  assert.equal(targetGameAddress({ editor: true, port: 'invalid' }), null)
  assert.equal(targetGameAddress({ editor: true, port: 5175 }), null)
  assert.throws(() => targetGameAddress({ editor: false, port: 'invalid' }), /PORT/)
  assert.throws(() => targetGameAddress({ editor: false, port: 5175 }), /5175/)
  assert.match(targetGameAddress({ editor: false, port: 5173 }), /127\.0\.0\.1:5173/)
})

test('ASR readiness rejects zero-byte token or model files', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'shionami-asr-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const dir = join(root, 'tokens')
  mkdirSync(dir, { recursive: true })
  const tokens = join(dir, 'tokens.txt')
  const model = join(dir, 'model.int8.onnx')
  assert.equal(nonEmptyFile(tokens), false)
  writeFileSync(tokens, '')
  writeFileSync(model, '')
  assert.equal(asrReady(root, 'tokens'), false)
  writeFileSync(tokens, 'token\n')
  assert.equal(asrReady(root, 'tokens'), false)
  writeFileSync(model, 'model')
  assert.equal(asrReady(root, 'tokens'), true)
})

test('standalone console port policy avoids an undiscoverable ephemeral instance', () => {
  assert.deepEqual(consolePortPlan({ standalone: true, port: 5190 }),
    { port: 5190, allowEphemeralFallback: false })
  assert.deepEqual(consolePortPlan({ standalone: false, port: 5190 }),
    { port: 5190, allowEphemeralFallback: true })
  assert.throws(() => consolePortPlan({ port: 0 }), /MATE_CONSOLE_PORT/)
})

test('console startup reuses this workspace, rejects an external fixed port, and lets games fall back', async t => {
  const root = mkdtempSync(join(tmpdir(), 'shionami-console-port-'))
  const configPath = join(root, 'mate-config.json')
  t.after(() => rmSync(root, { recursive: true, force: true }))

  const mine = createConsoleServer({ configPath, root })
  const minePort = await listen(t, mine)
  const reuse = gameConsole({ port: minePort, configPath, allowEphemeralFallback: false })
  assert.equal(await reuse(), `http://localhost:${minePort}/`)
  await reuse.stop()

  const external = await listen(t, createServer((req, res) => {
    res.writeHead(403).end('other app')
  }))
  const standalone = gameConsole({ port: external, configPath, allowEphemeralFallback: false })
  await assert.rejects(standalone(), /MATE_CONSOLE_PORT/)
  await standalone.stop()

  const gameOwned = gameConsole({ port: external, configPath })
  const fallbackUrl = await gameOwned()
  assert.match(fallbackUrl, /^http:\/\/localhost:\d+\/$/)
  assert.notEqual(new URL(fallbackUrl).port, String(external))
  assert.equal(await probeConsole(Number(new URL(fallbackUrl).port), configPath), fallbackUrl)
  await gameOwned.stop()
})

test('the legacy Windows entry reaches the shared launcher without an import deadlock', () => {
  // Exercise the Windows branch before any installation, browser or game runs.
  const result = spawnSync(process.execPath, ['--input-type=module', '-e', `
    import { resolve } from 'node:path'
    Object.defineProperty(process, 'platform', { value: 'win32' })
    process.argv = [process.execPath, resolve('windows/start.mjs'), '--no-open', '--skip-models']
    await import('./windows/start.mjs')
  `], { env: { ...process.env, PORT: '5175' }, timeout: 10000, encoding: 'utf8' })
  assert.equal(result.status, 1, result.stderr)
  assert.match(result.stderr, /5175 留给画面测试/)
})

test('a preview, a studio room, an older build or another checkout cannot impersonate the game', async t => {
  let headers = {}
  const port = await listen(t, createServer((req, res) => {
    assert.equal(req.url, '/api/health')
    assert.equal(req.headers['x-mate'], '1')
    res.writeHead(200, headers)
    res.end('shionami')
  }))
  const url = gameAddress(port)
  await assert.rejects(probeGame(url), /测试页/)
  headers = { 'X-Shionami-Town': '1' }
  await assert.rejects(probeGame(url), /旧版/)
  headers['X-Mate-Workspace'] = workspace('other/.local/mate-config.json')
  await assert.rejects(probeGame(url), /另一份/)
  headers['X-Mate-Workspace'] = workspace()
  headers['X-Shionami-Mode'] = 'town'
  await assert.rejects(probeGame(url), /制作预览/)
  assert.ok(await probeGame(url, { allowTown: true }))
  headers['X-Shionami-Mode'] = 'game'
  assert.deepEqual(await probeGame(url), { town: false, dev: false })
  headers['X-Shionami-Mode'] = 'dev'
  headers['X-Shionami-Map'] = 'kazemachi'
  assert.deepEqual(await probeGame(url), { town: true, dev: true })
})

test('engine and launcher use only this project’s game and editor, including fallback ports', async t => {
  const root = mkdtempSync(join(tmpdir(), 'shionami-launch-'))
  const configPath = join(root, localFiles.config)
  const env = { PORT: process.env.PORT, MATE_CONSOLE_PORT: process.env.MATE_CONSOLE_PORT }
  t.after(() => {
    for (const [key, value] of Object.entries(env)) {
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
    }
    rmSync(root, { recursive: true, force: true })
  })
  const bridge = createRuntimeBridge(root)
  const other = await listen(t, createServer((req, res) => res.writeHead(403).end()))
  const editor = await listen(t, createConsoleServer({ configPath, root }))
  const target = 'http://localhost:' + editor + '/'
  let game = false, jump = target, redirects = 0, metadataHits = 0
  const owner = await listen(t, createServer((req, res) => {
    if (req.url === '/console') {
      redirects++
      return res.writeHead(302, { Location: jump }).end()
    }
    if (req.url === '/api/console-status') {
      metadataHits++
      res.writeHead(200, {
        'Content-Type': 'application/json',
        'X-Mate-Workspace': workspace(configPath),
      })
      return res.end(JSON.stringify({ consoleUrl: target, consoleOnline: true }))
    }
    if (!game) return res.end('Unrelated site')
    res.writeHead(200, { 'X-Shionami-Town': '1', 'X-Shionami-Mode': 'game', 'X-Mate-Workspace': workspace(configPath) })
    res.end('shionami')
  }))
  process.env.MATE_CONSOLE_PORT = String(other)
  for (const invalid of ['5175', 'invalid']) {
    process.env.PORT = invalid
    assert.equal((await bridge.status()).gameOnline, false)
  }
  process.env.PORT = String(owner)
  const offline = await bridge.status()
  assert.equal(offline.gameOnline, false)
  assert.equal(offline.consoleEntryUrl, null)
  assert.equal(offline.consoleUrl, null)
  const connection = async () => (await fetch(target + 'api/game', { headers: { 'X-Mate-Console': '1' } })).json()
  assert.deepEqual(await connection(), { connected: false })
  assert.equal(await probeConsole(editor), null)
  process.env.MATE_CONSOLE_PORT = String(editor)
  assert.equal((await bridge.status()).consoleUrl, target)
  process.env.MATE_CONSOLE_PORT = String(other)
  game = true
  const active = await bridge.status()
  assert.equal(active.gameOnline, true)
  assert.deepEqual(await connection(), { connected: true })
  assert.equal(active.consoleEntryUrl, gameAddress(owner) + 'console')
  assert.equal(active.consoleUrl, target)
  assert.equal(active.consoleOnline, true)
  // Read-only discovery uses /api/console-status, never the lazy /console route.
  assert.equal(metadataHits, 1)
  assert.equal(redirects, 0)
  assert.equal(await gameEditor(active.gameUrl, configPath), target)
  assert.equal(await gameEditor(active.gameUrl), null)
  jump = 'https://example.invalid/'
  assert.equal(await gameEditor(active.gameUrl, configPath), null)
})

test('read-only status never starts /console but discovers real fallback and rejects foreign listeners', async t => {
  const root = mkdtempSync(join(tmpdir(), 'shionami-bridge-real-route-'))
  const configPath = join(root, localFiles.config)
  const dist = join(root, 'dist')
  mkdirSync(dist, { recursive: true })
  writeFileSync(join(dist, 'index.html'), '<!doctype html><title>game</title>')
  const envPort = process.env.PORT
  const envConsolePort = process.env.MATE_CONSOLE_PORT
  // Every port owned by this test; status() must never add a new listener.
  const ownedPorts = new Set()
  t.after(() => {
    if (envPort === undefined) delete process.env.PORT
    else process.env.PORT = envPort
    if (envConsolePort === undefined) delete process.env.MATE_CONSOLE_PORT
    else process.env.MATE_CONSOLE_PORT = envConsolePort
    rmSync(root, { recursive: true, force: true })
  })

  // Real game route extracted from server/start.mjs, with the real lazy
  // openConsole() dependency and a real game-owned console factory.
  const gameConsoleFactory = gameConsole({ port: 0, configPath })
  let consoleSupplier = () => gameConsoleFactory.currentUrl()
  const gameServer = createServer((req, res) => createGameRoute({
    root: dist,
    // Ephemeral test port: accept either loopback spelling of this server.
    hosts: host => host === `127.0.0.1:${gameServer.address().port}` ||
      host === `localhost:${gameServer.address().port}`,
    openConsole: gameConsoleFactory,
    consoleInfo: () => consoleSupplier(),
    configPath,
  })(req, res))
  const gamePort = await listen(t, gameServer)
  ownedPorts.add(gamePort)
  process.env.PORT = String(gamePort)
  process.env.MATE_CONSOLE_PORT = '5190'
  const bridge = createRuntimeBridge(root)

  const headConsoleRoute = () => fetch(`http://127.0.0.1:${gamePort}/console`, {
    method: 'HEAD', redirect: 'manual',
  })
  const consoleStatus = () => fetch(`http://127.0.0.1:${gamePort}/api/console-status`, {
    headers: { 'X-Mate': '1' },
  })

  // Scenario 1: no console exists. Read-only status reports offline and the
  // /api/console-status probe must not create any listener or call /console.
  const portsBefore = new Set(ownedPorts)
  let status = await bridge.status()
  assert.equal(status.gameOnline, true)
  assert.equal(status.consoleEntryUrl, `http://127.0.0.1:${gamePort}/console`)
  assert.equal(status.consoleUrl, null)
  assert.equal(status.consoleOnline, false)
  const meta = await consoleStatus()
  assert.equal(meta.status, 200)
  const metaBody = await meta.json()
  assert.equal(metaBody.consoleUrl, null)
  assert.equal(metaBody.consoleOnline, false)
  assert.equal(meta.headers.get('X-Mate-Workspace'), workspace(configPath))
  assert.deepEqual([...ownedPorts].filter(p => !portsBefore.has(p)), [])

  // Scenario 2: explicit editor navigation still starts and returns a usable
  // real console through the production /console route.
  const nav = await headConsoleRoute()
  assert.equal(nav.status, 302)
  const startedUrl = nav.headers.get('location')
  assert.match(startedUrl, /^http:\/\/localhost:\d+\/$/)
  const startedPort = Number(new URL(startedUrl).port)
  ownedPorts.add(startedPort)
  assert.equal(await probeConsole(startedPort, configPath), startedUrl)
  status = await bridge.status()
  assert.equal(status.consoleUrl, startedUrl)
  assert.equal(status.consoleOnline, true)

  // Closing the original console (e.g. standalone console quit) must make
  // read-only status offline again without respawning it.
  await gameConsoleFactory.stop()
  status = await bridge.status()
  assert.equal(status.consoleUrl, null)
  assert.equal(status.consoleOnline, false)
  assert.equal(gameConsoleFactory.currentUrl(), null)
  assert.equal(await probeConsole(startedPort, configPath), null)

  // Scenario 3: an active same-workspace game fallback console on an ephemeral
  // port is discoverable via the read-only metadata endpoint.
  const fallback = gameConsole({ port: 0, configPath })
  const fallbackUrl = await fallback()
  t.after(() => fallback.stop())
  const fallbackPort = Number(new URL(fallbackUrl).port)
  ownedPorts.add(fallbackPort)
  consoleSupplier = () => fallback.currentUrl()
  status = await bridge.status()
  assert.equal(status.consoleUrl, fallbackUrl)
  assert.equal(status.consoleOnline, true)
  const fallbackMeta = await (await consoleStatus()).json()
  assert.equal(fallbackMeta.consoleUrl, fallbackUrl)

  // Scenario 4: a foreign workspace listener is never accepted as this
  // project's console, even when the game metadata endpoint or the default
  // port points at it.
  await fallback.stop()
  const foreignRoot = mkdtempSync(join(tmpdir(), 'shionami-foreign-ws-'))
  t.after(() => rmSync(foreignRoot, { recursive: true, force: true }))
  const foreignConfig = join(foreignRoot, localFiles.config)
  const foreign = await listen(t, createConsoleServer({ configPath: foreignConfig, root: foreignRoot }))
  ownedPorts.add(foreign)
  process.env.MATE_CONSOLE_PORT = String(foreign)
  // First via default-port discovery (metadata reports no console).
  consoleSupplier = () => null
  let foreignStatus = await bridge.status()
  assert.equal(foreignStatus.consoleUrl, null)
  assert.equal(foreignStatus.consoleOnline, false)
  assert.equal(await probeConsole(foreign, configPath), null)
  assert.ok(await probeConsole(foreign, foreignConfig))
  // Then via the game metadata endpoint handing back the foreign URL: the
  // bridge must re-verify /api/health + workspace and reject the impersonator.
  consoleSupplier = () => `http://localhost:${foreign}/`
  foreignStatus = await bridge.status()
  assert.equal(foreignStatus.consoleUrl, null)
  assert.equal(foreignStatus.consoleOnline, false)
})

const repoRoot = dirname(dirname(fileURLToPath(import.meta.url)))

function freeLoopbackPort() {
  return new Promise((resolve, reject) => {
    const probe = createServer()
    probe.once('error', reject)
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address()
      probe.close(() => resolve(port))
    })
  })
}

async function fetchWithTimeout(url, options = {}, timeoutMs = 4000) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    return await fetch(url, { ...options, signal: controller.signal })
  } finally {
    clearTimeout(timer)
  }
}

test('real server/start.mjs wiring resolves the lazy apiRoute after listening', { timeout: 40000 }, async t => {
  // Production-entry integration test. The child runs the real entry by its
  // absolute path with the disposable sandbox as cwd and an isolated
  // HOME/.local. No directory symlinks/junctions, process groups, models,
  // real .env, saves or devices: this works on a stock Windows account.
  const sandbox = mkdtempSync(join(tmpdir(), 'shionami-entry-'))
  const isolatedHome = join(sandbox, 'home')
  const isolatedLocal = join(sandbox, '.local')
  // start.mjs resolves its production `dist` root against cwd, so give the
  // sandbox its own minimal build instead of serving this worktree's 60MB
  // dist. Module/project resolution is still anchored to the entry URL.
  const dist = join(sandbox, 'dist')
  mkdirSync(isolatedHome, { recursive: true })
  mkdirSync(isolatedLocal, { recursive: true })
  mkdirSync(dist, { recursive: true })
  writeFileSync(join(dist, 'index.html'), '<!doctype html><title>entry test</title>')

  const gamePort = await freeLoopbackPort()
  const consolePort = await freeLoopbackPort()
  const entry = resolve(repoRoot, 'server', 'start.mjs')
  // No `detached` and no negative-PID group signals: the ChildProcess handle
  // owns cleanup on every platform, including Windows.
  const child = spawn(process.execPath, [entry], {
    cwd: sandbox,
    env: {
      PATH: process.env.PATH,
      // Keep every relative save/console path inside the disposable cwd.
      HOME: isolatedHome,
      USERPROFILE: isolatedHome,
      PORT: String(gamePort),
      MATE_CONSOLE_PORT: String(consolePort),
      COMPANION_LOCAL: '1',
      // Never inherit a real cloud key or user model/voice cache.
      DEEPSEEK_API_KEY: '',
      DEEPSEEK_BASE_URL: '',
      OPENAI_API_KEY: '',
      HF_HOME: join(isolatedHome, '.cache', 'huggingface'),
      HF_HUB_CACHE: join(isolatedHome, '.cache', 'huggingface', 'hub'),
      SHIONAMI_VOICE_DIR: join(isolatedLocal, 'voices'),
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  let childLog = ''
  const collect = chunk => {
    childLog = (childLog + chunk.toString('utf8')).slice(-12000)
  }
  child.stdout.on('data', collect)
  child.stderr.on('data', collect)

  let cleaned = false
  const cleanup = async () => {
    if (cleaned) return
    cleaned = true
    // Terminate only this ChildProcess and wait for its real exit. Do not kill
    // again from the exit callback and never signal a negative PID; that would
    // throw on Windows or risk touching a recycled PID.
    if (child.exitCode === null && child.signalCode === null) {
      child.kill('SIGTERM')
      const exited = new Promise(resolve => child.once('exit', resolve))
      const timeout = new Promise(resolve => setTimeout(resolve, 5000, 'timeout'))
      const result = await Promise.race([exited.then(() => 'exit'), timeout])
      if (result === 'timeout' && child.exitCode === null && child.signalCode === null) {
        // Last-resort same-PID force kill; still no process-group semantics.
        try { child.kill('SIGKILL') } catch { /* already gone */ }
        await Promise.race([exited, new Promise(resolve => setTimeout(resolve, 3000))])
      }
    }
    for (const port of [gamePort, consolePort]) {
      const probe = createServer()
      const free = await new Promise(resolve => {
        probe.once('error', () => resolve(false))
        probe.listen(port, '127.0.0.1', () => probe.close(() => resolve(true)))
      })
      assert.ok(free, `测试端口 ${port} 在子进程清理后仍被占用`)
    }
    // The child has exited, but Windows file locks may lag; retry deletion.
    for (let attempt = 0; ; attempt++) {
      try {
        rmSync(sandbox, { recursive: true, force: true })
        break
      } catch (error) {
        if (attempt >= 10) throw error
        await new Promise(resolve => setTimeout(resolve, 100 * (attempt + 1)))
      }
    }
  }
  t.after(cleanup)

  const base = `http://127.0.0.1:${gamePort}`
  const deadline = Date.now() + 25000
  let ready = false
  while (Date.now() < deadline) {
    if (child.exitCode !== null || child.signalCode !== null) {
      assert.fail(`server/start.mjs 提前退出 code=${child.exitCode} signal=${child.signalCode}\n${childLog}`)
    }
    try {
      const health = await fetchWithTimeout(`${base}/api/health`, { headers: { 'X-Mate': '1' } }, 1500)
      if (health.status === 200) {
        assert.equal(await health.text(), 'shionami')
        ready = true
        break
      }
    } catch { /* keep polling until the entry is listening */ }
    await new Promise(resolve => setTimeout(resolve, 200))
  }
  assert.ok(ready, `等待 /api/health 超时\n${childLog}`)

  // Regression 1: before the fix, createGameRoute destructured the getter as a
  // plain apiRoute=null, so every normal /api/state call threw
  // "apiRoute is not a function" and the child process crashed.
  const stateRes = await fetchWithTimeout(`${base}/api/state`, { headers: { 'X-Mate': '1' } })
  assert.equal(stateRes.status, 200, `state status\n${childLog}`)
  assert.match(stateRes.headers.get('content-type') || '', /application\/json/)
  const state = await stateRes.json()
  assert.equal(typeof state, 'object')
  assert.equal(state.paired, false)
  assert.ok(state.selection && typeof state.selection.sceneId === 'string')
  assert.ok(typeof state.mate === 'object')
  assert.equal(child.exitCode, null, `请求 /api/state 后真实入口进程已退出\n${childLog}`)

  // The game listener intentionally only serves /api/state (plus POST routes);
  // read-only /api/config belongs to the console listener. Lock the real
  // game-server contract: GET /api/config is a 405 JSON response, never a 500.
  const configRes = await fetchWithTimeout(`${base}/api/config`, { headers: { 'X-Mate': '1' } })
  assert.equal(configRes.status, 405, `config status\n${childLog}`)
  await configRes.json()

  // /mate-live must reach liveBridge + apiRoute.inspectDesire now. A request
  // without the console workspace header is rejected by the bridge with 403;
  // crucially it must not be the old "!apiRoute" 404 nor a TypeError crash.
  const liveNoHeader = await fetchWithTimeout(`${base}/mate-live`)
  assert.equal(liveNoHeader.status, 403, `mate-live without headers\n${childLog}`)
  const workspaceHash = workspace(join(sandbox, '.local', 'mate-config.json'))
  const liveRes = await fetchWithTimeout(`${base}/mate-live`, {
    headers: { 'X-Mate-Workspace': workspaceHash },
  })
  assert.equal(liveRes.status, 200, `mate-live with workspace\n${childLog}`)
  const live = await liveRes.json()
  assert.ok(Array.isArray(live.sessions))

  // Read-only metadata remains available on the local game listener and the
  // eager console was pointed at the isolated ephemeral MATE_CONSOLE_PORT.
  const metaRes = await fetchWithTimeout(`${base}/api/console-status`, { headers: { 'X-Mate': '1' } })
  assert.equal(metaRes.status, 200, `console-status\n${childLog}`)
  const meta = await metaRes.json()
  assert.equal(meta.consoleOnline, true)
  assert.match(meta.consoleUrl || '', new RegExp(`^http://localhost:${consolePort}/$`))
  assert.equal(meta.workspace, workspaceHash)

  // Minimal sandbox dist proves the non-API static route stack serves the
  // cwd-isolated build through the real entry (not this worktree's dist).
  const indexRes = await fetchWithTimeout(`${base}/`)
  assert.equal(indexRes.status, 200)
  assert.match(indexRes.headers.get('content-type') || '', /text\/html/)
  assert.match(await indexRes.text(), /entry test/)

  assert.equal(child.exitCode, null, `集成断言期间子进程退出\n${childLog}`)
  await cleanup()
})

test('console-status metadata is local-only and rejects remote and preview before X-Mate', async t => {
  const root = mkdtempSync(join(tmpdir(), 'shionami-console-status-guard-'))
  const configPath = join(root, 'mate-config.json')
  const dist = join(root, 'dist')
  mkdirSync(dist, { recursive: true })
  writeFileSync(join(dist, 'index.html'), '<!doctype html><title>guard</title>')
  t.after(() => rmSync(root, { recursive: true, force: true }))

  // Placeholder console on a real ephemeral loopback port; never probe 5190.
  const consoleServer = createConsoleServer({ configPath, root })
  const consolePort = await listen(t, consoleServer)
  const consoleUrl = `http://127.0.0.1:${consolePort}/`
  const workspaceHash = workspace(configPath)

  const mount = (options = {}) => {
    const server = createServer((req, res) => createGameRoute({
      root: dist,
      hosts: host => host === `127.0.0.1:${server.address().port}` ||
        host === `localhost:${server.address().port}`,
      getApiRoute: () => { throw new Error('console-status must not need the API route') },
      consoleInfo: () => consoleUrl,
      configPath,
      ...options,
    })(req, res))
    return server
  }

  const readStatus = async (port, headers = {}) => {
    const res = await fetch(`http://127.0.0.1:${port}/api/console-status`, { headers })
    const text = await res.text()
    return { status: res.status, text, headers: res.headers }
  }
  const expectNoLeak = (result) => {
    assert.notEqual(result.status, 200)
    assert.doesNotMatch(result.text, new RegExp(String(consolePort)))
    assert.doesNotMatch(result.text, /consoleUrl|workspace|consoleOnline/)
    assert.doesNotMatch(result.headers.get('x-mate-workspace') || '', /./)
  }

  // Normal local request: X-Mate + workspace snapshot + real console URL.
  const localServer = mount()
  const localPort = await listen(t, localServer)
  const local = await readStatus(localPort, { 'X-Mate': '1' })
  assert.equal(local.status, 200)
  assert.match(local.headers.get('x-mate-workspace') || '', new RegExp(`^${workspaceHash}$`))
  const localBody = JSON.parse(local.text)
  assert.equal(localBody.consoleUrl, consoleUrl)
  assert.equal(localBody.consoleOnline, true)
  assert.equal(localBody.workspace, workspaceHash)

  // Paired USB/LAN remote: rejected before the X-Mate check. Even with the
  // local marker and a valid host the body/header must not reveal metadata.
  const remoteServer = mount({ remote: () => true })
  const remotePort = await listen(t, remoteServer)
  expectNoLeak(await readStatus(remotePort, { 'X-Mate': '1' }))
  expectNoLeak(await readStatus(remotePort))

  // Preview requests are likewise forbidden, regardless of X-Mate.
  const previewServer = mount({ preview: true })
  const previewPort = await listen(t, previewServer)
  expectNoLeak(await readStatus(previewPort, { 'X-Mate': '1' }))
  expectNoLeak(await readStatus(previewPort))

  // The endpoint refuses before invoking the remote guard, so even a denying
  // guard yields the same indistinguishable 404 instead of a 403 discovery hint.
  const deniedRemoteServer = mount({ remote: () => false })
  const deniedPort = await listen(t, deniedRemoteServer)
  expectNoLeak(await readStatus(deniedPort, { 'X-Mate': '1' }))
})
