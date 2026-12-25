// Run via node tests/browser/reactions.mjs [--quest] [--stereo] [--long]. Serves a fixed
// synthetic bundle and the public avatar on loopback only, never the app.
import { publicSelection } from '../../server/project.mjs'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { build } from 'vite'
import { chromium } from 'playwright-core'
import { emulate } from './xr.mjs'
import { forward } from '../../scripts/quest.mjs'

const quest = process.argv.includes('--quest')
const stereo = process.argv.includes('--stereo')
const long = process.argv.includes('--long')
const target = quest ? (stereo ? 'quest-xr' : 'quest-browser') : (stereo ? 'iwer' : 'desktop-chrome')
const bundle = await build({
  configFile:false, logLevel:'error',
  define:{ STEREO:JSON.stringify(stereo), PACKETS: long ? '1200' : '160' },
  build: { write:false, lib:{ entry:'tests/browser/reaction-probe.mjs', formats:['iife'], name:'Probe' } },
})
const js = bundle[0].output.find(item => item.type === 'chunk').code
const html = `<!doctype html><meta charset="utf-8"><title>Mate · 合成对话回放</title>
<h2>Mate · 合成对话回放</h2><button>开始对照</button><p>无麦克风，无存档。先关闭再开启表演。${stereo ? '点击后进入近距 VR，保持原位即可。' : ''}</p>
<canvas></canvas><script src="/probe.js"></script>`
const pages = new Map([
  ['/', ['text/html',html]], ['/probe.js',['text/javascript',js]],
  ['/deepseek.glb',['model/gltf-binary',readFileSync(publicSelection.avatar.url.slice(1))]],
])
const report = Promise.withResolvers()
let origin, browser, detach, timeout
const cancel = () => report.reject(Error('Playback cancelled'))
const server = createServer(async (req, res) => {
  const reject = () => res.writeHead(404).end()
  if ('http://' + req.headers.host !== origin || (req.headers.origin && req.headers.origin !== origin))
    return reject()
  res.setHeader('Cache-Control','no-store')
  res.setHeader('Permissions-Policy','camera=(), microphone=()')
  res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; object-src 'none'; frame-ancestors 'none'")
  if (req.url === '/report' && req.method === 'POST' && req.headers.origin === origin) {
    let data = ''
    for await (const chunk of req) {
      data += chunk
      if (data.length > 24000) return reject()
    }
    try { report.resolve(JSON.parse(data)) } catch { return reject() }
    return res.writeHead(204).end()
  }
  if (req.method !== 'GET' || !pages.has(req.url)) return reject()
  const [type,content] = pages.get(req.url)
  res.writeHead(200, { 'Content-Type':type }).end(content)
})
try {
  server.listen(quest ? 5175 : 0, '127.0.0.1')
  await once(server, 'listening')
  origin = 'http://' + (quest ? 'localhost' : '127.0.0.1') + ':' + server.address().port
  if (quest) {
    detach = forward(undefined, console.log, 'check')
    if (!detach) throw Error('No isolated Quest connection')
    process.once('SIGINT', cancel)
    process.once('SIGTERM', cancel)
    console.log('在头显内选择「开始对照」。')
  } else {
    browser = await chromium.launch({ channel:'chrome', headless:true, args:['--enable-unsafe-swiftshader'] })
    const page = await browser.newPage()
    if (stereo) await emulate(page)
    page.on('pageerror', error => report.reject(error))
    await page.goto(origin)
    await page.click('button')
  }
  timeout = setTimeout(() => report.reject(Error('No completed playback sample')), quest ? 900000 : (long ? 125000 : 60000))
  const {results,error,headset} = await report.promise
  assert.ifError(error)
  if (quest) assert.equal(headset,true,'Unverified Quest browser')
  const evidence = { target, long, scope:'Submitted brow morphs and silent synthetic Web Audio. No human timing.',results }
  assert.deepEqual(results.map(r => r.enabled), [false,true])
  for (const r of results) {
    assert.equal(r.views,stereo ? 2 : 1)
    assert.equal(r.unexpected,0)
    assert.equal(r.residual,0)
    const [reply,,move,muted,listen] = r.cases
    assert.ok(r.audioEnabled && r.frames > 20)
    assert.ok(reply.checkedAfterMs >= 390 && reply.checkedAfterMs <= 650)
    assert.equal(move.playingBeforeMove, r.enabled)
    assert.equal(move.clearedOnMove, true)
    assert.equal(muted.firstAudioMs, null)
    assert.equal(listen.earlySubmissions,0)
    assert.equal(listen.finalSubmissions,1)
    assert.equal(listen.answers,1)
    assert.equal(r.finished,4)
    assert.deepEqual(r.cases.map(c => c.id),['reply','correction','relocation','muted','listen'])
    for (const c of r.cases) {
      const expected = {reply:'remembered', relocation:'confusion', listen:'warmth'}[c.id]
      assert.deepEqual(c.started,r.enabled && expected ? [expected] : [],c.id)
      assert.equal(Number.isFinite(c.firstVisibleMs), r.enabled && !!expected, c.id)
      if (c.id !== 'muted') assert.ok(c.firstAudioMs > 0, c.id)
    }
  }
  mkdirSync('.work', { recursive:true })
  writeFileSync('.work/'+target+(long ? '-long' : '')+'-acting.json', JSON.stringify(evidence,null,2)+'\n')
  console.log(JSON.stringify(evidence))
} finally {
  process.off('SIGINT', cancel)
  process.off('SIGTERM', cancel)
  clearTimeout(timeout)
  detach?.()
  await browser?.close()
  server.close()
  server.closeAllConnections()
}
