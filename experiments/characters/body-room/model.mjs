import { readFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'

// The sleeve seams and fingertip offsets are calibrated against this exact fitting.
const root = new URL('../../../', import.meta.url)
const mate = JSON.parse(await readFile(new URL('assets/mates/whale-01/mate.json', root)))
export const asset = await readFile(new URL('.' + mate.avatar.url, root))
export const hash = createHash('sha256').update(asset).digest('hex')
if (hash !== 'bb047866a19863cc917441585c64f6fb5f1671986848ee37924d1cdfdedc24ea')
  throw Error('V6.1 模型版本变化，请复核绑定')
