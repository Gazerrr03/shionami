// Windows 启动入口：对应项目根目录的 启动潮间.command（zsh）。
// 只依赖 Node 和 Windows 10 自带的命令（npm / curl / tar / start），
// 不需要 WSL、Git Bash、PowerShell 执行策略或 Homebrew。
//
// 这个文件属于"可热插拔"的 Windows 层：删掉 windows/ 目录、
// 再把 server/model.mjs 里那几行 win32 分支改回去，项目就完全恢复原样。
import { pcvrURL, requireMap } from './pcvr.mjs'
import { spawn, spawnSync } from 'node:child_process'
import { existsSync, readdirSync, statSync } from 'node:fs'
import { networkInterfaces } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { setTimeout as delay } from 'node:timers/promises'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
process.chdir(root)

const argv = process.argv.slice(2)
const has = (flag) => argv.includes(flag)
const port = Number(process.env.PORT || 5173)
const url = 'http://127.0.0.1:' + port + '/'
// 只截下 Windows 专用的开关，其余参数原样交给 server/start.mjs（例如 --lan）。
let playerURL = url
const own = new Set(['--home', '--pcvr', '--quest', '--no-open', '--skip-models', '--open-later'])
const passthrough = argv.filter((arg) => !own.has(arg))

if (process.platform !== 'win32') {
  console.error('windows/start.mjs 只在 Windows 上使用。Mac 请双击项目根目录的 启动潮间.command。')
  process.exit(1)
}

const [major, minor] = process.versions.node.split('.').map(Number)
if (major < 22 || (major === 22 && minor < 19)) {
  console.error('请先安装 Node.js 24 LTS（至少 22.19），然后重新打开潮间。')
  process.exit(1)
}

function run(command, args, options = {}) {
  const done = spawnSync(command, args, { stdio: 'inherit', ...options })
  if (done.error) throw done.error
  if (done.status !== 0) throw Error(command + ' 没有正常完成')
  return done
}

const npmCli = join(dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js')
function npm(args) {
  // 直接跑 npm 自己的 js，避免 .cmd 批处理在 spawn 里的引号问题；
  // 找不到时退回 PATH 里的 npm。
  if (existsSync(npmCli)) return run(process.execPath, [npmCli, ...args])
  return run('npm.cmd', args, { shell: true })
}

async function ready(ms = 2000) {
  let hasMap
  try {
    const response = await fetch(url + 'api/health', {
      headers: { 'X-Mate': '1' },
      redirect: 'error',
      signal: AbortSignal.timeout(ms),
    })
    if (!response.ok || (await response.text()) !== 'shionami') return false
    hasMap = response.headers.get('X-Shionami-Map') === 'kazemachi'
  } catch {
    return false
  }
  if (has('--pcvr')) {
    try { playerURL = await pcvrURL(url, hasMap) }
    catch (error) { console.error(error.message); process.exit(1) }
  } else if (!has('--home') && hasMap) playerURL = url + '?town=1'
  return true
}

function open(target) {
  // /s strips the outer quotes. Keep the empty title and the complete
  // loopback URL quoted so cmd cannot split the PC VR query at '&'.
  spawn('cmd.exe', ['/d', '/s', '/c', `"start "" "${target}""`], {
    windowsVerbatimArguments: true,
    windowsHide: true,
    detached: true,
    stdio: 'ignore',
  }).unref()
}

function newest(dir) {
  let stamp = 0
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === '.DS_Store') continue
    const path = join(dir, entry.name)
    if (entry.isDirectory()) stamp = Math.max(stamp, newest(path))
    else if (entry.isFile()) stamp = Math.max(stamp, statSync(path).mtimeMs)
  }
  return stamp
}

