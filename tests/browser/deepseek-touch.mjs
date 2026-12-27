// Real production renderer, camera projection, DOM pointer events and local
// scripted replies. Run against a separate Vite build and disposable save.
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, writeFileSync, rmSync, symlinkSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { preview } from 'vite'
import { chromium } from 'playwright-core'
import { observe, wrist } from './watch.mjs'
import { emulate } from './xr.mjs'

const dist = resolve(process.argv[2] || 'dist')
const out = resolve(process.argv[3] || '.work/deepseek-touch')
const cwd = process.cwd()
const tmp = mkdtempSync(join(tmpdir(), 'deepseek-touch-'))
const film = process.argv.includes('--film')
mkdirSync(out, { recursive: true })
process.chdir(tmp)
let server, browser
try {
  const { api } = await import('../../server/api.mjs')
  const route = api({ statePath: join(tmp, 'game.json'), config: null })
  server = await preview({
    root: tmp,
    configFile: false,
    logLevel: 'silent',
    build: { outDir: dist },
    preview: { port: 0, host: '127.0.0.1' },
    plugins: [
      {
        name: 'game',
        configurePreviewServer(s) {
          s.middlewares.use((req, res, next) => {
            // server/start.mjs serves the launcher probe before the game API.
            if (req.url === '/api/health' && req.headers['x-mate'] === '1') return res.end('shionami')
            return req.url.startsWith('/api/') ? route(req, res, req.url) : next()
          })
        },
      },
    ],
  })
  browser = await chromium.launch({
    channel: 'chrome',
    headless: true,
    args: ['--enable-webgl', '--ignore-gpu-blocklist'],
  })
  const page = await browser.newPage({ viewport: { width: 1056, height: 824 } })
  const errors = [],
    events = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text().slice(0, 220))
  })
  page.on('request', (r) => {
    if (r.url().endsWith('/api/event')) events.push(r.postDataJSON().name)
  })
  await observe(page)
  // Take a fixed 1/30 s step when filming. No game internals or poses are replaced.
  if (film)
    await page.addInitScript(() => {
      document.addEventListener(
        'readystatechange',
        () => {
          if (document.readyState !== 'interactive') return
          window.__THREE_DEVTOOLS__.addEventListener('observe', ({ detail: o }) => {
            if (!o.isWebGLRenderer) return
            const original = o.setAnimationLoop
            o.setAnimationLoop = function (f) {
              if (f) window.drawGame = f
              original.call(o, f)
            }
          })
        },
        true,
      )
    })
  await page.goto('http://127.0.0.1:' + server.httpServer.address().port)
  await page.waitForSelector('#hud:visible')
  await page.click('#speaker')
  if (!film) {
    await page.click('#settings')
    const enabled = page.getByRole('button', { name: '允许触碰互动' })
    await enabled.click()
    assert.equal(await enabled.getAttribute('aria-pressed'), 'false')
    await enabled.click()
    assert.equal(await enabled.getAttribute('aria-pressed'), 'true')
    await page.getByRole('button', { name: '身体接触调试' }).click()
    await page.click('#close')
  }
  await page.mouse.move(220, 362)
  await page.mouse.wheel(0, 310)
  await page.waitForTimeout(400)
  await page.mouse.down()
  await page.mouse.move(220, 379, { steps: 5 })
  await page.mouse.up()
  await page.waitForTimeout(2100)
  await page.evaluate(async (film) => {
    const actor = part('DeepSeek').parent,
      cam = part('OptInCaption').parent
    const pos = actor.position.clone()
    window.at = (x, y, z) => {
      const p = actor.localToWorld(pos.set(x, y, z)).project(cam)
      return [Math.round((innerWidth * (1 + p.x)) / 2), Math.round((innerHeight * (1 - p.y)) / 2)]
    }
    window.sample = () => {
      const f = part('Face'),
        key = (n) => f.morphTargetInfluences[f.morphTargetDictionary[n]]
      const joint = (n) =>
        actor.worldToLocal(f.skeleton.bones.find((b) => b.name === n).getWorldPosition(pos)).toArray()
      return {
        label: part('ContactInspector')?.userData.readout,
        words: document.querySelector('#words').textContent,
        look: key('LookSide'),
        down: key('LookDown'),
        blush: key('Blush'),
        left: joint('HandL'),
        right: joint('HandR'),
        root: actor.rotation.y,
      }
    }
    if (film) {
      if (!window.drawGame) throw Error('Animation loop was not recorded')
      renderer.setAnimationLoop(null)
      let ms = performance.now()
      window.drawFrame = () => {
        drawGame((ms += 1000 / 30))
        return renderer.domElement.toDataURL('image/jpeg', 0.945)
      }
    }
  }, film)
  const target = async (x, y, z) => page.evaluate((p) => window.at(...p), [x, y, z])
  const snapshot = () => page.evaluate(() => window.sample())
  const check = async (label) => {
    const s = await snapshot()
    console.log(label, s)
    if (!film) assert.ok(s.label?.includes(label), s.label)
    return s
  }
  if (film) mkdirSync(join(out, 'frames'), { recursive: true })
  let frame = 0
  const wait = async (n) => {
    if (!film) return page.waitForTimeout((n * 1000) / 30)
    for (let i = 0; i < n; i++) {
      const url = await page.evaluate(() => window.drawFrame())
      writeFileSync(
        join(out, 'frames', String(frame++).padStart(4, '0') + '.jpg'),
        Buffer.from(url.split(',')[1], 'base64'),
      )
    }
  }
  const shot = (label) => page.screenshot({ path: join(out, label + '.png') })
  const click = async (xyz) => {
    const p = await target(...xyz)
    console.log('pointer', p)
    await page.mouse.click(...p)
  }
  const base = await snapshot()
  await wait(12)
  await click([0.162, 1.268, 0.054])
  await wait(8)
  const shoulder = await check('肩膀')
  assert.ok(Math.abs(shoulder.root - base.root) < 0.04)
  await shot('shoulder')
  await wait(37)
  const cheek = await page.evaluate(() => {
    const f = part('Face'),
      h = f.skeleton.bones.find((b) => b.name === 'Head')
    const p = h
      .localToWorld(h.position.clone().set(-0.039, 0.043, 0.095))
      .project(part('OptInCaption').parent)
    return [Math.round((innerWidth * (1 + p.x)) / 2), Math.round((innerHeight * (1 - p.y)) / 2)]
  })
  console.log('cheek', cheek)
  await page.mouse.click(...cheek)
  await wait(12)
  await check('脸颊')
  await wait(35)
  const pinch = async (sign, label) => {
    const [x, y] = await target(0.034 * sign, 1.012, 0.131)
    console.log('grab', x, y)
    await page.mouse.move(x, y)
    await page.mouse.down()
    await wait(14)
    await page.mouse.move(x + 6 * sign, y - 22, { steps: 4 })
    await wait(9)
    const s = await check(label)
    await page.mouse.up()
    await wait(8)
    const a = await snapshot()
    console.log('return', a)
    const blush = Math.max(a.blush, s.blush)
    if (sign > 0) assert.ok(blush > 0.55)
    else assert.ok(blush > 0.18 && blush < 0.52)
    assert(Math.max(Math.abs(a.left[2]), Math.abs(a.right[2])) > 0.16)
    assert.ok(a.words.includes(sign > 0 ? '褶子' : '不许'), a.words)
    await shot(sign > 0 ? 'pinch' : 'repeat')
    await wait(53)
  }
  await pinch(1, '害羞')
  // Speech completion runs on wall time even with a fixed-step renderer.
  if (film)
    await page.waitForFunction(() => document.querySelector('#stop').hidden, undefined, { timeout: 7000 })
  await pinch(-1, '抗议')
  await wait(12)
  if (!film) {
    assert(!events.includes('wave') && !events.includes('pat'), String(events))
  } else {
    // Walk round her using normal player input. F recentres the player's
    // camera only. Do not record that transition as part of the reaction.
    const advance = (n) =>
      page.evaluate((n) => {
        for (let i = 0; i < n; i++) window.drawFrame()
      }, n)
    await advance(72)
    await page.keyboard.down('d')
    await advance(14)
    await page.keyboard.up('d')
    await page.keyboard.down('w')
    await advance(33)
    await page.keyboard.up('w')
    await page.keyboard.press('f')
    await page.mouse.wheel(0, 280)
    await advance(19)
    const fromBehind = await snapshot()
    console.log('around', fromBehind.root, base.root)
    assert(Math.abs(fromBehind.root - base.root) < 0.05)
    await wait(15)
    const contact = await page.evaluate(() => {
      const f = part('Face'),
        h = f.skeleton.bones.find((b) => b.name === 'UpperArmL')
      const p = h.getWorldPosition(h.position.clone())
      p.y += 0.014
      p.project(part('OptInCaption').parent)
      return [Math.round((innerWidth * (1 + p.x)) / 2), Math.round((innerHeight * (1 - p.y)) / 2)]
    })
    console.log('back shoulder', contact)
    await page.mouse.click(...contact)
    await wait(6)
    assert(Math.abs((await snapshot()).root - base.root) < 0.07)
    await wait(63)
    const final = await snapshot()
    console.log('look back', final)
    assert(Math.abs(final.root - base.root) > 1.2)
  }
  if (process.argv.includes('--xr')) await testTrackedInput(page, shot)
  assert.deepEqual(errors, [])
  console.log('PASS', film ? frame : 'desktop')
} finally {
  await browser?.close()
  await server?.close()
  process.chdir(cwd)
  rmSync(tmp, { recursive: true, force: true })
}

