import { existsSync } from 'node:fs'
import { networkInterfaces } from 'node:os'
import { join } from 'node:path'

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

export function windowsEnvironment() {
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
  env.PATH = env.PATH || env.Path || ''
  env.Path = env.PATH
  if (!env.LAN_IP) env.LAN_IP = lanAddress()
  // 有些脚本读 HOME，Windows 上没有这个变量，用用户目录顶上。
  if (!env.HOME) env.HOME = env.USERPROFILE || ''
  return env
}
