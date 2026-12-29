import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import {
  appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync,
  realpathSync, rmSync, writeFileSync,
} from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { installTown } from '../windows/setup-town.mjs'
import { requireMap } from '../windows/pcvr.mjs'

const archive = 'archive'
const pack = {
  revision: 'a'.repeat(64), filename: 'fixture.zip', url: 'https://example.invalid/fixture.zip',
  bytes: archive.length, sha256: createHash('sha256').update(archive).digest('hex'),
}

function fixture(t) {
  const root = mkdtempSync(join(realpathSync(tmpdir()), '風待町 PCVR '))
  t.after(() => rmSync(root, { force: true, recursive: true }))
  const dir = join(root, 'town')
  const part = join(root, pack.filename + '.part')
  const requests = []
  function get(url, file, resume) {
    assert.equal(url, pack.url)
    assert.equal(file, part)
    requests.push(resume)
    if (resume) appendFileSync(file, archive.slice(readFileSync(file).length))
    else writeFileSync(file, archive)
    return 0
  }
  function extract(file, stage) {
    assert.equal(readFileSync(file, 'utf8'), archive)
    const incoming = join(stage, '.work', 'kaze', 'town')
    mkdirSync(incoming, { recursive: true })
    writeFileSync(join(incoming, 'map.json'), JSON.stringify({ revision: pack.revision }))
    writeFileSync(join(incoming, 'world.json'), JSON.stringify({ meshes: { tree: ['trees'] } }))
    for (const name of ['trees.kz', 'streets.json', 'navigation.json', 'sora.png', 'yoizora.png',
      'surfaces.png', 'lettering.png', 'ripples.png']) writeFileSync(join(incoming, name), '1')
    return incoming
  }
  const install = overrides => installTown(dir, { pack, get, extract, ...overrides })
  return { root, dir, part, requests, get, extract, install }
}

test('first PCVR install publishes a complete map, then starts offline and respects local versions', t => {
  const { root, dir, requests, install } = fixture(t)
  install()
  assert.deepEqual(readdirSync(root), ['town'])
  assert.equal(requireMap(dir), pack.revision)
  const custom = 'b'.repeat(64)
  writeFileSync(join(dir, 'map.json'), JSON.stringify({ revision: custom }))
  install()
  assert.equal(requireMap(dir), custom)
  assert.deepEqual(requests, [false])
})

test('incomplete authored directories are not replaced, empty directories can be installed', t => {
  const { dir, requests, install } = fixture(t)
  mkdirSync(dir)
  install()
  assert.equal(requireMap(dir), pack.revision)
  const draft = join(dir, 'draft')
  mkdirSync(draft)
  writeFileSync(join(draft, 'work.kz'), 'my work')
  assert.throws(() => requireMap(draft), /map\.json/)
  assert.equal(readFileSync(join(draft, 'work.kz'), 'utf8'), 'my work')
  assert.deepEqual(requests, [false])
})

test('interrupted download survives a second launch, then resumes without exposing a partial map', t => {
  const { root, dir, part, requests, install } = fixture(t)
  assert.throws(() => install({ get() {
    writeFileSync(part, 'arc')
    assert.throws(() => install(), /另一个窗口/)
    return 18
  } }), /续传/)
  assert.deepEqual(readdirSync(root), [pack.filename + '.part'])
  assert.equal(existsSync(dir), false)
  install()
  assert.deepEqual(requests, [true])
  assert.equal(requireMap(dir), pack.revision)
})

test('unsupported ranges and corrupted partial files each retry once with a fresh download', t => {
  for (const kind of ['range', 'corrupt', 'oversized']) {
    const { part, get, install, requests } = fixture(t)
    writeFileSync(part, kind === 'oversized' ? 'too many bytes' : 'bad')
    install({ get(url, file, resume) {
      if (resume && kind === 'range') { requests.push(true); return 33 }
      return get(url, file, resume)
    } })
    assert.deepEqual(requests, kind === 'oversized' ? [false] : [true, false])
  }
})

test('a corrupt new ZIP cannot reach the extractor or create the map directory', t => {
  const { root, part, install } = fixture(t)
  assert.throws(() => install({
    get() { writeFileSync(part, 'corrupt'); return 0 },
    extract() { assert.fail('unverified data') },
  }), /校验失败/)
  assert.deepEqual(readdirSync(root), [])
})

test('extraction errors, missing data and wrong revisions leave only a verified reusable archive', t => {
  const { root, dir, extract, install, requests } = fixture(t)
  for (const reason of ['error', 'missing', 'revision']) {
    assert.throws(() => install({ extract(file, stage) {
      const incoming = extract(file, stage)
      if (reason === 'error') throw Error('disk full')
      if (reason === 'missing') rmSync(join(incoming, 'trees.kz'))
      else writeFileSync(join(incoming, 'map.json'), JSON.stringify({ revision: 'b'.repeat(64) }))
    } }), /disk full|未安装/)
    assert.deepEqual(readdirSync(root), [pack.filename + '.part'])
  }
  install()
  assert.equal(requireMap(dir), pack.revision)
  assert.deepEqual(requests, [false])
})
