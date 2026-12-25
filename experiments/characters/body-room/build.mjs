import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { resolve, dirname } from 'node:path'
import { rolldown } from 'rolldown'
import { asset, hash } from './model.mjs'
const dir = dirname(fileURLToPath(import.meta.url)),
  root = resolve(dir, '../../..')
const dest = resolve(root, '.work/experiments/body-room')
const text = (p) => readFile(resolve(dir, p), 'utf8')
const license = await Promise.all(
  ['public/models/quest3/ReActIdle-LICENSE.txt', 'node_modules/three/LICENSE', 'node_modules/lucide/LICENSE'].map(
    (p) => readFile(resolve(root, p), 'utf8'),
  ),
)
await mkdir(dest, { recursive: true })
for (const [id, name] of [
  ['room', '全身动作排练室.html'],
  ['compare', '日常动作排练室.html'],
  ['standing-room', '静态站姿排练室.html'],
]) {
  const bundle = await rolldown({ input: resolve(dir, id + '.js'), platform: 'browser' })
  const { output } = await bundle.generate({ format: 'iife', minify: true })
  await bundle.close()
  const measurements = id === 'standing-room' ? (await import('./verify-standing.mjs')).default : null
  const html = (await text(id === 'room' ? 'index.html' : id + '.html'))
    .replace('%CONTACTS%', () => JSON.stringify(measurements))
    .replace('%CSS%', await text(id + '.css'))
    .replace('%HASH%', hash.slice(0, 12))
    .replace('%JS%', () => output[0].code.replaceAll(/<\/script/gi, '<\\/script'))
    .replace('%LICENSE%', () => license.join('\n').replaceAll('&', '&amp;').replaceAll('<', '&lt;'))
    .replace('%GLB%', () => asset.toString('base64'))
  await writeFile(resolve(dest, name), html)
  console.log('V6.1', hash.slice(0, 12), resolve(dest, name))
}
