import test from 'node:test'
import assert from 'node:assert/strict'
import { pcvrURL, requireMap } from '../windows/pcvr.mjs'
import { displayReport, frameStats } from '../src/town/frame-stats.mjs'

test('PC VR never opens a cabin, an unprepared map, or a service pinned to an older revision', async () => {
  const origin='http://127.0.0.1:5173/'
  const revision = 'a'.repeat(64)
  const cache = { revision }
  const serve = body => async (url, init) => {
    assert.equal(url,origin+'api/town/now.json')
    assert.equal(init.headers['X-Mate'],'1')
    return Response.json(body)
  }
  assert.throws(() => requireMap(import.meta.dirname),/map\.json/)
  await assert.rejects(pcvrURL(origin,false,cache),/没有加载/)
  await assert.rejects(pcvrURL(origin,true,null),/缓存/)
  for (const request of [serve({}),serve({vista:'b'.repeat(64)}), async () => Response.error(),
    async () => { throw Error('timeout') }])
    await assert.rejects(pcvrURL(origin,true,cache,request),/关闭旧服务/)
  assert.equal(await pcvrURL(origin,true,cache,serve({vista:revision})),origin+'?town=1&vista=1&quality=pc')
})

test('VR callback percentiles exclude session breaks and count only estimated missed slots at known refresh rates', () => {
  const stats = frameStats()
  stats.tick(0,90)
  for (let i=1;i<=87;i++) assert.equal(stats.tick(i*1000/90,90),undefined)
  const r = stats.tick(1000,90)
  assert.ok(Math.abs(r.p95 - 1000/90)<.001 && Math.abs(r.p99 - 3000/90)<.001)
  assert.equal(r.missed,2)
  assert.equal(r.fps,88)
  for (let i=1;i<90;i++) stats.tick(1000+i*1000/90,90)
  assert.equal(stats.tick(2000,90).missed,0)
  assert.equal(stats.tick(3000,72),undefined)
  for (let i=1;i<=71;i++) stats.tick(3000+i*1000/72,72)
  assert.equal(stats.tick(4000,72).missed,0)
  stats.reset()
  assert.equal(stats.tick(80000),undefined)
  const unknown = stats.tick(81000)
  assert.equal(unknown.hz,null)
  assert.equal(unknown.missed,null)
  const st = {quality:{name:'pc'},vista:{},xrReport:{...unknown,mode:'stereo',size:'1500×1700'}}
  const text = displayReport(st,true)
  assert.match(text,/PC 原精度 · Vista/)
  assert.match(text,/每眼 1500×1700 · 刷新率未知/)
  assert.match(text,/估算漏帧 未知/)
  assert.match(displayReport(st,false),/上次 VR/)
  assert.match(displayReport({quality:{name:'balanced'}},false),/均衡 · 常规/)
})
