import { test } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import * as T from 'three'
import { workspace } from '../studio/engine/files.mjs'
import { browse, run } from '../studio/engine/cli.mjs'
import { audit, checkRoute, doorInView, lane } from '../studio/engine/walk.mjs'
import { slice } from '../studio/engine/sections.mjs'
import { fitView, naturalTerrain, phaseLayers, pickSite, sectionCaps, streets } from '../studio/engine/atlas.mjs'
import { compileTerrain, defaultBlankTerrainSpec } from '../studio/engine/terrain.mjs'

const survey = 'assets/worlds/demo/survey.json'
const brief = 'assets/worlds/demo/briefs/house-a.md'
const walkPath = 'assets/worlds/demo/walk.json'
const path = 'buildings/test.json'
const value = {
  name: '试案', ward: 'harbor', brief: 'house-a', floors: 2, bays: 3,
  corridor: 'walk', doorPct: 50, servicePct: 50,
}

// 1x1 valid transparent PNG data URL for testing screenshot persistence
const TINY_PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='

function boxSolid(name, x0, x1, y0, y1, z0, z1, extra = {}) {
  return {
    name,
    material: extra.material ?? 'stone',
    layer: extra.layer ?? 'shell',
    ...extra,
    points: [
      [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1],
      [x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1],
    ],
  }
}

function syntheticWalk() {
  const solids = [
    boxSolid('Terrain base', -1, 15, -1, 0, -1, 13, { layer: 'terrain', material: 'rock' }),
    boxSolid('Lower street', 0, 4, -0.2, 0, 0, 12, { layer: 'roads', floor: '下街', group: 'street' }),
    boxSolid('Upper street', 10, 14, 3.4, 3.6, 0, 12, { layer: 'roads', floor: '上街', group: 'street' }),
    ...Array.from({ length: 20 }, (_, i) =>
      boxSolid('Stair tread', 4 + i * 0.3, 4 + (i + 1) * 0.3, i * 0.18, (i + 1) * 0.18, 0.2, 2.8, {
        layer: 'roads', floor: '公阶', group: 'street',
      })
    ),
    boxSolid('Lower floor', 4, 8, -0.2, 0, 8, 12, { layer: 'shell', floor: '水阁', group: 'house-a' }),
    boxSolid('West wall N', 4, 4.2, 0, 3, 8, 9.2, { layer: 'shell', group: 'house-a' }),
    boxSolid('West wall S', 4, 4.2, 0, 3, 10.8, 12, { layer: 'shell', group: 'house-a' }),
    boxSolid('Roof A', 4, 8, 3, 3.2, 8, 12, { layer: 'shell', cover: true, group: 'house-a' }),
    boxSolid('Work desk', 6.8, 7.6, 0, 0.85, 9.4, 10.6, { layer: 'furniture', material: 'wood', group: 'house-a' }),
    boxSolid('Bridge floor', 0, 10, 3.4, 3.6, 4, 8, { layer: 'shell', floor: '桥屋', group: 'bridge' }),
    boxSolid('Bridge roof', 0, 10, 6.4, 6.6, 4, 8, { layer: 'shell', cover: true, group: 'bridge' }),
  ]
  const hillside = [
    [[0, 0, 0], [7, 2, 0], [14, 4, 0]],
    [[0, 0, 6], [7, 2.5, 6], [14, 4.5, 6]],
    [[0, 0.5, 12], [7, 2.5, 12], [14, 5, 12]],
  ]
  const bands = [
    { name: '下街', x: 0, end: 4, axis: 2, y: 0, start: 0, stop: 12 },
    { name: '上街', x: 10, end: 14, axis: 12, y: 3.6, start: 0, stop: 12 },
  ]
  const cross = [[0, 1, 1.5, 2.6, '公阶']]
  const homes = [
    {
      id: 'house-a', number: 1, label: '水阁', street: '下街', y: 0, direction: 1,
      bounds: [4, 8, 8, 12], doors: [[4, 0, 10]], approach: [2, 10], stop: [5.5, 10],
      form: '单层', things: ['Work desk'],
    },
    {
      id: 'bridge', number: 2, label: '桥屋', street: '上街', y: 3.6, direction: -1,
      bounds: [0, 4, 10, 8], doors: [[10, 3.6, 6]], approach: [12, 6], stop: [6, 6],
      form: '过街桥', things: [],
    },
  ]
  return {
    origin: [100, 200, 0],
    colors: { stone: 'c8c2b4', rock: 'b0a695', wood: '8b5a3c' },
    solids, hillside, bands, cross, homes,
    views: [
      { id: 'start', label: '起点', position: [2, 0, 1.5], target: [2, 1.6, 6] },
      { id: 'house-a', label: '水阁', position: [2, 0, 10], target: [4, 1.5, 10] },
      { id: 'bridge', label: '桥屋', position: [12, 3.6, 6], target: [10, 5.1, 6] },
    ],
    route: [
      [2, 10], [5.5, 10], [2, 10], [2, 1.5],
      [12, 1.5], [12, 6], [6, 6], [12, 6], [12, 1.5], [2, 1.5],
    ],
    publicRoute: [
      [2, 10], [2, 1.5], [12, 1.5], [12, 6], [12, 1.5], [2, 1.5],
    ],
  }
}

