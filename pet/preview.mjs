// Browser preview of the desk pet. Handy for tuning the rig without Electron,
// and the same URL is what the automated visual checks drive.
//
//   node pet/preview.mjs            print the URL
//   node pet/preview.mjs --open     also open it in Chrome
import { execFile } from 'node:child_process'
import { createPetServer } from './server.mjs'

const server = await createPetServer()
console.log('桌宠预览：' + server.url)
console.log('点她的头发、脸颊或手，双击跳舞，按住拖动，右键打开菜单。')
if (process.argv.includes('--open')) {
  execFile('open', ['-a', 'Google Chrome', server.url], () => {})
}

let closing = false
async function stop() {
  if (closing) return
  closing = true
  await server.close()
  process.exit(0)
}
process.on('SIGINT', stop)
process.on('SIGTERM', stop)
