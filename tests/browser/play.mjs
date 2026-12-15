import { emulate } from './xr.mjs'
import { chromium } from 'playwright-core'
import { resolve } from 'node:path'
import { mkdirSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { preview, probe } from './server.mjs'
import { wav } from '../../server/speech.mjs'
import { chineseModel } from '../../server/voices.mjs'
import sherpa from 'sherpa-onnx-node'

const shots = 'output/playwright/'
mkdirSync(shots, { recursive: true })
const checks = {},
  errors = []
const state = async () => await (await server.call('state')).json()
const type = async (page, text) => {
  await page.locator('#message').fill(text)
  await page.keyboard.press('Enter')
}
async function snap(p, name, delay = 300) {
  await p.waitForTimeout(delay)
  await p.screenshot({ path: shots + name + '.png' })
}
function monitor(page) {
  page.setDefaultTimeout(35000)
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    const line = m.text()
    if (m.type() === 'error' && !line.includes('401')) errors.push(line.slice(0, 290))
  })
  page.on('request', (req) => {
    const dest = req.url()
    if (/^https?:/.test(dest) && ![server.local, server.remote].includes(new URL(dest).origin))
      errors.push('Unexpected network request')
  })
}

async function desktop(browser) {
  const p = await browser.newPage({ viewport: { width: 1366, height: 820 } })
  monitor(p)
  await p.goto(server.local)
  await p.waitForSelector('#hud:visible')
  await snap(p, 'desktop-wave', 825)
  await snap(p, 'desktop-idle', 1660)
  await p.locator('#view').click({ position: { x: 682, y: 201 } })
  await p.waitForFunction(() => document.querySelector('#words').textContent.includes('头发'))
  await snap(p, 'desktop-contact', 420)
  await p.click('#stop')
  await p.click('#speaker')
  const t = Date.now()
  await type(p, '忙了一天有点累，今天的天色像什么？')
  await p.waitForFunction(
    () =>
      document.querySelector('#who').textContent === 'mate' &&
      document.querySelector('#words').textContent.length > 1,
  )
  checks.firstSubtitleMs = Date.now() - t
  await p.locator('#stop').waitFor({ state: 'hidden' })
  const st = await state()
  assert.match(st.model, /Qwen/)
  assert.ok(st.recent.length === 1 && st.recent.at(-1).text.length > 1)
  await p.click('#journal')
  await p.getByLabel('收藏本轮').first().click()
  await p.waitForSelector('[aria-label="取消收藏"]')
  assert.equal((await state()).saved.length, 1)
  await p.click('#close')
  await type(p, '能陪我去海边看看夜光浪吗？')
  await p.waitForSelector('#offer:visible')
  assert.equal(await p.innerText('#place'), '客厅')
  assert.match(await p.innerText('#proposal'), /去海边/)
  await p.click('#accept')
  await p.waitForFunction(() => document.querySelector('#proposal').textContent.includes('捡起'))
  await snap(p, 'desktop-bay', 1660)
  await p.click('#accept')
  await p.waitForFunction(() => document.querySelector('#words').textContent.includes('小包'))
  assert.equal((await state()).story, 'bag')
  await snap(p, 'desktop-glass', 1164)
  await type(p, '我们回家吧')
  await p.waitForSelector('#offer:visible')
  await type(p, '好呀')
  await p.waitForFunction(() => document.querySelector('#proposal').textContent.includes('挂到'))
  await p.click('#accept')
  await p.waitForFunction(() => document.querySelector('#words').textContent.includes('带回来的海'))
  await snap(p, 'desktop-chime')
  assert.equal((await state()).story, 'chime')
  await p.reload()
  await p.waitForSelector('#hud:visible')
  await p.keyboard.down('s')
  await p.waitForTimeout(970)
  await p.keyboard.up('s')
  await snap(p, 'desktop-away', 161)
  await type(p, '你过来陪陪我')
  await snap(p, 'desktop-steps', 927)
  await p.keyboard.press('f')
  await snap(p, 'desktop-return', 1643)
  const measurements = await p.evaluate(async () => {
    const times = []
    let last = performance.now()
    for (let i = 0; i < 100; i++) {
      const t = await new Promise(requestAnimationFrame)
      times.push(t - last)
      last = t
    }
    times.sort((a, b) => a - b)
    return { medianIntervalMs: +times[50].toFixed(2), p95IntervalMs: +times[95].toFixed(2) }
  })
  Object.assign(checks, measurements, { desktop: true })
  await p.close()
}