function setup(t, { withWalk = false, autoSeedBlankMap = false } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'tide-files-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  for (const dir of ['assets/worlds/demo/briefs', '.local']) mkdirSync(join(root, dir), { recursive: true })
  writeFileSync(join(root, survey), JSON.stringify({ name: '测试城', wards: [{ id: 'harbor', name: '港区' }] }))
  writeFileSync(join(root, brief), '# 01　水阁\n\n测试住户')
  writeFileSync(join(root, '.local/secret.md'), '私有测试标记')
  if (withWalk) writeFileSync(join(root, walkPath), JSON.stringify(syntheticWalk()))
  return { root, engine: workspace(root, { autoSeedBlankMap }) }
}

test('blank natural terrain sandbox compiles continuous heightfield, slopes, polylines, boxes and first-person walking', async t => {
  const { engine } = setup(t, { autoSeedBlankMap: true })
  const spec = defaultBlankTerrainSpec()
  assert.equal(spec.roads.length, 0)
  assert.equal(spec.parcels.length, 0)
  assert.equal(spec.solids.length, 0)

  const terrain = compileTerrain(spec)
  assert.ok(terrain.summary.minElevM < 0 && terrain.summary.maxElevM > 18)

  // Polyline & box spatial context sampling
  const poly = terrain.samplePolyline([[-10, 0, 32], [4, 0, 12], [18, 0, -16]])
  assert.equal(poly.points.length, 3)
  assert.ok(poly.stats.lengthM > 45 && poly.stats.avgSlopePct >= 0)
  const box = terrain.sampleBox(-20, 0, 20, 30)
  assert.equal(box.stats.areaM2, 1200)
  assert.ok(box.stats.maxElevM > box.stats.minElevM)

  // Continuous first-person walking directly on natural terrain (and blocking open sea)
  const { ground, move, landings } = lane(spec)
  const beach = terrain.views[0].position
  assert.ok(ground(beach[0], beach[2], beach[1]) !== null)
  const stepped = move(beach, 3, -4)
  assert.ok(Math.hypot(stepped[0] - beach[0], stepped[2] - beach[2]) > 4.5)
  assert.equal(ground(-14, 95, 0), null) // Deep water in cove is blocked
  assert.ok(landings(beach[0], beach[2]).length === 1)

  // CLI terrain queries & transactional map update
  const ptInfo = run(engine, ['terrain', '10,10'])
  assert.equal(typeof ptInfo.elevation, 'number')
  assert.equal(typeof ptInfo.slopePct, 'number')
  const prof = run(engine, ['terrain', '-10,30,15,-20'])
  assert.equal(prof.points.length, 17)

  const viewAt = await run(engine, ['at', `#maps/blank-terrain.json@${beach[0]},${beach[1]},${beach[2]},1.2,-0.1`])
  assert.equal(typeof viewAt.slopePct, 'number')

  const base = run(engine, ['read', 'maps/blank-terrain.json']).revision
  const p = engine.preview({ op: 'update', path: 'maps/blank-terrain.json', base, patch: { name: '海湾新场地' } })
  const applied = engine.apply(p.ticket)
  assert.equal(run(engine, ['read', 'maps/blank-terrain.json']).value.name, '海湾新场地')
  engine.apply(p.ticket, true)
  assert.equal(run(engine, ['read', 'maps/blank-terrain.json']).revision, base)
  assert.ok(applied.revision !== base)
})