function stale() {
  if (!existsSync('dist/index.html')) return true
  const stamp = statSync('dist/index.html').mtimeMs
  if (['src', 'shared', 'studio/engine', 'public', 'assets/scenes', 'assets/mates'].some((dir) => newest(dir) > stamp)) return true
  return ['index.html', 'vite.config.mjs', 'package-lock.json'].some(
    (file) => statSync(file).mtimeMs > stamp,
  )
}

function modelsMissing() {
  // 默认不含 Qwen 对话权重（不下载默认本地对话模型），只检查语音模型和 llama.cpp 运行时。
  return (
    !existsSync('.local/speech/vits-melo-tts-zh_en/model.onnx') ||
    !existsSync('.local/speech/sherpa-onnx-zipformer-ctc-zh-int8-2025-07-03/model.int8.onnx') ||
    !existsSync('.local/speech/sherpa-onnx-paraformer-zh-small-2024-03-09/model.int8.onnx') ||
    !existsSync('.local/llama/llama-server.exe')
  )
}

function hasAdb(env) {
  return (env.PATH || '').split(';').some((dir) => dir && existsSync(join(dir, 'adb.exe')))
}

function lanAddress() {
  // devices.mjs 只认 macOS 的 en*/wl*/eth* 网卡名，Windows 上叫「WLAN」「以太网」，
  // 所以这里直接挑一个私有地址写进 LAN_IP（它本来就支持这个变量）。
  const private4 = /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/
  const virtual = /vEthernet|Loopback|Bluetooth|VMware|VirtualBox|Hyper-V|WSL|Docker|Tailscale|ZeroTier|TAP|VPN/i
  const likely = /Wi-?Fi|WLAN|Ethernet|以太网|无线/i
  const adapters = Object.entries(networkInterfaces())
    .filter(([name]) => !virtual.test(name))
    .flatMap(([, list]) => list || [])
    .filter((item) => item && item.family === 'IPv4' && !item.internal && private4.test(item.address))
  const preferred = Object.entries(networkInterfaces())
    .filter(([name]) => likely.test(name))
    .flatMap(([, list]) => list || [])
    .find((item) => item && item.family === 'IPv4' && !item.internal && private4.test(item.address))
  return preferred?.address || adapters[0]?.address || ''
}

function environment() {
  const env = { ...process.env }
  const path = (env.PATH || env.Path || '').split(';').filter(Boolean)
  const extra = []
  const programFiles = env.ProgramFiles || 'C:\\Program Files'
  const hasTool = (name, dirs) => dirs.some((dir) => existsSync(join(dir, name)))

  // 开启「同一 Wi-Fi 连接」时 devices.mjs 会调用 openssl 签自签名证书。
  // Git for Windows 自带一份，提前放进 PATH 就不用另装 OpenSSL。
  if (!hasTool('openssl.exe', path)) {
    const openssl = [
      join(programFiles, 'Git', 'usr', 'bin'),
      join(programFiles, 'OpenSSL-Win64', 'bin'),
      join(programFiles, 'OpenSSL-Win32', 'bin'),
    ].find((dir) => hasTool('openssl.exe', [dir]))
    if (openssl) extra.push(openssl)
  }

  // Quest 的 USB 转发要用 adb；找到平台工具就补进 PATH。
  const adb = [env.ANDROID_HOME, env.ANDROID_SDK_ROOT, join(env.LOCALAPPDATA || '', 'Android', 'Sdk')]
    .filter(Boolean)
    .map((dir) => join(dir, 'platform-tools'))
    .find((dir) => hasTool('adb.exe', [dir]))
  if (adb) extra.push(adb)

  if (extra.length) env.PATH = [...extra, ...path].join(';')
  env.Path = env.PATH
  if (!env.LAN_IP) env.LAN_IP = lanAddress()
  // 有些脚本读 HOME，Windows 上没有这个变量，用用户目录顶上。
  if (!env.HOME) env.HOME = env.USERPROFILE || ''
  return env
}