async function mobile(browser) {
  const p = await browser.newPage({
    isMobile: true,
    hasTouch: true,
    viewport: { width: 393, height: 852 },
    deviceScaleFactor: 1.5,
  })
  monitor(p)
  await p.goto(server.remote)
  await p.waitForSelector('#pair:visible')
  await p.fill('#pin', server.code)
  await p.click('#pair button')
  await p.waitForSelector('body.phone #hang:visible')
  assert.equal(await p.evaluate(() => isSecureContext), true)
  await snap(p, 'mobile-portrait', 2191)
  await p.click('#journal')
  assert.match(await p.innerText('#content'), /蓝色的海玻璃/)
  await p.waitForSelector('[aria-label="取消收藏"]')
  await snap(p, 'mobile-memory')
  await p.click('#close')
  await p.click('#moments')
  await p.getByText('来击个掌').click()
  await snap(p, 'mobile-high-five', 1450)
  await p.locator('#view').tap({ position: { x: 118, y: 589 } })
  await p.waitForFunction(() => document.querySelector('#words').textContent === '碰到了。')
  checks.highFive = true
  await p.click('#type')
  await type(p, '让我安静一会儿吧')
  await p.waitForFunction(() => document.querySelector('#words').textContent === '嗯。')
  await p.click('#settings')
  await snap(p, 'mobile-menu')
  assert.equal(await p.getByText('连接手机或 Quest').count(), 0)
  await p.getByText('切换到自由行走').click()
  const cdp = await p.context().newCDPSession(p)
  async function touch(type, x = 0, y = 0) {
    const touchPoints = type === 'touchEnd' ? [] : [{ id: 1, x, y }]
    await cdp.send('Input.dispatchTouchEvent', { type, touchPoints })
  }
  await touch('touchStart', 79, 548)
  await touch('touchMove', 80, 604)
  await p.waitForSelector('#stick:visible')
  await snap(p, 'mobile-walk', 570)
  await touch('touchEnd')
  await p.locator('#stick').waitFor({ state: 'hidden' })
  await p.click('#settings')
  await p.getByText('切换到视频通话').click()
  await p.click('#hang')
  assert.equal(await p.isVisible('#hud'), false)
  await p.click('#again')
  await p.waitForSelector('#hud:visible')
  await p.setViewportSize({ width: 340, height: 655 })
  await p.click('#type')
  await p.fill('#message', '快看，天上有一颗星。')
  const fits = await p.evaluate(() =>
    [...document.querySelectorAll('header button,footer button,input')].every((e) => {
      const r = e.getBoundingClientRect()
      return r.width === 0 || (r.left >= 0 && r.right <= innerWidth)
    }),
  )
  assert.ok(fits, 'touch controls outside small screen')
  await snap(p, 'mobile-small')
  await p.click('#journal')
  await p.getByText('清空对话与收藏', { exact: true }).click()
  await p.getByText('确认清空', { exact: true }).click()
  await p.waitForFunction(() => document.querySelector('#content').textContent.includes('还没有对话'))
  const empty = await state()
  assert.equal(empty.story, 'beach')
  assert.equal(empty.saved.length + empty.recent.length, 0)
  checks.mobile = true
  await p.close()
}

async function wardrobe(browser) {
  const page = await browser.newPage({ viewport: { width: 1100, height: 692 } })
  monitor(page)
  await page.goto(server.local)
  await page.click('#settings')
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: '试用自己的 VRM 1.0 模型' }).click()
  await (await chooser).setFiles('output/rex/DeepSeek/DeepSeek.vrm')
  await page.waitForFunction(() => document.querySelector('#toast').textContent.includes('已换上'))
  await snap(page, 'wardrobe', 1421)
  await page.locator('#view').click({ position: { x: 546, y: 192 } })
  await page.waitForFunction(() => document.querySelector('#words').textContent.includes('头发'))
  await snap(page, 'wardrobe-blink', 591)
  await page.click('#settings')
  await page.getByText('恢复mate的形象').click()
  await page.waitForFunction(() => document.querySelector('#toast').textContent.includes('已恢复'))
  checks.vrmRoundTrip = true
  await page.close()
}
async function immersive(browser) {
  const p = await browser.newPage({ viewport: { width: 1420, height: 762 } })
  monitor(p)
  const { press, greet } = await emulate(p)
  await p.goto(server.local)
  await p.waitForSelector('#vr:visible')
  await p.click('#vr')
  await p.waitForFunction(() => window.framesRendered > 60)
  assert.equal(await p.evaluate(() => session.inputSources.length), 2)
  await snap(p, 'xr-stereo')
  await greet()
  await p.waitForFunction(() => document.querySelector('#words').textContent === '在这里。')
  await snap(p, 'xr-wave', 360)
  checks.waveBack = true
  // Move and snap in a real session, then issue a jump from a displaced tracking origin.
  await p.evaluate(() => {
    device.controllers.left.updateAxes('thumbstick', 0.68, -0.43)
    device.controllers.right.updateAxes('thumbstick', 0.9, 0)
  })
  await p.waitForTimeout(448)
  await p.evaluate(() => {
    for (const source of Object.values(device.controllers)) source.updateAxes('thumbstick', 0, 0)
  })
  await snap(p, 'xr-snap')
  await press('b-button')
  // The wearer moves before teleporting. The hand must still land on target.
  await p.evaluate(() => device.position.set(0.45, 1.606, -0.288))
  await press('squeeze')
  assert.equal(await p.innerText('#place'), '阳台')
  assert.equal(await p.getAttribute('#day', 'aria-label'), '切到黄昏')
  await snap(p, 'xr-balcony', 1050)
  await p.evaluate(() => {
    device.primaryInputMode = 'hand'
    device.hands.right.position.set(0.45, 1.56, -1.468)
  })
  await p.waitForFunction(() => document.querySelector('#words').textContent.includes('头发'))
  await snap(p, 'xr-touch', 612)
  checks.xrFrames = await p.evaluate(() => window.framesRendered)
  await p.evaluate(() => session.end())
  await snap(p, 'xr-leave', 460)
  assert.equal(await p.getAttribute('#mic', 'aria-pressed'), 'false')
  await p.click('#settings')
  const metrics = (await p.innerText('#content')).split('上次 VR ').at(-1).split('\n')[0]
  assert.match(metrics, /帧间隔/)
  checks.xrSample = metrics
  await p.getByRole('button', { name: '轻量画面' }).click()
  await p.click('#close')
  await p.click('#vr')
  await p.waitForFunction(() => window.framesRendered > 40)
  await p.evaluate(() => session.end())
  await p.click('#settings')
  const second = (await p.innerText('#content')).split('上次 VR ').at(-1).split('\n')[0]
  assert.match(second, /帧间隔/)
  checks.xrLight = second
  checks.offsetRecenter = checks.stereoHandTouch = true
  await p.close()
}