// Run independently of dialogue, voice services and any special profile.
async function testTrackedInput(page, shot) {
  mkdirSync(join(tmp, 'node_modules'))
  symlinkSync(join(cwd, 'node_modules/iwer'), join(tmp, 'node_modules/iwer'), 'dir')
  const xr = await emulate(page)
  const watch = wrist(page, xr)
  await page.reload()
  await page.waitForSelector('#hud:visible')
  await page.click('#speaker')
  await page.click('#vr')
  await xr.frames(24)
  assert.equal((await watch.state()).eyes, 2)
  await watch.tap('x')
  await watch.select('设置')
  await watch.select('身体互动')
  await watch.select('接触调试')
  await xr.frames(10)
  await page.evaluate(() => {
    // IWER flags its virtual controllers as untracked. Only supply 6DoF
    // tracking for the grip, leaving all game and joint logic intact.
    const original = XRFrame.prototype.getPose
    XRFrame.prototype.getPose = function (space, ref) {
      const pose = original.call(this, space, ref)
      if (pose && Array.from(this.session.inputSources).some((s) => s.gripSpace === space && !s.hand))
        Object.defineProperty(pose, 'emulatedPosition', { value: false })
      return pose
    }
    const rig = part('WristProjection').parent,
      waist = part('Abdomen')
    const centre = rig.worldToLocal(waist.position.clone())
    device.position.x = centre.x
    device.position.z = centre.z + 0.6
    device.quaternion.set(-Math.sin(0.33), 0, 0, Math.cos(0.33))
    window.pin = (pose) => {
      // Align the open thumb and index with the V6.1 apron before closing.
      const target = rig.worldToLocal(waist.localToWorld(centre.set(0.2, -0.5, 0.87))).toArray()
      if (pose === 'controller') device.controllers.right.position.set(...target)
      else {
        device.hands.right.poseId = pose
        device.hands.right.setPin({ anchor: 'index-tip', target, wristRotation: [0.441, -0.064, 0.131, 0.885] })
      }
    }
    // Current avatars split the apron and lace across skirt primitives.
    // Measure every cloth position, including a legacy single Body mesh.
    const cloth = []
    part('DeepSeek').traverse(mesh => {
      if (!mesh.isSkinnedMesh || ![mesh.name,mesh.parent?.name].some(n=>n==='Body'||n==='Skirt')) return
      const p = mesh.geometry.attributes.position
      const rest = new Float32Array(p.count * 3)
      const vert = centre.clone()
      for (let i=0;i<p.count;i++) vert.fromBufferAttribute(p,i).toArray(rest,3*i)
      cloth.push({mesh,rest})
    })
    if (!cloth.length) throw Error('Missing clothes')
    window.fold = () => {
      let max = 0
      for (const {mesh,rest} of cloth) {
        const p = mesh.geometry.attributes.position
        for (let i=0;i<p.count;i++) {
          const dx=p.getX(i)-rest[i*3], dy=p.getY(i)-rest[i*3+1], dz=p.getZ(i)-rest[i*3+2]
          max = Math.max(max,dx*dx+dy*dy+dz*dz)
        }
      }
      return Math.sqrt(max)
    }
    device.primaryInputMode = 'hand'
    device.hands.left.setPin({ anchor: 'wrist', target: [-0.29, 1, -0.25] })
    pin('default')
  })
  const check = async (label, condition) => {
    const [name, mm] = await page.evaluate(() => [part('ContactInspector').userData.readout, fold() * 1000])
    console.log(label, name, mm, 'mm')
    assert.match(name, condition)
    assert(mm <= 36)
    return mm
  }
  await xr.frames(14)
  assert.equal(await check('index', /腰腹围裙 · 轻触/), 0)
  await page.evaluate(() => pin('pinch'))
  await xr.frames(12)
  assert.ok((await check('fingers', /腰腹围裙 · 捏合/)) > 3)
  await shot('xr-pinch')
  await page.evaluate(() => {
    device.primaryInputMode = 'controller'
    for (const hand of Object.values(device.controllers)) hand.position.set(0.38, 1, 0.25)
  })
  // The contact label now clears as soon as the hand leaves. A pinch's
  // facial response still has its own cooldown before the next gesture.
  await xr.frames(4)
  assert.doesNotMatch(await page.evaluate(() => part('ContactInspector').userData.readout), /捏合|轻触/)
  await page.waitForFunction(() => fold() === 0 && part('ContactInspector').userData.ready)
  await page.evaluate(() => pin('controller'))
  await xr.frames(12)
  assert.equal(await check('grip', /腰腹围裙 · 轻触/), 0)
  await watch.button('squeeze', 1)
  await xr.frames(10)
  assert.ok((await check('squeeze', /腰腹围裙 · 捏合/)) > 3)
  await shot('xr-grip')
  await watch.button('squeeze', 0)
  await page.waitForFunction(() => fold() === 0)
  await page.evaluate(() => session.end())
  console.log('PASS Quest simulation, index, pinch, grip, release')
}
