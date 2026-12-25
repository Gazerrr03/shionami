// Offline only. No app state, provider discovery, conversation files or case labels.
import { spawn, spawnSync } from 'node:child_process'
import { createHash, randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { createReadStream, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { request } from 'node:http'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

// Keep the vocabulary fixed. A greedy decoder must commit to the first part
// before seeing the second, so compare both orders without changing the inputs.
const names = '回忆 困惑 忍笑 偷偷确认 认真倾听 强装镇定 松口气 欲言又止 无奈地笑 被记住的小惊喜'

function menu(nameFirst) {
  const choices = new Map([
    ['不干预', { action: 'hold' }],
    ['延续', { action: 'continue' }],
    ['收住', { action: 'stop' }],
  ])
  for (const name of names.split(' ')) {
    for (const [intensity, label] of [['subtle', '轻微'], ['normal', '普通']]) {
      const text = nameFirst ? name + label : label + name
      choices.set(text, { action: 'start', name, intensity })
    }
  }
  return choices
}

const formats = { qwen: menu(false), qwenNameFirst: menu(true) }
const visible = ['place', 'history', 'speaker', 'text', 'event', 'lastPlayed', 'name', 'state']

export function modelRequest(input, format = 'qwen') {
  const choices = formats[format]
  const instruction = `你为 Mate选择此刻自然的无声反应。只判断表演，不写台词。user 是对方，mate 是 Mate。
history 是此前对话，speaker 和 text 是当前说话者和台词。line 是完整台词，pause 是话没说完，interrupt 是打断。
lastPlayed 是上次表演，active 表示仍在进行，finished 表示已结束。
可选不干预，或对进行中的表演选择延续、收住。新表演会替换原表演，须在名称${format === 'qwen' ? '前' : '后'}加轻微或普通。
表演名称为 ${names}。只输出一项。`
  return {
    model: 'local',
    messages: [
      { role: 'system', content: instruction },
      { role: 'user', content: JSON.stringify(input, visible) },
    ],
    grammar: 'root ::= ' + [...choices.keys()].map((key) => JSON.stringify(key)).join(' | '),
    temperature: 0,
    seed: 14,
    max_tokens: 32,
  }
}

const host = '127.0.0.1'
async function freePort() {
  const probe = createServer().listen(0, host)
  await once(probe, 'listening')
  const { port } = probe.address()
  await new Promise((resolve) => probe.close(resolve))
  return port
}

// Direct socket only, no proxy, redirects or caller-supplied server address.
function local(port, key, signal, body) {
  return new Promise((resolve, reject) => {
    const options = {
      host,
      port,
      signal,
      agent: false,
      path: body ? '/v1/chat/completions' : '/health',
      method: body ? 'POST' : 'GET',
      headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
    }
    const req = request(options, (res) => {
      let data = ''
      res.setEncoding('utf8')
      res.on('data', (part) => {
        data += part
      })
      res.on('error', reject)
      res.on('end', () => res.statusCode === 200 ? resolve(data) : reject(Error('unavailable')))
    })
    req.on('error', reject)
    req.end(JSON.stringify(body))
  })
}

export async function withQwen(dir, run) {
  const bin = resolve(dir, 'llama-server')
  const file = resolve(dir, 'qwen-4b.gguf')
  const hash = createHash('sha256')
  for await (const part of createReadStream(file)) hash.update(part)
  const sha256 = hash.digest('hex')
  // Match the Q4_K_M artifact in scripts/setup-models.sh before naming the model.
  if (sha256 !== '00fe7986ff5f6b463e62455821146049db6f9313603938a70800d1fb69ef11a4')
    throw Error('unexpected model')
  const port = await freePort()
  const temp = mkdtempSync(join(tmpdir(), 'shionami-eval-'))
  const env = { PATH: '/usr/bin:/bin', HOME: temp, TMPDIR: temp }
  const auth = join(temp, 'key')
  const key = randomBytes(24).toString('hex')
  let child
  const stop = () => child?.kill()
  const exit = () => process.exit(130)
  const cleanup = () => {
    stop()
    rmSync(temp, { recursive: true, force: true })
  }
  try {
    const version = spawnSync(bin, ['--version'], { env, cwd: temp, encoding: 'utf8', timeout: 5000 })
    const build = /version: ([^\r\n]+)/.exec(version.stderr + version.stdout)?.[1]
    if (version.status !== 0 || !build) throw Error('unknown build')
    writeFileSync(auth, key, { mode: 0o600 })
    child = spawn(bin, [
      '-m', file, '--host', host, '--port', String(port), '--api-key-file', auth,
      '--offline', '--no-webui', '--no-slots', '--log-disable', '--alias', 'local',
      '-c', '4096', '-np', '1', '-b', '96', '-ub', '96', '--reasoning', 'off',
      '--cache-ram', '160', '--poll', '0',
    ], { env, cwd: temp, stdio: 'ignore' })
    process.once('exit', cleanup)
    process.once('SIGINT', exit)
    process.once('SIGTERM', exit)
    await once(child, 'spawn')
    const ready = AbortSignal.timeout(60000)
    while (true) {
      if (child.exitCode !== null || child.signalCode !== null) throw Error('server exited')
      try {
        await local(port, key, ready)
        break
      } catch {
        await delay(200, undefined, { signal: ready })
      }
    }
    const judges = {}
    for (const [format, choices] of Object.entries(formats)) {
      judges[format] = async (input, signal) => {
        const data = await local(port, key, signal, modelRequest(input, format))
        return choices.get(JSON.parse(data).choices[0].message.content.trim())
      }
    }
    return await run(judges, { model: 'Qwen3.5-4B Q4_K_M', sha256, build })
  } finally {
    if (child?.pid && child.exitCode === null && child.signalCode === null) {
      const closed = once(child, 'close')
      stop()
      const force = setTimeout(() => child.kill('SIGKILL'), 3000)
      await closed
      clearTimeout(force)
    }
    process.off('exit', cleanup)
    process.off('SIGINT', exit)
    process.off('SIGTERM', exit)
    rmSync(temp, { recursive: true, force: true })
  }
}
