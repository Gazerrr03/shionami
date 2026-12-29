// PCVR runs this before npm ci. Only the pinned runtime ZIP is distributed.
// Use Windows' libarchive tar, not Git Bash's GNU tar (no ZIP support).
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  closeSync, lstatSync, mkdirSync, mkdtempSync, openSync, readFileSync, readSync,
  readdirSync, realpathSync, renameSync, rmdirSync, rmSync, writeFileSync,
} from 'node:fs'
import { dirname, join } from 'node:path'
import { townAssets } from '../server/town-assets.mjs'
import { location } from '../server/vista/manifest.mjs'

const revision = '9fa05a710e961706a36e3c55430c773297dbef9213ac709aa9a03244d38af6a9'
const id = revision.slice(0, 12)
const filename = `Kazemachi-${id}-Windows.zip`
const release = {
  revision, filename,
  url: `https://github.com/Gazerrr03/shionami/releases/download/kazemachi-${id}/${filename}`,
  bytes: 287892974,
  sha256: '2848ce8373511f1dc968d4cc09ae84fba6dd8ce13e04c0714dd0828c29eb207b',
}

function command(name, args) {
  const exe = process.platform === 'win32'
    ? join(process.env.SystemRoot || 'C:\\Windows', 'System32', name + '.exe') : name
  const result = spawnSync(exe, args, { stdio: 'inherit' })
  if (result.error) throw result.error
  return result.status
}

function download(url, file, resume) {
  return command('curl', ['-q', '-fL', '--proto', '=https', '--retry', '2',
    '--connect-timeout', '20', '--speed-limit', '1024', '--speed-time', '90',
    '--progress-bar', ...(resume ? ['-C', '-'] : []), '-o', file, url])
}

function unpack(file, stage) {
  if (command('tar', ['-xf', file, '-C', stage]) !== 0)
    throw Error('風待町解压失败。请检查磁盘空间，重新双击启动PCVR即可复用已下载的地图包。')
}

function sha256(file) {
  const hash = createHash('sha256')
  const buf = Buffer.allocUnsafe(1024 * 1024)
  const fd = openSync(file, 'r')
  try {
    let n
    while ((n = readSync(fd, buf)) > 0) hash.update(buf.subarray(0, n))
    return hash.digest('hex')
  } finally { closeSync(fd) }
}

const stat = file => lstatSync(file, { throwIfNoEntry: false })

function fetchArchive(file, pack, get) {
  const partial = stat(file)
  if (partial && (!partial.isFile() || partial.nlink !== 1)) throw Error('地图下载路径异常，请检查 ' + file)
  let size = partial?.size || 0
  for (;;) {
    if (size < pack.bytes) {
      console.log(size ? '继续下载風待町地图…' : '首次下载風待町地图（约 275 MiB）…')
      const status = get(pack.url, file, size > 0)
      // A proxy may not support byte ranges. Retry just once without Range.
      if (status !== 0 && !(size && [33, 36].includes(status)))
        throw Error('風待町下载中断。请检查 GitHub 连接，重新双击启动PCVR可续传。')
      if (status === 0 && stat(file)?.size === pack.bytes && sha256(file) === pack.sha256) return
    } else if (size === pack.bytes && sha256(file) === pack.sha256) return
    rmSync(file, { force: true })
    if (!size) throw Error('風待町地图包校验失败，已拒绝解压。请检查网络后重试。')
    size = 0
  }
}

// Do not let a second launch append to a download or unpack it during verification.
function claim(lock) {
  if (stat(lock)) {
    const pid = Number(readFileSync(lock, 'utf8'))
    if (!Number.isSafeInteger(pid) || pid <= 0) throw Error('请检查地图安装锁 ' + lock)
    try { process.kill(pid, 0) }
    catch (error) {
      if (error.code !== 'ESRCH') throw error
      rmSync(lock)
    }
  }
  try { writeFileSync(lock, String(process.pid), { flag: 'wx' }) }
  catch (error) {
    if (error.code === 'EEXIST') throw Error('另一个窗口正在安装風待町，请等待它完成。')
    throw error
  }
}

export function installTown(dir, { pack = release, get = download, extract = unpack } = {}) {
  const existing = stat(dir)
  if (existing && (!existing.isDirectory() || readdirSync(dir).length)) return
  const root = dirname(dir)
  mkdirSync(root, { recursive: true })
  const archive = join(root, pack.filename + '.part')
  const lock = join(root, 'install-town.lock')
  claim(lock)
  try {
    fetchArchive(archive, pack, get)
    console.log('風待町地图包校验通过，正在解压…')
    const stage = mkdtempSync(join(realpathSync(root), 'install-'))
    try {
      extract(archive, stage)
      const incoming = join(stage, '.work', 'kaze', 'town')
      if (!townAssets(stage) || location(incoming).revision !== pack.revision)
        throw Error('風待町运行文件不完整或版本不符，未安装。')
      // Rename only a complete tree on the same volume. Never overlay a creator's files.
      if (existing) rmdirSync(dir)
      renameSync(incoming, dir)
    } finally { rmSync(stage, { recursive: true, force: true }) }
    rmSync(archive)
    console.log('已安装風待町地图', pack.revision.slice(0, 12))
  } finally { rmSync(lock, { force: true }) }
}