async function tea(browser) {
  const p = await browser.newPage({ viewport: { width: 1272, height: 736 } })
  monitor(p)
  await p.goto(server.local)
  await p.waitForSelector('#hud:visible')
  await p.click('#speaker')
  await type(p, '陪我坐一会儿吧')
  await p.waitForFunction(() => document.querySelector('#proposal').textContent.includes('喝杯茶'))
  await type(p, '好呀')
  await p.waitForFunction(() => document.querySelector('#words').textContent.includes('烫'))
  await snap(p, 'tea', 1253)
  await p.locator('#stop').waitFor({ state: 'hidden' })
  await type(p, '你手里拿着什么？')
  await p.waitForFunction(() => document.querySelector('#words').textContent.includes('蓝色杯子'))
  await p.locator('#stop').waitFor({ state: 'hidden' })
  await snap(p, 'sip', 6250)
  await p.click('#settings')
  const pixelWidth = () => p.locator('#view').evaluate((c) => c.width)
  await p.getByRole('button', { name: '轻量画面' }).click()
  assert.equal(await pixelWidth(), 1272)
  await p.getByRole('button', { name: '切换到视频通话' }).click()
  await p.setViewportSize({ width: 390, height: 844 })
  await snap(p, 'tea-phone', 1355)
  await p.click('#moments')
  await p.getByRole('button', { name: '回到窗边' }).click()
  await p.waitForFunction(() => document.querySelector('#words').textContent.includes('回来啦'))
  await p.click('#type')
  await type(p, '一起看会儿海吧')
  await p.waitForFunction(() => document.querySelector('#proposal').textContent.includes('阳台'))
  await p.click('#accept')
  await p.waitForFunction(() => document.querySelector('#place').textContent === '阳台')
  await p.click('#moments')
  assert.ok(await p.getByText('转回来聊聊天').isVisible())
  await p.close()
  checks.teaAndWatch = true
}

async function monologue(browser) {
  await server.call('forget', { confirm: true })
  const page = await browser.newPage({ viewport: { width: 1220, height: 755 } })
  monitor(page)
  const requests = []
  page.on('request', (req) => {
    if (req.url().endsWith('/api/talk')) requests.push(JSON.parse(req.postData()))
  })
  await page.goto(server.local)
  await page.waitForSelector('#hud:visible')
  await page.click('#speaker')
  await type(page, '你先听我说完，好吗？')
  await page.waitForFunction(() => document.querySelector('#proposal').textContent === '轮到mate说')
  await type(page, '我们一起去海边吧')
  await page.waitForFunction(() => document.querySelector('#words').textContent === '我们一起去海边吧')
  assert.equal(await page.innerText('#proposal'), '轮到mate说')
  await page.click('#decline')
  await page.waitForSelector('#offer', { state: 'hidden' })
  assert.equal(requests.length, 0)
  await page.click('#moments')
  await page.getByRole('button', { name: '先听我说完' }).click()
  const pieces = ['今天写的信，我没寄出去。', '我还在想，要不要交给他。']
  await type(page, pieces[0])
  await snap(page, 'room-listening', 1300)
  await type(page, pieces[1])
  await page.waitForFunction((line) => document.querySelector('#words').textContent === line, pieces[1])
  assert.equal(requests.length, 0)
  assert.equal((await state()).recent.length, 0)
  await type(page, '我说完了')
  await page.waitForFunction(() => document.querySelector('#who').textContent === 'mate')
  await page.waitForSelector('#stop', { state: 'hidden' })
  const { recent, saved } = await state()
  assert.equal(requests.length, 1)
  assert.ok(requests[0].held)
  assert.equal(recent.length, 1)
  assert.equal(saved.length, 0)
  assert.equal(recent[0].user, pieces.join('\n'))
  checks.holdOneTurn = true
  await snap(page, 'room-reply')
  await page.close()
}

