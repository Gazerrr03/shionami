// Launch the existing studio viewport. Keep the first port stable for the
// browser's local stamp book. Never stop another process to take its port.
import { execFile } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { browse } from '../engine/cli.mjs'
import { workspace } from '../engine/files.mjs'

const root = fileURLToPath(new URL('../../', import.meta.url))
const town = workspace(root)
const id = 'worlds/kazemachi.json'
const entry = town.assets().find(item => item.id === id)
if (!entry) {
  console.error('请先生成本机地图。在仓库根目录运行 uv run --python 3.12 studio/kazemachi/prepare.py --build')
  process.exit(1)
}
const courtyard = town.catalog().find(row => row.path === id)?.value?.playerHome
const arrival = courtyard?.entry ?? 'windroad'
const together = !!entry.modelRevision && !process.argv.includes('--solo')
const base = '127.0.0.1'
const address = port => 'http://' + base + ':' + port

function ready(port) {
  const url = address(port) + (together ? '/?walk=1&companion=1#' : '/?walk=1#') + id + '@' + arrival
  console.log('風待町   ' + url)
  if (together) console.log('按 Q 回头打招呼，点「同行中」切换为独自散步。')
  console.log('按 N 看街坊视角，M 选住址，V 乘车，F 登船，T 换天色，O 开环境声，Y 看花火，J 看集章册，K 进电影院。')
  try {
    town.cityFile('atlas.json')
    console.log('散步图册   ' + address(port) + '/kazemachi/atlas.html')
  } catch (e) {
    if (e.code !== 'NOT_FOUND') throw e
  }
  if (process.argv.includes('--open')) {
    const open = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'explorer.exe' : 'xdg-open'
    execFile(open, [url], err => { if (err) console.log('请复制上面的网址到浏览器。') })
  }
}

function launch(port) {
  const server = browse(town)
  server.once('error', async error => {
    if (!port || error.code !== 'EADDRINUSE') {
      console.error(error.message)
      process.exitCode = 1
      return
    }
    try {
      const r = await fetch(address(port) + '/assets', { signal: AbortSignal.timeout(1500), redirect: 'error' })
      if (r.ok && (await r.json()).some(it => it.id === id && it.revision === entry.revision && (!together || it.modelRevision === entry.modelRevision))) {
        ready(port)
        return
      }
    } catch { /* The port is being used by another service. */ }
    launch(port === 55026 ? 55276 : 0)
  })
  server.listen(port, base, () => {
    ready(server.address().port)
    console.log('关闭此窗口或按 Control + C 停止本次服务。')
  })
}

launch(55026)
