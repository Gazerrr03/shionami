// Terminal only. No HTTP route can execute adb. The site sees no serial
// numbers and a paired headset has no access to the owner's port.
import { execFileSync, spawn } from 'node:child_process'
import { homedir } from 'node:os'
import { delimiter, join } from 'node:path'
import { gameAddress, probeGame } from '../server/launch-check.mjs'
import { setTimeout as delay } from 'node:timers/promises'
import { pathToFileURL } from 'node:url'

const address = 'http://localhost:5174'
const sdk = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT ||
  (process.platform === 'win32' ? join(process.env.LOCALAPPDATA || homedir(), 'Android', 'Sdk') : join(homedir(), 'Library/Android/sdk'))
// Finder can omit the SDK and Homebrew's private tools path.
const search = [
  process.env.PATH,
  join(sdk, 'platform-tools'),
  ...(process.platform === 'darwin' ? [
    '/opt/homebrew/share/android-commandlinetools/platform-tools',
    '/usr/local/share/android-commandlinetools/platform-tools',
  ] : []),
].filter(Boolean).join(delimiter)

function adb(...args) {
  // In particular, don't pass model credentials or an alternate ADB server.
  // On macOS, ADB 37.x's default libusb backend can drop large 17+ MB reverse
  // transfers (AdbUsbConnection: write terminated); disable libusb on darwin.
  return execFileSync('adb', args, {
    env: {
      HOME: homedir(), PATH: search,
      ...(process.platform === 'darwin' ? { ADB_LIBUSB: '0' } : {}),
      ...(process.platform === 'win32' ? { SystemRoot: process.env.SystemRoot, USERPROFILE: homedir() } : {}),
    },
    encoding: 'utf8',
    stdio: 'pipe',
    timeout: 6000,
  }).trim()
}

export async function waitForUsb(run = adb, stop = () => false, log = console.log, pause = delay) {
  // Establish no mapping while the device is waiting for a local confirmation.
  // If there is no USB device, let the user use the manual Chrome route.
  for (let i = 0; i < 90 && !stop(); i++) {
    try {
      run('-d', 'get-state')
      return
    } catch (error) {
      if (!String(error.stderr).includes('unauthorized')) return
      if (i === 0) log('请戴上头显，确认这台电脑的 USB 调试请求。正在等待头显回应…')
      await pause(1000)
    }
  }
}

export function forward(run = adb, log = console.log, purpose = 'play', open = true) {
  // The isolated graphics check has its own port, never the owner API.
  const port = purpose === 'check' ? 5175 : 5174
  const socket = 'tcp:' + port
  const page = 'http://localhost:' + port + (purpose === 'town' ? '/?town=1' : '/')
  let target
  try {
    const serial = run('-d', 'get-serialno')
    if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(serial) || serial === 'unknown') throw Error()
    target = (...args) => run('-s', serial, ...args)
    const model = target('shell', 'getprop', 'ro.product.model')
    if (!/^Quest (3|3S)$/i.test(model.trim())) {
      log('未确认接入的是 Quest 3 或 3S，没有更改端口。')
      return
    }
  } catch (e) {
    log(
      e.code === 'ENOENT'
        ? '没有找到 ADB。可以用 Chrome 手动连接。'
        : '请只接一台自己的 Quest，用数据线连接并在头显里确认 USB 调试。',
    )
    return
  }
  const matches = () => target('reverse', '--list').split('\n')
    .some(row => row.trim().split(/\s+/).slice(-2).join(' ') === socket + ' ' + socket)
  let reuse = false
  try {
    target('reverse', '--no-rebind', socket, socket)
  } catch {
    // A second launch can safely reopen the same game without owning the
    // other launcher's route. Never rebind an unknown or different mapping.
    try { reuse = matches() } catch {}
    if (!reuse) {
      log('没有新建转发。请检查头显的 ' + port + ' 是否已被占用，已有设置会保留。')
      return
    }
  }
  log(reuse ? '沿用头显已有的 ' + port + ' 连接。' : '已将头显的 ' + port + ' 连接到这台电脑。')
  if (open) {
    try {
      const result = target('shell', 'am', 'start', '-a', 'android.intent.action.VIEW', '-d', page)
      if (/^Error:/m.test(result)) throw Error()
    } catch {
      log('请在头显浏览器手动打开 ' + page)
    }
  }
  return () => {
    if (reuse) return
    try {
      if (matches()) target('reverse', '--remove', socket)
    } catch {
      log('无法核对转发状态。请在设备重新接入后检查 adb -d reverse --list。')
    }
  }
}

