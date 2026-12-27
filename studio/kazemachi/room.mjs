// Keep one owner of the resident journal, including the in-memory conversation.
// Only the play launcher opts in. No provider, local path or key reaches the map.
import { request } from 'node:http'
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
  async function health() {
    try {
      const response = await fetch('http://127.0.0.1:' + port + '/api/health', {
        headers: { 'X-Mate': '1' }, signal: AbortSignal.timeout(1500), redirect: 'error',
      })
      return response.ok && response.headers.get('x-shionami-town') === '1' && await response.text() === 'shionami'
        ? 'ready' : 'other'
    } catch (error) {
      return error.cause?.code === 'ECONNREFUSED' ? 'closed' : 'other'
    }
  }
  const current = await health()
  if (current === 'ready') return bridge
  if (current === 'other') throw Error('本机端口已占用或小屋版本较旧，请关闭旧版小屋后重新打开風待町。')
  const child = spawn(process.execPath, ['--env-file-if-exists=.env',
    fileURLToPath(new URL('../../server/start.mjs', import.meta.url)), '--with-town'],
  { stdio: 'inherit', env: { ...process.env, PORT: String(port) } })
  const stop = () => { if (child.exitCode === null && !child.killed) child.kill() }
  process.once('exit', stop)
  for (let i = 0; i < 80 && child.exitCode === null; i++) {
    await delay(150)
    if (await health() === 'ready') return bridge
  }
  stop()
  throw Error('小屋服务启动失败，请检查本机模型与存档设置。')
}
