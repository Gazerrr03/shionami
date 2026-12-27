import { join } from 'node:path'
import { readFileSync, statSync, realpathSync } from 'node:fs'

export const entries = [
  'index.json',
  'spans.json',
  'cache.bin',
  'groves.bin',
  'walk-index.json',
  'walk-cells.bin',
  'walk-faces.bin',
]
export const format = 'vista-2'

export function location(town) {
  const { revision } = JSON.parse(readFileSync(join(town, 'map.json')))
  if (!/^[a-f0-9]{64}$/.test(revision)) throw Error('風待町地图版本无效')
  return { revision, dir: join(town, '..', format, revision) }
}

// A partial build, an old format, a symlink or a stale cache is never exposed.
export function installed(town) {
  try {
    const { dir, revision } = location(town)
    const manifest = join(dir, 'ready.json')
    if (realpathSync(manifest) !== manifest) return
    const info = JSON.parse(readFileSync(manifest))
    if (info.format !== format || info.revision !== revision) return
    for (const key of entries) {
      const file = join(dir, key)
      if (realpathSync(file) !== file || !info.bytes[key] || statSync(file).size !== info.bytes[key]) return
    }
    const index = JSON.parse(readFileSync(join(dir, 'index.json')))
    if (
      index.revision !== revision ||
      index.vertices * 20 + index.indices !== info.bytes['cache.bin'] ||
      index.atlas.dim * index.atlas.height * 4 !== info.bytes['groves.bin']
    )
      return
    const walk = JSON.parse(readFileSync(join(dir, 'walk-index.json')))
    if (
      walk.revision !== revision ||
      walk.words * 8 !== info.bytes['walk-faces.bin'] ||
      (3 * walk.count + walk.refs) * 4 !== info.bytes['walk-cells.bin']
    )
      return
    return { dir, revision }
  } catch {
    /* Optional local cache. */
  }
}
