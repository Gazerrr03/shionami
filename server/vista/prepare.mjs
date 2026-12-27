import { join, resolve, dirname } from 'node:path'
import {
  createReadStream,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  renameSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { createHash } from 'node:crypto'
import { entries, format, installed, location } from './manifest.mjs'

const town = resolve('.work/kaze/town')

async function prepare() {
  const verify = process.argv.includes('--verify')
  if (!existsSync(join(town, 'map.json'))) {
    if (verify) throw Error('缺少風待町 map.json')
    return
  }
  const ready = installed(town)
  if (ready && !verify) return
  const { revision, dir } = location(town)
  console.log(ready ? '校验風待町地图' : '首次准备風待町 VR 本地缓存', revision.slice(0, 12))
  const hash = createHash('sha256')
  for (const name of readdirSync(town).sort()) {
    if (name === 'map.json' || !/\.(kz|json|png)$/.test(name)) continue
    if (!/^[a-z0-9_-]+\.[a-z]+$/i.test(name)) throw Error('地图文件名异常')
    for await (const chunk of createReadStream(join(town, name))) hash.update(chunk)
  }
  if (hash.digest('hex') !== revision) throw Error('地图与版本记录不匹配，请重新安装完整地图')
  if (ready) return
  mkdirSync(dirname(dir), { recursive: true })
  const pending = mkdtempSync(join(dirname(dir), 'building-'))
  const { cook } = await import('./cook.mjs')
  const { spans } = await import('./spans.mjs')
  const { screens } = await import('./screens.mjs')
  await cook(pending, town)
  spans(pending, town)
  screens(pending, town)
  const { packWalk } = await import('./walk.mjs')
  packWalk(pending, town, revision)
  const bytes = Object.fromEntries(entries.map(k => [k, statSync(join(pending, k)).size]))
  writeFileSync(join(pending, 'ready.json'), JSON.stringify({ format, revision, bytes }))
  if (location(town).revision !== revision) throw Error('准备期间地图发生了更新')
  if (installed(town)) return
  if (existsSync(dir)) renameSync(dir, dir + '-incomplete-' + Date.now())
  renameSync(pending, dir)
  if (!installed(town)) throw Error('缓存校验失败')
  console.log('風待町 VR 缓存已就绪')
}

prepare().catch(err => {
  const optional = process.argv.includes('--optional')
  console.error(optional ? '風待町 VR 缓存未启用，保留常规渲染。' : '風待町 VR 缓存准备失败。', err)
  if (!optional) process.exitCode = 1
})