test('local workspace spatial comments support POV, polyline, box, screenshots, Before/After update and deletion', async t => {
  const { engine } = setup(t, { autoSeedBlankMap: true })
  const server = browse(engine).listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  const url = 'http://127.0.0.1:' + server.address().port

  // Cross-origin POST is rejected
  const cross = await fetch(url + '/api/comments', {
    method: 'POST',
    headers: { Origin: 'https://evil.example', 'Content-Type': 'application/json' },
    body: '{}',
  })
  assert.equal(cross.status, 403)

  // Create POV comment with before + annotated sketch PNGs
  const createRes = await fetch(url + '/api/comments', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      assetId: 'maps/blank-terrain.json',
      kind: 'polyline',
      viewMode: 'scene',
      text: '顺着这条谷地缓坡开主路',
      camera: { position: [-40, 85, 90], target: [0, 4, 0], yaw: 1.1, pitch: -0.6, fov: 40, aspectMode: 'desktop' },
      spatial: {
        anchor: [4, 5.2, 12],
        elevation: 5.2,
        slopePct: 11.4,
        location: '近岸坡地',
        targetLayer: 'roads',
        polyline: [[-10, 1.8, 32], [4, 5.2, 12], [18, 9.8, -16]],
        polylineStats: { pointCount: 3, lengthM: 55.4, netClimbM: 8.0, avgSlopePct: 14.4, maxSlopePct: 16.2 },
      },
      beforePng: TINY_PNG,
      annotatedPng: TINY_PNG,
    }),
  })
  assert.equal(createRes.status, 201)
  const created = await createRes.json()
  assert.equal(created.id, 'c-001')
  assert.equal(created.number, 1)

  // Agent reads via CLI
  const openList = run(engine, ['comments', 'open'])
  assert.equal(openList.length, 1)
  assert.equal(run(engine, ['comment', 'c-001']).spatial.polyline.length, 3)

  // Serve screenshot media
  const imgRes = await fetch(url + '/comment-media/c-001/annotated')
  assert.equal(imgRes.status, 200)
  assert.equal(imgRes.headers.get('content-type'), 'image/png')

  // Agent resolves & human attaches same-camera After PNG
  run(engine, ['resolve', 'c-001', '已按折线生成缓坡路基'])
  assert.equal(run(engine, ['comment', 'c-001']).status, 'pending-verify')
  const patchRes = await fetch(url + '/api/comments/c-001', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ afterPng: TINY_PNG, status: 'resolved' }),
  })
  assert.equal(patchRes.status, 200)
  assert.equal((await fetch(url + '/comment-media/c-001/after')).status, 200)

  // Delete comment cleanly
  const delRes = await fetch(url + '/api/comments/c-001', { method: 'DELETE' })
  assert.equal(delRes.status, 200)
  assert.equal(run(engine, ['comments']).length, 0)
  assert.equal((await fetch(url + '/comment-media/c-001/before')).status, 404)
})

test('only registered sources are searchable and sources cannot be replaced', t => {
  const { engine } = setup(t)
  const results = run(engine, ['list', '测试住户'])
  assert.equal(results.length, 1)
  assert.equal(results[0].path, brief)
  assert.equal(results[0].writable, false)
  assert.throws(() => run(engine, ['read', '.local/secret.md']), { code: 'NOT_FOUND' })
  for (const target of [brief, survey, '../project.json', 'drafts/../secret.md', 'drafts/a/b.md', '.env', 'drafts/ab.exe']) {
    assert.throws(() => engine.preview({ op: 'create', path: target, value: 'test' }), { code: 'READ_ONLY' })
  }
})

