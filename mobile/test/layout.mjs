// Checks for the phone interface template.
//
//   node mobile/test/layout.mjs
//
// Runs the real page in headless Chrome at 390 × 844 and asserts the things a
// reviewer would otherwise have to eyeball: that the capsules start below her
// chin instead of across her face, that the idea strip snaps with the card's
// left edge on the message gutter, that she is cropped by the bottom edge
// rather than floating, and that the whole first screen clears the composer.
// Screenshots for a human spot-check go to .work/mobile/.
import { chromium } from 'playwright-core'
import sharp from 'sharp'
import { mkdir } from 'node:fs/promises'
import { createMobileServer } from '../serve.mjs'

const out = '.work/mobile'
await mkdir(out, { recursive: true })

const failures = []
const check = (ok, label, detail) => {
  console.log((ok ? '  ok   ' : '  FAIL ') + label + (detail === undefined ? '' : '  ' + JSON.stringify(detail)))
  if (!ok) failures.push(label)
}

const server = await createMobileServer()
const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--enable-webgl', '--ignore-gpu-blocklist', '--use-angle=metal'],
})

const errors = []
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 })
const page = await context.newPage()
page.on('pageerror', (error) => errors.push('pageerror: ' + error.message))
page.on('console', (message) => {
  if (message.type() === 'error') errors.push('console: ' + message.text().slice(0, 300))
})

const box = (selector) =>
  page.evaluate((sel) => {
    const node = document.querySelector(sel)
    if (!node) return null
    const rect = node.getBoundingClientRect()
    return { x: +rect.x.toFixed(1), y: +rect.y.toFixed(1), w: +rect.width.toFixed(1), h: +rect.height.toFixed(1) }
  }, selector)

const screen = async () => {
  const shot = await page.screenshot({ omitBackground: true })
  const { data, info } = await sharp(shot).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  let minX = Infinity, minY = Infinity, maxX = -1, maxY = -1, count = 0
  for (let y = 0; y < info.height; y++) {
    for (let x = 0; x < info.width; x++) {
      if (data[(y * info.width + x) * 4 + 3] <= 12) continue
      count++
      if (x < minX) minX = x
      if (x > maxX) maxX = x
      if (y < minY) minY = y
      if (y > maxY) maxY = y
    }
  }
  return { width: info.width, height: info.height, count, minX, minY, maxX, maxY }
}

