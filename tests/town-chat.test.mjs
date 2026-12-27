import assert from 'node:assert/strict'
import { test } from 'node:test'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { context, messages, roomFacts, situation, createJournal } from '../server/agent.mjs'
import { prepareTurn, scriptedReply } from '../server/mate-context.mjs'
import { townSnapshot } from '../server/town.mjs'
import { cityAwareness } from '../studio/engine/city-awareness.mjs'
import { roomBridge } from '../studio/kazemachi/room.mjs'
import { browse } from '../studio/engine/cli.mjs'

const town = { here: '漁港 · 朝市', sky: '夕照', walking: true, facing: '樱树', nearby: ['風鈴舎　凪', '便利店'] }
const player = { place: 'kazemachi', town, text: '这里逛完去哪？', language: 'zh' }
const old = { user: '我们在哪儿？', text: '風鈴坂。', mood: 'soft', place: 'kazemachi', location: '西岬 · 風鈴坂', id: 'old' }
const state = { mate: { name: '小鲸' }, story: 'beach', recent: [old], saved: [old] }

test('current map evidence follows stale turns without replacing the utterance or entering the save', () => {
  const prompt = messages(player, [old], [])
  assert.match(prompt.at(-2).content, /風鈴坂/)
  assert.match(prompt.at(-1).content, /漁港 · 朝市.+正在走.+夕照.+樱树.+便利店/s)
  assert.match(prompt.at(-1).content, /这里逛完去哪/)
  assert.doesNotMatch(prompt.at(-1).content, /風鈴坂|斜阳照进屋里/)
  assert.equal(roomFacts(player).companion, 'kazemachi')
  assert.deepEqual(context(player), { place: 'kazemachi', night: false, event: '', location: town.here })
  const card = prepareTurn({ ...player, reference: old.id }, state)
  assert.match(card.prompt[0].content, /选中的旧对话.+風鈴坂/)
  assert.equal(card.memory.recentTurns, 0)
  assert.equal(townSnapshot({ ...town, here: 'bad\ninjection' }), undefined)
  assert.equal(townSnapshot({ ...town, sky: 'untrusted' }), undefined)
  const facts = townSnapshot({ ...town, here: '風待放送局 · FM 76.3', nearby: ['A', 'B', 'C', 'D'], x: 1, z: 2 })
  assert.equal(facts.nearby.length, 3)
  assert.equal(facts.x, undefined)
})

test('the resident can recall a walk back at home, preserving only the approved journal fields', () => {
  const file = join(mkdtempSync(join(tmpdir(), 'shionami-town-')), 'save.json')
  const journal = createJournal(file)
  const turn = journal.add(player, '看看朝市吧。', 'smile')
  journal.star(turn.id, true)
  const reopened = createJournal(file).snapshot()
  assert.equal(reopened.saved[0].location, town.here)
  assert.equal(reopened.saved[0].user, player.text)
  assert.equal(reopened.saved[0].town, undefined)
  assert.equal(reopened.recent.length, 0)
  const question = { text: '还记得我们上次在哪儿吗？', place: 'room' }
  const answer = scriptedReply(question, reopened)
  assert.equal(answer.selected, 'saved')
  assert.match(answer.matched.text, /漁港/)
  assert.match(situation({ ...player, text: '我们现在在哪里？' }).text, /漁港/)
  assert.match(situation({ ...player, text: '这是什么？' }).text, /樱树/)
  assert.match(situation({ ...player, text: '你能看到我吗？' }).text, /摄像头/)
  assert.equal(scriptedReply({ ...player, text: '讲讲你的事吧' }, state), null)
})

test('the home navigation planner cannot walk the companion through city geometry', () => {
  const request = text => prepareTurn({ ...player, text, body: { version: 1, free: true } }, state)
  assert.equal(request('请过来牵我的手').tools.some(t => t.name === 'compose_motion'), false)
  assert.equal(request('帮我摇响风铃').tools.some(t => t.name === 'ring_chime'), false)
  assert.ok(request('请挥挥手').tools.some(t => t.name === 'compose_motion'))
})

test('only an explicit invitation on a stationary town client can request a Gait trip', async () => {
  const plan = (townWalk, walking, text) => prepareTurn({
    ...player, town: {...town,walking}, text, body: {version:1,free:true,townWalk}
  },state).tools.find(t=>t.name==='compose_motion')
  assert.equal(plan(false,false,'请走到我身边'), undefined)
  assert.equal(plan(true,true,'请走到我身边'), undefined)
  assert.equal(plan(true,false,'请过来牵我的手'), undefined)
  const steps = [{part:'feet',to:'near'}]
  const invite = plan(true,false,'请走到我身边')
  assert.ok(invite)
  assert.deepEqual((await invite.execute('test',{steps})).details.steps,steps)
  const wave = plan(true,false,'请挥挥手')
  await assert.rejects(wave.execute('test',{steps}))
})

test('current feet, signs, gaze and storefront distances use the correct world axes', () => {
  const shop = { id: '1', name: '书店', use: 'shop', door: [3, 52, 2], origin: [3, 55, 2],
    dims: [5, 6], yaw: 0, district: '山手' }
  const world = { houses: [shop], precincts: [], views: [{ position: [3, 2, -46], label: '广场' }] }
  const walk = { address: (x, z) => z <= -52 && shop, locate: () => '山手 · 书店 2F' }
  const sample = cityAwareness({ world, walk })
  const p = [3, 2, -46], upstairs = [3, 5, -55]
  const observed = sample(p, upstairs, true, '早雾', { part: ['tree/somei/avenue'] })
  assert.equal(observed.here, '广场')
  assert.equal(observed.partner, '山手 · 书店 2F')
  assert.ok(observed.waiting)
  assert.deepEqual(observed.nearby, ['书店'])
  assert.equal(observed.facing, '樱树')
  assert.equal(sample(upstairs, upstairs, false, '晴昼').indoors, true)
  assert.equal(sample([3, 2, -52], p, true, '晴昼').here, '山手 · 书店门前')
})

test('only the play launcher forwards the bounded set of local speaker routes', async t => {
  const listen = async server => {
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    t.after(() => { server.close(); server.closeAllConnections() })
    return server.address().port
  }
  const requests = []
  const home = await listen(createServer((req, res) => {
    requests.push([req.url, req.headers['x-mate'], req.headers['x-frame'], req.headers.cookie])
    res.writeHead(200, { 'Content-Type': 'application/x-ndjson' })
    res.write('{"text":"好"}\n')
    res.end('{"done":true}\n')
  }))
  const editor = await listen(browse({}))
  const game = await listen(browse({}, { room: roomBridge(home) }))
  const headers = { 'X-Mate': '1', 'X-Frame': '40', Cookie: 'unrelated' }
  const ask = (port, path, options = { headers }) => fetch('http://127.0.0.1:' + port + path, options)
  assert.equal((await ask(editor, '/api/state')).status, 404)
  assert.equal((await ask(game, '/api/state', {})).status, 403)
  assert.equal((await ask(game, '/api/state', { headers: { ...headers, Origin: 'https://example.org' } })).status, 403)
  assert.equal((await ask(game, '/api/forget', { headers, method: 'POST' })).status, 405)
  assert.equal((await ask(game, '/api/talk')).status, 405)
  assert.equal((await ask(game, '/pcm.js')).status, 200)
  const r = await ask(game, '/api/hear-preview?drop=1', { headers, method: 'POST', body: new Uint8Array(100) })
  assert.match(await r.text(), /好.+done/s)
  assert.deepEqual(requests, [['/api/hear-preview', '1', '40', undefined]])
})
