import { existsSync, writeFileSync, unlinkSync } from 'node:fs'
import { randomBytes } from 'node:crypto'
import { createServer } from 'node:net'
import { spawn } from 'node:child_process'
import { setTimeout as delay } from 'node:timers/promises'

// Windows 的 llama.cpp 官方构建带 .exe 后缀；macOS/Linux 的文件名和路径保持原样。
const LLAMA_SERVER = '.local/llama/llama-server' + (process.platform === 'win32' ? '.exe' : '')

export function provider(env = process.env) {
  if (env.DEEPSEEK_API_KEY && env.COMPANION_LOCAL !== '1') {
    return {
      name: 'DeepSeek',
      url: 'https://api.deepseek.com/chat/completions',
      model: env.DEEPSEEK_MODEL || 'deepseek-v4-flash',
      key: env.DEEPSEEK_API_KEY,
    }
  }
  const large =
    existsSync('.local/llama/qwen-4b.gguf') &&
    (env.COMPANION_SIZE !== '2b' || !existsSync('.local/llama/qwen.gguf'))
  const file = large ? '.local/llama/qwen-4b.gguf' : '.local/llama/qwen.gguf'
  if (existsSync(file) && existsSync(LLAMA_SERVER)) {
    return {
      name: 'Qwen 本地 ' + (large ? '4B' : '2B'),
      local: true,
      file,
      model: 'local',
      key: randomBytes(24).toString('hex'),
    }
  }
  return null
}

// Spawn a private, local-only process. Never pass cloud credentials to it.
export async function startModel(config) {
  if (!config?.local) return
  const probe = createServer()
  await new Promise((resolve, reject) => probe.once('error', reject).listen(0, '127.0.0.1', resolve))
  const { port } = probe.address()
  await new Promise((resolve) => probe.close(resolve))
  config.url = 'http://127.0.0.1:' + port + '/v1/chat/completions'
  const auth = '.local/llama/session-' + process.pid
  writeFileSync(auth, config.key, { mode: 0o600, flag: 'wx' })
  const child = spawn(
    LLAMA_SERVER,
    [
      '-m',
      config.file || '.local/llama/qwen.gguf',
      '--host',
      '127.0.0.1',
      '--port',
      String(port),
      '--api-key-file',
      auth,
      '--no-webui',
      '--jinja',
      '--log-disable',
      '--alias',
      'local',
      '-c',
      '4096',
      '-np',
      '1',
      // Short batches leave a reusable prefix when a request for advice,
      // a scene cue or the rolling history changes the rest of the prompt.
      '-b',
      '96',
      '-ub',
      '96',
      '--checkpoint-min-step',
      '80',
      '--ctx-checkpoints',
      '6',
      '--reasoning',
      'off',
      '--cache-ram',
      '160',
      '--poll',
      '0',
    ],
    {
      stdio: 'ignore',
      // 只给这个私密进程最基本的变量，绝不传云端密钥。
      // Windows 上再补系统目录和临时目录，并用 USERPROFILE 充当 HOME。
      env:
        process.platform === 'win32'
          ? {
              PATH: process.env.PATH,
              HOME: process.env.HOME || process.env.USERPROFILE,
              USERPROFILE: process.env.USERPROFILE,
              TEMP: process.env.TEMP,
              TMP: process.env.TMP,
              SystemRoot: process.env.SystemRoot,
              NUMBER_OF_PROCESSORS: process.env.NUMBER_OF_PROCESSORS,
            }
          : { PATH: process.env.PATH, HOME: process.env.HOME },
    },
  )
  const stop = () => {
    config.offline = true
    if (child.exitCode === null && child.signalCode === null) child.kill()
    if (existsSync(auth)) unlinkSync(auth)
  }
  process.on('exit', stop)
  child.on('error', () => {
    stop()
    console.error('本地模型启动失败')
  })
  child.on('exit', () => {
    stop()
    console.warn('本地模型已退出')
  })
  return stop
}

export function sampling(config) {
  if (config.byok && config.sampling) {
    return { max_tokens: 160, ...config.sampling }
  }
  return {
    max_tokens: 160,
    ...(config.local
      ? { temperature: 0.78, top_p: 0.88, top_k: 36, presence_penalty: 0.2, repeat_penalty: 1.1 }
      : { temperature: 0.59 }),
    ...(config.name === 'DeepSeek' && { thinking: { type: 'disabled' } }),
  }
}

// Both Pi and the short local warm-up use this transport. The configured
// endpoint and headers stay under the server's control across tool calls.
export async function requestModel(config, body, signal) {
  if (!config) throw new Error('unconfigured')
  if (config.local) await config.ready
  const timeout = AbortSignal.any([signal, AbortSignal.timeout(30000)])
  let response
  for (let n = 0; n < 100; n++) {
    if (config.offline) throw new Error('unavailable')
    try {
      response = await fetch(config.url, {
        method: 'POST',
        signal: timeout,
        redirect: 'error',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + config.key },
        body,
      })
      if (response.status !== 503 || !config.local) break
      await response.body?.cancel()
    } catch (error) {
      if (error.cause?.code !== 'ECONNREFUSED' || !config.local) throw error
    }
    await delay(350, undefined, { signal: timeout })
  }
  if (!response?.ok) {
    await response?.body?.cancel()
    throw new Error(response?.status === 401 ? 'credentials' : 'unavailable')
  }
  return response
}

export async function* streamText(config, messages, signal) {
  if (!config) throw new Error('unconfigured')
  const body = JSON.stringify({ model: config.model, messages, stream: true, ...sampling(config) })
  const response = await requestModel(config, body, signal)
  yield* readEvents(response.body.pipeThrough(new TextDecoderStream()))
}

export async function* readEvents(stream) {
  let pending = ''
  for await (const part of stream) {
    pending += part
    const lines = pending.split('\n')
    pending = lines.pop()
    for (const line of lines) {
      if (!line.startsWith('data:')) continue
      const data = line.slice(5).trim()
      if (data === '[DONE]') return
      const chunk = JSON.parse(data)
      if (chunk.error) throw new Error('interrupted')
      const text = chunk.choices?.[0]?.delta?.content
      if (text) yield text
    }
  }
  throw new Error('interrupted')
}