try {
  await page.goto(server.url, { waitUntil: 'domcontentloaded' })
  await page.waitForFunction(() => !!window.mobile, null, { timeout: 15000 })
  const loaded = await page.evaluate(() => window.mobile.ready.then((stage) => !!stage?.ready))
  check(loaded, 'the rig loads behind the interface')
  await page.waitForTimeout(900)

  console.log('\nlayout')
  const device = await box('#device')
  check(device.w === 390 && device.h === 844, 'the surface is one 390 × 844 portrait', device)

  const overflow = await page.evaluate(() => ({
    scrollWidth: document.scrollingElement.scrollWidth,
    innerWidth: window.innerWidth,
  }))
  check(overflow.scrollWidth <= overflow.innerWidth, 'nothing scrolls sideways', overflow)

  const state = await page.evaluate(() => window.mobile.state())
  const chin = state.stage?.chin
  check(!!chin, 'the stage reports where her chin is', chin)

  const bubbles = await page.evaluate(() =>
    [...document.querySelectorAll('.bubble')].map((node) => {
      const rect = node.getBoundingClientRect()
      return { x: +rect.x.toFixed(1), y: +rect.y.toFixed(1), w: +rect.width.toFixed(1), h: +rect.height.toFixed(1), text: node.textContent.trim() }
    }),
  )
  check(bubbles.length === 5, 'the first screen opens with five capsules', bubbles.length)

  const lines = await box('#lines')
  check(bubbles.every((b) => Math.abs(b.x - lines.x) < 1.5), 'every capsule shares one left edge')
  check(bubbles[0].y >= chin.y, 'the first capsule starts below her chin, never across her face', {
    bubbleY: bubbles[0].y,
    chinY: +chin.y.toFixed(1),
  })
  check(bubbles.every((b) => b.x + b.w <= device.w - 8), 'no capsule runs off the right edge')

  const card = await box('.card.now')
  const strip = await box('#cards')
  check(Math.abs(card.x - lines.x) < 1.5, 'the idea card aligns with the message gutter', { card: card.x, lines: lines.x })
  check(strip.x <= 1 && Math.abs(strip.w - device.w) <= 1, 'the idea strip bleeds to both screen edges', strip)
  check(card.x + card.w < device.w, 'the next card peeks on the right', { right: card.x + card.w, width: device.w })

  const pips = await page.evaluate(() => document.querySelectorAll('#pips i').length)
  const active = await page.evaluate(() => document.querySelectorAll('#pips i.on').length)
  check(pips === 5 && active === 1, 'five dots, exactly one lit', { pips, active })

  // Swipe one card to the right and the strip must land the next card on the
  // same gutter, with the previous card peeking on the left.
  const swipe = await page.evaluate(async () => {
    const cards = document.querySelector('#cards')
    const second = cards.children[1]
    const first = cards.children[0]
    cards.scrollTo({ left: cards.scrollLeft + (second.getBoundingClientRect().left - first.getBoundingClientRect().left), behavior: 'auto' })
    await new Promise((done) => setTimeout(done, 260))
    const cardsBox = cards.getBoundingClientRect()
    return {
      left: +(second.getBoundingClientRect().left - cardsBox.left).toFixed(1),
      gutter: parseFloat(getComputedStyle(cards).paddingLeft),
      previousVisible: first.getBoundingClientRect().right > cardsBox.left + 2,
      nowIsSecond: second.classList.contains('now'),
      lit: document.querySelectorAll('#pips i.on')[0] === document.querySelectorAll('#pips i')[1],
    }
  })
  check(Math.abs(swipe.left - swipe.gutter) < 1.5, 'after a swipe the next card sits on the gutter', swipe)
  check(swipe.nowIsSecond && swipe.lit, 'the centred card and the lit dot follow the strip')
  check(swipe.previousVisible, 'the previous card stays visible as a left peek')

  console.log('\ncomposer')
  const composer = await box('.composer')
  const plus = await box('#plus')
  const inputBox = await box('.field')
  check(plus.w === 52 && plus.h === 52, 'the add button is a 52px circle', plus)
  check(inputBox.h >= 52, 'the message field is at least one line tall', inputBox)
  check(composer.y + composer.h <= device.h - 8, 'the composer clears the home indicator', composer)

  const spark = await box('#spark')
  check(spark.y + spark.h < composer.y, 'the first screen fits: the caption clears the composer', {
    caption: +(spark.y + spark.h).toFixed(1),
    composer: composer.y,
  })

  const clock = await page.textContent('#clock')
  check(/^\d{2}:\d{2}$/.test(clock), 'the simulated clock reads a real time', clock)

  console.log('\nthe character')
  const canvasBox = await box('#stage')
  check(Math.abs(canvasBox.w - device.w) <= 1 && Math.abs(canvasBox.h - device.h) <= 1, 'the stage covers the surface', canvasBox)

  const figure = await page.evaluate(() => {
    const canvas = document.querySelector('#figure')
    return { width: canvas.clientWidth, height: canvas.clientHeight }
  })
  // Measure her pixels alone: hide the room and the interface for one frame.
  const styleTag = await page.addStyleTag({
    content: '.room,.shade,.app{visibility:hidden!important}.device,body{background:transparent!important}',
  })
  await page.waitForTimeout(120)
  const silhouette = await screen()
  await styleTag.evaluate((node) => node.remove())
  await page.waitForTimeout(120)

  const ratio = { x0: silhouette.minX / silhouette.width, x1: silhouette.maxX / silhouette.width, y0: silhouette.minY / silhouette.height, y1: silhouette.maxY / silhouette.height }
  check(ratio.y0 > 0.01 && ratio.y0 < 0.07, 'her head sits just under the top edge', +ratio.y0.toFixed(3))
  check(ratio.y1 > 0.92, 'she is cropped by the bottom edge instead of floating', +ratio.y1.toFixed(3))
  check(ratio.x0 > -0.01 && ratio.x0 < 0.08, 'her left edge stays on screen', +ratio.x0.toFixed(3))
  check(ratio.x1 > 0.6 && ratio.x1 < 0.93, 'her right edge leaves the right column to the chat', +ratio.x1.toFixed(3))
  check(silhouette.count / (silhouette.width * silhouette.height) > 0.35, 'she fills the frame', Math.round((silhouette.count / (silhouette.width * silhouette.height)) * 100) + '%')
  check(figure.width === 390, 'the canvas matches the layout size', figure)

  await page.screenshot({ path: out + '/screen.png' })
  await page.locator('#cards').screenshot({ path: out + '/cards.png' }).catch(() => {})

  console.log('\nconversation')
  const before = (await page.evaluate(() => window.mobile.state())).messages.length
  await page.locator('.card.now').click()
  await page.waitForTimeout(120)
  const typing = await page.evaluate(() => window.mobile.state())
  check(typing.messages.length === before + 2, 'tapping an idea sends it and starts her reply', typing.messages.length - before)
  check(!typing.ideas.open, 'the suggestions step aside once the conversation starts')
  await page.waitForFunction(() => !window.mobile.state().busy, null, { timeout: 9000 })
  const after = await page.evaluate(() => window.mobile.state())
  check(after.messages.at(-1).role === 'her' && after.messages.at(-1).text.length > 4, 'her answer lands as the last capsule', after.messages.at(-1))

  await page.locator('#say').fill('今天有点累')
  await page.locator('#act').click()
  await page.waitForFunction(() => !window.mobile.state().busy && window.mobile.state().messages.at(-1).role === 'her' && window.mobile.state().messages.length >= 9, null, { timeout: 9000 })
  const typed = await page.evaluate(() => window.mobile.state())
  check(typed.messages.at(-2).text === '今天有点累', 'a typed message appears as her own bubble', typed.messages.at(-2))
  check(typed.messages.at(-1).text.length > 2, 'and she answers it', typed.messages.at(-1))
  await page.screenshot({ path: out + '/conversation.png' })

  // The field grows with the text instead of clipping it.
  const grow = await page.evaluate(async () => {
    const field = document.querySelector('.field')
    const input = document.querySelector('#say')
    const before = field.getBoundingClientRect().height
    input.value = '今天的风很大，海面上一层白，我站在阳台上看了很久，想着要不要下楼走两步。'
    input.dispatchEvent(new Event('input', { bubbles: true }))
    await new Promise((done) => setTimeout(done, 60))
    return { before, after: field.getBoundingClientRect().height, send: field.classList.contains('filled') }
  })
  check(grow.after > grow.before + 10, 'a longer draft makes the field taller', grow)
  check(grow.send, 'the phone icon turns into a send arrow once there is text')
  await page.evaluate(() => {
    const input = document.querySelector('#say')
    input.value = ''
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })

  // Sending while she is mid-sentence must not swallow the message.
  await page.evaluate(() => {
    window.mobile.send('先说这句')
    window.mobile.send('插一句')
  })
  await page.waitForFunction(
    () => {
      const messages = window.mobile.state().messages
      const last = messages.at(-1)
      return !window.mobile.state().busy && messages.at(-2)?.text === '插一句' && last.role === 'her' && last.text.length > 1
    },
    null,
    { timeout: 15000 },
  )
  const queued = await page.evaluate(() => window.mobile.state().messages.map((message) => message.role + ':' + message.text))
  check(queued.includes('me:先说这句'), 'a message sent mid-answer is kept', queued.slice(-6))

  // "Say that again" replaces her last answer instead of stacking a new one.
  const beforeAgain = (await page.evaluate(() => window.mobile.state())).messages.length
  await page.evaluate(() => window.mobile.open.menu())
  await page.locator('[data-act="again"]').click()
  await page.waitForFunction(() => !window.mobile.state().busy, null, { timeout: 9000 })
  const again = await page.evaluate(() => window.mobile.state())
  check(again.messages.length === beforeAgain, 'regenerating replaces her last answer', {
    before: beforeAgain,
    after: again.messages.length,
  })

  console.log('\nsurfaces')
  await page.locator('#who').click()
  await page.waitForTimeout(420)
  const sheet = await box('#sheet')
  check(!!sheet && sheet.y > 0 && sheet.y + sheet.h <= 845, 'the character sheet slides in from the bottom', sheet)
  check(await page.evaluate(() => !document.querySelector('#sheet').hidden), 'the sheet is visible, not just moved off screen')
  await page.screenshot({ path: out + '/sheet.png' })
  await page.locator('#sheet-x').click()
  await page.waitForTimeout(420)
  check(await page.evaluate(() => document.querySelector('#sheet').hidden), 'and closes again')

  await page.locator('#gear').click()
  await page.waitForTimeout(420)
  check(await page.evaluate(() => !document.querySelector('#panel').hidden), 'the appearance panel opens')
  await page.screenshot({ path: out + '/panel.png' })
  await page.locator('.seg button[data-v="plain"]').click()
  const room = await page.evaluate(() => getComputedStyle(document.querySelector('.room .window')).display)
  check(room === 'none', 'the plain room hides the window', room)
  await page.locator('.seg button[data-v="painted"]').click()

  // "Her position" has to move her, not just the margins.
  const move = await page.evaluate(async () => {
    const before = window.mobile.stage.state().head.x
    document.querySelector('.seg button[data-v="center"]').click()
    await new Promise((done) => setTimeout(done, 260))
    const after = window.mobile.stage.state().head.x
    document.querySelector('.seg button[data-v="left"]').click()
    return { before: +before.toFixed(0), after: +after.toFixed(0) }
  })
  check(move.after > move.before + 30, 'the position switch walks her across the frame', move)
  await page.locator('#panel-x').click()
  await page.waitForTimeout(400)

  await page.locator('#plus').click()
  check(await page.evaluate(() => !document.querySelector('#menu').hidden), 'the add button opens its menu')
  await page.keyboard.press('Escape')
  check(await page.evaluate(() => document.querySelector('#menu').hidden), 'escape closes it')

  await page.evaluate(() => window.mobile.reset())
  await page.waitForTimeout(300)
  const reset = await page.evaluate(() => window.mobile.state())
  check(reset.messages.length === 5 && reset.ideas.open, 'starting over restores the first screen', { messages: reset.messages.length })

  for (const phase of ['waiting', 'typing']) {
    await page.evaluate(phase => {
      mobile.reset()
      mobile.reply = text => {
        if (text !== 'old') return 'reply:' + text
        if (phase === 'typing') return 'typing'.repeat(70)
        return new Promise(resolve => { window.finishOld = resolve })
      }
      mobile.send('old')
      if (phase === 'waiting') mobile.send('queued')
    }, phase)
    await page.waitForFunction(phase => phase === 'waiting'
      ? !!window.finishOld
      : document.querySelector('#lines').lastElementChild.textContent.startsWith('typ'), phase)
    await page.evaluate(phase => {
      mobile.reset()
      mobile.send('new')
      if (phase === 'waiting') window.finishOld('stale')
    }, phase)
    await page.waitForFunction(() => !mobile.state().busy && mobile.state().messages.at(-1).text === 'reply:new')
    const result = await page.evaluate(() => ({
      messages: mobile.state().messages,
      lines: Array.from(document.querySelector('#lines').children, node => node.textContent),
    }))
    const expected = [...reset.messages, { role: 'me', text: 'new' }, { role: 'her', text: 'reply:new' }]
    check(JSON.stringify(result.messages) === JSON.stringify(expected) &&
      result.lines.every((text, i) => text === expected[i]?.text) && result.lines.length === expected.length,
    'reset during ' + phase + ' discards old tasks and queued replies', result)
  }

  console.log('\ndesktop preview')
  const desktop = await context.browser().newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 })
  const wide = await desktop.newPage()
  await wide.goto(server.url)
  await wide.waitForFunction(() => !!window.mobile, null, { timeout: 15000 })
  await wide.waitForTimeout(400)
  const framed = await wide.evaluate(() => {
    const rect = document.querySelector('#device').getBoundingClientRect()
    const radius = getComputedStyle(document.querySelector('#device')).borderTopLeftRadius
    return { x: Math.round(rect.x), y: Math.round(rect.y), w: Math.round(rect.width), h: Math.round(rect.height), radius }
  })
  check(framed.w === 390 && framed.h === 844, 'on a desktop the template is drawn as a 390 × 844 device', framed)
  check(Math.abs(framed.x + framed.w / 2 - 640) < 2, 'and it is centred', framed)
  check(framed.radius !== '0px', 'with a phone-shaped frame', framed.radius)
  await wide.screenshot({ path: out + '/desktop.png' })
  await desktop.close()

  check(errors.length === 0, 'no console or page errors', errors.slice(0, 3))
} finally {
  await browser.close()
  await server.close()
}

console.log('\n' + (failures.length ? failures.length + ' failed: ' + failures.join(' · ') : 'all checks passed') + '\nscreens: ' + out + '/')
process.exit(failures.length ? 1 : 0)