async function postcards(browser) {
  await server.call('forget', { confirm: true })
  async function save(text, place) {
    await (await server.call('talk', { text, place })).text()
    const turn = (await state()).recent.at(-1)
    await server.call('star', { id: turn.id, value: true })
    return turn.id
  }
  const other = await save('请记住，我喜欢戴着耳机去散步。', 'garden')
  const letter = await save('请记住，我写了一封给好朋友的信，还没有寄出去。', 'room')
  const p = await browser.newPage({ viewport: { width: 1220, height: 744 } })
  monitor(p)
  const requests = []
  p.on('request', (r) => {
    if (r.url().endsWith('/api/talk')) requests.push(JSON.parse(r.postData()))
  })
  await p.goto(server.local)
  await p.waitForSelector('#hud:visible')
  await p.click('#speaker')
  await p.mouse.move(175, 270)
  await p.mouse.down()
  await p.mouse.move(448, 351, { steps: 5 })
  await p.mouse.up()
  await p.mouse.wheel(0, -500)
  await snap(p, 'postcard-still', 491)
  await p.mouse.click(610, 372)
  await p.waitForFunction(() => document.querySelector('#verbatim').textContent.includes('朋友的信'))
  assert.equal(await p.innerText('#proposal'), '换一张')
  await snap(p, 'postcard-quote')
  await p.click('#accept')
  assert.match(await p.innerText('#verbatim'), /耳机/)
  await p.click('#decline')
  assert.equal(requests.length, 0)
  await p.keyboard.press('f')
  await p.click('#journal')
  await p.locator('.entry').filter({ hasText: '朋友的信' }).getByText('接着聊').click()
  await p.waitForFunction(() => document.querySelector('#verbatim').textContent.includes('朋友的信'))
  await type(p, '后来我寄出去了。')
  await p.waitForFunction(() => document.querySelector('#who').textContent === 'mate')
  assert.equal(requests.length, 1)
  assert.equal(requests[0].reference, letter)
  assert.equal(requests[0].text, '后来我寄出去了。')
  assert.ok(!JSON.stringify(requests[0]).includes('耳机'))
  await p.waitForSelector('#stop', { state: 'hidden' })
  const turn = (await state()).recent.at(-1)
  assert.equal(turn.user, '后来我寄出去了。')
  checks.continuation = turn.text
  await snap(p, 'postcard-reply')
  await server.call('star', { id: other, value: false })
  const invalid = await server.call('talk', { text: '想接着说。', reference: other })
  assert.equal(JSON.parse(await invalid.text()).error, 'unstarred')
  assert.equal((await state()).recent.at(-1).id, turn.id)
  await p.close()
}

async function blink(browser) {
  const p = await browser.newPage({ viewport: { width: 1360, height: 770 } })
  monitor(p)
  const { press } = await emulate(p)
  await p.goto(server.local)
  await p.waitForSelector('#vr:visible')
  await p.click('#vr')
  await p.waitForFunction(() => window.framesRendered > 24)
  await press('squeeze')
  await p.waitForFunction(() => document.querySelector('#place').textContent === '阳台')
  await p.waitForTimeout(668)
  await p.evaluate(() => {
    // Stand on the upper balcony and point back inside through the open door.
    const { position, quaternion } = device.controllers.right
    const yaw = -Math.atan2(1.235, -0.245) / 2,
      pitch = -0.294 / 2
    const { cos, sin } = Math
    position.set(0.026, 1.232, -0.076)
    quaternion.set(
      cos(yaw) * sin(pitch),
      sin(yaw) * cos(pitch),
      -sin(yaw) * sin(pitch),
      cos(yaw) * cos(pitch),
    )
    device.quaternion.set(
      cos(yaw) * sin(-0.145),
      sin(yaw) * cos(-0.145),
      -sin(yaw) * sin(-0.145),
      cos(yaw) * cos(-0.145),
    )
  })
  async function stick(x, y) {
    await p.evaluate(([x, y]) => device.controllers.right.updateAxes('thumbstick', x, y), [x, y])
    await p.waitForTimeout(405)
  }
  await stick(0, -1)
  await snap(p, 'xr-aim')
  await stick(1, -0.85)
  await stick(0, 0)
  assert.equal(await p.innerText('#place'), '阳台')
  await stick(0, -1)
  await stick(0, 0)
  await snap(p, 'xr-land', 568)
  assert.equal(await p.innerText('#place'), '客厅')
  await p.evaluate(() => session.end())
  checks.aimCancelAndLand = true
  await p.close()
}

