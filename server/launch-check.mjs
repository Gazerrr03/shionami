// The USB / preview listeners also answer "shionami". Only an owner running
// this checkout and resident may be reused or receive pairing commands.
import { statSync } from 'node:fs'
import { join } from 'node:path'
import { workspace } from './project.mjs'

// Installers leave a zero-byte file behind when an interrupted download is
// replaced by an empty placeholder. A token or model path is ready only when
// it is a regular, non-empty file; directories are handled by their callers.
export function nonEmptyFile(path) {
  const info = statSync(path, { throwIfNoEntry: false })
  return Boolean(info?.isFile() && info.size > 0)
}

export function asrReady(root = '.', asr = join('.local/speech', 'sherpa-onnx-zipformer-ctc-zh-int8-2025-07-03')) {
  return nonEmptyFile(join(root, asr, 'tokens.txt')) &&
    nonEmptyFile(join(root, asr, 'model.int8.onnx'))
}

export function gameAddress(port = process.env.PORT || 5173) {
  port = Number(port)
  if (!Number.isInteger(port) || port < 1 || port > 65535 || port === 5174 || port === 5175)
    throw Error('PORT 需要使用有效的本机游戏端口。5174 留给 Quest，5175 留给画面测试。')
  return 'http://127.0.0.1:' + port + '/'
}

export async function probeGame(url = gameAddress(), { configPath, allowTown = false } = {}) {
  let response
  try {
    response = await fetch(url + 'api/health', {
      headers: { 'X-Mate': '1' }, signal: AbortSignal.timeout(2000), redirect: 'error',
    })
  } catch (error) {
    if (error.cause?.code === 'ECONNREFUSED') return null
    throw Error('无法确认 ' + url + ' 的服务，请检查端口或设置其他 PORT。')
  }
  const { headers } = response
  if (!response.ok || (await response.text()) !== 'shionami' || headers.get('X-Shionami-Town') !== '1')
    throw Error(url + ' 是测试页、设备页或其他服务。请为游戏指定其他 PORT。')
  if (!headers.has('X-Mate-Workspace'))
    throw Error('检测到旧版潮间。请先保存进度，再关闭旧服务并重新启动潮间。')
  if (headers.get('X-Mate-Workspace') !== workspace(configPath))
    throw Error(url + ' 属于另一份潮间工程或住户。请指定其他 PORT，原服务已保留。')
  const mode = headers.get('X-Shionami-Mode')
  if (mode === 'town' && !allowTown)
    throw Error('当前端口正用于風待町制作预览。请关闭制作预览或换一个 PORT 运行游戏。')
  if (!['town', 'dev', 'game'].includes(mode)) throw Error('无法确认运行模式，请检查游戏服务版本。')
  return { town: headers.get('X-Shionami-Map') === 'kazemachi', dev: mode === 'dev' }
}

// Read-only tools stay available even if PORT is invalid or belongs to a test.
export async function runningGame(configPath) {
  try {
    const url = gameAddress()
    if (await probeGame(url, { configPath })) return url
  } catch { /* An unverified game must not receive an editor link. */ }
  return null
}

// Standalone editors must not silently choose an undiscoverable ephemeral
// port when the fixed default is held by an external application.
export function consolePortPlan({ standalone = false, port = Number(process.env.MATE_CONSOLE_PORT || 5190) } = {}) {
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    throw Error('MATE_CONSOLE_PORT 需要是 1 到 65535 之间的端口。')
  return { port, allowEphemeralFallback: !standalone }
}

export async function probeConsole(port = Number(process.env.MATE_CONSOLE_PORT || 5190), configPath) {
  if (!Number.isInteger(port) || port < 1 || port > 65535) return null
  try {
    const response = await fetch('http://127.0.0.1:' + port + '/api/health', {
      headers: { 'X-Mate-Console': '1' }, signal: AbortSignal.timeout(750), redirect: 'error',
    })
    if (response.ok && response.headers.get('X-Mate-Workspace') === workspace(configPath) &&
        (await response.json()).service === 'mate-console') return 'http://localhost:' + port + '/'
  } catch { /* A foreign listener or a closed editor is not an active console. */ }
  return null
}

// A running game knows the actual editor port, including an ephemeral fallback.
// Never hand an unchecked Location header to the Windows shell or the engine.
export async function gameEditor(url, configPath) {
  const response = await fetch(url + 'console', {
    method: 'HEAD', redirect: 'manual', signal: AbortSignal.timeout(3000),
  })
  const target = response.headers.get('location')?.match(/^http:\/\/localhost:(\d{1,5})\/$/)
  if (response.status !== 302 || !target) return null
  return probeConsole(Number(target[1]), configPath)
}