test('create, partial update, delete and restore across processes preserve the original bytes', t => {
  const { root, engine } = setup(t)
  const a = engine.preview({ op: 'create', path, value })
  assert.equal(a.state, 'ready')
  assert.equal(engine.catalog().length, 2)
  const { revision: base } = workspace(root).apply(a.ticket)
  assert.equal(engine.review(a.ticket).state, 'applied')
  const b = engine.preview({ op: 'update', path, base, patch: { doorPct: 33, servicePct: 33 } })
  assert.deepEqual(b.fields, ['doorPct', 'servicePct'])
  const edited = engine.apply(b.ticket)
  assert.equal(run(engine, ['read', path]).value.name, value.name)
  const del = engine.preview({ op: 'delete', path, base: edited.revision })
  engine.apply(del.ticket)
  assert.throws(() => run(engine, ['read', path]), { code: 'NOT_FOUND' })
  engine.apply(del.ticket, true)
  assert.equal(run(engine, ['read', path]).value.doorPct, 33)
  engine.apply(b.ticket, true)
  assert.equal(readFileSync(join(root, '.work/engine', path), 'utf8'), a.after)
  engine.apply(a.ticket, true)
  assert.equal(engine.catalog().length, 2)
})

test('two previews never silently overwrite a newer file or undo a third edit', t => {
  const { engine } = setup(t)
  const notePath = 'drafts/notes.md'
  const a = engine.preview({ op: 'create', path: notePath, value: '桥' })
  const { revision: base } = engine.apply(a.ticket)
  const update = v => engine.preview({ op: 'update', path: notePath, base, value: v })
  const first = update('廊桥'), second = update('浮桥')
  engine.apply(first.ticket)
  assert.equal(engine.review(second.ticket).state, 'stale')
  for (const fn of [() => engine.apply(second.ticket), () => engine.apply(a.ticket, true), () => update('新桥')]) {
    assert.throws(fn, { code: 'STALE_BASE' })
  }
  assert.equal(run(engine, ['read', notePath]).value, '廊桥')
})

test('building fields, references and aligned entrances are validated again at apply', t => {
  const { engine, root } = setup(t)
  const plan = patch => engine.preview({ op: 'create', path, value: { ...value, ...patch } })
  for (const patch of [{ floors: 13 }, { bays: 1.1 }, { doorPct: 5 }, { servicePct: 60 }, { door: 20 }, { brief: 'missing' }, { ward: 'unknown' }]) {
    assert.throws(() => plan(patch))
  }
  const p = plan({})
  writeFileSync(join(root, survey), '{"wards":[]}')
  assert.throws(() => engine.apply(p.ticket), { code: 'UNKNOWN_WARD' })
  assert.equal(engine.review(p.ticket).state, 'ready')
})