async function vinyl(browser) {
  const page = await browser.newPage({ viewport: { width: 1220, height: 744 } })
  monitor(page)
  // Observe the actual decoded Web Audio nodes rather than a UI flag.
  await page.addInitScript(() => {
    window.plays = []
    const node = AudioBufferSourceNode.prototype,
      start = node.start
    node.start = function (...args) {
      if (this.buffer && this.buffer.duration > 45) {
        const line = { duration: this.buffer.duration, ended: false }
        window.plays.push(line)
        this.addEventListener('ended', () => {
          line.ended = true
        })
      }
      return start.apply(this, args)
    }
  })
  await page.goto(server.local)
  await page.waitForSelector('#hud:visible')
  await type(page, '我们一起听首歌吧')
  await page.waitForFunction(() => window.plays.length === 1)
  await page.waitForFunction(() => document.querySelector('#words').textContent.includes('风停以前'))
  await snap(page, 'vinyl')
  await page.keyboard.press('Escape')
  assert.equal(await page.evaluate(() => window.plays[0].ended), false)
  await type(page, '这首歌叫什么名字？')
  await page.waitForFunction(() => document.querySelector('#words').textContent.includes('没有人声'))
  assert.equal(await page.evaluate(() => window.plays[0].ended), false)
  await type(page, '把音乐关掉')
  await page.waitForFunction(() => window.plays[0].ended)
  // Turn around from the window to the stereo and touch the physical disc.
  await page.mouse.move(163, 264)
  await page.mouse.down()
  await page.mouse.move(590, 312, { steps: 6 })
  await page.mouse.up()
  await page.mouse.wheel(0, -500)
  await snap(page, 'vinyl-ready', 330)
  await page.mouse.click(610, 372)
  await page.waitForFunction(() => window.plays.length === 2)
  await snap(page, 'vinyl-disc', 791)
  await page.click('#where')
  await page.getByRole('button', { name: '阳台', exact: true }).click()
  await page.waitForFunction(() => window.plays[1].ended)
  await type(page, '想听点音乐')
  await page.waitForFunction(() =>
    document.querySelector('#proposal').textContent.includes('回客厅听唱片'),
  )
  await page.click('#accept')
  await page.waitForFunction(() => window.plays.length === 3)
  await page.click('#settings')
  await page.getByRole('button', { name: '切换到视频通话' }).click()
  await page.click('#hang')
  await page.waitForFunction(() => window.plays[2].ended)
  checks.recordDuration = await page.evaluate(() => window.plays[0].duration)
  await page.close()
}

async function stars(browser) {
  for (const mode of ['desktop', 'phone', 'xr']) {
    await server.call('forget', { confirm: true })
    const phone = mode === 'phone',
      xr = mode === 'xr'
    const p = await browser.newPage(
      phone
        ? { isMobile: true, hasTouch: true, viewport: { width: 390, height: 844 } }
        : { viewport: { width: 1366, height: xr ? 683 : 820 } },
    )
    monitor(p)
    p.setDefaultTimeout(58000)
    const sim = xr ? await emulate(p) : null
    let count = 0
    p.on('request', (r) => {
      if (r.url().endsWith('/api/event') && r.postDataJSON().name === 'stars') count++
    })
    await p.goto(server.local)
    await p.click('#speaker')
    const glimpse = p.waitForRequest(
      (r) => r.url().endsWith('/api/event') && r.postDataJSON().name === 'stars',
    )
    if (sim) {
      await p.click('#vr')
      await p.waitForFunction(() => window.framesRendered > 16)
      await sim.aim(1)
      await sim.trigger()
      await sim.aim(6, 9)
      await sim.trigger()
      await p.evaluate(() => {
        device.controllers.right.position.set(0.37, 1.12, -0.361)
        device.controllers.right.quaternion.set(0, 0, 0, 1)
      })
    } else if (phone) {
      await p.click('#moments')
      await p.getByRole('button', { name: '关麦等流星' }).click()
    } else {
      await type(p, '你今晚想去哪儿？')
      await p.waitForFunction(() => document.querySelector('#proposal').textContent.includes('等流星'))
      assert.equal(await p.innerText('#place'), '客厅')
      await p.click('#accept')
    }
    await p.waitForFunction(() => document.querySelector('#words').textContent.includes('灯塔上面'))
    assert.equal(await p.innerText('#place'), '海边')
    assert.equal(await p.getAttribute('#mic', 'aria-pressed'), 'false')
    assert.equal(count, 0)
    await glimpse
    await snap(p, mode + '-star', 578)
    if (!sim) await snap(p, mode + '-meteor', 4680)
    console.log('Stargazing', mode, count)
    assert.equal(count, 1)
    if (sim) await p.evaluate(() => session.end())
    if (phone) await p.click('#type')
    await type(p, '刚才你看到流星了吗？')
    await p.waitForFunction(() => document.querySelector('#words').textContent.includes('亮亮的尾巴'))
    if (phone) {
      await p.click('#moments')
      await p.getByRole('button', { name: '转回来聊聊天' }).click()
      await snap(p, 'phone-after-stars', 2400)
      assert.equal(await p.isVisible('#offer'), false)
      assert.equal(await p.innerText('#place'), '海边')
    }
    await p.close()
  }
  checks.stars = true
}

