// One published GLB per active mate. The study, backups and any stale copy
// in dist never participate in the decision.
import { createHash } from 'node:crypto'
import { open, realpath } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import { publicSelection } from './project.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
export const avatarPath = resolve(root, publicSelection.avatar.url.slice(1))

// Hash once per replacement, never per long poll. Both the version and the
// streamed bytes come from an open handle so a rename cannot split a response.
export function avatarFile(path) {
  let lastKey, lastDigest
  async function digest(file, info) {
    const key = [info.dev, info.ino, info.size, info.mtimeNs, info.ctimeNs].join('/')
    if (key !== lastKey) {
      const hash = createHash('sha256')
      for await (const chunk of file.createReadStream({ start: 0, autoClose: false })) hash.update(chunk)
      lastDigest = hash.digest('hex').slice(0, 16)
      lastKey = key
    }
    return lastDigest
  }
  async function current() {
    if ((await realpath(path)) !== path) throw Error('Redirected avatar')
    const file = await open(path, 'r')
    try {
      const info = await file.stat({ bigint: true })
      if (!info.isFile() || info.size < 12n) throw Error('Missing avatar')
      return { file, revision: await digest(file, info), size: Number(info.size) }
    } catch (err) {
      await file.close()
      throw err
    }
  }
  return {
    async revision() {
      // A missing file during an edit must not interrupt a live conversation.
      try {
        const { file, revision } = await current()
        await file.close()
        return revision
      } catch {
        return undefined
      }
    },
    async serve(req, res) {
      if (!['GET', 'HEAD'].includes(req.method)) return res.writeHead(405).end()
      const data = await current().catch(() => null)
      if (!data) return res.writeHead(404).end()
      const { file, revision, size } = data
      const etag = '"' + revision + '"'
      res.setHeader('ETag', etag)
      res.setHeader('Cache-Control', 'no-cache')
      if (req.headers['if-none-match'] === etag || req.method === 'HEAD' || res.destroyed) {
        await file.close()
        if (res.destroyed) return
        if (req.headers['if-none-match'] === etag) return res.writeHead(304).end()
      }
      res.writeHead(200, { 'Content-Type': 'model/gltf-binary', 'Content-Length': size })
      if (req.method === 'HEAD') return res.end()
      const stream = file.createReadStream({ start: 0 })
      res.once('close', () => stream.destroy())
      stream.on('error', () => res.destroy()).pipe(res)
    },
  }
}
export const publishedAvatar = avatarFile(avatarPath)
