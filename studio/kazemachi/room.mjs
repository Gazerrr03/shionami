// Keep one owner of the resident journal, including the in-memory conversation.
// Only the play launcher opts in. No provider, local path or key reaches the map.
import { request } from 'node:http'
import { gameAddress, probeGame } from '../../server/launch-check.mjs'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { setTimeout as delay } from 'node:timers/promises'

const read = new Set(['/api/state', '/api/changes'])
const write = new Set(['/api/talk', '/api/express', '/api/dialogue', '/api/event',
  '/api/star', '/api/hear', '/api/hear-preview', '/api/say'])

export function roomBridge(port) {
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error('小屋端口无效')
  const host = '127.0.0.1'
  return (req, res, path) => {
    if (!read.has(path) && !write.has(path)) return false
    const fail = code => {
      if (res.headersSent) return res.destroy()
      res.writeHead(code, { 'Content-Type': 'application/json' })
      res.end('{}')
    }
    if (req.headers['x-mate'] !== '1') fail(403)
    else if (req.method !== (read.has(path) ? 'GET' : 'POST')) fail(405)
    else {
      const headers = { 'x-mate': '1' }
      for (const key of ['x-frame', 'x-stream', 'x-mate-version']) {
        if (req.headers[key] !== undefined) headers[key] = req.headers[key]
      }
      const upstream = request({ host, port, path, method: req.method, headers }, reply => {
        res.writeHead(reply.statusCode, { 'Content-Type': reply.headers['content-type'] || 'application/json' })
        reply.on('error', () => res.destroy())
        reply.pipe(res)
      })
      upstream.on('error', () => { if (!res.destroyed) fail(503) })
      res.on('close', () => upstream.destroy())
      req.on('error', () => upstream.destroy())
      req.pipe(upstream)
    }
    return true
  }
}

export async function connectRoom(port) {
  const bridge = roomBridge(port)
  const health = () => probeGame(gameAddress(port), { allowTown: true })
  if (await health()) return bridge
  const child = spawn(process.execPath, ['--env-file-if-exists=.env',
    fileURLToPath(new URL('../../server/start.mjs', import.meta.url)), '--with-town'],
  { stdio: 'inherit', env: { ...process.env, PORT: String(port) } })
  const stop = () => { if (child.exitCode === null && !child.killed) child.kill() }
  process.once('exit', stop)
  for (let i = 0; i < 80 && child.exitCode === null; i++) {
    await delay(150)
    if (await health().catch(() => null)) return bridge
  }
  stop()
  throw Error('小屋服务启动失败，请检查本机模型与存档设置。')
}
