// Production UI + /api/talk + Pi + rendered skeleton. Only model SSE is
// replayed. A disposable cwd keeps local credentials, voices and saves out.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { mkdtempSync, rmSync, writeFileSync, mkdirSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { preview } from 'vite'
import { chromium } from 'playwright-core'
import { observe, wrist } from './watch.mjs'
import { emulate } from './xr.mjs'
import { defaultMateConfig, spPresets } from '../../server/mate-config.mjs'

const dist = resolve(process.argv[2] || 'dist')
const out = resolve(process.argv[3] || '.work/motion-review')
const cwd = process.cwd()
const tmp = mkdtempSync(join(tmpdir(), 'mate-motion-'))
mkdirSync(out, { recursive: true })
process.chdir(tmp)
const { api } = await import('../../server/api.mjs')
let plan, browser, game
const requests = []
const model = createServer(async (req, res) => {
  let data = ''
  for await (const chunk of req) data += chunk
  const payload = JSON.parse(data)
  requests.push(payload)
  const run = !!payload.tools && payload.tool_choice !== 'none' && plan
  const delta = run
    ? {
        tool_calls: [
          {
            index: 0,
            id: 'motion',
            type: 'function',
            function: {
              name: 'compose_motion',
              arguments: JSON.stringify({ steps: plan }),
            },
          },
        ],
      }
    : { content: '[smile]好呀。' }
  res.setHeader('Content-Type', 'text/event-stream')
  for (const c of [
    { delta, finish_reason: null },
    { delta: {}, finish_reason: run ? 'tool_calls' : 'stop' },
  ])
    res.write('data: ' + JSON.stringify({ choices: [{ index: 0, ...c }] }) + '\n\n')
  res.end('data: [DONE]\n\n')
})
try {
  model.listen(0, '127.0.0.1')
  await once(model, 'listening')
  const settingsPath = join(tmp, 'profile.json')
  const use = (id) =>
    writeFileSync(
      settingsPath,
      JSON.stringify({
        ...defaultMateConfig,
        profile: id,
        systemPrompt: spPresets.find((p) => p.id === id).systemPrompt,
      }),
    )
  use('adult-romance')
  const route = api({
    statePath: join(tmp, 'house.json'),
    settingsPath,
    config: {
      name: 'Local fixture',
      model: 'test',
      key: 'test',
      url: 'http://127.0.0.1:' + model.address().port + '/v1/chat/completions',
    },
  })
  game = await preview({
    root: tmp,
    configFile: false,
    logLevel: 'silent',
    build: { outDir: dist },
    preview: { port: 0, host: '127.0.0.1' },
    plugins: [
      {
        name: 'isolated-game',
        configurePreviewServer(s) {
          s.middlewares.use((req, res, next) =>
            req.url.startsWith('/api/') ? route(req, res, req.url) : next(),
          )
        },
      },
    ],
  })
  const { wav } = await import('../../server/speech.mjs')
  const samples = new Float32Array(16000 * 6)
  for (let i = 16000; i < 30400; i++) samples[i] = 0.25 * Math.sin(i * 0.16)
  const fake = join(tmp, 'mic.wav')
  writeFileSync(fake, wav({ sampleRate: 16000, samples }))
  browser = await chromium.launch({
    channel: 'chrome',
    headless: true,
    args: [
      '--enable-webgl',
      '--ignore-gpu-blocklist',
      '--use-fake-device-for-media-stream',
      '--use-fake-ui-for-media-stream',
      '--use-file-for-fake-audio-capture=' + fake + '%noloop',
    ],
  })
  const page = await browser.newPage({ viewport: { width: 1152, height: 748 } })
  const errors = []
  page.setDefaultTimeout(13000)
  page.on('pageerror', (e) => {
    errors.push(e.message)
    console.error(e.message)
  })
  await observe(page)
  await page.goto('http://127.0.0.1:' + game.httpServer.address().port)
  await page.waitForSelector('#hud:visible')
  await page.click('#speaker')
  const snap = (label) => page.screenshot({ path: join(out, label + '.png') })
  function expectMotion(data, steps) {
    // A facts event may precede the tool result. Require a single motion before speech.
    assert.deepEqual(data.filter(row => row.motion).map(row => row.motion), [steps], JSON.stringify(data))
    assert.ok(data.findIndex(row => row.motion) < data.findIndex(row => row.line))
  }
  const send = async (text, steps) => {
    plan = steps
    const pending = page.waitForResponse((r) => r.url().endsWith('/api/talk'))
    await page.fill('#message', text)
    await page.press('#message', 'Enter')
    const res = await pending
    const data = (await res.text())
      .trim()
      .split('\n')
      .map((row) => JSON.parse(row))
    const body = res.request().postDataJSON().body
    const agent = data.at(-1)?.agent
    console.log(text, body, agent?.tools)
    if (steps) {
      expectMotion(data, steps)
      assert.equal(agent?.tools[0]?.ok, true)
      assert.ok(!('motion' in data.at(-1).turn))
    } else assert.ok(data.every((row) => !row.motion))
    return body
  }
  await page.waitForFunction(() => window.part('Face')?.skeleton)
  await page.waitForTimeout(2450)
  await snap('standing')
  const before = requests.length
  await send('你能调用什么工具？')
  assert.equal(requests.length, before)
  await page.click('#stop')
  await send('举起双手', [{ part: 'both', to: 'high' }])
  await page.waitForFunction(() => {
    const at = (n) => window.part('Face').skeleton.bones.find((b) => b.name === n).matrixWorld.elements[13]
    return Math.min(at('HandR'), at('HandL')) > at('Head')
  })
  await snap('raised')
  await page.click('#stop')
  const cancelled = await send('别走过来')
  assert.equal(cancelled.status, 'cancelled')
  await page.click('#stop')
  await send('挥挥右手', [{ part: 'right', to: 'high', path: 'across' }])
  await page.waitForFunction(() => {
    const bone = (n) => window.part('Face').skeleton.bones.find((b) => b.name === n)
    return bone('HandR').matrixWorld.elements[13] > bone('Head').matrixWorld.elements[13] &&
      bone('HandL').matrixWorld.elements[13] < bone('Chest').matrixWorld.elements[13]
  })
  await page.fill('#message', '停！')
  await page.press('#message', 'Enter')
  await page.waitForSelector('#stop', { state: 'hidden' })
  await snap('stopped')
  const b = await send('亲一下我的脸颊')
  assert.equal(b.adult, false)
  assert.equal(b.status, 'cancelled')
  await page.click('#stop')
  await page.click('#settings')
  const adult = page.getByRole('button', { name: /已满 18/ })
  await adult.click()
  assert.equal(await adult.getAttribute('aria-pressed'), 'true')
  await page.getByRole('button', { name: '身体接触调试' }).click()
  await snap('settings')
  await page.click('#close')
  const r = await send('和我额头贴额头', [{ part: 'head', to: 'brow' }])
  assert.equal(r.adult, true)
  await page.waitForFunction(() => window.part('ContactInspector')?.userData.readout.includes('贴合'))
  await snap('near')
  await page.fill('#message', '停！')
  await page.press('#message', 'Enter')
  await page.waitForFunction(() => window.part('ContactInspector').userData.ready)
  await snap('released')
  await send('牵我的手', [{ part: 'left', to: 'palm' }])
  await page.waitForTimeout(1500)
  await snap('hand')
  await page.click('#stop')
  await page.waitForTimeout(500)
  await send('抱抱我吧', [{ part: 'both', to: 'shoulder' }])
  await page.waitForTimeout(1300)
  await snap('explicit-offer')
  const calls = requests.length
  await page.fill('#message', '不抱了')
  await page.press('#message', 'Enter')
  await page.waitForSelector('#stop', { state: 'hidden' })
  const after = await send('你能调用什么工具？')
  assert.equal(after.status, 'cancelled')
  assert.equal(requests.length, calls, 'withdrawal must be handled locally')
  await page.click('#stop')
  await send('今天好累呀', [{ part: 'both', to: 'shoulder' }])
  assert.equal(requests.at(-2).tool_choice, undefined)
  await page.waitForTimeout(1300)
  await snap('offer')
  await page.click('#stop')
  // Enter a fresh emulated Quest 3 session. Audio goes through the real
  // browser voice gate, with a synthetic recognition result and no microphone.
  mkdirSync(join(tmp, 'node_modules'))
  symlinkSync(join(cwd, 'node_modules/iwer'), join(tmp, 'node_modules/iwer'), 'dir')
  const xr = await emulate(page)
  const watch = wrist(page, xr)
  await page.route('**/api/state', async (r) => {
    const res = await r.fetch()
    await r.fulfill({ response: res, json: { ...(await res.json()), speech: true } })
  })
  await page.route('**/api/hear', (r) => r.fulfill({ json: { text: '请伸出左手牵我的手' } }))
  await page.reload()
  await page.click('#speaker')
  await page.click('#vr')
  await page.waitForFunction(() => window.framesRendered > 18)
  assert.equal((await watch.state()).eyes, 2)
  // IWER reports *all* controller spaces as emulated. Supply a tracked
  // 6-DoF grip for this fixture only, preserving lost poses and all joints.
  await page.evaluate(() => {
    const getPose = XRFrame.prototype.getPose
    XRFrame.prototype.getPose = function (space, ref) {
      const pose = getPose.call(this, space, ref)
      if (pose && Array.from(this.session.inputSources).some((s) => s.gripSpace === space && !s.hand))
        Object.defineProperty(pose, 'emulatedPosition', { value: false })
      return pose
    }
  })
  await watch.tap('x')
  await watch.select('设置')
  await snap('wrist')
  await watch.select('已满18 · 成人互动')
  plan = [{ part: 'left', to: 'palm' }]
  const spoken = page.waitForResponse((r) => r.url().endsWith('/api/talk'))
  await watch.tap('a')
  const response = await spoken
  assert.ok(response.request().postDataJSON().voice)
  assert.ok(response.request().postDataJSON().body.adult)
  assert.deepEqual(JSON.parse((await response.text()).split('\n')[0]).motion, plan)
  await page.waitForFunction(() => {
    const at = (n) => part('Face').skeleton.bones.find((b) => b.name === n).matrixWorld.elements[13]
    return at('HandL') > at('Chest') + 0.06
  })
  await xr.frames(16)
  await snap('xr-offer')
  const hold = page.waitForRequest((r) => r.url().endsWith('/api/event') && r.postDataJSON().name === 'hold')
  await page.evaluate(() => {
    const hand = part('Face').skeleton.bones.find((b) => b.name === 'HandL')
    const follow = () => {
      const tip = hand.localToWorld(hand.position.clone().set(0, 0.054, 0))
      const pos = part('WristProjection').parent.worldToLocal(tip)
      device.controllers.right.position.set(pos.x, pos.y, pos.z)
      window.reach = session.requestAnimationFrame(follow)
    }
    follow()
  })
  await hold
  await page.evaluate(() => {
    session.cancelAnimationFrame(window.reach)
    device.controllers.right.position.set(0.29, 1, -0.23)
  })
  await watch.tap('b')
  await xr.frames(6)
  assert.ok(await page.locator('#stop').isHidden())
  // Switch inputs without leaving the scene. Pin real IWER joints to an
  // anchor on the rendered waist, not to the centre of the player camera.
  await watch.tap('x')
  await watch.select('设置')
  await watch.select('身体互动')
  await snap('body-controls')
  await watch.select('接触调试')
  await xr.frames(5)
  await page.evaluate(() => {
    const rig = part('WristProjection').parent
    const waist = part('Abdomen')
    const centre = rig.worldToLocal(waist.position.clone())
    device.position.x = centre.x
    device.position.z = centre.z + 0.6
    device.quaternion.set(-Math.sin(0.33), 0, 0, Math.cos(0.33))
    window.placeFinger = (pose) => {
      const h = device.hands.right
      h.poseId = pose
      // Approach the V6.1 apron with both open fingertips near the cloth.
      const point = waist.localToWorld(waist.position.clone().set(0.2, -0.5, 0.87))
      const target = rig.worldToLocal(point).toArray()
      h.setPin({ anchor: 'index-tip', target, wristRotation: [0.441, -0.064, 0.131, 0.885] })
    }
    device.primaryInputMode = 'hand'
    device.hands.left.setPin({ anchor: 'wrist', target: [-0.29, 1, -0.25] })
    placeFinger('default')
  })
  const readout = () => page.evaluate(() => part('ContactInspector').userData.readout)
  await xr.frames(12)
  assert.equal(await page.evaluate(() => part('TrackedHands').visible), true)
  console.log('touch', await readout())
  assert.match(await readout(), /腰腹围裙 · 轻触/)
  await snap('abdomen')
  await page.evaluate(() => placeFinger('pinch'))
  await xr.frames(10)
  console.log('pinch', await readout())
  assert.match(await readout(), /腰腹围裙 · 捏合/)
  await snap('pinch')
  let talks = 0
  page.on('request', (req) => {
    if (req.url().endsWith('/api/talk')) talks++
  })
  await page.evaluate(() => {
    const rig = part('WristProjection').parent
    const waist = part('Abdomen')
    const centre = rig.worldToLocal(waist.position.clone())
    device.position.x = centre.x
    device.position.z = centre.z + 0.46
    device.quaternion.set(-Math.sin(0.37), 0, 0, Math.cos(0.37))
    window.holdSides = () => {
      for (const [side, sign] of [
        ['left', -1],
        ['right', 1],
      ]) {
        const hand = device.hands[side]
        hand.poseId = 'open'
        const target = rig.worldToLocal(waist.localToWorld(waist.position.clone().set(sign, 0, 0.13)))
        hand.setPin({ anchor: 'wrist', target: target.toArray(), wristRotation: [0.28, -0.04, 0.14, 0.949] })
      }
    }
    holdSides()
  })
  await xr.frames(26)
  console.log('wrap', await readout())
  await snap('wrap')
  assert.match(await readout(), /环抱|回抱/)
  // Pin each wrist once in the room. Do not move it along with the avatar.
  await page.waitForFunction(() => part('ContactInspector').userData.readout.includes('回抱'))
  await xr.frames(65)
  assert.match(await readout(), /回抱/)
  assert.equal(talks, 0)
  assert.equal(await page.evaluate(() => part('Abdomen').material.color.getHex()), 0x76ffce)
  await snap('returned')
  await page.evaluate(() => {
    device.primaryInputMode = 'controller'
    device.quaternion.set(0, 0, 0, 1)
    for (const side of ['left', 'right']) device.controllers[side].position.set(0, 1, 0.3)
  })
  await xr.frames(23)
  assert.doesNotMatch(await readout(), /环抱|回抱|贴合/)
  await page.waitForFunction(() => part('ContactInspector').userData.ready)
  // A new verbal offer still waits, even after a successful local hug.
  plan = [{ part: 'both', to: 'shoulder' }]
  const proposal = page.waitForResponse((r) => r.url().endsWith('/api/talk'))
  await page.evaluate(() => {
    document.querySelector('#message').value = '抱抱我吧'
    document.querySelector('#chat').requestSubmit()
  })
  const hug = await proposal
  expectMotion((await hug.text()).trim().split('\n').map(row => JSON.parse(row)), plan)
  assert.equal(hug.request().postDataJSON().body.mutual, true)
  await page.waitForFunction(() => part('ContactInspector').userData.readout.includes('等待'))
  await page.evaluate(() => {
    device.primaryInputMode = 'hand'
    holdSides()
  })
  await page.waitForFunction(() => part('ContactInspector').userData.readout.includes('回抱'))
  console.log('returned', await readout())
  await snap('invited')
  await page.evaluate(() => {
    device.primaryInputMode = 'controller'
    device.position.z += 0.25
  })
  await xr.frames(22)
  assert.doesNotMatch(await readout(), /回抱|贴合|环抱/)
  const toggleBody = async (label) => {
    await watch.tap('x')
    await watch.select('设置')
    await watch.select('身体互动')
    await watch.select(label)
  }
  await toggleBody('隐藏双手')
  await page.evaluate(() => {
    device.primaryInputMode = 'hand'
    holdSides()
  })
  await xr.frames(25)
  assert.equal(await page.evaluate(() => part('TrackedHands').visible), false)
  assert.match(await readout(), /环抱|回抱/)
  await page.evaluate(() => (device.primaryInputMode = 'controller'))
  await xr.frames(6)
  await toggleBody('关闭触碰')
  await page.evaluate(() => {
    device.primaryInputMode = 'hand'
    holdSides()
  })
  await xr.frames(25)
  assert.doesNotMatch(await readout(), /回抱|贴合|环抱/)
  await page.evaluate(() => session.end())
  console.log(
    'Quest 3 emulation: wrist, synthetic voice, controller, bare hands, hug, release and toggles passed.',
  )
  use('companion')
  await page.reload()
  await page.waitForSelector('#hud:visible')
  await page.click('#settings')
  assert.equal(await adult.count(), 0)
  assert.deepEqual(errors, [])
  console.log('Browser motion, cancellation, L2 and mode checks passed.')
} finally {
  await browser?.close()
  await game?.close()
  model.close()
  process.chdir(cwd)
  rmSync(tmp, { recursive: true, force: true })
}
