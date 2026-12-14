// Two independent windows, a real game server and its loopback editor. The
// only simulated dependency is the language provider, on a disposable port.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { spawn } from 'node:child_process'
import { createServer } from 'node:http'
import { mkdtempSync, mkdirSync, rmSync, symlinkSync, writeFileSync, readFileSync, existsSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { chromium } from 'playwright-core'
import { observe } from './watch.mjs'
import { defaultMateConfig, spPresets } from '../../server/mate-config.mjs'

const tmp = mkdtempSync(join(tmpdir(), 'mate-desire-'))
const out = resolve(process.argv[3] ?? 'output/playwright/desire')
const profile = spPresets.find(p => p.id === 'adult-romance')
const config = JSON.stringify({ ...defaultMateConfig, profile: profile.id, systemPrompt: profile.systemPrompt })
const path = join(tmp, '.local/mate-config.json')
const prompts = []
const decisions = [
  { choice:'desire', text:'我现在有些性欲，想听听你怎么想。', eyes:'heart', gesture:'bright' },
  { reaction:'mutual', choice:'kiss', text:'我有点紧张，想先和你接吻，可以吗？', eyes:'star', gesture:'care' },
  { choice:'accept', text:'我也愿意。', eyes:'heart', gesture:'still' },
]
const model = createServer(async (req, res) => {
  let raw = ''
  for await (const part of req) raw += part
  prompts.push(JSON.parse(raw).messages)
  res.writeHead(200, { 'Content-Type': 'text/event-stream' })
  const content = prompts.at(-1)[0].content.includes('只返回一个JSON对象')
    ? JSON.stringify(decisions.shift()) : '[smile]今晚就坐在这儿吧。'
  for (const delta of [{content}, {}])
    res.write('data: ' + JSON.stringify({ choices: [{ index: 0, delta, finish_reason: delta.content ? null : 'stop' }] }) + '\n\n')
  res.end('data: [DONE]\n\n')
})
let browser, server, control
try {
  mkdirSync(out, { recursive: true })
  mkdirSync(join(tmp, '.local'))
  symlinkSync(resolve(process.argv[2] ?? 'dist'), join(tmp, 'dist'), 'dir')
  writeFileSync(path, config)
  model.listen(0, '127.0.0.1')
  await once(model, 'listening')
  writeFileSync(join(tmp, '.local/byok.json'), JSON.stringify({
    version: 1, activeId: 'test', profiles: [{ id:'test', name:'fixture', apiKey:'test',
      model:'test', baseUrl:'http://127.0.0.1:' + model.address().port + '/v1' }],
  }))
  const probe = createServer().listen(0, '127.0.0.1')
  await once(probe, 'listening')
  const port = probe.address().port
  await new Promise(ok => probe.close(ok))
  server = spawn(process.execPath, [resolve('server/start.mjs')], { cwd: tmp,
    env:{ PATH:process.env.PATH, HOME:tmp, PORT:String(port), MATE_CONSOLE_PORT:'0' }, stdio:['ignore','pipe','inherit'] })
  for await (const data of server.stdout) {
    if (data.toString().includes('Mate 控制台')) break
  }
  const base = 'http://127.0.0.1:' + port
  browser = await chromium.launch({ channel:'chrome', headless:true, args:['--enable-webgl','--ignore-gpu-blocklist'] })
  const errors = []
  const page = await browser.newPage({ viewport: { width: 1160, height: 760 } })
  control = await browser.newPage({ viewport: { width: 1440, height: 950 } })
  for (const p of [page,control]) {
    p.on('pageerror', e => { errors.push(e.message); console.error(e.message) })
    p.on('console', e => { if (e.type()==='error' && /shader|WebGLProgram/i.test(e.text())) errors.push(e.text()) })
    p.setDefaultTimeout(10500)
  }
  const traffic = []
  page.on('request', r => {
    if (r.url().endsWith('/api/adult')) traffic.push(r.postDataJSON().op)
  })
  await observe(page)
  await page.goto(base)
  await page.waitForSelector('#hud:visible')
  await page.click('#speaker')
  await control.goto(base + '/console')
  await control.click('[data-tab=desire]')
  const visible = (text) => control.getByText(text, { exact:false }).first().waitFor()
  await visible('等待玩家开启')
  assert.ok(await control.isDisabled('#desire-libido'))
  assert.deepEqual(traffic, [])
  const toggle = async () => {
    await page.click('#settings')
    await page.getByRole('button', {name:/已满 18/}).click()
    await page.click('#close')
  }
  const share = async () => {
    await page.click('#settings')
    await page.getByRole('button', {name:'本次在控制台显示她的台词'}).click()
    await page.click('#close')
  }
  const send = async text => {
    const done = page.waitForResponse(r => r.url().endsWith('/api/talk'))
    await page.fill('#message', text)
    await page.press('#message', 'Enter')
    const response = await done
    assert.equal(response.status(), 200)
    return (await response.text()).trim().split('\n').map(row => JSON.parse(row))
  }
  const set = async (key, value) => control.locator('#desire-' + key).evaluate((el, n) => {
    el.value = String(n)
    el.dispatchEvent(new Event('input', { bubbles:true }))
  }, value)
  const apply = async () => {
    const done = control.waitForResponse(r => r.url().endsWith('/api/desire') && r.request().method() === 'PUT')
    await control.click('#liveApply')
    const response = await done
    assert.equal(response.status(), 200)
    await control.waitForFunction(() => document.querySelector('#forecastLabel').textContent === '按当前状态')
  }
  await toggle()
  await visible('本机 · 已开启')
  await set('inhibition', 100)
  await apply()
  const quiet = await send('我在想今晚的风是什么味道。')
  assert.equal(quiet[0].line.affect.tone, '平静')
  assert.ok(quiet.at(-1).private)
  assert.match(prompts.at(-1)[0].content, /自然聊当下/)
  await visible('平静 · 微笑')
  assert.equal(await control.textContent('#spokenOffer'), '')
  await share()
  await visible('玩家已允许显示她最近的台词')
  await control.click('[data-sample="shy"]')
  assert.equal(await control.textContent('#liveOffer'), '由模型决定是否开口')
  await control.click('#liveRevert')
  await set('libido', 90)
  await set('arousal', 90)
  await set('inhibition', 0)
  await set('initiative', 87)
  await page.waitForTimeout(1800)
  assert.equal(await control.inputValue('#desire-arousal'), '90', 'polling keeps the unsaved slider draft')
  await visible('试调 · 未应用')
  await apply()
  const warm = await send('这会儿你在想什么呢？')
  assert.equal(warm[0].line.affect.tone, '直白')
  assert.match(prompts.at(-1)[0].content, /直白表达自己的心动/)
  await visible('暖笑、眼角微弯 · 摊开手掌')
  assert.equal(await control.textContent('#spokenOffer'), '今晚就坐在这儿吧。')
  assert.doesNotMatch(await control.innerText('#effects'), /这会儿你在想什么/)
  for (const width of [360, 768, 925, 1440]) {
    await control.setViewportSize({ width, height: 960 })
    assert.ok(await control.evaluate(() => document.documentElement.scrollWidth <= innerWidth &&
      [...document.querySelectorAll('nav,.liveButtons,#liveForecast,#observed')].every(el => el.scrollWidth <= el.clientWidth+1)))
    await control.screenshot({ path:join(out, 'live-' + width + '.png'),fullPage:true })
  }
  console.log('Live edit, tone, face, gesture, layout and ordinary opt-in checks passed.')
  await share()
  await control.waitForSelector('#spokenOffer', { state: 'hidden' })
  assert.equal(await control.textContent('#spokenOffer'), '')
  // Independent of the report sent to the editor, measure the live mesh
  // during the invitation and compare it to the resting hands.
  await page.waitForSelector('#stop', { state:'hidden' })
  await page.evaluate(() => {
    const face = window.part('Face')
    const height = name => face.skeleton.bones.find(b => b.name === name).matrixWorld.elements[13]
    window.pose = () => ({
      blush: face.morphTargetInfluences[face.morphTargetDictionary.Blush],
      hand: Math.max(height('HandR'), height('HandL')),
    })
    window.restY = window.pose().hand
  })
  await page.waitForFunction(() => document.querySelector('#words').textContent.includes('性欲') &&
    window.pose().hand > window.restY + .1 && window.pose().blush > .08, null, { timeout:23500 })
  console.log('Live invitation pose', await page.evaluate(() => ({...window.pose(), rest:window.restY})))
  await page.screenshot({ path:join(out,'game.png') })
  await visible('表达性需求')
  assert.equal(await control.textContent('#spokenOffer'),'')
  assert.equal(await control.textContent('#liveMotion'), '空闲')
  const shared = await send('我也想')
  assert.ok(!shared.some(row=>row.motion))
  assert.equal(shared[0].proposal.kind,'kiss')
  assert.equal(shared[0].line.affect.eyes,'star')
  await page.waitForFunction(()=>document.querySelector('#words').textContent.includes('接吻'))
  await visible('星星眼 ·')
  await visible('她的理解 · 彼此有意愿')
  await control.screenshot({ path:join(out,'invitation.png'),fullPage:true })
  const head = await page.evaluate(()=>window.part('Face').skeleton.bones.find(b=>b.name==='Head').matrixWorld.elements.slice(12,15))
  const yes = await send('好呀')
  assert.deepEqual(yes[0].motion, [{ part:'head',to:'lips' }])
  assert.ok(yes[0].accepted)
  assert.equal(prompts.length, 5)
  assert.equal(decisions.length,0)
  await page.waitForFunction(([x,,z])=>{
    const at=window.part('Face').skeleton.bones.find(b=>b.name==='Head').matrixWorld.elements
    return Math.hypot(at[12]-x,at[14]-z)>.15
  },head)
  await page.waitForFunction(() => !document.querySelector('#stop').hidden)
  await page.click('#stop')
  await visible('本次已停止主动邀请')
  const replay = await send('好呀')
  assert.ok(!replay.some(r => r.motion))
  await set('arousal', 100)
  await apply()
  await visible('本次已停止主动邀请')
  await toggle()
  await visible('等待玩家开启')
  assert.ok(await control.isDisabled('#desire-arousal'))
  assert.doesNotMatch(await control.innerText('#effects'), /心动|暖笑|打断|脸颊/)
  assert.equal(readFileSync(path, 'utf8'), config)
  const journal = join(tmp, '.local/keepsakes.json')
  if (existsSync(journal)) assert.doesNotMatch(readFileSync(journal,'utf8'), /这会儿|今晚|好呀/)
  await toggle()
  await visible('本机 · 已开启')
  assert.equal(await control.inputValue('#desire-libido'), '48')
  await page.waitForFunction(()=>window.pose().blush < .6)
  await page.setViewportSize({width:2088,height:1368})
  for (const choice of ['natural','heart','star']) {
    const next=page.waitForResponse(async r=>r.url().endsWith('/api/adult') && r.request().postDataJSON().op==='tick' &&
      (await r.json()).preview?.eyes===choice)
    await control.click('[data-eye="'+choice+'"]')
    await next
    await page.waitForTimeout(660)
    assert.ok(await page.evaluate(()=>window.pose().blush>.8))
    await page.waitForFunction(()=>{
      const face=window.part('Face')
      return face.morphTargetInfluences[face.morphTargetDictionary['Blink.L']] < .02
    })
    await page.screenshot({path:join(out,choice+'-portrait.png'),clip:{x:794,y:170,width:576,height:576}})
    await page.screenshot({path:join(out,choice+'.png')})
  }
  await page.reload()
  await visible('等待玩家开启')
  await page.waitForSelector('#hud:visible')
  assert.deepEqual(errors, [])
  console.log('Invitation, scoped yes, interrupt, session isolation and shutdown passed.')
} catch (error) {
  if (control && !control.isClosed()) console.error(await control.locator('#effects').textContent({ timeout:1000 }).catch(() => ''))
  throw error
} finally {
  await browser?.close()
  server?.kill()
  model.close()
  rmSync(tmp, { recursive:true, force:true })
}