test('building drafts work without a mounted city survey while enforcing slug IDs', t => {
  const root = mkdtempSync(join(tmpdir(), 'tide-empty-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const engine = workspace(root)
  const p = engine.preview({ op: 'create', path: 'buildings/pavilion.json', value: { name: '临水亭', ward: 'new-bay', floors: 2, bays: 3, doorPct: 50, servicePct: 50, corridor: 'walk' } })
  assert.equal(p.state, 'ready')
  engine.apply(p.ticket)
  assert.equal(run(engine, ['read', 'buildings/pavilion.json']).value.ward, 'new-bay')
  assert.throws(() => engine.preview({ op: 'create', path: 'buildings/bad.json', value: { name: '错', ward: 'BAD_ID', floors: 1, bays: 1, doorPct: 50, corridor: 'closed' } }), { code: 'UNKNOWN_WARD' })
})

test('tampered preview, invalid input and conflicting lock fail closed', t => {
  const { engine, root } = setup(t)
  const req = { op: 'create', path: 'drafts/data.json', value: { reading: 2 } }
  const p = engine.preview(req)
  assert.throws(() => engine.preview({ ...req, extra: true }))
  assert.throws(() => engine.preview({ ...req, value: { text: 'x'.repeat(65536) } }))
  assert.throws(() => engine.review('../secret'))
  writeFileSync(join(root, '.work/engine/history', p.ticket + '.json'), '{}')
  assert.throws(() => engine.apply(p.ticket), { code: 'BAD_TICKET' })
  writeFileSync(join(root, '.work/engine/write.lock'), 'another')
  assert.throws(() => engine.apply(p.ticket), { code: 'BUSY' })
})

test('an intermediate directory cannot redirect drafts outside the workspace', t => {
  const { engine, root } = setup(t)
  const p = engine.preview({ op: 'create', path: 'drafts/secret.md', value: 'x' })
  symlinkSync(join(root, '.local'), join(root, '.work/engine/drafts'), 'junction')
  assert.throws(() => engine.apply(p.ticket), { code: 'UNSAFE_PATH' })
  assert.throws(() => engine.catalog(), { code: 'UNSAFE_PATH' })
  assert.equal(readFileSync(join(root, '.local/secret.md'), 'utf8'), '私有测试标记')
})

test('browser only exposes allowlisted catalog, experiential assets and named reviews', async t => {
  const { engine } = setup(t)
  const server = browse(engine).listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  const url = 'http://127.0.0.1:' + server.address().port
  const p = engine.preview({ op: 'create', path, value })
  assert.equal((await (await fetch(url + '/review/' + p.ticket)).json()).state, 'ready')
  assert.equal((await fetch(url + '/catalog', { method: 'POST' })).status, 405)
  assert.equal((await fetch(url + '/catalog', { headers: { Origin: 'https://example.org' } })).status, 403)
  assert.equal((await fetch(url + '/.local/secret.md')).status, 404)
  assert.equal((await fetch(url + '/apply/' + p.ticket)).status, 404)
  assert.equal((await (await fetch(url + '/catalog')).json()).length, 2)
  engine.apply(p.ticket)
  const rows = await (await fetch(url + '/catalog')).json()
  assert.equal(rows.length, 3)
  assert.ok(!JSON.stringify(rows).includes('私有测试标记'))
})

test('generic spatial walk engine handles stairs, doorways, furniture clearance and stacked floors', t => {
  const { engine } = setup(t, { withWalk: true })
  const data = run(engine, ['read', walkPath]).value
  const result = audit(data)
  assert.equal(result.tour.approaches, 2)
  assert.equal(result.tour.entered, 2)
  assert.equal(result.public.approaches, 2)
  assert.equal(result.public.entered, 0)
  assert.deepEqual(run(engine, ['walk', 'audit']), result)

  const { ground, move, locate, landings } = lane(data)
  assert.equal(locate([2, 0, 6]), '下街')
  assert.equal(locate([2, 3.6, 6]), '桥屋')
  assert.deepEqual(landings(2, 6).map(o => o.label), ['桥屋', '下街'])

  assert.ok(move([5.5, 0, 10], 3, 0)[0] < 6.7)
  assert.equal(ground(-5, 5, 0), null)

  const blocked = { ...data, solids: [...data.solids, boxSolid('封门', 4, 4.3, 0, 2.5, 9.2, 10.8)] }
  assert.throws(() => checkRoute(blocked), /路线被挡/)
  assert.equal(checkRoute(blocked, { closed: true }).thresholds, 2)

  assert.equal(doorInView(data.homes, [2, 0, 10], 0)?.id, 'house-a')
  assert.equal(doorInView(data.homes, [12, 3.6, 6], Math.PI)?.id, 'bridge')
})

test('prism section slicing, aerial 5-phase layers, fitView and stacked floor picking work generically', () => {
  const data = syntheticWalk()
  const active = i => Object.keys(phaseLayers(i)).filter(id => phaseLayers(i)[id])
  assert.deepEqual([0, 1, 2, 3, 4].map(active), [
    ['terrain'], ['terrain', 'roads'], ['terrain', 'roads', 'plots'],
    ['terrain', 'roads', 'shell'], ['terrain', 'roads', 'shell', 'furniture'],
  ])

  const desk = data.solids.find(s => s.name === 'Work desk')
  assert.equal(slice(desk.points, 1, 0.4).length, 1)
  assert.equal(slice(desk.points, 1, 2.0).length, 0)
  assert.equal(slice(desk.points, 2, 10).length, 1)

  const [slope, lines] = naturalTerrain(data.hillside).children
  assert.ok(slope.geometry.attributes.position.count > 0)
  assert.ok(lines.geometry.attributes.position.count > 0)

  const network = streets(data)
  assert.ok(network.children[0].geometry.attributes.position.count > 0)

  const cut = new T.Group()
  sectionCaps(cut, data, 1.2, phaseLayers(4))
  assert.ok(cut.children[0].geometry.attributes.position.count > 0)
  sectionCaps(cut, data, Infinity, phaseLayers(4))
  assert.equal(cut.children.length, 0)

  const camera = new T.PerspectiveCamera(37, 1280 / 720, .08, 1750)
  const { centre, position } = fitView(data, camera, false, 720)
  assert.ok(position.distanceTo(centre) > 5)

  const { landings } = lane(data)
  const ray = new T.Raycaster(new T.Vector3(2, 20, 6), new T.Vector3(0, -1, 0))
  const slabs = [3.6, 0].map(y => {
    const group = new T.Group()
    const slab = new T.Mesh(new T.BoxGeometry(2, .2, 2))
    slab.position.set(2, y - .1, 6)
    group.add(slab)
    group.updateMatrixWorld()
    return group
  })
  assert.deepEqual(pickSite(ray, slabs, Infinity, landings).options.map(o => o.label), ['桥屋', '下街'])
  assert.deepEqual(pickSite(ray, slabs, 1.5, landings).options.map(o => o.label), ['下街'])
  slabs[0].visible = false
  assert.ok(Math.abs(pickSite(ray, slabs, Infinity, landings).point.y) < 1e-4)
})

test('CLI viewpoint resolution works on synthetic walk spaces and real seaside-home scene', async t => {
  const { engine } = setup(t, { withWalk: true })
  const view = await run(engine, ['at', 'http://127.0.0.1:1/#' + walkPath + '@5.5,0,10,0,-0.6'])
  assert.equal(view.location, '水阁')
  assert.deepEqual(view.survey, [105.5, 190, 0])
  assert.equal(view.centreSolid.name, 'Work desk')
  assert.equal(view.centreSolid.material, 'wood')
  assert.equal(view.brief.path, brief)

  const project = workspace(fileURLToPath(new URL('../', import.meta.url)))
  const home = await run(project, ['at', '#assets/scenes/seaside-home/scene.json@0.358,2.94,0.579,-1.32,-0.2'])
  assert.equal(home.location, '客厅')
  for (const bad of ['5.5,100,10,0,0', '0,0,0,NaN,0', '5.5,0,10,,0']) {
    await assert.rejects(run(engine, ['at', '#' + walkPath + '@' + bad]), /视点已失效/)
  }
})

// Exercise the shipped project sources through the public read & experiential assets interface.
const project = workspace(fileURLToPath(new URL('../', import.meta.url)))
const read = p => run(project, ['read', p])

test('experiential assets catalog filters out config noise and surfaces maps, models, textures, audio and blueprints', () => {
  const list = run(project, ['assets'])
  const cats = new Set(list.map(a => a.category))
  for (const c of ['map', 'model', 'texture', 'audio', 'blueprint']) assert.ok(cats.has(c), c)
  assert.ok(!list.some(a => a.id === 'project.json' || a.id.endsWith('.mjs') || a.id.endsWith('.ts')))
})

test('offline agent playground distinguishes tool use, disabled tool and blocked route on shipped scene', async () => {
  const scenePath = 'assets/scenes/seaside-home/scene.json'
  const before = read(scenePath).revision
  const open = await run(project, ['trace', 'open'])
  const disabled = await run(project, ['trace', 'disabled'])
  const blocked = await run(project, ['trace', 'blocked'])
  assert.equal(open.simulatedModel, true)
  assert.equal(open.target, scenePath)
  assert.equal(open.trace.steps, 2)
  assert.deepEqual(open.trace.tools, [{ name: 'check_space', ok: true }])
  assert.match(open.reply.join(''), /阳台/)
  assert.deepEqual(disabled.trace.tools, [])
  assert.equal(blocked.trace.fallback, true)
  assert.deepEqual(blocked.trace.tools, [{ name: 'check_space', ok: false }])
  assert.ok(blocked.steps.some(s => s.name === '路线未走通'))
  assert.equal(read(scenePath).revision, before)
})

test('the motion manifest resolves to mesh, material and real embedded image data', () => {
  const motion = read('public/motions.json').value
  const avatar = read(motion.model.slice(1))
  const { meshes, materials, pictures, clips } = avatar.value
  for (const clip of motion.clips) assert.ok(clips.includes(clip.clip))
  const part = meshes.find(m => m.node === 'Hairstyle')
  const map = materials[part.materials[0]].maps.find(m => m.slot === 'baseColorTexture')
  assert.equal(pictures[map.image].name, '02-hair_basecolor')
  const jpg = project.binary(avatar.revision, map.image)
  assert.equal(jpg.type, 'image/jpeg')
  assert.deepEqual([...jpg.bytes.subarray(0, 2)], [255, 216])
  assert.equal(project.binary(avatar.revision, pictures.length), undefined)
  assert.equal(project.binary('0'.repeat(64)), undefined)
  const home = read('public/models/quest3/kagurazaka.glb')
  assert.ok(home.value.meshes.some(m => m.vertexColors))
  assert.equal(home.value.pictures.length, 0)
})

test('runtime capability bridge exposes mate-console domains read-only and never leaks secrets', async t => {
  const root = mkdtempSync(join(tmpdir(), 'tide-rt-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  mkdirSync(join(root, '.local'), { recursive: true })
  writeFileSync(join(root, '.local/byok.json'), JSON.stringify({
    version: 1,
    activeId: 'p1',
    profiles: [{ id: 'p1', name: 'Test Route', baseUrl: 'https://example.invalid/v1', model: 'm1', apiKey: 'sk-SUPER-SECRET-TEST-KEY' }],
  }))
  const isolated = workspace(root)
  const route = run(isolated, ['runtime', 'route'])
  assert.equal(route.activeProfile.name, 'Test Route')
  assert.equal(route.activeProfile.hasKey, true)
  assert.ok(!JSON.stringify(route).includes('sk-SUPER-SECRET-TEST-KEY'))

  const server = browse(project).listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  const url = 'http://127.0.0.1:' + server.address().port
  assert.equal((await fetch(url + '/api/runtime', { headers: { Origin: 'https://evil.example' } })).status, 403)
  const res = await fetch(url + '/api/runtime')
  assert.equal(res.status, 200)
  const data = await res.json()
  assert.ok(data.rigContractClips.idle)
  assert.ok(typeof data.glass.transparency === 'number')
  assert.ok(data.motions.clipCount > 0)
  assert.ok(data.expressions.count > 0)
  assert.ok(!JSON.stringify(data).includes('apiKey'))

  const avatar = project.catalog().find(f => f.path === 'assets/mates/whale-01/models/avatar.glb')
  assert.deepEqual(avatar.value.boundRoles.sort(), ['dance', 'idle', 'kick', 'run'])
})

test('only registered media are served and the audio player can request a byte range', async t => {
  const server = browse(project).listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  const url = 'http://127.0.0.1:' + server.address().port
  const audio = project.catalog().find(f => f.kind === 'voice' && f.value.language === 'zh')
  assert.equal(audio.writable, false)
  const request = range => fetch(url + '/media/' + audio.revision, { headers: { range } })
  const res = await request('bytes=0-3')
  assert.equal(res.status, 206)
  assert.equal(res.headers.get('content-range'), 'bytes 0-3/' + audio.bytes)
  assert.equal(await res.text(), 'RIFF')
  assert.equal((await request('bytes=' + audio.bytes + '-')).status, 416)
  assert.equal((await fetch(url + '/media/' + read('project.json').revision)).status, 404)
  assert.equal((await fetch(url + '/media/' + audio.revision + '/0')).status, 404)
  assert.equal((await fetch(url + '/trace/live')).status, 404)
})

test('playground HTTP endpoints serve UI module, recall, craft, A/B compare, and isolated draft pool', async t => {
  const tmp = mkdtempSync(join(tmpdir(), 'tide-pg-http-'))
  t.after(() => rmSync(tmp, { recursive: true, force: true }))
  mkdirSync(join(tmp, 'public'), { recursive: true })
  writeFileSync(join(tmp, 'public/motions.json'), readFileSync(fileURLToPath(new URL('../public/motions.json', import.meta.url))))
  const pgEngine = workspace(tmp)
  const server = browse(pgEngine).listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  const url = 'http://127.0.0.1:' + server.address().port

  assert.equal((await fetch(url + '/api/playground/samples', { headers: { Origin: 'https://evil.example' } })).status, 403)
  assert.equal((await fetch(url + '/playground-view.mjs')).status, 200)

  const samplesRes = await fetch(url + '/api/playground/samples')
  assert.equal(samplesRes.status, 200)
  const samples = await samplesRes.json()
  assert.ok(samples.utterances.length >= 3)
  assert.ok(samples.drafts.length >= 3)

  const recallRes = await fetch(url + '/api/playground/recall', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text: '一边跳查尔斯顿一边用尾巴打节拍', useLegacy: true }),
  })
  const recall = await recallRes.json()
  assert.equal(recall.mode, 'hybrid')
  assert.equal(recall.selected.base, 'dance')

  const craftRes = await fetch(url + '/api/playground/craft', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ draft: samples.drafts[1].draft, save: true }),
  })
  const crafted = await craftRes.json()
  assert.equal(crafted.status, 'soft-repaired')
  assert.ok(crafted.savedPath?.startsWith('.work/engine/motions/'))

  const cmpRes = await fetch(url + '/api/playground/compare', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ draftA: samples.drafts[0].draft, draftB: samples.drafts[1].draft }),
  })
  const cmp = await cmpRes.json()
  assert.equal(cmp.diff.statusChanged, true)

  const list = await (await fetch(url + '/api/playground/motions')).json()
  assert.equal(list.length, 1)
  const delRes = await fetch(url + '/api/playground/motions/' + list[0].id, { method: 'DELETE' })
  assert.equal(delRes.status, 200)
  assert.equal((await (await fetch(url + '/api/playground/motions')).json()).length, 0)
})