async function palm(browser) {
  await server.call('forget', { confirm: true })
  const events = []
  for (const mode of ['desktop', 'phone', 'xr']) {
    const phone = mode === 'phone',
      xr = mode === 'xr'
    const p = await browser.newPage(
      phone
        ? { isMobile: true, hasTouch: true, viewport: { width: 390, height: 844 } }
        : { viewport: { width: 1366, height: xr ? 683 : 820 } },
    )
    monitor(p)
    const sim = xr ? await emulate(p) : null
    let count = 0
    p.on('request', (r) => {
      if (r.url().endsWith('/api/event')) {
        const name = r.postDataJSON().name
        events.push([mode, name])
        if (name === 'hold') count++
      }
    })
    await p.goto(server.local)
    await p.click('#speaker')
    if (sim) {
      await p.click('#vr')
      await p.waitForFunction(() => window.framesRendered > 30)
      await sim.aim(2)
      await sim.trigger()
      await sim.aim(6, 7)
      await sim.trigger()
      await sim.frames(7)
    } else if (phone) {
      await p.click('#moments')
      await p.getByText('伸手陪我一会儿').click()
    } else await type(p, '能牵一下我的手吗？')
    await p.waitForFunction(() => document.querySelector('#words').textContent.includes('手给你'))
    await snap(p, mode + '-open', 1055)
    assert.equal(count, 0)
    const session = phone ? await p.context().newCDPSession(p) : null
    if (sim) {
      await p.evaluate(() => {
        const c = device.controllers.left
        c.position.set(-0.17, 1.41, -0.704)
      })
    } else if (phone) {
      await session.send('Input.dispatchTouchEvent', {
        type: 'touchStart',
        touchPoints: [{ x: 131, y: 505 }],
      })
    } else {
      await p.mouse.move(461, 526)
      await p.mouse.down()
    }
    await snap(p, mode + '-held', 687)
    console.log({ mode, count, events })
    assert.equal(count, 1)
    if (sim) {
      await p.evaluate(() => device.controllers.left.position.set(-0.134, 1.36, -0.704))
      await sim.frames(12)
      await snap(p, 'xr-follow', 340)
      await p.evaluate(() => device.controllers.left.position.set(-0.32, 0.71, -0.22))
    } else if (phone) {
      await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    } else await p.mouse.up()
    await snap(p, mode + '-released', 1082)
    assert.equal(count, 1)
    if (sim) await p.evaluate(() => session.end())
    if (phone) await p.click('#type')
    await type(p, '我们还牵着手吗？')
    await p.waitForFunction(() => document.querySelector('#words').textContent.includes('现在没有'))
    await p.close()
  }
  checks.palm = events.length === 3
  assert.ok(checks.palm)
}

async function tray(browser) {
  await server.call('forget', { confirm: true })
  const p = await browser.newPage({ viewport: { width: 1364, height: 712 } })
  monitor(p)
  const { aim, frames, trigger } = await emulate(p)
  await p.goto(server.local)
  await p.waitForSelector('#vr:visible')
  await p.click('#speaker')
  await p.click('#vr')
  await p.waitForFunction(() => window.framesRendered > 28)
  await aim(2)
  await trigger()
  await aim(4, 7)
  await snap(p, 'xr-activities', 38)
  await trigger()
  await p.waitForFunction(() => document.querySelector('#words').textContent.includes('烫'), undefined, {
    timeout: 10000,
  })
  await snap(p, 'xr-seated', 552)
  await aim(1)
  await trigger()
  await aim(5, 9)
  await snap(p, 'xr-places', 64)
  await trigger()
  await p.waitForFunction(() => document.querySelector('#place').textContent === '海边', undefined, {
    timeout: 10000,
  })
  await frames(10)
  await aim(1, 5)
  await trigger()
  await p.waitForFunction(
    () => document.querySelector('#words').textContent.includes('小包'),
    undefined,
    { timeout: 10000 },
  )
  await snap(p, 'xr-treasure', 781)
  assert.equal((await state()).story, 'bag')
  await p.evaluate(() => session.end())
  checks.xrWithoutVoice = true
  await p.close()
}

async function sharedLook(browser) {
  const desk = await browser.newPage({ viewport: { width: 1366, height: 820 } })
  monitor(desk)
  await desk.goto(server.local)
  await desk.waitForSelector('#hud:visible')
  await desk.click('#speaker')
  await desk.waitForTimeout(688)
  await desk.mouse.click(1177, 563, { delay: 765 })
  await snap(desk, 'attention-guitar', 528)
  assert.match(await desk.innerText('#words'), /吉他/)
  const pending = desk.waitForRequest((req) => req.url().endsWith('/api/talk'))
  await type(desk, '你看，这个是什么？')
  const body = (await pending).postDataJSON()
  assert.equal(body.subject, 'music')
  assert.ok(!('ray' in body || 'eyes' in body || 'position' in body))
  await desk.waitForFunction(() => document.querySelector('#words').textContent.includes('吉他'))
  await desk.locator('#stop').waitFor({ state: 'hidden' })
  await desk.mouse.click(766, 208, { delay: 735 })
  await snap(desk, 'attention-pin', 145)
  assert.match(await desk.innerText('#words'), /星星/)
  await desk.mouse.click(680, 191)
  assert.match(await desk.innerText('#words'), /星星/)
  await desk.close()

  const phone = await browser.newPage({
    isMobile: true,
    hasTouch: true,
    viewport: { width: 393, height: 852 },
  })
  monitor(phone)
  await phone.goto(server.local)
  await phone.waitForSelector('#hud:visible')
  await phone.click('#speaker')
  await phone.waitForTimeout(745)
  const cdp = await phone.context().newCDPSession(phone)
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 302, y: 231 }] })
  await phone.waitForTimeout(787)
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await snap(phone, 'attention-phone', 406)
  assert.match(await phone.innerText('#words'), /星星/)
  await phone.close()

  const vr = await browser.newPage({ viewport: { width: 1220, height: 682 } })
  monitor(vr)
  await emulate(vr)
  await vr.goto(server.local)
  await vr.click('#speaker')
  await vr.click('#vr')
  await vr.waitForFunction(() => window.framesRendered > 22)
  await vr.evaluate(() => {
    const right = device.controllers.right
    right.position.set(0.146, 0.848, -0.365)
    right.quaternion.set(0, 0, 0, 1)
    right.updateButtonValue('trigger', 1)
  })
  const start = await vr.evaluate(() => window.framesRendered)
  await vr.waitForFunction((start) => window.framesRendered > start + 5, start)
  await vr.waitForTimeout(820)
  await vr.evaluate(() => device.controllers.right.updateButtonValue('trigger', 0))
  await vr
    .waitForFunction(() => document.querySelector('#words').textContent.includes('鲸鱼包'), undefined, {
      timeout: 6600,
    })
    .catch(() => {})
  await snap(vr, 'xr-curious', 612)
  assert.match(await vr.innerText('#words'), /鲸鱼包/)
  await vr.evaluate(() => session.end())
  await vr.close()
  checks.jointAttention = true
}

