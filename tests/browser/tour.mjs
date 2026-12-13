// Open the tour from disk exactly as it ships. No server, no remote fonts.
import { chromium } from 'playwright-core'
import { pathToFileURL, fileURLToPath } from 'node:url'
import { existsSync, mkdirSync } from 'node:fs'
import assert from 'node:assert/strict'
const browser = await chromium.launch({ channel: 'chrome', headless: true })
const errors = []
try {
  mkdirSync('output/playwright', { recursive: true })
  for (const [name, width, height] of [
    ['wide', 1440, 900],
    ['hand', 390, 844],
    ['small', 320, 625],
  ]) {
    const page = await browser.newPage({
      viewport: { width, height },
      hasTouch: width < 500,
      isMobile: width < 500,
    })
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text().slice(0, 230))
    })
    await page.goto(pathToFileURL('output/导览.html').href)
    const home = page.locator('video')
    const buttons = page.locator('.clips button')
    assert.equal(await buttons.count(), 5)
    const srcs = await page.locator('a[href]').evaluateAll((all) => all.map((a) => a.href))
    for (const href of srcs) if (href.startsWith('file:')) assert.ok(existsSync(fileURLToPath(href)))
    const fits = async () =>
      assert.ok(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
        name + ' horizontal overflow',
      )
    for (const id of [0, 1, 2, 3, 4]) {
      const btn = buttons.nth(id)
      await btn.click()
      await page.waitForFunction(() => document.querySelector('video').readyState >= 1)
      assert.equal(await btn.getAttribute('aria-pressed'), 'true')
      const details = await home.evaluate(async (v) => {
        const im = new Image()
        im.src = v.poster
        await im.decode()
        return [v.videoWidth, v.videoHeight, +v.duration.toFixed(2)]
      })
      assert.ok(details[0] > 0 && details[1] > 0 && details[2] >= 8)
      console.log(name, id, ...details)
      await fits()
      if (id === 0 || (id === 1 && width === 390)) {
        await page.evaluate(() => scrollTo(0, 0))
        await page.screenshot({ path: 'output/playwright/tour-' + name + '-' + id + '.png' })
      }
      await home.evaluate((v) => {
        v.muted = true
        return v.play()
      })
      await page.waitForFunction(() => document.querySelector('video').currentTime > 0.1)
    }
    await page.locator('audio').evaluate((e) => {
      e.muted = true
      return e.play()
    })
    await page.waitForFunction(() => document.querySelector('audio').currentTime > 0.1)
    assert.ok(await home.evaluate((v) => v.paused))
    // A browser can defer loading off-screen images indefinitely. Enter
    // the gallery like a visitor before asking it to decode each still.
    for (const picture of await page.locator('.gallery img').all()) {
      await picture.scrollIntoViewIfNeeded()
      await page.waitForFunction(
        (im) => im.complete && im.naturalWidth > 0,
        await picture.elementHandle(),
      )
      await picture.evaluate((im) => im.decode())
    }
    assert.equal(await page.locator('.gallery button').count(), 18)
    await page.locator('.gallery button').last().click()
    await page.waitForSelector('dialog[open]')
    await page.locator('#next').click()
    assert.match(await page.innerText('#label'), /^1 \/ 18/)
    await page.keyboard.press('ArrowLeft')
    assert.match(await page.innerText('#label'), /^18 \/ 18/)
    await page.locator('#close').click()
    await fits()
    await page.close()
  }
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