test('playground library and recall serve curated core set, shelve legacy drafts, and support motion/expression toggles', async t => {
  const server = browse(project).listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  const url = 'http://127.0.0.1:' + server.address().port

  const lib = await (await fetch(url + '/api/playground/library')).json()
  assert.ok(lib.clips.length >= 4)
  assert.equal(lib.motions.length, 4)
  assert.equal(lib.expressionPresets.length, 7)
  assert.equal(lib.expressionSkills.length, 0)
  assert.ok(lib.shelved.legacyMotions >= 20)
  assert.ok(lib.shelved.legacySkills >= 10)
  assert.ok(lib.suggestions.length >= 4)

  const both = await (await fetch(url + '/api/playground/recall', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text: '好耶太开心啦，摇摇尾巴', enableMotion: true, enableExpression: true }),
  })).json()
  assert.equal(both.motion.selected.accent, 'tail_wag')
  assert.equal(both.expression.preset, 'happy')
  assert.equal(both.trace.length, 4)

  const exprOnly = await (await fetch(url + '/api/playground/recall', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text: '哇，居然真的成功了！', enableMotion: false, enableExpression: true }),
  })).json()
  assert.equal(exprOnly.motion, null)
  assert.equal(exprOnly.expression.preset, 'surprise')

  const motionOnly = await (await fetch(url + '/api/playground/recall', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text: '原地小跑两步看看', enableMotion: true, enableExpression: false }),
  })).json()
  assert.equal(motionOnly.expression, null)
  assert.equal(motionOnly.motion.selected.base, 'run')
})
