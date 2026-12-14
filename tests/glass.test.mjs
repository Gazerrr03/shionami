import assert from 'node:assert/strict'
import test from 'node:test'
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { once } from 'node:events'
import { glassEditor } from '../studio/ui/server.mjs'
import { defaultGlass, validGlass } from '../src/ui/glassSettings.mjs'

test('only three complete integer percentages are accepted', () => {
  assert.equal(validGlass(defaultGlass), true)
  assert.equal(validGlass({ transparency: 0, blur: 100, highlight: 1 }), true)
  for (const bad of [null, [], {}, { ...defaultGlass, extra: 'hi' }, { ...defaultGlass, transparency: 101 },
    { ...defaultGlass, blur: 0.2 }, { ...defaultGlass, blur: -1 }, { ...defaultGlass, highlight: '5' }])
    assert.equal(validGlass(bad), false)
})

test('the editor rejects other origins and stale drafts, publishing only the chosen values', async t => {
  const root = mkdtempSync(join(tmpdir(), 'vr-glass-'))
  const file = dir => join(root, dir, 'vr-glass.json')
  const read = dir => JSON.parse(readFileSync(file(dir)))
  for (const dir of ['public', 'dist']) mkdirSync(join(root, dir))
  writeFileSync(file('public'), JSON.stringify(defaultGlass))
  writeFileSync(join(root, 'dist/index.html'), 'test')
  const server = glassEditor({ html: '', script: '' }, root)
  t.after(() => {
    server.close()
    rmSync(root, { recursive: true, force: true })
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const origin = 'http://127.0.0.1:' + server.address().port
  const url = origin + '/api/glass'
  const next = { transparency: 35, blur: 66, highlight: 4 }
  const save = (params = next, headers = {}) => fetch(url, {
    method: 'PUT',
    headers: { Origin: origin, 'X-VR-UI': '1', 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify({ previous: defaultGlass, next: params }),
  })
  assert.equal((await fetch(url)).status, 403)
  assert.equal((await save(next, { Origin: 'null' })).status, 403)
  assert.equal((await save(next, { Origin: 'http://127.0.0.1:5173' })).status, 403)
  assert.equal((await save(next, { 'X-VR-UI': '0' })).status, 403)
  assert.equal((await save({ ...next, note: 'unexpected' })).status, 400)
  assert.equal((await save('a'.repeat(1250))).status, 413)
  assert.deepEqual(read('public'), defaultGlass)
  // Failure to publish must roll back the source as well.
  mkdirSync(file('dist'))
  assert.equal((await save()).status, 500)
  assert.deepEqual(read('public'), defaultGlass)
  rmSync(file('dist'), { recursive: true })
  assert.equal((await save()).status, 200)
  const conflict = await save(defaultGlass)
  assert.equal(conflict.status, 409)
  assert.deepEqual(await conflict.json(), next)
  assert.deepEqual(read('public'), next)
  assert.deepEqual(read('dist'), next)
})
