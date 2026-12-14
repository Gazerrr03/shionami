// Scripted player inputs, actual canvas, actual isolated local model and local voice.
import { chromium } from 'playwright-core'
import { preview } from './server.mjs'
import { recorder } from './record.mjs'
import { emulate } from './xr.mjs'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'

const id = process.argv[2] || 'Shionami'
assert.ok(['Shionami', 'Stereo', 'Call', 'Duet', 'Recital', 'Walk'].includes(id))
// These three scenes answer from the current activity or story. A free
// response here would conceal a broken connection to the state of the room.
const server = await preview({ secure: false, graphics: ['Duet', 'Recital', 'Walk'].includes(id) })
let browser, clip
try {
  const phone = id === 'Call'
  const stereo = id === 'Stereo'
  const fixture = phone ? resolve('tests/audio/arrival.wav') : undefined
  const voice = phone
    ? [
        '--use-fake-ui-for-media-stream',
        '--use-fake-device-for-media-stream',
        '--use-file-for-fake-audio-capture=' + fixture + '%noloop',
      ]
    : ['--deny-permission-prompts']
  browser = await chromium.launch({
    headless: true,
    channel: 'chrome',
    args: [...server.args, '--autoplay-policy=no-user-gesture-required', ...voice],
  })
  const p = await browser.newPage(
    phone
      ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }
      : { viewport: stereo ? { width: 1584, height: 792 } : { width: 1440, height: 810 } },
  )
  const xr = stereo ? await emulate(p) : null
  clip = await recorder(p, id, fixture)
  let contact = false
  p.on('request', (r) => {
    if (r.url().endsWith('/api/event') && r.postDataJSON().name === 'hold') contact = true
  })
  p.setDefaultTimeout(33000)
  p.on('pageerror', (e) => console.error(e.message))
  const wait = (ms) => p.waitForTimeout(ms)
  const rest = async () => {
    await p.locator('#stop').waitFor({ state: 'hidden' })
    await wait(411)
  }
  const say = async (text) => {
    if (phone) await p.click('#type')
    const message = p.locator('#message')
    await message.focus()
    for (const ch of Array.from(text)) {
      await p.keyboard.insertText(ch)
      await wait(/[。吧？，]/.test(ch) ? 159 : 93)
    }
    await wait(236)
    await p.keyboard.press('Enter')
    console.log('Input', text)
  }
  const choice = async (title) => {
    await p.waitForFunction(
      (label) => document.querySelector('#proposal').textContent.includes(label),
      title,
    )
    await wait(556)
    await p.click('#accept')
    await wait(482)
  }
  const moment = async (label) => {
    await p.click('#moments')
    await wait(410)
    await p.getByRole('button', { name: label, exact: true }).click()
    await wait(395)
  }
  await p.goto(server.local)
  await clip.begin()
  if (id === 'Walk') {
    await wait(1750)
    await say('你能陪我散散步吗？')
    await rest()
    await choice('从客厅走到海边')
    await rest()
    const arrived = p.waitForRequest(
      (r) => r.url().endsWith('/api/event') && r.postDataJSON().name === 'stroll',
      { timeout: 93000 },
    )
    await choice('跟着mate走')
    await p.waitForFunction(() => document.querySelector('#place').textContent === '楼梯')
    await wait(1200)
    await say('你能走慢一点吗？')
    await p.waitForFunction(() => document.querySelector('#words').textContent.includes('我走慢一点'))
    await rest()
    await p.waitForFunction(() => document.querySelector('#place').textContent === '走廊')
    await say('正常走吧')
    await rest()
    await p.waitForFunction(() => document.querySelector('#place').textContent === '庭院')
    await wait(1460)
    await say('等我一下。')
    await p.waitForFunction(() => document.querySelector('#words').textContent.includes('在这儿等你'))
    await rest()
    await wait(890)
    await choice('继续散步')
    await arrived
    await p.waitForFunction(() => document.querySelector('#words').textContent.includes('在楼上'))
    await rest()
    await wait(1450)
    // A new question dismisses the transient offer. Pick up the glass
    // first, while the invitation is still on screen.
    await choice('捡起海玻璃')
    await rest()
    await say('还记得我们一起散步吗？')
    await p.waitForFunction(() => document.querySelector('#words').textContent.includes('穿过小院'))
    await rest()
    await wait(1640)
  } else if (id === 'Recital') {
    await wait(1800)
    await say('今天有点累，可以给我弹一小段吗？')
    await rest()
    const started = p.waitForRequest(
      (r) => r.url().endsWith('/api/event') && r.postDataJSON().name === 'recital',
    )
    await choice('坐下听mate弹琴')
    await started
    const first = Date.now()
    await wait(4820)
    await say('这首曲子叫什么？')
    await p.waitForFunction(() => document.querySelector('#words').textContent.includes('给窗留一条缝'))
    await rest()
    await wait(Math.max(0, 14400 - (Date.now() - first)))
    await p.click('#day')
    await wait(Math.max(1100, 23500 - (Date.now() - first)))
  } else if (id === 'Duet') {
    await wait(2000)
    await say('今天我不太想说话，换你说一会儿吧。')
    await p.waitForFunction(() => document.querySelector('#words').textContent.includes('风铃刚好'))
    await rest()
    await wait(1640)
  } else if (xr) {
    await p.click('#vr')
    await p.waitForFunction(() => window.framesRendered > 30)
    await wait(1191)
    await xr.greet()
    await p.waitForFunction(() => document.querySelector('#words').textContent === '在这里。')
    await wait(2540)
    // Roll the virtual headset in a single slow arc. The viewer's camera
    // only follows IWER's tracked pose. The character supplies the reply.
    await p.evaluate(async () => {
      await new Promise((done) => {
        let start
        const ease = (u) => 0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, Math.max(0, u)))
        function tilt(t) {
          start ??= t
          const u = (t - start) / 1000
          const half = -0.139 * (ease(u / 0.81) - ease((u - 2.04) / 0.79))
          device.quaternion.set(0, 0, Math.sin(half), Math.cos(half))
          if (u < 3.41) session.requestAnimationFrame(tilt)
          else done()
        }
        session.requestAnimationFrame(tilt)
      })
    })
    await p.evaluate(() => {
      device.primaryInputMode = 'hand'
      device.hands.left.setPin({ anchor: 'wrist', target: [-0.285, 1.02, -0.227] })
    })
    await xr.aim(2, 7, true)
    await wait(410)
    await xr.pinch()
    await xr.aim(6, 7, true)
    await wait(475)
    await xr.pinch()
    await p.waitForFunction(() => document.querySelector('#words').textContent.includes('手给你'))
    await p.evaluate(async () => {
      const hand = device.hands.left
      hand.poseId = 'default'
      device.hands.right.position.set(0.34, 0.87, -0.21)
      device.hands.right.quaternion.set(0, 0, 0, 1)
      await new Promise((done) => {
        let start
        function touch(t) {
          start ??= t
          const u = (t - start) / 1000
          const smooth = (n) => 0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, Math.max(0, n)))
          const reach = smooth((u - 0.6) / 1.1) * (1 - smooth((u - 4.42) / 0.78))
          const curl = smooth((u - 1.67) / 0.63) * (1 - smooth((u - 3.84) / 0.57))
          for (const finger of ['middle', 'ring', 'pinky'])
            hand.setFingerPose(finger, 'fist', 0.24 * curl)
          hand.setPin({
            anchor: 'index-tip',
            target: [
              -0.31 + (0.14 + 0.028 * Math.sin(3.2 * u)) * reach,
              0.912 + (0.498 + 0.02 * Math.sin(2.75 * u)) * reach,
              -0.28 - 0.424 * reach,
            ],
            wristRotation: [0.28, -0.04, 0.14, 0.949],
          })
          if (u < 5.88) session.requestAnimationFrame(touch)
          else done()
        }
        session.requestAnimationFrame(touch)
      })
    })
    if (!contact) throw Error('The simulated hand missed the palm')
    await p.evaluate(() => {
      device.primaryInputMode = 'controller'
    })
    await xr.frames(5)
    await xr.press('squeeze')
    await p.waitForFunction(() => document.querySelector('#place').textContent === '阳台')
    await rest()
    await wait(870)
    await xr.press('b-button')
    await wait(1620)
    // Reach the character by stepping closer, then lifting a tracked hand.
    await p.evaluate(async () => {
      device.primaryInputMode = 'hand'
      const hand = device.hands.right.position
      await new Promise((done) => {
        let start
        function approach(t) {
          start ??= t
          const time = (t - start) / 1000
          const smooth = (u) => 0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, Math.max(0, u)))
          const lean = smooth(time / 1.2)
          const raise = smooth((time - 0.62) / 1.05) * (1 - smooth((time - 3.18) / 0.83))
          device.position.set(0, 1.606 - 0.051 * lean, -0.543 * lean)
          hand.set(
            0.26 - 0.23 * raise + 0.042 * Math.cos(time * 7) * raise,
            1.16 + 0.405 * raise,
            -0.23 - 0.543 * lean - 0.387 * raise,
          )
          if (time < 4.6) session.requestAnimationFrame(approach)
          else done()
        }
        session.requestAnimationFrame(approach)
      })
    })
    await p.waitForFunction(() => document.querySelector('#words').textContent.includes('头发'))
  } else if (phone) {
    await wait(1750)
    await moment('来击个掌')
    await wait(1045)
    await p.locator('#view').tap({ position: { x: 115, y: 574 } })
    await p.waitForFunction(() => document.querySelector('#words').textContent === '碰到了。')
    await rest()
    await moment('先听我说完')
    await p.click('#mic')
    await p.waitForSelector('#mic[aria-pressed=true]')
    await p.waitForFunction(() => document.querySelector('#words').textContent.includes('加班'))
    await p.waitForSelector('#offer', { state: 'hidden' })
    await rest()
    const { recent } = await (await server.call('state')).json()
    assert.equal(recent.length, 1)
    assert.match(recent[0].user, /加班.*\n.*安静/)
    console.log('Synthetic input', recent[0].user, 'Reply', recent[0].text)
    await p.click('#mic')
    await moment('伸手陪我一会儿')
    await wait(923)
    const pointer = await p.context().newCDPSession(p)
    await pointer.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ x: 131, y: 505 }],
    })
    await wait(2350)
    await pointer.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    if (!contact) throw Error('The simulated finger missed the palm')
    await wait(1192)
    await moment('坐下来喝杯茶')
    await rest()
    await wait(7914)
    const shooting = p.waitForRequest(
      (r) => r.url().endsWith('/api/event') && r.postDataJSON().name === 'stars',
    )
    await moment('关麦等流星')
    await shooting
    await wait(8120)
    await p.click('#hang')
    await wait(948)
  } else {
    await wait(1715)
    await p.locator('#view').click({ position: { x: 722, y: 192 } })
    await p.waitForFunction(() => document.querySelector('#words').textContent.includes('头发'))
    await rest()
    await say('今天有点累，想找人说说话。')
    await rest()
    const state = await (await server.call('state')).json()
    console.log('Local response', state.recent.at(-1)?.text)
    await say('能陪我坐一会儿吗？')
    await rest()
    await choice('喝杯茶')
    await rest()
    await say('一起听首歌吧')
    await rest()
    await wait(7900)
    await say('一起去看看夜光浪吧')
    await rest()
    await choice('海边')
    await rest()
    await choice('捡起')
    await rest()
    await say('一起踩踩水吧')
    await rest()
    await wait(1730)
    await p.locator('#view').click({ position: { x: 913, y: 540 } })
    await wait(1260)
    await say('我们回家吧')
    await rest()
    await choice('客厅')
    await rest()
    await choice('挂到')
    await rest()
    await p.click('#day')
    await wait(1340)
    await p.click('#where')
    await wait(505)
    await p.getByRole('button', { name: '阳台', exact: true }).click()
    await wait(472)
    await rest()
    await moment('一起静静看海')
    await wait(5180)
    await say('看看我')
    await wait(2470)
  }
  await clip.finish()
} finally {
  await browser?.close()
  clip?.dispose()
  await server.close()
}
