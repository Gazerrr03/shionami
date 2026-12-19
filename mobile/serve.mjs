// Static server for the phone interface template.
//
//   node mobile/serve.mjs            print the URL
//   node mobile/serve.mjs --open     also open it in Chrome
//
// No build step: the template is plain HTML/CSS/JS, three.js comes from the
// repository's node_modules, and the character is the same GLB the desk pet
// uses. The serving itself is the same module the pet uses — the two used to be
// copies, and this one had already lost the `/game/` mount that the shared
// binder needs for its skirt solver.
import { execFile } from 'node:child_process'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { publicSelection } from '../server/project.mjs'
import { createStaticServer, sendFile } from '../server/static.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const repo = resolve(here, '..')

export function createMobileServer({ port = 0, host = '127.0.0.1' } = {}) {
  return createStaticServer({
    host,
    port,
    root: here,
    index: join(here, 'index.html'),
    routes: {
      '/model/avatar.glb': (_, res) => sendFile(res, join(repo, publicSelection.avatar.url)),
    },
    mounts: [
      // The binder and the game modules are shared with the desk pet; neither
      // client owns them, so both read them from the same place.
      { prefix: '/shared/', root: join(repo, 'shared') },
      { prefix: '/vendor/three/', root: join(repo, 'node_modules', 'three') },
      { prefix: '/game/', root: join(repo, 'src', 'game'), typescript: true },
    ],
  })
}

export const mobileRoot = here

// Only run when invoked directly, so tests can import createMobileServer.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const flag = (name, fallback) => {
    const index = process.argv.indexOf('--' + name)
    return index > 0 ? process.argv[index + 1] : fallback
  }
  const port = Number(flag('port', process.env.MOBILE_PORT || 5180))
  const server = await createMobileServer({ port })
  console.log('手机界面：' + server.url)
  console.log('用浏览器的手机模拟看 390 × 844；桌面上会自动套一个竖屏外壳。')
  if (process.argv.includes('--open')) execFile('open', ['-a', 'Google Chrome', server.url], () => {})
  const stop = async () => {
    await server.close()
    process.exit(0)
  }
  process.on('SIGINT', stop)
  process.on('SIGTERM', stop)
}
