// Single-household server. Loopback by default. --lan adds paired HTTPS.
import { once } from 'node:events'
import { createServer as http } from 'node:http'
import { townAssets } from './town-assets.mjs'
import { devices } from './devices.mjs'
import { existsSync, mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { api } from './api.mjs'
import { gameConsole } from './mate-console.mjs'
import { createGameRoute } from './game-route.mjs'

const localPort = Number(process.env.PORT || 5173)
const lan = process.argv.includes('--lan')
const preview = process.argv.includes('--preview')
const graphicsOnly = preview && process.argv.includes('--graphics-only')
const openConsole = preview ? null : gameConsole()
const withTown = process.argv.includes('--with-town')
const root = withTown ? fileURLToPath(new URL('../dist', import.meta.url))
  : resolve(preview && process.argv.includes('--staged') ? '.work/dist-check' : 'dist')
if (preview) mkdirSync('.work', { recursive: true, mode: 0o700 })
const town = process.argv.includes('--staged') ? null : townAssets()
let route

// devices.mjs asks for paired-HTTPS handlers through this same factory. The
// api route is assigned below once the loopback server starts listening.
function serve(hosts, remote, vite, scheme = remote ? 'https' : 'http') {
  return createGameRoute({
    root, hosts, remote, vite, scheme, town,
    links,
    getApiRoute: () => route,
    openConsole,
    consoleInfo: openConsole ? () => openConsole.currentUrl?.() ?? null : () => null,
    preview,
    withTown,
  })
}
const links = devices(serve, preview)

const vite = process.argv.includes('--dev')
  ? await (
      await import('vite')
    ).createServer({
      server: { middlewareMode: true, hmr: false },
    })
  : null
if (!vite && !withTown && !existsSync(resolve(root, 'index.html'))) throw Error('请先运行 npm run build')
const local = http(serve(['127.0.0.1:' + localPort, 'localhost:' + localPort], false, vite))
local.once('error', (e) => {
  console.error(
    e.code === 'EADDRINUSE' ? '本地端口已占用，请检查潮间是否已经打开。' : '无法启动本机服务。',
  )
  process.exit(1)
})
export const ready = once(local, 'listening').then(() => ({ town: !!town, dev: !!vite }))
local.listen(localPort, '127.0.0.1', async () => {
  route = api({
    statePath: preview ? '.work/test-notes-' + localPort + '.json' : undefined,
    graphicsOnly,
  })
  console.log('潮间  http://127.0.0.1:' + localPort)
  if (town) console.log('風待町  http://127.0.0.1:' + localPort + '/?town=1')
  if (openConsole && !withTown) {
    openConsole()
      .then((url) => console.log('Mate 控制台  ' + url))
      .catch(() => console.warn('Mate 控制台启动失败，可以在设置中重试。'))
  }
  if (lan) await links.toggle(true).catch(() => console.warn('局域网未打开，请检查 Wi-Fi 和 8443 端口。'))
})
for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.once(sig, () => process.exit())
