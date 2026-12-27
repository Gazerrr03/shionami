import { installed, location } from '../server/vista/manifest.mjs'
import { resolve } from 'node:path'

export const town = resolve('.work/kaze/town')
export function requireMap(dir = town) {
  try { return location(dir).revision }
  catch {
    throw Error('缺少完整的風待町地图。Git 不含地图，请将原电脑的 .work/kaze/town 整个目录复制到本项目同一位置，确认有 map.json 和 world.json。只进小屋可运行 启动潮间.cmd --home。')
  }
}

// An existing service pins the map it opened. Never advertise the PC profile
// until the renderer's local cache and the service agree on the same revision.
export async function pcvrURL(base, hasMap, cache = installed(town), request = fetch) {
  if (!hasMap) throw Error('运行中的潮间没有加载風待町。请关闭旧服务并重新运行 启动PCVR.cmd。')
  if (!cache) throw Error('当前地图没有完整 VR 缓存，请重新运行 启动PCVR.cmd。')
  let revision
  try {
    const response = await request(base + 'api/town/now.json', {
      headers: { 'X-Mate': '1' }, redirect: 'error', signal: AbortSignal.timeout(5000),
    })
    if (response.ok) revision = (await response.json()).vista
  } catch { /* Provide a single actionable message below. */ }
  if (revision !== cache.revision) throw Error('运行中的服务未提供当前版本的 VR 缓存。请关闭旧服务，检查地图目录并重新运行 启动PCVR.cmd。')
  return base + '?town=1&vista=1&quality=pc'
}