async function memory(browser) {
  await server.call('forget', { confirm: true })
  const p = await browser.newPage({ viewport: { width: 1230, height: 735 } })
  monitor(p)
  await p.goto(server.local)
  await p.waitForSelector('#hud:visible')
  await p.click('#speaker')
  await type(p, '请记住，我喜欢青苹果。')
  await p.waitForFunction(() => document.querySelector('#proposal').textContent === '收藏这轮对话')
  assert.equal((await state()).saved.length, 0)
  await p.click('#decline')
  assert.equal((await state()).saved.length, 0)
  await type(p, '请记住，以后叫我小树。')
  await p.waitForFunction(() => document.querySelector('#proposal').textContent === '收藏这轮对话')
  assert.match(await p.innerText('#verbatim'), /以后叫我小树/)
  await snap(p, 'remember-offer')
  await type(p, '好呀')
  await p.waitForFunction(() => document.querySelector('#words').textContent.includes('留在收藏'))
  assert.equal((await state()).saved.length, 1)
  await p.reload()
  await p.waitForSelector('#hud:visible')
  assert.match(await p.innerText('#words'), /小树，回来啦/)
  await snap(p, 'remember-welcome')
  await type(p, '你还记得我叫什么吗？')
  await p.waitForFunction(
    () =>
      document.querySelector('#who').textContent === 'mate' &&
      document.querySelector('#words').textContent.includes('小树'),
  )
  await snap(p, 'remember-name')
  await p.close()
  checks.saveByConsent = true
}

async function tide(browser) {
  const p = await browser.newPage({ viewport: { width: 1334, height: 750 } })
  monitor(p)
  await p.goto(server.local)
  await p.waitForSelector('#hud:visible')
  await type(p, '我们一起去海边踩踩水吧')
  await p.waitForFunction(() => document.querySelector('#proposal').textContent.includes('海边'))
  assert.equal(await p.innerText('#place'), '客厅')
  await p.click('#accept')
  await p.waitForFunction(() => document.querySelector('#words').textContent.includes('踩一下'))
  await snap(p, 'wade', 1514)
  await snap(p, 'wake', 1832)
  await p.locator('#view').click({ position: { x: 829, y: 500 } })
  await snap(p, 'water-tap', 488)
  await type(p, '你过来陪陪我')
  await snap(p, 'shore-return', 3516)
  await p.click('#settings')
  await p.getByText('切换到视频通话').click()
  await p.setViewportSize({ width: 390, height: 844 })
  await p.click('#moments')
  await p.getByRole('button', { name: '一起踩踩水', exact: true }).click()
  await p.waitForFunction(() => document.querySelector('#words').textContent.includes('踩一下'))
  await snap(p, 'shore-phone', 4804)
  await p.close()
  checks.wade = true
}

async function together(browser) {
  const p = await browser.newPage({ viewport: { width: 1280, height: 750 } })
  monitor(p)
  await p.goto(server.local)
  await p.click('#settings')
  await p.getByText('连接手机或 Quest').click()
  await p.locator('.qr').waitFor()
  assert.equal(await p.locator('#content code').innerText(), server.remote)
  assert.equal((await p.locator('#content strong').innerText()).replace(/ /g, ''), server.code)
  assert.ok(
    await p.locator('.qr').evaluate(async (image) => {
      await image.decode()
      return image.naturalWidth > 100
    }),
  )
  await p.click('#close')
  await p.click('#where')
  await p.getByRole('button', { name: '阳台', exact: true }).click()
  await p.waitForFunction(() => document.querySelector('#place').textContent === '阳台')
  await p.locator('#stop').waitFor({ state: 'hidden' })
  await p.click('#moments')
  await p.getByText('一起静静看海').click()
  await snap(p, 'together', 5199)
  await p.click('#day')
  await snap(p, 'together-night', 1785)
  await type(p, '看看我')
  await snap(p, 'together-turn', 1620)
  await p.click('#moments')
  assert.ok(await p.getByText('一起静静看海').isVisible())
  await p.close()
  checks.sharedView = checks.pairingPanel = true
}

