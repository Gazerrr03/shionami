// The platform shortcuts only find Node. Keep this file usable before npm ci.
import { spawn, spawnSync } from 'node:child_process'
import { once } from 'node:events'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { createInterface } from 'node:readline/promises'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { parseEnv } from 'node:util'
import { asrReady, consolePortPlan, gameAddress, gameEditor, probeGame } from './launch-check.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const windows = process.platform === 'win32'
const hasEngine = existsSync(join(root, 'studio/engine/cli.mjs'))

export function choices(win = windows, engine = hasEngine) {
  return [
    ['--game', '进入游戏 · 有地图进風待町，否则进小屋'],
    ['--quest', '连接 Quest · USB 5174，共用游戏对话'],
    ...(win ? [['--pcvr', 'PCVR · 电脑绘制，使用 Link']] : []),
    ['--console', 'Mate 控制台 · 编辑模型路由、角色、动作和 VR 界面'],
    ...(engine ? [['--engine', '制作引擎 · 地图、资产、离线召回与对比']] : []),
    ['--dev', '前端开发 · 刷新查看源码改动，不下载模型'],
    ['--home', '直接进小屋'],
  ]
}

export function parseLaunch(args, win = windows, engine = hasEngine) {
  const known = ['--game', '--quest', '--pcvr', '--console', '--vr-ui', '--engine', '--dev', '--home']
  const options = ['--skip-models', '--no-open', '--lan']
  const unknown = args.find(arg => !known.includes(arg) && !options.includes(arg))
  if (unknown !== undefined) throw Error('不支持的启动参数 ' + unknown + '，请用 --help 查看。画面测试请使用专用测试命令。')
  const modes = known.filter(flag => args.includes(flag))
  if (modes.length > 1) throw Error('请只选择一个启动目标，不能同时使用 ' + modes.join(' 和 ') + '。')
  const mode = modes[0] || '--game'
  if (mode === '--pcvr' && !win) throw Error('PCVR 入口仅用于 Windows。')
  if (mode === '--engine' && !engine) throw Error('制作引擎需要源码或制作包。')
  const lan = args.includes('--lan')
  if (lan && !['--game', '--home', '--pcvr', '--dev'].includes(mode))
    throw Error('局域网只能与电脑游戏一起启动。Quest USB 与局域网不能同时使用。')
  return { mode, lan, open: !args.includes('--no-open'), models: mode !== '--dev' && !args.includes('--skip-models') }
}

async function menu() {
  const hasMap = existsSync('.work/kaze/town/map.json')
  const targets = choices().filter(([mode]) => mode !== '--home' || hasMap)
  console.log('\n潮间 · 启动与测试\n')
  targets.forEach(([, title], i) => console.log('  ' + (i + 1) + '  ' + title))
  const input = createInterface({ input: process.stdin, output: process.stdout })
  try {
    for (;;) {
      const answer = (await input.question('\n输入序号，回车进入游戏，0 退出  ')).trim()
      if (answer === '0') return
      const target = targets[Number(answer || '1') - 1]
      if (target) return [target[0]]
    }
  } finally { input.close() }
}

function run(cmd, args, options) {
  const result = spawnSync(cmd, args, { stdio: 'inherit', ...options })
  if (result.error) throw result.error
  if (result.status !== 0) throw Error(cmd + ' ' + args.join(' ') + ' 没有正常完成。')
}

