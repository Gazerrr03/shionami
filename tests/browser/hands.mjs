import { chromium } from 'playwright-core'
import { mkdirSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { preview } from './server.mjs'
import { observe } from './watch.mjs'
import { emulate } from './xr.mjs'

const server = await preview({ secure: false, graphics: true })
let browser
try {
  const errors = [],
    events = []
  for (const name of ['qa', 'playwright']) mkdirSync('output/' + name, { recursive: true })
  browser = await chromium.launch({
    channel: 'chrome',
    headless: true,
    args: [...server.args, '--deny-permission-prompts'],
  })
  const p = await browser.newPage({ viewport: { width: 1512, height: 756 } })
  p.setDefaultTimeout(20000)
  p.on('pageerror', (e) => errors.push(e.message))
  p.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text().slice(0, 200))
  })
  p.on('request', (r) => {
    if (r.url().endsWith('/api/event')) events.push(r.postDataJSON().name)
  })
  const xr = await emulate(p)
  await observe(p)
  const snap = async (name) => p.screenshot({ path: 'output/playwright/xr-' + name + '.png' })
  // Count attempts, never open even a fake microphone. The graphics-only
  // server would otherwise report speech unavailable and mask a stuck button.
  await p.addInitScript(() => {
    window.micAttempts = 0
    navigator.mediaDevices.getUserMedia = async () => {
      window.micAttempts++
      throw new DOMException('Test', 'NotAllowedError')
    }
  })
  await p.route('**/api/state', async (route) => {
    const response = await route.fetch()
    await route.fulfill({ response, json: { ...(await response.json()), speech: true } })
  })
  await p.goto(server.local)
  await p.click('#speaker')
  await p.click('#vr')
  await xr.frames(13)
  const result = {}
  const visible = async (next) => {
    await p.evaluate((value) => device.updateVisibilityState(value), next)
    await p.waitForFunction((value) => session.visibilityState === value, next)
    await xr.frames(5)
  }
  await visible('visible-blurred')
  await p.evaluate(() => {
    device.controllers.right.updateButtonValue('a-button', 1)
    device.controllers.right.updateButtonValue('b-button', 1)
  })
  await xr.frames(6)
  await visible('visible')
  await p.evaluate(() => {
    device.controllers.right.updateButtonValue('a-button', 0)
    device.controllers.right.updateButtonValue('b-button', 0)
  })
  await xr.frames(7)
  result.micAttemptsUnderOverlay = await p.evaluate(() => window.micAttempts)
  result.dayChanged = (await p.getAttribute('#day', 'aria-label')) !== '切到夜晚'
  console.log('overlay', result, await p.getAttribute('#day', 'aria-label'))
  await p.evaluate(
    () =>
      new Promise((done) =>
        session.requestAnimationFrame((_, frame) => {
          const api = Object.getPrototypeOf(frame)
          const get = api.getViewerPose
          api.getViewerPose = function (space) {
            return window.poseLost ? null : get.call(this, space)
          }
          window.poseLost = true
          done()
        }),
      ),
  )
  await xr.frames(5)
  await p.evaluate(() => device.controllers.right.updateButtonValue('a-button', 1))
  await xr.frames(5)
  await p.evaluate(() => (window.poseLost = false))
  await xr.frames(5)
  await p.evaluate(() => device.controllers.right.updateButtonValue('a-button', 0))
  await xr.frames(5)
  result.micAttemptsDuringTrackingLoss =
    (await p.evaluate(() => window.micAttempts)) - result.micAttemptsUnderOverlay
  await xr.press('a-button')
  result.newPressAttempts =
    (await p.evaluate(() => window.micAttempts)) -
    result.micAttemptsUnderOverlay -
    result.micAttemptsDuringTrackingLoss
  await p.waitForFunction(() => document.querySelector('#toast').hidden)
  await p.evaluate(() => {
    device.primaryInputMode = 'hand'
    window.pair = (pose, turn, x = 0.176) => {
      for (const side of ['left', 'right']) {
        const h = device.hands[side],
          sign = side === 'left' ? -1 : 1
        h.poseId = pose
        const pitch = Math.PI * 0.185,
          flip = turn * sign
        const sp = Math.sin(pitch),
          cp = Math.cos(pitch),
          sf = Math.sin(flip / 2),
          cf = Math.cos(flip / 2)
        h.setPin({
          anchor: 'wrist',
          target: [sign * x, 1.455, -0.399],
          wristRotation: [sp * cf, -sp * sf, cp * sf, cp * cf],
        })
      }
    }
    pair('open', 0.61)
  })
  await xr.frames(14)
  await snap('hands-open')
  await p.evaluate(() => pair('pinch', 1.17))
  await xr.frames(5)
  await snap('hands-pinch')
  await p.evaluate(() => pair('fist', -0.48))
  await xr.frames(6)
  await snap('hands-curl')
  result.sources = await p.evaluate(() =>
    Array.from(session.inputSources, (h) => [h.handedness, h.hand.size]),
  )
  await p.evaluate(() => {
    device.hands.right.poseId = 'default'
    const hand = device.hands.left
    hand.poseId = 'open'
    window.wristPin = {anchor:'wrist',target:[-.2,device.position.y-.24,-.39],wristRotation:[0,0,0,1]}
    hand.setPin(wristPin)
  })
  await xr.frames(4)
  await p.evaluate(() => {
    const dial = part('TideWatch')
    const normal = dial.position.clone().set(0,0,1).applyQuaternion(dial.quaternion)
    const q = dial.quaternion.clone().setFromUnitVectors(normal,normal.clone().set(.32,.45,.84).normalize())
    device.hands.left.setPin({...wristPin,wristRotation:q.toArray()})
    window.fingerAt = target => device.hands.right.setPin({anchor:'index-tip',target})
  })
  await p.evaluate(()=>fingerAt([.24,1.38,-.33]))
  await p.waitForTimeout(400)
  await xr.frames(5)
  if (!(await p.evaluate(()=>watch().open))) {
    await p.evaluate(()=>fingerAt(watch().wrist))
    await xr.frames(5)
  }
  assert.ok(await p.evaluate(()=>watch().open))
  // Approach and withdraw across the actual panel plane with a fingertip.
  const poke = async label => {
    for (const z of [.05,.004,.04]) {
      await p.evaluate(([label,z])=>{
        const panel = part('WristProjection'), surface = panel.material.map.image
        const {items,open} = watch()
        const entry = items.find(o=>o.value===label)
        if (!open || !entry) throw Error(label+' unavailable: '+items.map(o=>o.value))
        const u = entry.x/surface.width-.5, v = .5-(entry.y-(items[0].value==='潮间'?41:2))/surface.height
        const tip = panel.position.clone().set(u*panel.scale.x,v*panel.scale.y,z)
        fingerAt(tip.applyQuaternion(panel.quaternion).add(panel.position).toArray())
      },[label,z])
      await xr.frames(4)
    }
  }
  await poke('一起做')
  await snap('hands-menu')
  await poke('牵牵手')
  await p.waitForFunction(() => document.querySelector('#words').textContent.includes('手给你'))
  result.handOnlyRequest = true
  await p.waitForTimeout(1050)
  const holds = () => events.filter((n) => n === 'hold').length
  assert.equal(holds(), 0)
  await p.evaluate(() => {
    device.primaryInputMode = 'hand'
    device.hands.right.setPin({ anchor: 'wrist', target: [0.29, 0.86, -0.15] })
    const h = device.hands.left
    h.poseId = 'default'
    const bone = part('Face').skeleton.bones.find(b=>b.name==='HandR')
    const rig = part('WristProjection').parent
    const palm = rig.worldToLocal(bone.localToWorld(bone.position.clone().set(0,.054,0)))
    h.setPin({
      anchor: 'index-tip',
      target: palm.toArray(),
      wristRotation: [0.28, -0.04, 0.14, 0.949],
    })
  })
  await xr.frames(16)
  await snap('hands-contact')
  console.log('contact', events)
  assert.equal(holds(), 1)
  assert.equal(events.includes('hand'),false,'holding hands cannot trigger a high five')
  // Probe the live conversation context through the real form. Ending
  // the XR session itself releases a hand and would conceal a tracking bug.
  const verifyGrip = async (holding) => {
    const sent = p.waitForRequest((r) => r.url().endsWith('/api/talk'))
    await p.evaluate(() => {
      document.querySelector('#message').value = '我们还牵着手吗？'
      document.querySelector('#chat').requestSubmit()
    })
    assert.equal((await sent).postDataJSON().holdingHand, holding)
    await p.waitForFunction(
      (value) => document.querySelector('#words').textContent.includes(value),
      holding ? '还在我手心里' : '现在没有',
    )
  }
  await verifyGrip(true)
  await p.evaluate(() => {
    session.requestAnimationFrame((_, frame) => {
      const api = Object.getPrototypeOf(frame)
      const get = api.getJointPose
      // Simulate a lost wrist even when the emulator still returns finger poses.
      api.getJointPose = function (space, ref) {
        return space.jointName === 'wrist' ? null : get.call(this, space, ref)
      }
    })
  })
  await p.waitForTimeout(1490)
  assert.equal(holds(), 1)
  await verifyGrip(false)
  await xr.frames(6)
  await snap('hands-lost')
  await p.evaluate(() => session.end())
  result.held = holds()
  result.releasedOnTrackingLoss = true
  assert.deepEqual(errors, [])
  console.log(result)
  assert.equal(result.micAttemptsUnderOverlay, 0)
  assert.equal(result.micAttemptsDuringTrackingLoss, 0)
  assert.equal(result.dayChanged, false)
  assert.equal(result.newPressAttempts, 1)
  writeFileSync('output/qa/hands.json', JSON.stringify(result, null, 2) + '\n')
} finally {
  await browser?.close()
  await server.close()
}