// Fake input is a fictional TTS line. The browser cannot select a hardware mic.
import { measureAgentReply, measureCall, breakdown } from './timing.mjs'
async function speech(browser) {
  const p = await browser.newPage({ viewport: { width: 1188, height: 756 } })
  await p.addInitScript(measureCall)
  monitor(p)
  let heard,
    after,
    start,
    interrupted = false
  p.on('response', async (r) => {
    if (r.url().endsWith('/api/hear')) {
      start = Date.now()
      heard = (await r.json()).text
    }
    if (r.url().endsWith('/api/say') && heard && !after) after = Date.now()
  })
  await p.goto(server.local)
  await p.click('#settings')
  await p.getByRole('button', { name: '戴耳机时允许语音打断' }).click()
  await p.click('#close')
  await p.click('#mic')
  await p.waitForSelector('#mic[aria-pressed=true]')
  await p.locator('#view').click({ position: { x: 591, y: 211 } })
  await p.waitForFunction(() => document.querySelector('#status span').textContent === 'mate在说话')
  await p.waitForFunction(() => document.querySelector('#status span').textContent === '听你说')
  interrupted = await p.locator('#stop').isHidden()
  await p.waitForFunction(() => document.querySelector('#who').textContent === '你')
  await p.waitForFunction(() => document.querySelector('#status span').textContent === 'mate在说话')
  await snap(p, 'voice-answer', 412)
  await p.click('#stop')
  await p.waitForFunction(() => document.querySelector('#status span').textContent === '正在听')
  await p.click('#mic')
  assert.equal(await p.getAttribute('#mic', 'aria-pressed'), 'false')
  assert.ok(interrupted, 'microphone did not interrupt speech')
  assert.ok(heard && after && after > start)
  const voiceStagesMs = breakdown(await p.evaluate(() => window.marks))
  assert.ok(Object.values(voiceStagesMs).every((n) => Number.isFinite(n) && n >= 0))
  Object.assign(checks, { heard, recognitionToAudioHeadersMs: after - start, voiceStagesMs, interrupted })
  await p.close()
}

async function fakeInput() {
  const line = await server.call('say', { text: '今天心情有点低落，陪我聊一会儿好吗？' })
  assert.ok(line.ok)
  const sample = '.work/fictional-voice.wav'
  writeFileSync(sample, new Uint8Array(await line.arrayBuffer()))
  const { samples, sampleRate } = sherpa.readWave(sample)
  const lead = new Float32Array(samples.length + sampleRate * 3)
  lead.set(samples, Math.floor(sampleRate * 0.786))
  const file = resolve('.work/fictional-input.wav')
  writeFileSync(file, wav({ samples: lead, sampleRate }))
  return [
    '--use-fake-device-for-media-stream',
    '--use-fake-ui-for-media-stream',
    '--use-file-for-fake-audio-capture=' + file + '%noloop',
  ]
}

const server = await preview({
  graphics: [
    'stars',
    'palm',
    'tray',
    'sharedLook',
    'tide',
    'immersive',
    'wardrobe',
    'memory',
    'vinyl',
    'blink',
  ].includes(process.argv[2]),
})
let browser
try {
  const flags = !process.argv[2] || process.argv[2] === 'speech' ? await fakeInput() : []
  browser = await chromium.launch({ headless: true, channel: 'chrome', args: [...server.args, ...flags] })
  for (const flow of [
    desktop,
    mobile,
    wardrobe,
    immersive,
    speech,
    together,
    tea,
    tide,
    memory,
    vinyl,
    blink,
    monologue,
    postcards,
    sharedLook,
    tray,
    palm,
    stars,
  ]) {
    if (process.argv[2] && flow.name !== process.argv[2]) continue
    console.log('Checking', flow.name)
    if (flow === speech && process.argv.includes('--repeat')) {
      // Identical microphone file, new page, empty disposable history. The
      // model remains loaded. Run serially and keep the variable reply lengths.
      const samples = []
      for (let i = 0; i < 6; i++) {
        assert.ok((await server.call('forget', { confirm: true })).ok)
        const page = await browser.newPage({ viewport: { width: 1188, height: 756 } })
        monitor(page)
        page.setDefaultTimeout(90000)
        try {
          samples.push(await measureAgentReply(page, server.local))
        } finally {
          await page.close()
        }
        console.log(i + 1, samples.at(-1))
      }
      const times = samples.map((s) => s.lastLoudPacketToVoice).sort((a, b) => a - b)
      const { model } = await state()
      const summary = {
        model,
        voice: chineseModel,
        reply: 'pi',
        synthetic: true,
        unit: 'ms',
        sameInput: true,
        hardwareOutputLatencyIncluded: false,
        median: (times[2] + times[3]) / 2,
        min: times[0],
        max: times.at(-1),
      }
      console.log(summary)
      mkdirSync('output/qa', { recursive: true })
      writeFileSync('output/qa/latency-qwen-base.json', JSON.stringify({ ...summary, samples }, null, 2) + '\n')
      continue
    }
    await flow(browser)
    console.log(checks)
  }
  await probe(server)
  checks.pairing = true
  assert.deepEqual(errors, [])
  if (!process.argv[2])
    writeFileSync(
      shots + 'results.json',
      JSON.stringify({ at: new Date().toISOString(), ...checks }, null, 2),
    )
} finally {
  if (errors.length) console.log(errors.slice(0, 5))
  await browser?.close()
  await server.close()
}