function npm(...args) {
  if (!windows) return run('npm', args)
  const cli = join(dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js')
  if (existsSync(cli)) return run(process.execPath, [cli, ...args])
  return run('npm.cmd', args, { shell: true })
}

function dependencies() {
  if (existsSync('node_modules/.bin/tsc') && existsSync('node_modules/@earendil-works/pi-agent-core/dist/index.js')) return
  console.log('首次运行，正在安装项目依赖…')
  npm('ci', '--no-fund', '--no-audit')
}

function prepareModels() {
  const check = (...args) => spawnSync(process.execPath, ['--env-file-if-exists=.env', 'scripts/check-voice.mjs', ...args],
    { stdio: 'inherit' }).status === 0
  // Both installers leave local conversation weights optional. Match the
  // shell installer's -s check so a zero-byte token file is repaired.
  const missing = !asrReady()
  if (windows) {
    if (missing || !existsSync('.local/llama/llama-server.exe') ||
        !existsSync('.local/speech/vits-melo-tts-zh_en/model.onnx') ||
        !existsSync('.local/speech/sherpa-onnx-paraformer-zh-small-2024-03-09/model.int8.onnx'))
      run(process.execPath, ['windows/setup-models.mjs'])
  } else if (process.platform === 'darwin') {
    if (missing || !existsSync('.local/llama/llama-server') || !check('model')) npm('run', 'models')
    if (!check()) console.warn('中文暂用字幕。请运行 npm run voice:status 查看语音依赖。')
  }
}

export function stale(root = '.') {
  const distIndex = join(root, 'dist/index.html')
  if (!existsSync(distIndex)) return true
  const stamp = statSync(distIndex).mtimeMs
  const newer = path => {
    const info = statSync(path, { throwIfNoEntry: false })
    return Boolean(info?.isFile() && info.mtimeMs > stamp)
  }
  // A deletion or rename updates only the containing directory's mtime; the
  // remaining child files can all be older than dist/index.html.
  const changed = dir => {
    const info = statSync(dir, { throwIfNoEntry: false })
    if (!info?.isDirectory()) return false
    if (info.mtimeMs > stamp) return true
    return readdirSync(dir, { withFileTypes: true }).some(entry => {
      if (entry.name === '.DS_Store') return false
      const path = join(dir, entry.name)
      return entry.isDirectory() ? changed(path) : entry.isFile() && newer(path)
    })
  }
  return ['index.html', 'vite.config.mjs', 'package-lock.json'].some(name => newer(join(root, name))) ||
    ['src', 'shared', 'studio/engine', 'public', 'assets/scenes', 'assets/mates']
      .some(name => changed(join(root, name)))
}

// Reusing an already-running service must not hide missing/stale dist from
// Quest, LAN or PCVR players. The build itself never signals or restarts that
// service. Plain desktop dev stays source-only and never builds.
export function buildRequired({
  dev = false,
  lan = false,
  quest = false,
  pcvr = false,
  reusedGame = false,
  dirty = stale(),
  distPresent = existsSync(join(root, 'dist/index.html')),
} = {}) {
  const missing = !distPresent
  // Device browsers always read dist/, even if the desktop session reuses Vite.
  if (quest || lan || pcvr) return dirty || missing
  // Reusing a running desktop service must not restart it. A desktop-only Vite
  // session does not need dist/, and stale builds only warn for a running game.
  if (reusedGame || dev) return false
  return dirty || missing
}

export function launchBuildPlan({
  mode = '--game',
  lan = false,
  hasGame = false,
  dirty = stale(),
  distPresent = existsSync(join(root, 'dist/index.html')),
} = {}) {
  const dev = mode === '--dev'
  const quest = mode === '--quest'
  const pcvr = mode === '--pcvr'
  return {
    dev,
    build: buildRequired({ dev, lan, quest, pcvr, reusedGame: hasGame, dirty, distPresent }),
  }
}

export function targetGameAddress({ editor = false, port = process.env.PORT } = {}) {
  try {
    return gameAddress(port)
  } catch (error) {
    if (editor) return null
    throw error
  }
}

function show(label, target, open, env = process.env) {
  console.log(label + '  ' + target)
  if (!open) return
  const options = { env, stdio: 'ignore', detached: true }
  // cmd /s strips the outer quotes. Keep the URL quoted to preserve PCVR's &.
  const browser = windows
    ? spawn('cmd.exe', ['/d', '/s', '/c', '"start "" "' + target + '""'],
        { ...options, windowsVerbatimArguments: true, windowsHide: true })
    : spawn(process.platform === 'darwin' ? '/usr/bin/open' : 'xdg-open', [target], options)
  browser.on('error', () => console.warn('请手动打开上面的地址。'))
  browser.unref()
}

async function launch({ mode, lan, open, models }) {
  if (mode === '--engine') {
    dependencies()
    const { browse } = await import('../studio/engine/cli.mjs')
    const { workspace } = await import('../studio/engine/files.mjs')
    const server = browse(workspace(root, { autoSeedBlankMap: true }))
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    return show('潮间 · 制作引擎', 'http://127.0.0.1:' + server.address().port + '/', open)
  }

  const editor = mode === '--console' || mode === '--vr-ui'
  // Editors must still open when PORT is invalid or reserved for another test
  // surface. Game launch keeps gameAddress() validation and propagates it.
  const url = targetGameAddress({ editor })
  const game = url ? await probeGame(url).catch(error => {
    if (!editor) throw error
    console.warn(error.message + ' 将独立打开本工程的控制台。')
    return null
  }) : null
  if (editor) {
    let target
    if (game) target = await gameEditor(url)
    else {
      dependencies()
      const { gameConsole } = await import('./mate-console.mjs')
      const consolePlan = consolePortPlan({ standalone: true })
      const getEditor = gameConsole(consolePlan)
      target = await getEditor()
    }
    if (!target) throw Error('未能确认游戏的 Mate 控制台，请检查本机控制台端口。')
    console.log(game ? '已连接本项目游戏。' : '仅编辑配置，未启动游戏。要在头显对话，请从「启动潮间」选择「连接 Quest」。')
    return show('潮间 · Mate 控制台', target + (mode === '--vr-ui' ? '#vr-ui' : ''), open)
  }

  const dev = mode === '--dev'
  if (dev && game && !game.dev) throw Error('当前端口已运行构建版。请换用其他 PORT，或保存进度并关闭原服务后再开发。')
  const pcvr = mode === '--pcvr' && await import('../windows/pcvr.mjs')
  if (pcvr) pcvr.requireMap()
  const dirty = stale()
  const buildPlan = launchBuildPlan({ mode, lan, hasGame: Boolean(game), dirty })
  if (!game || pcvr || mode === '--quest') {
    dependencies()
    if (!game && models) prepareModels()
    if (pcvr) run(process.execPath, ['server/vista/prepare.mjs', '--verify'])
    else if ((!dev || lan) && mode !== '--home' && existsSync('.work/kaze/town/map.json'))
      run(process.execPath, ['server/vista/prepare.mjs', '--optional'])
  }
  // This one build step is outside the new/reused service branch. It never
  // signals, restarts or opens a connection to an already-running service.
  if (buildPlan.build) {
    if (game) console.warn('复用服务时检测到设备构建产物缺失或过期，正在补齐 dist/；不会重启当前服务。')
    npm('run', 'build')
  } else if (game && !game.dev && dirty) {
    console.warn('游戏源码已更新。请运行 npm run build 后刷新页面，或改用「前端开发」。')
  }
  if (mode === '--quest') {
    const { connectQuest } = await import('../scripts/quest.mjs')
    return connectQuest({ start: !game, open })
  }

  const browserEnv = { ...process.env }
  let active = game
  if (!active) {
    console.log('按 Control + C 关闭潮间，结束后最近的对话会消失。')
    if (existsSync('.env')) process.loadEnvFile('.env')
    // Start in this terminal. No detached poller, orphaned server or lost Ctrl+C.
    process.argv = [process.execPath, resolve('server/start.mjs'), ...(dev ? ['--dev'] : []), ...(lan ? ['--lan'] : [])]
    const { ready } = await import('./start.mjs')
    active = await ready
  } else if (lan) {
    console.log('游戏已在运行。请在游戏连接设置中检查或开启局域网。')
  }
  const target = pcvr ? await pcvr.pcvrURL(url, active.town) :
    url + (active.town && mode !== '--home' ? '?town=1' : '')
  if (pcvr) console.log('请用 Link 连接头显，在电脑 Chrome 点 VR。')
  show((game ? '复用潮间' : '进入潮间') + (active.dev ? ' · 前端开发' : ''), target, open, browserEnv)
}

export async function main() {
  try {
    process.chdir(root)
    const [major, minor] = process.versions.node.split('.').map(Number)
    if (major < 22 || (major === 22 && minor < 19)) throw Error('请先安装 Node.js 24 LTS（至少 22.19）。')
    let args = process.argv.slice(2)
    if (args.includes('--help') || args.includes('-h')) {
      console.log('npm run launch -- [启动目标] [选项]\n')
      for (const [flag, title] of choices()) console.log('  ' + flag.padEnd(15) + title)
      console.log('  --vr-ui        打开控制台的 VR 界面\n\n选项  --no-open 不自动打开浏览器，--skip-models 跳过模型安装，--lan 为电脑游戏开启局域网')
      return
    }
    if (!args.length && process.stdin.isTTY && process.stdout.isTTY) args = await menu()
    if (!args) return
    const options = parseLaunch(args)
    if (windows) Object.assign(process.env, (await import('../windows/environment.mjs')).windowsEnvironment())
    // Do not pass model credentials from .env to installers or the browser.
    if (existsSync('.env')) {
      const settings = parseEnv(readFileSync('.env', 'utf8'))
      for (const key of ['PORT', 'MATE_CONSOLE_PORT']) {
        if (settings[key]) process.env[key] ??= settings[key]
      }
    }
    await launch(options)
  } catch (error) {
    console.error('启动未完成。' + error.message)
    process.exit(1)
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main()
