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
import { defaultMateConfig } from '../../server/mate-config.mjs'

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
  writeFileSync(settingsPath, JSON.stringify(defaultMateConfig))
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
      assert.deepEqual(data[0].motion, steps, JSON.stringify(data))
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
  const b = await send('别走过来')
  assert.equal(b.status, 'cancelled')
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
  await snap('released')
  await send('牵我的手', [{ part: 'left', to: 'palm' }])
  await page.waitForTimeout(1500)
  await snap('hand')
  await page.click('#stop')
  await page.waitForTimeout(500)
  await send('抱抱我吧', [{ part: 'both', to: 'shoulder' }])
  await page.waitForTimeout(1300)
  await snap('offer')
  const calls = requests.length
  await page.fill('#message', '不抱了')
  await page.press('#message', 'Enter')
  await page.waitForSelector('#stop', { state: 'hidden' })
  const after = await send('你能调用什么工具？')
  assert.equal(after.status, 'cancelled')
  assert.equal(requests.length, calls, 'withdrawal must be handled locally')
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
  plan = [{ part: 'left', to: 'palm' }]
  const spoken = page.waitForResponse((r) => r.url().endsWith('/api/talk'))
  await watch.tap('a')
  const response = await spoken
  assert.ok(response.request().postDataJSON().voice)
  assert.equal(response.request().postDataJSON().body.version, 1)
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
    window.placeFinger = (pose, dx = 0) => {
      const h = device.hands.right
      h.poseId = pose
      // The apron flares just below the waist. At the belt line, its
      // visible surface lies inside the coarse volume used for hugs.
      const point = waist.localToWorld(waist.position.clone().set(dx, -0.4, 1))
      const target = rig.worldToLocal(point).toArray()
      h.setPin({ anchor: 'index-tip', target, wristRotation: [0.28, -0.04, 0.14, 0.949] })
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
  assert.match(await readout(), /环抱/)
  await page.evaluate(() => {
    device.primaryInputMode = 'controller'
    device.quaternion.set(0, 0, 0, 1)
    for (const side of ['left', 'right']) device.controllers[side].position.set(0, 1, 0.3)
  })
  await xr.frames(23)
  assert.doesNotMatch(await readout(), /环抱/)
  // Stand within reach but wait for an actual invitation. Neither a
  // completed tool call nor our palms alone can count as a returned hug.
  plan = [{ part: 'both', to: 'shoulder' }]
  const proposal = page.waitForResponse((r) => r.url().endsWith('/api/talk'))
  await page.evaluate(() => {
    document.querySelector('#message').value = '抱抱我吧'
    document.querySelector('#chat').requestSubmit()
  })
  const hug = await proposal
  assert.deepEqual(JSON.parse((await hug.text()).split('\n')[0]).motion, plan)
  assert.equal(hug.request().postDataJSON().body.mutual, false)
  await page.waitForFunction(() => part('ContactInspector').userData.readout.includes('等待'))
  await page.evaluate(() => {
    device.primaryInputMode = 'hand'
    const follow = () => {
      holdSides()
      window.around = session.requestAnimationFrame(follow)
    }
    follow()
  })
  await page.waitForFunction(() => part('ContactInspector').userData.readout.includes('回抱'))
  console.log('returned', await readout())
  await snap('returned')
  await page.evaluate(() => {
    session.cancelAnimationFrame(window.around)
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
  assert.match(await readout(), /环抱/)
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
  assert.deepEqual(errors, [])
  console.log('Browser motion and cancellation checks passed.')
} finally {
  await browser?.close()
  await game?.close()
  model.close()
  process.chdir(cwd)
  rmSync(tmp, { recursive: true, force: true })
}
