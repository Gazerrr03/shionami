import { randomUUID } from 'node:crypto'
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

export const byokConfigPath = '.local/byok.json'

export const defaultByokConfig = {
  version: 1,
  activeId: 'default',
  profiles: [],
}

export const byokPresets = [
  {
    id: 'deepseek-flash',
    name: 'DeepSeek V4.1 Flash',
    baseUrl: 'https://api.deepseek.com',
    model: 'deepseek-flash',
    temperature: 0.78,
    maxTokens: 160,
    thinking: 'disabled',
  },
  {
    id: 'openai-compat',
    name: 'OpenAI / 兼容网关',
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-4o-mini',
    temperature: 0.75,
    maxTokens: 160,
    thinking: 'auto',
  },
  {
    id: 'openrouter',
    name: 'OpenRouter',
    baseUrl: 'https://openrouter.ai/api/v1',
    model: 'deepseek/deepseek-chat',
    temperature: 0.78,
    maxTokens: 160,
    thinking: 'auto',
  },
  {
    id: 'ollama-local',
    name: '本机 Ollama',
    baseUrl: 'http://127.0.0.1:11434/v1',
    model: 'qwen2.5:7b',
    temperature: 0.78,
    maxTokens: 160,
    thinking: 'auto',
  },
]

export class ByokError extends Error {}

function check(ok, message) {
  if (!ok) throw new ByokError(message)
}

export function normalizeChatUrl(raw) {
  const value = String(raw || '').trim().replace(/\/+$/, '')
  let parsed
  try {
    parsed = new URL(value)
  } catch {
    throw new ByokError('接口地址格式无效，请输入 http:// 或 https:// 开头的地址。')
  }
  check(parsed.protocol === 'http:' || parsed.protocol === 'https:', '接口地址仅支持 http 或 https。')
  check(!parsed.username && !parsed.password && !parsed.search && !parsed.hash, '请只填写接口地址，密钥请单独输入。')
  const path = parsed.pathname.replace(/\/+$/, '')
  if (/\/chat\/completions$/i.test(path)) return parsed.origin + path
  return parsed.origin + path + '/chat/completions'
}

export function maskKey(key) {
  if (!key) return ''
  if (key.length <= 12) return '****'
  return key.slice(0, 6) + '…' + key.slice(-4)
}

export function maskByok(config) {
  return {
    version: config.version,
    activeId: config.activeId,
    profiles: config.profiles.map(({ apiKey, ...rest }) => ({
      ...rest,
      hasKey: Boolean(apiKey),
      apiKeyPreview: maskKey(apiKey),
    })),
  }
}

// An existing key belongs to a specific endpoint, including its gateway path.
function retainedKey(saved, url) {
  if (!saved?.apiKey) return ''
  check(normalizeChatUrl(saved.baseUrl) === url, '接口地址已改变，请重新输入密钥或新建路由。')
  return saved.apiKey
}

export function validateByok(input, existing = defaultByokConfig) {
  check(input && typeof input === 'object' && !Array.isArray(input), '路由配置格式无效。')
  check(input.version === 1, '无法识别这个路由配置版本。')
  check(Array.isArray(input.profiles) && input.profiles.length <= 12, '最多保留 12 条自定义路由。')
  const previous = new Map(existing.profiles.map((p) => [p.id, p]))
  const seen = new Set()
  const profiles = input.profiles.map((item) => {
    check(item && typeof item === 'object' && !Array.isArray(item), '路由项格式无效。')
    const id = typeof item.id === 'string' ? item.id.trim() : ''
    check(/^[a-z0-9][a-z0-9_-]{0,31}$/i.test(id) && id !== 'default', '路由 ID 仅限字母、数字、-_，且不能为 default。')
    check(!seen.has(id), '路由 ID 不能重复：' + id)
    seen.add(id)
    const name = typeof item.name === 'string' ? item.name.trim() : ''
    check(name.length >= 1 && name.length <= 40, '路由名称需填写 1 至 40 个字符。')
    const enabled = item.enabled !== false
    const baseUrl = typeof item.baseUrl === 'string' ? item.baseUrl.trim().replace(/\/+$/, '') : ''
    const url = normalizeChatUrl(baseUrl)
    const model = typeof item.model === 'string' ? item.model.trim() : ''
    check(model.length >= 1 && model.length <= 80, '模型名称需填写 1 至 80 个字符。')
    let apiKey = typeof item.apiKey === 'string' ? item.apiKey.trim() : ''
    if (!apiKey && item.keepKey !== false) apiKey = retainedKey(previous.get(id), url)
    check(apiKey.length <= 256, 'API Key 过长。')
    const temperature = item.temperature === undefined ? 0.78 : Number(item.temperature)
    check(Number.isFinite(temperature) && temperature >= 0 && temperature <= 2, 'Temperature 需在 0 至 2 之间。')
    const maxTokens = item.maxTokens === undefined ? 160 : Number(item.maxTokens)
    check(Number.isInteger(maxTokens) && maxTokens >= 32 && maxTokens <= 2048, 'Max Tokens 需为 32 至 2048 的整数。')
    const thinking = item.thinking === 'auto' ? 'auto' : 'disabled'
    return { id, name, enabled, baseUrl, model, apiKey, temperature, maxTokens, thinking }
  })
  const activeId = typeof input.activeId === 'string' ? input.activeId.trim() : 'default'
  if (activeId !== 'default') {
    const active = profiles.find((p) => p.id === activeId)
    check(Boolean(active && active.enabled), '当前选中的路由不存在或未启用。')
  }
  return { version: 1, activeId, profiles }
}

