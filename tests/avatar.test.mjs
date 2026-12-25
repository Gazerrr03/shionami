import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { mkdir, mkdtemp, readFile, realpath, rename, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { Group, MeshBasicMaterial } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { avatarFile, avatarPath } from '../server/avatar.mjs'
import { publishAvatar } from '../server/publish-avatar.mjs'
import { Body } from '../src/game/body.ts'
import { DeepSeek } from '../src/game/deepseek.ts'
import { readMotions, saveMotions } from '../server/motions.mjs'
import { publicSelection } from '../server/project.mjs'

async function fixture(t) {
  const dir = await realpath(await mkdtemp(join(tmpdir(), 'published-avatar-')))
  t.after(() => rm(dir, { recursive: true, force: true }))
  return dir
}

test('the active model replaces a stale offline motion URL and stale client edits are refused', async (t) => {
  const dir = await fixture(t)
  await mkdir(join(dir, 'public'))
  const old = { ...readMotions().library, model: '/assets/mates/old/models/test.glb' }
  await writeFile(join(dir, 'public/motions.json'), JSON.stringify(old))
  const { library, revision } = readMotions(dir)
  assert.equal(library.model, publicSelection.avatar.url)
  assert.throws(() => saveMotions(dir, old, revision), /不匹配/)
})

test('the same URL revalidates a same-size replacement, rejects redirection and survives failed publishing', async (t) => {
  const dir = await fixture(t)
  const name = join(dir, 'avatar.glb'),
    source = join(dir, 'source.glb')
  const asset = avatarFile(name)
  await writeFile(name, 'model bytes one')
  const server = createServer((req, res) => asset.serve(req, res))
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  const url = 'http://127.0.0.1:' + server.address().port + publicSelection.avatar.url
  const response = await fetch(url)
  const tag = response.headers.get('etag')
  assert.equal(response.headers.get('cache-control'), 'no-cache')
  assert.equal(tag, '"' + (await asset.revision()) + '"')
  assert.equal(await response.text(), 'model bytes one')
  const headers = { 'if-none-match': tag }
  assert.equal((await fetch(url, { headers })).status, 304)
  await writeFile(source, 'model bytes two')
  await assert.rejects(publishAvatar(source, name))
  assert.equal(await readFile(name, 'utf8'), 'model bytes one')
  await rename(source, name)
  const newer = await fetch(url, { headers })
  assert.equal(await newer.text(), 'model bytes two')
  assert.notEqual(newer.headers.get('etag'), tag)
  await rename(name, source)
  await symlink(source, name)
  assert.equal(await asset.revision(), undefined)
  assert.equal((await fetch(url)).status, 404)
})

test('fitting 15 follows the game skeleton and rebinds cloth, touch and face without replacing the player', async (t) => {
  const dir = await fixture(t)
  const target = join(dir, 'avatar.glb')
  await publishAvatar(avatarPath, target)
  const data = await readFile(target)
  const loader = new GLTFLoader()
  loader.register(() => ({ name: 'no-images', loadMaterial: async () => new MeshBasicMaterial() }))
  const load = () => loader.parseAsync(data.buffer.slice(data.byteOffset, data.byteOffset + data.length), '')
  const actor = new DeepSeek(await load(), { value: 0 })
  const body = new Body(actor)
  const original = actor.getObjectByName('Body')
  const root = actor.controls
  const gait = body.gait
  assert.throws(() => actor.replaceAvatar({ scene: new Group(), animations: [] }))
  assert.equal(actor.getObjectByName('Body'), original)
  const old = actor.replaceAvatar(await load())
  body.bindAvatar()
  assert.equal(old.parent, null)
  assert.equal(actor.controls, root)
  assert.equal(body.gait, gait)
  assert.ok(!body.touches.surface.meshes.includes(original))
  const skin = actor.getObjectByName('Body')
  const cloth = actor.getObjectByName('Bodice')
  assert.ok(body.touches.surface.meshes.includes(cloth))
  assert.equal(Object.keys(actor.getObjectByName('Face').morphTargetDictionary).length, 59)
  const weight = (mesh, key) => mesh.morphTargetInfluences[mesh.morphTargetDictionary[key]]
  let peak = 0,
    gap = 0
  for (let i = 0; i < 120; i++) {
    actor.position.y = i < 30 ? 0.13 * Math.sin((i / 30) * Math.PI) : 0
    actor.animate(1 / 60, 0, 0, 0, false, 0)
    const load = weight(skin, 'SupportBody'),
      seam = weight(cloth, 'SupportCloth')
    assert.ok(Number.isFinite(load) && Number.isFinite(seam))
    peak = Math.max(peak, Math.abs(load))
    gap = Math.max(gap, Math.abs(load - seam) * 0.015)
  }
  assert.ok(peak > 0.1 && peak < 1)
  assert.ok(gap > 0 && gap <= 0.00225)
  actor.animate(0, 0, 0, 0, false, 0)
  assert.equal(weight(cloth, 'SupportCloth'), 0)
})
