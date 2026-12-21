// Simulated Quest stereo projection and wrist input via IWER. Gate the text
// stream so that waiting, reading, interruption and loss of focus are distinct.
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright-core'
import { preview } from './server.mjs'
import { emulate } from './xr.mjs'
import { observe, wrist } from './watch.mjs'

const home = await preview({ secure: false, graphics: true, dev: process.argv.includes('--dev') })
const out = 'output/quest3/vr-ui'
mkdirSync(out, { recursive: true })
let browser
try {
  browser = await chromium.launch({ channel: 'chrome', args: [...home.args, '--deny-permission-prompts'] })
  const size = 1280
  const p = await browser.newPage({ viewport: { width: 2 * size, height: size } })
  p.setDefaultTimeout(16000)
  const errors = []
  p.on('pageerror', e => errors.push(e.message))
  p.on('console', m => {
    if (m.type() === 'error' || /INVALID_OPERATION|INVALID_VALUE/.test(m.text())) errors.push(m.text().slice(0, 260))
  })
  const xr = await emulate(p)
  await observe(p)
  const watch = wrist(p, xr)
  const info = await (await home.call('state')).json()
  await p.route('**/api/state', r => r.fulfill({ json: {
    ...info, mate: { name: 'deepseek' }, model: 'fixture', speech: false, chineseVoice: false,
  } }))
  await p.addInitScript(() => {
    // A previously saved opt-out must still win over the new default.
    localStorage.setItem('shionami.wrist.captions', '0')
    const fetch = window.fetch, paint = CanvasRenderingContext2D.prototype.fillText
    CanvasRenderingContext2D.prototype.fillText = function (value, ...args) {
      if (this.canvas === window.part('OptInCaption')?.material.map.image) window.ink.push(value)
      return paint.call(this, value, ...args)
    }
    window.ink = []
    window.fetch = async (url, options) => {
      if (url !== '/api/talk') return fetch(url, options)
      return new Response(new ReadableStream({
        start(stream) {
          window.sendLine = text => {
            const record = JSON.stringify({ line: { text, mood: 'soft' } })
            stream.enqueue(new TextEncoder().encode(record + '\n'))
          }
          window.finish = () => stream.close()
          options.signal.addEventListener('abort', () => stream.error(options.signal.reason))
        },
      }))
    }
    window.ask = () => {
      document.querySelector('#message').value = '今天在想什么呢？'
      document.querySelector('#chat').requestSubmit()
    }
  })
  const snap = async (name, stereo = false) => {
    await xr.frames(4)
    await p.screenshot({
      path: out + '/' + name + '.png',
      clip: stereo ? undefined : { x: size, y: 0, width: size, height: size },
    })
  }
  const waiting = () => p.waitForFunction(() => part('ReplyBubbles').visible)
  // Clean background plates for the offline UI preview. Capture the
  // same camera in the actual game, with no controls or test dialogue.
  async function room(name) {
    await p.evaluate(() => {
      part('WristProjection').parent.visible = false
      device.position.set(0, 1.54, -.23)
      device.quaternion.set(-Math.sin(.072), 0, 0, Math.cos(.072))
    })
    await xr.frames(5)
    await p.screenshot({
      path: out + '/room-' + name + '.jpg', quality: 96,
      clip: { x: size, y: 0, width: size, height: size },
    })
    await p.evaluate(() => {
      part('WristProjection').parent.visible = true
      device.position.set(0, 1.6, 0)
      device.quaternion.set(0, 0, 0, 1)
    })
    await xr.frames(4)
  }
  const sample = () => p.evaluate(() => {
    const sub = part('OptInCaption'), cloud = part('ReplyBubbles')
    const uniforms = renderer.properties.get(sub.material).uniforms
    const extent = uniforms?.extent?.value
    const { width, height } = sub.material.map.image
    const eyes = renderer.xr.getCamera().cameras
    const head = part('Head')
    const projected = (obj, x = 0, y = 0) => eyes.map(eye => {
      const pos = obj.localToWorld(obj.position.clone().set(x, y, 0)).project(eye)
      return [pos.x, pos.y]
    })
    return {
      caption: sub.visible, depth: sub.material.depthTest, order: sub.renderOrder,
      extent: extent?.toArray(), version: sub.material.map.version,
      lower: projected(sub, .5 - ((extent?.x ?? width) - 18) / width, .5 - ((extent?.y ?? height) - 18) / height),
      upper: projected(sub, .5, .5),
      head: projected(head), bubbles: cloud.visible, centre: projected(cloud),
      phase: cloud.material.uniforms.phase.value,
    }
  })
  await p.goto(home.local)
  await p.click('#vr')
  await xr.frames(16)
  await room('day')
  await p.evaluate(() => {
    window.captures = []
    const render = renderer.render.bind(renderer)
    renderer.render = (scene, camera) => {
      const target = renderer.getRenderTarget()
      if (target?.texture.name === 'LiquidGlassBackdrop') {
        const wrist = part('WristProjection')
        captures.push({
          frame: framesRendered, size: [target.width, target.height],
          wrist: wrist.visible, caption: part('OptInCaption').visible,
          hidden: !wrist.parent.visible && !renderer.xr.enabled,
        })
      }
      return render(scene, camera)
    }
  })
  await p.evaluate(() => window.ask())
  await waiting()
  const off = await sample()
  assert.ok(!off.caption && off.bubbles)
  assert.equal(await p.evaluate(() => captures.length), 0)
  assert.ok(off.centre.every(([x, y], i) => y > off.head[i][1] && x < off.head[i][0]))
  await watch.tap('b')
  assert.equal((await sample()).bubbles, false)

  await p.evaluate(() => device.controllers.left.position.set(-.189, device.position.y - .206, -.438))
  await watch.tap('x')
  await snap('glass')
  await watch.aim('一起做')
  await snap('focus')
  await watch.select('设置')
  await snap('settings')
  await watch.select('打开字幕')
  await p.evaluate(() => {
    device.position.set(0, 1.51, -.44)
    window.ask()
  })
  await waiting()
  await p.waitForTimeout(350)
  await snap('thinking')
  const near = await sample()
  assert.ok(near.caption && !near.depth && near.order > 804 && near.order < 1000)
  assert.equal(near.lower.length, 2)
  assert.ok(near.lower.every(([x, y]) => x > 0 && y > 0))
  assert.ok(near.upper.every(([x, y]) => x < .9 && y < .9))
  assert.ok(await p.evaluate(() => window.ink.includes('你')))
  await p.evaluate(() => device.quaternion.set(0, 1, 0, 0))
  await snap('turned')
  const turned = await sample()
  assert.equal(turned.version, near.version)
  assert.notEqual(turned.phase, near.phase)
  assert.ok(turned.centre.every(([x, y], i) => x > 0 && x < .8 && y < turned.lower[i][1]))
  for (const [i, point] of near.upper.entries())
    assert.ok(point.every((x, j) => Math.abs(x - turned.upper[i][j]) < .0001))

  await p.evaluate(() => {
    device.quaternion.set(0, 0, 0, 1)
    window.ink = []
    window.sendLine('风铃响了。')
  })
  await p.waitForFunction(() => window.ink.includes('风铃响了。'))
  const short = await sample()
  assert.ok(!short.bubbles && short.extent[0] < near.extent[0])
  await snap('short')
  // Pause the open stream after the first sentence, then complete it.
  await waiting()
  const phrase = '我想把窗外的海风，和你今天讲的故事一起留在这里。'
  await p.evaluate(text => {
    window.ink = []
    window.sendLine(text)
    window.finish()
  }, phrase)
  await p.waitForFunction(() => !part('ReplyBubbles').visible && window.ink.length > 1)
  const ink = await p.evaluate(() => window.ink)
  assert.equal(ink[0], 'deepseek')
  assert.equal(ink.slice(1).join(''), phrase)
  await snap('dialogue')
  const dialogue = await sample()
  assert.ok(dialogue.extent[0] > short.extent[0] && dialogue.extent[1] > short.extent[1])
  await p.evaluate(() => {
    // Aim the simulated viewer from 62 cm away. The two avatar rigs
    // have different head heights. Keep the actual subtitle fixed.
    const sub = part('OptInCaption')
    const rig = part('WristProjection').parent
    const point = rig.worldToLocal(part('Head').getWorldPosition(sub.position.clone()))
    device.position.set(point.x, point.y, point.z + .62)
    const q = sub.quaternion.clone().setFromUnitVectors(
      sub.position.clone().normalize(), point.set(0, 0, -1),
    )
    device.quaternion.set(q.x, q.y, q.z, q.w)
  })
  await snap('overlap', true)
  const overlap = await sample()
  assert.ok(overlap.caption && !overlap.depth)
  assert.ok(overlap.head.every(([x, y], i) =>
    x > overlap.lower[i][0] && x < overlap.upper[i][0] && y > overlap.lower[i][1] && y < overlap.upper[i][1]))
  await watch.tap('b')
  await p.evaluate(() => {
    device.quaternion.set(0, 0, 0, 1)
    device.position.set(0, 1.6, 0)
  })
  // Keep a player caption visible through the wrist menu and the day/night switch.
  await p.evaluate(() => window.ask())
  await waiting()
  await p.evaluate(() => device.quaternion.set(-Math.sin(.147), 0, 0, Math.cos(.147)))
  await snap('window')
  await watch.tap('x')
  await watch.aim('一起做')
  await snap('together')
  const shared = await p.evaluate(() => {
    const uniforms = name => renderer.properties.get(part(name).material).uniforms
    const a = uniforms('WristProjection'), b = uniforms('OptInCaption')
    return {
      sameTexture: a.room.value === b.room.value,
      distinctRegions: !a.glassProjection.value.equals(b.glassProjection.value),
      treatments: [a.reading.value, b.reading.value],
    }
  })
  assert.deepEqual(shared, { sameTexture: true, distinctRegions: true, treatments: [0, 1] })
  await watch.select('设置')
  await watch.select('切换昼夜')
  await xr.frames(65)
  await watch.tap('x')
  await snap('night')
  await watch.tap('x')
  await snap('night-caption')
  await room('night')
  await p.evaluate(() => device.updateVisibilityState('visible-blurred'))
  await p.waitForFunction(() => session.visibilityState === 'visible-blurred')
  const paused = await sample()
  assert.ok(!paused.caption && !paused.bubbles)
  const captures = await p.evaluate(() => window.captures)
  assert.ok(captures.some(s => s.wrist && s.caption))
  assert.ok(captures.some(s => !s.wrist && s.caption))
  assert.ok(captures.some(s => s.wrist && !s.caption))
  assert.ok(captures.every(s => (s.wrist || s.caption) && s.hidden && s.size.join('x') === '160x96'))
  assert.equal(new Set(captures.map(s => s.frame)).size, captures.length)
  await p.evaluate(() => window.session.end())
  assert.deepEqual(errors, [])
  writeFileSync(out + '/stereo.json', JSON.stringify({
    off, near, turned, short, ink, dialogue, overlap, shared, captures, paused, errors,
  }, null, 2))
  console.log('Passed stereo captions, near-field overlap, wrist, turn-away, stream gap, interruption and focus loss.')
} finally {
  await browser?.close()
  await home.close()
}