export function readByokConfig(path = byokConfigPath) {
  let raw
  try {
    if (path) raw = readFileSync(path, 'utf8')
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
  }
  if (raw === undefined) return defaultByokConfig
  try {
    return validateByok(JSON.parse(raw), defaultByokConfig)
  } catch (error) {
    throw new ByokError('无法读取本机 BYOK 配置。' + (error instanceof ByokError ? error.message : ''))
  }
}

export function saveByokConfig(input, path = byokConfigPath) {
  const existing = readByokConfig(path)
  const config = validateByok(input, existing)
  const raw = JSON.stringify(config, null, 2) + '\n'
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 })
  const tmp = path + '.' + randomUUID() + '.tmp'
  try {
    writeFileSync(tmp, raw, { mode: 0o600, flag: 'wx' })
    renameSync(tmp, path)
  } finally {
    rmSync(tmp, { force: true })
  }
  return config
}

export function resolveProvider(fallbackConfig, path = byokConfigPath) {
  if (!path) return fallbackConfig
  let data
  try {
    data = readByokConfig(path)
  } catch {
    // Never send a conversation to a different service on a read failure.
    return null
  }
  if (data.activeId === 'default') return fallbackConfig
  const profile = data.profiles.find((p) => p.id === data.activeId && p.enabled)
  if (!profile) return fallbackConfig
  return {
    id: profile.id,
    name: profile.name,
    url: normalizeChatUrl(profile.baseUrl),
    model: profile.model,
    key: profile.apiKey || 'local',
    local: false,
    byok: true,
    sampling: {
      temperature: profile.temperature,
      max_tokens: profile.maxTokens,
      ...(profile.thinking === 'disabled' && { thinking: { type: 'disabled' } }),
    },
  }
}

export async function testByokProfile(input, path = byokConfigPath) {
  const existing = path ? readByokConfig(path) : defaultByokConfig
  const saved = existing.profiles.find((p) => p.id === input?.id)
  const baseUrl = typeof input?.baseUrl === 'string' ? input.baseUrl.trim() : saved?.baseUrl
  const model = typeof input?.model === 'string' ? input.model.trim() : saved?.model
  const rawKey = typeof input?.apiKey === 'string' ? input.apiKey.trim() : ''
  const thinking = input?.thinking ?? saved?.thinking ?? 'disabled'
  check(Boolean(baseUrl && model), '请填写接口地址和模型名称后再测试。')
  const url = normalizeChatUrl(baseUrl)
  const apiKey = rawKey || retainedKey(saved, url) || 'local'
  const started = Date.now()
  const response = await fetch(url, {
    method: 'POST',
    signal: AbortSignal.timeout(15000),
    redirect: 'error',
    headers: {
      'Content-Type': 'application/json',
      Authorization: 'Bearer ' + apiKey,
    },
    body: JSON.stringify({
      model,
      messages: [{ role: 'user', content: 'hi' }],
      max_tokens: 8,
      temperature: 0.1,
      ...(thinking === 'disabled' && { thinking: { type: 'disabled' } }),
    }),
  })
  const latencyMs = Date.now() - started
  if (!response.ok) {
    await response.body?.cancel()
    return {
      ok: false,
      latencyMs,
      status: response.status,
      error: response.status === 401 ? 'API Key 无效或未授权' : `请求失败 (${response.status})`,
    }
  }
  await response.body?.cancel()
  return { ok: true, latencyMs }
}