const env = environment()
const canOpen = !has('--no-open')
function dependencies() {
  if (!existsSync('node_modules/.bin/tsc')) {
    console.log('首次运行，正在安装项目依赖…')
    npm(['ci', '--no-fund', '--no-audit'])
  }
}
if (has('--pcvr') && !has('--open-later')) {
  try {
    if (has('--home') || has('--quest')) throw Error('PC VR 与小屋或头显独立运行入口不能同时选择。')
    requireMap()
    dependencies()
    run(process.execPath, ['server/vista/prepare.mjs', '--verify'])
    if (stale()) npm(['run', 'build'])
    console.log('请用 Link 连接头显，在电脑 Chrome 点 VR。可在腕表「设置 → 画面检测」核对 PC 原精度、Vista 和双眼输出。')
  } catch (err) {
    console.error(err.message)
    process.exit(1)
  }
}

// 由主进程 fork 出来的小助手：等服务起来再打开浏览器，这样服务本身可以前台占用终端。
if (has('--open-later')) {
  for (let i = 0; i < 60; i++) {
    if (await ready()) {
      open(playerURL)
      process.exit(0)
    }
    await delay(250)
  }
  process.exit(1)
}

if (await ready()) {
  if (has('--quest')) {
    console.log('潮间已经打开，直接把 Quest 连过来。')
    process.exit(run(process.execPath, ['scripts/quest.mjs'], { env }).status ?? 0)
  }
  console.log('潮间已经打开  ' + playerURL)
  if (canOpen) open(playerURL)
  process.exit(0)
}

try {
  dependencies()
  if (modelsMissing()) {
    if (has('--skip-models')) {
      console.log('缺少本机语音模型，本次先不下载（--skip-models）。')
      console.log('之后可以运行 node windows\\setup-models.mjs 补上。')
    } else {
      console.log('首次运行，正在下载本机语音/识别模型（默认不含 Qwen 对话权重），请保持联网。')
      run(process.execPath, ['windows/setup-models.mjs'], { env })
    }
  }
  if (stale()) {
    console.log('正在准备潮间…')
    npm(['run', 'build'])
  }
  if (!has('--home') && !has('--pcvr') && existsSync('.work/kaze/town/map.json')) {
    run(process.execPath, ['server/vista/prepare.mjs', '--optional'])
  }
  if (has('--quest')) {
    if (!hasAdb(env)) {
      console.log('没有找到 adb（Android SDK platform-tools）。没有它也能连：')
      console.log('按下面提示在 Chrome 里手动把头显的 5174 转发到本机 5174。')
    }
    // quest.mjs 会自己拉起服务并常驻，Ctrl+C 结束是正常退出，不算失败。
    const done = spawnSync(process.execPath, ['scripts/quest.mjs', '--start'], {
      stdio: 'inherit',
      env,
    })
    process.exit(done.status ?? 0)
  }
} catch (error) {
  // 装依赖、下模型、构建任一步失败都停在这里，别带着半套文件去起服务。
  console.error('启动没有走完：' + (error?.message || error))
  console.error('处理完再双击 ' + (has('--pcvr') ? '启动PCVR.cmd' : '启动潮间.cmd') + '，已经下载的部分会接着用。')
  process.exit(1)
}

console.log('按 Control + C 关闭潮间，结束后最近的对话会消失。')
const server = spawn(
  process.execPath,
  ['--env-file-if-exists=.env', 'server/start.mjs', ...passthrough],
  { stdio: 'inherit', env },
)
if (canOpen) {
  spawn(process.execPath, [fileURLToPath(import.meta.url), '--open-later', ...argv.filter(a => a === '--home' || a === '--pcvr')], {
    detached: true,
    stdio: has('--pcvr') ? ['ignore', 'inherit', 'inherit'] : 'ignore',
  }).unref()
}
// Ctrl+C 会同时送到这个终端里的服务进程；这里只等它自己收尾，不抢先杀掉。
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => {})
server.on('exit', (code) => process.exit(code ?? 0))
