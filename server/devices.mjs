// Device access is opt-in. A listening socket, code and cookies share a lifetime.
import { createServer } from 'node:https'
import { createServer as localServer } from 'node:http'
import { randomBytes, randomInt, X509Certificate } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, chmodSync } from 'node:fs'
import { networkInterfaces } from 'node:os'
import { execFileSync } from 'node:child_process'
import { once } from 'node:events'
import { isIPv4 } from 'node:net'

const privateV4 = /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/
function address(preview) {
  // Tests must never bind to Wi-Fi even when a machine has an active LAN.
  if (preview) return '127.0.0.1'
  const adapters = Object.entries(networkInterfaces()).filter(([name]) => /^(en|wl|eth)/.test(name))
  const ip =
    process.env.LAN_IP ||
    adapters
      .flatMap(([, v]) => v)
      .find((a) => a?.family === 'IPv4' && !a.internal && privateV4.test(a.address))?.address
  if (!ip || !isIPv4(ip) || !privateV4.test(ip)) throw Error('没有可用的本地网络')
  return ip
}

function certificate(ip, preview) {
  const folder = preview ? '.work' : '.local'
  mkdirSync(folder, { recursive: true, mode: 0o700 })
  const base = folder + '/home-' + ip
  const key = base + '.key',
    cert = base + '.crt'
  const valid =
    existsSync(cert) &&
    existsSync(key) &&
    Date.parse(new X509Certificate(readFileSync(cert)).validTo) > Date.now() + 86400e3
  if (!valid) {
    execFileSync(
      'openssl',
      [
        'req',
        '-newkey',
        'rsa:2048',
        '-nodes',
        '-x509',
        '-days',
        '30',
        '-subj',
        '/CN=' + ip,
        '-addext',
        'subjectAltName=IP:' + ip,
        '-keyout',
        key,
        '-out',
        cert,
      ],
      { stdio: 'ignore' },
    )
    chmodSync(key, 0o600)
  }
  return { key: readFileSync(key), cert: readFileSync(cert) }
}

function session(code) {
  const failures = new Map()
  const cookie = 'mate=' + randomBytes(27).toString('hex')
  return (req, res, path) => {
    const reject = (status) => {
      res.writeHead(status)
      res.end()
      return false
    }
    if (path === '/api/devices') return reject(403)
    if (path === '/api/pair' && req.method === 'POST') {
      const peer = req.socket.remoteAddress
      const tries = (failures.get(peer) || []).filter((t) => Date.now() - t < 60000)
      if (tries.length >= 5) return reject(429)
      if (req.headers['x-code'] !== code) {
        failures.set(peer, [...tries, Date.now()])
        return reject(401)
      }
      failures.delete(peer)
      res.setHeader('Set-Cookie', cookie + '; Secure; HttpOnly; SameSite=Strict; Path=/api/')
      res.end('{}')
      return false
    }
    return req.headers.cookie?.split(/; */).includes(cookie) || reject(401)
  }
}

export function devices(serve, preview) {
  let listener,
    info,
    changing = false
  async function toggle(enabled) {
    if (changing) throw Error('正在更新连接')
    changing = true
    try {
      if (enabled && !listener) {
        if (!existsSync('dist/index.html')) throw Error('请先运行 npm run build')
        const usb = enabled === 'usb'
        const ip = usb ? '127.0.0.1' : address(preview)
        const port = Number((preview && process.env.PREVIEW_TLS_PORT) || (usb ? 5174 : 8443))
        const host = (usb ? 'localhost' : ip) + ':' + port
        const code = String(randomInt(10000000, 100000000))
        const guard = session(code)
        const tls = usb ? null : certificate(ip, preview)
        const server = tls
          ? createServer(tls, serve([host], guard))
          : localServer(serve([host], guard, null, 'http'))
        server.listen(port, ip)
        await once(server, 'listening')
        listener = server
        info = { enabled: true, usb, address: (usb ? 'http://' : 'https://') + host, code }
        console.log(
          (usb ? '仅 USB 端口转发 ' : '同一 Wi-Fi 中用 Quest 或手机打开 ') +
            info.address +
            '  本次配对码 ' +
            code,
        )
        if (tls) {
          info.fingerprint = new X509Certificate(tls.cert).fingerprint256
          console.log('本次自签名证书 SHA-256 ' + info.fingerprint)
        }
      }
      if (enabled === false && listener) {
        const stopped = once(listener, 'close')
        listener.close()
        listener.closeAllConnections()
        await stopped
        listener = info = undefined
        console.log('设备连接已关闭，旧的配对码和登录状态已作废。')
      }
    } finally {
      changing = false
    }
  }
  async function route(req, res) {
    try {
      if (req.method === 'POST') {
        const action = req.headers['x-link']
        if (!['open', 'usb', 'close'].includes(action)) {
          res.writeHead(400).end()
          return
        }
        await toggle(action === 'usb' ? 'usb' : action === 'open')
      } else if (req.method !== 'GET') {
        res.writeHead(405).end()
        return
      }
      res.setHeader('Content-Type', 'application/json; charset=utf-8')
      res.end(JSON.stringify(info || { enabled: false }))
    } catch {
      res.writeHead(503).end()
    }
  }
  return { route, toggle }
}
