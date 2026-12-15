import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { createHash, X509Certificate } from 'node:crypto'
import { readFileSync, rmSync } from 'node:fs'
import { request } from 'node:https'
import { createServer } from 'node:net'
import assert from 'node:assert/strict'

async function freePort() {
  const server = createServer().listen(0, '127.0.0.1')
  await once(server, 'listening')
  const { port } = server.address()
  await new Promise((resolve) => server.close(resolve))
  return port
}

// A disposable save slot. Never read the user's model key, notes or microphone.
export async function preview({ secure = true, dev = false, graphics = false } = {}) {
  const port = await freePort()
  const tlsPort = await freePort()
  const child = spawn(
    process.execPath,
    [
      'server/start.mjs',
      '--preview',
      ...(process.env.TEST_STAGED === '1' ? ['--staged'] : []),
      ...(secure ? ['--lan'] : []),
      ...(dev ? ['--dev'] : []),
      ...(graphics ? ['--graphics-only'] : []),
    ],
    {
      env: {
        PATH: process.env.PATH,
        HOME: process.env.HOME,
        SHIONAMI_VOICE_DIR: process.env.SHIONAMI_VOICE_DIR,
        HF_HOME: process.env.HF_HOME,
        HF_HUB_CACHE: process.env.HF_HUB_CACHE,
        PORT: String(port),
        PREVIEW_TLS_PORT: String(tlsPort),
        COMPANION_SIZE: process.env.TEST_MODEL_SIZE || '',
        COMPANION_LOCAL: '1',
        LAN_IP: '127.0.0.1',
      },
      stdio: ['ignore', 'pipe', 'inherit'],
    },
  )
  const local = 'http://127.0.0.1:' + port
  const remote = 'https://127.0.0.1:' + tlsPort
  const stop = () => {
    if (child.exitCode === null) child.kill()
  }
  process.on('exit', stop)
  let log = ''
  const code = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      stop()
      reject(Error('preview timeout'))
    }, 30000)
    child.once('exit', () => {
      clearTimeout(timer)
      reject(Error('preview closed before startup'))
    })
    child.stdout.on('data', (chunk) => {
      log += chunk
      const pin = log.match(/配对码 (\d{8})/)
      if (log.includes(local) && (!secure || pin)) {
        clearTimeout(timer)
        resolve(pin?.[1])
      }
    })
  })
  const ca = secure ? readFileSync('.work/home-127.0.0.1.crt') : null
  const pin =
    ca &&
    createHash('sha256')
      .update(new X509Certificate(ca).publicKey.export({ format: 'der', type: 'spki' }))
      .digest('base64')
  const args = ['--ignore-gpu-blocklist', '--enable-webgl', '--disable-background-timer-throttling']
  if (secure) args.push('--ignore-certificate-errors-spki-list=' + pin)
  const call = (path, body) =>
    fetch(local + '/api/' + path, {
      method: body ? 'POST' : 'GET',
      headers: { 'X-Mate': '1' },
      body: JSON.stringify(body),
    })
  return {
    local,
    remote,
    code,
    ca,
    args,
    call,
    close: async () => {
      process.removeListener('exit', stop)
      if (child.exitCode !== null || child.signalCode !== null) return
      const exited = once(child, 'exit')
      stop()
      await exited
      rmSync('.work/test-notes-' + port + '.json', { force: true })
    },
  }
}

export async function probe({ local, remote, code, ca, call }) {
  async function secure(path, headers = {}) {
    return new Promise((resolve, reject) => {
      const req = request(
        remote + path,
        { ca, headers: { 'X-Mate': '1', ...headers }, method: path === '/api/pair' ? 'POST' : 'GET' },
        (res) => {
          res.resume()
          res.on('end', () => resolve({ status: res.statusCode, headers: res.headers }))
        },
      )
      req.on('error', reject)
      req.end()
    })
  }
  for (const file of [
    '.DS_Store',
    '.env',
    '.local/keepsakes.json',
    '.local/llama/qwen.gguf',
    'server/start.mjs',
    '.work/home-127.0.0.1.key',
  ]) {
    assert.equal((await fetch(local + '/' + file)).status, 404)
  }
  const credits = await fetch(local + '/credits.txt')
  assert.equal(credits.status, 200)
  assert.match(credits.headers.get('Content-Type'), /text\/plain/)
  assert.match(await credits.text(), /Kazuhiko Arase/)
  assert.equal((await fetch(local + '/api/state')).status, 403)
  assert.equal(
    (await fetch(local + '/api/state', { headers: { Origin: 'https://example.com', 'X-Mate': '1' } }))
      .status,
    403,
  )
  assert.equal((await call('forget', {})).status, 400)
  assert.equal((await call('talk', { text: 'x'.repeat(401) })).status, 400)
  assert.equal((await call('talk', { text: 'x'.repeat(9000) })).status, 400)
  assert.equal((await call('hear', {})).status, 400)
  assert.equal((await call('say', { text: '!!!!!' })).status, 400)
  assert.equal((await secure('/api/state')).status, 401)
  const ok = await secure('/api/pair', { 'X-Code': code })
  const cookie = ok.headers['set-cookie'][0]
  assert.match(cookie, /HttpOnly; SameSite=Strict/)
  assert.equal((await secure('/api/state', { Cookie: cookie.split(';')[0] })).status, 200)
  assert.equal((await secure('/api/devices', { Cookie: cookie.split(';')[0] })).status, 403)
  assert.equal((await secure('/api/state', { Origin: 'https://example.com' })).status, 403)
  for (let i = 0; i < 6; i++)
    assert.equal((await secure('/api/pair', { 'X-Code': '00000000' })).status, i === 5 ? 429 : 401)
  const link = async (state) =>
    (
      await fetch(local + '/api/devices', { method: 'POST', headers: { 'X-Mate': '1', 'X-Link': state } })
    ).json()
  assert.equal((await link('close')).enabled, false)
  await assert.rejects(secure('/api/state'))
  const restarted = await link('open')
  assert.notEqual(restarted.code, code)
  assert.equal((await secure('/api/state', { Cookie: cookie.split(';')[0] })).status, 401)
  assert.equal((await link('close')).enabled, false)
}
