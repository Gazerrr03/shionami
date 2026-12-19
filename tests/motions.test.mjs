import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { get } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { compileMotionGesture, MotionError } from '../shared/motions.js'
import { createConsoleServer } from '../server/mate-console.mjs'
import { readMotions, saveMotions, validateMotionLibrary } from '../server/motions.mjs'

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'motion-test-'))
  t.after(() => rmSync(root, { force: true, recursive: true }))
  mkdirSync(join(root, 'dist'))
  mkdirSync(join(root, 'public'))
  writeFileSync(join(root, 'dist/index.html'), 'test')
  return { root, source: join(root, 'public/motions.json'), live: join(root, 'dist/motions.json') }
}

test('motion library validates collections, model, IDs, clip references and envelope order', () => {
  const { library } = readMotions()
  assert.deepEqual(validateMotionLibrary(library), library)
  const clip = library.clips[0]
  const m = library.motions[0]
  for (const invalid of [
    null, {}, { ...library, version: 2 }, { ...library, model: '/other.glb' },
    { ...library, motions: undefined }, { ...library, clips: null },
    { ...library, motions: {} }, { ...library, clips: 'bad' },
    { ...library, clips: [clip, clip] }, { ...library, motions: [m, m] },
    { ...library, motions: [{ ...m, kind: 'clip', clip: 'missing' }] },
    { ...library, motions: [{ ...m, tracks: [{ bone: 'Head', envelope: [0, 0.8, 0.5, 1] }] }] },
  ]) assert.throws(() => validateMotionLibrary(invalid), MotionError)
})

test('near/far tracks mirror authored axes and a wave follows side, envelope and scale', () => {
  const { library } = readMotions()
  const tracks = [
    { bone: 'Fin.L', sideMode: 'near', ry: 1 },
    { bone: 'Fin.L', sideMode: 'far', rz: 1 },
    { bone: 'Head', wave: { axis: 'rx', cycles: 1, amp: 0.5, mirror: true } },
  ]
  const [motion] = validateMotionLibrary({ ...library, motions: [{ id: 'test', name: '舞台', tracks }] }).motions
  const gesture = compileMotionGesture(motion, { scale: 0.5 })
  for (const pokeSide of [1, -1]) {
    const calls = []
    const rig = { pokeSide, rot: (...args) => calls.push(args) }
    gesture.apply(0.25, rig)
    assert.equal(calls[0][0], pokeSide > 0 ? 'Fin.L' : 'Fin.R')
    assert.equal(calls[1][0], pokeSide > 0 ? 'Fin.R' : 'Fin.L')
    assert.equal(calls[0][2], pokeSide * 0.5)
    assert.equal(calls[1][3], -pokeSide * 0.5)
    assert.equal(calls[2][1], pokeSide * 0.25)
    gesture.apply(1, rig)
    assert.ok(calls.slice(3).every(([, ...angles]) => angles.every(n => n === 0)))
  }
})

test('a failed dist write restores the exact original file or removes the newly created file', t => {
  const { root, source, live } = fixture(t)
  mkdirSync(live)
  for (const existing of [false, true]) {
    const original = readFileSync('public/motions.json', 'utf8') + '  \n'
    if (existing) writeFileSync(source, original)
    const { library, revision } = readMotions(root)
    library.motions[0].name += ' changed'
    assert.throws(() => saveMotions(root, library, revision), { syscall: 'rename' })
    assert.equal(existsSync(source), existing)
    if (existing) assert.equal(readFileSync(source, 'utf8'), original)
    assert.equal(readdirSync(join(root, 'dist')).some(file => file.endsWith('.tmp')), false)
  }
})

test('console validates access, rejects malformed and stale saves, and serves only approved stage files', async t => {
  const { root, source, live } = fixture(t)
  const server = createConsoleServer({ root, configPath: join(root, 'config.json') })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  const port = server.address().port
  const url = 'http://127.0.0.1:' + port
  const headers = { 'x-mate-console': '1', 'content-type': 'application/json', origin: url }
  const put = (payload, extra = {}) => fetch(url + '/api/motions', {
    method: 'PUT', headers: { ...headers, ...extra }, body: JSON.stringify(payload),
  })
  for (const path of ['/api/motions', '/api/expressions']) {
    assert.equal((await fetch(url + path)).status, 403)
    assert.equal((await fetch(url + path, { headers })).status, 200)
  }
  const { library, revision } = await (await fetch(url + '/api/motions', { headers })).json()
  const updated = structuredClone(library)
  updated.motions[0].name += ' v2'
  const payload = { library: updated, revision }
  assert.equal((await put(payload, { origin: 'http://localhost:1' })).status, 403)
  assert.equal((await put(payload, { 'x-mate-console': '' })).status, 403)
  assert.equal((await put(payload, { 'content-type': 'text/plain' })).status, 415)
  assert.equal(existsSync(source), false)
  const ok = await put(payload)
  assert.equal(ok.status, 200)
  const saved = await ok.json()
  const raw = readFileSync(source)
  assert.deepEqual(saved.library, updated)
  assert.deepEqual(JSON.parse(raw), updated)
  assert.notEqual(saved.revision, revision)
  const conflict = await put({ library, revision })
  assert.equal(conflict.status, 409)
  assert.equal((await conflict.json()).current.revision, saved.revision)
  for (const invalid of [null, { library }, { library, revision: '' }, { library, revision: null },
    { library: {}, revision: saved.revision }, { library: { ...library, clips: {} }, revision: saved.revision },
    { library: { ...library, motions: null }, revision: saved.revision }]) {
    assert.equal((await put(invalid)).status, 400)
    assert.deepEqual(readFileSync(source), raw)
    assert.deepEqual(readFileSync(live), raw)
  }
  for (const path of ['/motion.mjs', '/motion-stage.mjs', '/game/deepseek-performance.js', '/game/performance.mjs',
    '/game/deepseek-skirt.js', '/shared/rig.js', '/shared/motions.js',
    '/shared/expressions.js', '/vendor/three/build/three.module.js']) {
    const response = await fetch(url + path)
    assert.equal(response.status, 200, path)
    assert.match(response.headers.get('content-type'), /javascript/)
    await response.text()
  }
  // Send the original path without the URL constructor normalising '..' first.
  for (const path of ['/game/other.ts', '/shared/other.js', '/vendor/three/package.json',
    '/vendor/three/../../shared/rig.js', '/shared/../pet/renderer/actions.js', '/game/../main.ts']) {
    const status = await new Promise((resolve, reject) => {
      get({ hostname: '127.0.0.1', port, path }, response => {
        response.resume()
        resolve(response.statusCode)
      }).on('error', reject)
    })
    assert.equal(status, 404, path)
  }
})