async function owner(action, watching = false) {
  const url = gameAddress()
  if (!watching && !await probeGame(url)) throw Error('请先启动潮间。')
  const response = await fetch(url + 'api/devices', {
    redirect: 'error',
    headers: { 'X-Mate': '1', ...(action && { 'X-Link': action }) },
    method: action ? 'POST' : 'GET',
    signal: AbortSignal.timeout(3500),
  })
  if (!response.ok) throw Error('本机设备连接不可用，请检查 5173 和 5174 端口。')
  return { ...await response.json(), town: response.headers.get('X-Shionami-Map') === 'kazemachi' }
}

export async function connectQuest({ start, open }) {
  const child = start
    ? spawn(process.execPath, ['--env-file-if-exists=.env', 'server/start.mjs'], { stdio: 'inherit' })
    : null
  let stopping = false,
    ownCode,
    undo
  const stop = () => {
    stopping = true
  }
  for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(sig, stop)
  child?.once('exit', stop)
  try {
    let state
    for (let i = 0; i < 60 && !stopping; i++) {
      try {
        state = await owner()
        break
      } catch (error) {
        if (!child) throw error
        await delay(250)
      }
    }
    if (stopping) {
      if (child?.exitCode) throw Error('潮间启动失败，请检查上方提示。')
      return
    }
    if (state?.enabled === false) {
      state = await owner('usb')
      if (state.usb) ownCode = state.code
    }
    if (!state?.enabled) throw Error('请先启动潮间。')
    if (!state.usb) throw Error('家庭 Wi-Fi 连接正在使用。要改用 USB，请在电脑的连接设置中先关闭它。')
    if (state.address !== address || !/^\d{8}$/.test(state.code))
      throw Error('没有找到潮间的 USB 配对页。')
    if (stopping) return
    await waitForUsb(adb, () => stopping)
    if (stopping) return
    const current = await owner()
    if (current.code !== state.code) return
    undo = forward(adb, console.log, current.town ? 'town' : 'play', open)
    if (!undo)
      console.log(
        '在电脑的 Chrome 打开 chrome://inspect/#devices，设置 Port forwarding，设备端填 5174，目标填 localhost:5174。手动转发用完请自行移除。',
      )
    console.log('头显浏览器地址  ' + address + (current.town ? '/?town=1' : '/') + '\n本次配对码  ' + state.code)
    console.log('保持这个窗口打开，用完在这里按 Control + C。')
    if (!ownCode) console.log('沿用已开启的 USB 配对，用完请在电脑页面关闭它。')
    let watching = true
    while (!stopping) {
      await delay(1000)
      if (stopping || !watching) continue
      const active = await owner(undefined, true).catch(() => null)
      if (!active && child) continue
      if (active?.code !== state.code) {
        undo?.()
        undo = ownCode = undefined
        if (!child) break
        watching = false
        console.log('本次 USB 配对已结束。电脑上的小屋仍在运行，按 Control + C 关闭它。')
      }
    }
  } finally {
    undo?.()
    if (ownCode && !child) {
      if ((await owner().catch(() => null))?.code === ownCode) await owner('close')
    }
    child?.kill()
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  connectQuest({ start: process.argv.includes('--start'), open: !process.argv.includes('--no-open') }).catch((e) => {
    console.error(e.message === 'fetch failed' ? '没有连上潮间的电脑服务。' : e.message)
    process.exitCode = 1
  })
