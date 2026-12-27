// Render the same scene and pose twice. The paused app clock keeps the eyes,
// waves and camera fixed so the diff only measures the two quality settings.
import { chromium } from 'playwright-core'
import { mkdirSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import sharp from 'sharp'
import { preview } from './server.mjs'

const server = await preview({ secure: false, graphics: true })
const dir = 'output/qa/quality/'
mkdirSync(dir, { recursive: true })
let browser
try {
  browser = await chromium.launch({ channel: 'chrome', headless: true, args: server.args })
  const page = await browser.newPage({ viewport: { width: 1152, height: 672 } })
  page.setDefaultTimeout(56000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (e) => {
    if (e.type() === 'error') errors.push(e.text().slice(0, 160))
  })
  await page.addInitScript(() => {
    const render = requestAnimationFrame
    // Current avatars carry separate line meshes with ordinary materials.
    // Count the actual submissions in the main view, excluding shadow maps.
    const bus = (window.__THREE_DEVTOOLS__ = new EventTarget())
    let draws = 0
    const lines = new Set()
    bus.addEventListener('observe', ({ detail: renderer }) => {
      if (!renderer.isWebGLRenderer) return
      const submit = renderer.renderBufferDirect
      renderer.renderBufferDirect = function (camera, scene, geo, mat, object, group) {
        const calls = this.info.render.calls
        const result = submit.call(this, camera, scene, geo, mat, object, group)
        if (!this.getRenderTarget() && this.info.render.calls > calls) {
          draws++
          const part = /^(.+?)[ _]\|[ _]Line$/.exec(object.name)
          if (part) lines.add(part[1])
        }
        return result
      }
    })
    let frozen = false
    window.freeze = (value) => {
      frozen = value
    }
    // Keep frames drawing. Only pin the time the renderer sees.
    let last,
      paused = 0
    window.requestAnimationFrame = (cb) =>
      render((t) => {
        if (frozen && last !== undefined) paused = t - last
        last = t - paused
        draws = 0
        lines.clear()
        cb(last)
        if (draws) window.outlines = [...lines]
      })
  })
  await page.goto(server.local)
  await page.waitForSelector('#hud:visible')
  const reports = {}
  const toggle = async () => {
    await page.click('#settings')
    await page.getByRole('button', { name: '轻量画面' }).click()
    await page.click('#close')
  }
  for (const [name, label] of Object.entries({
    room: '客厅',
    studio: '卧室',
    garden: '庭院',
    deck: '阳台',
    coast: '海边',
    night: '海边',
  })) {
    if (name === 'night') await page.click('#day')
    else if (name !== 'room') {
      await page.click('#where')
      await page.getByRole('button', { name: label, exact: true }).click()
      await page.waitForFunction((label) => document.querySelector('#place').textContent === label, label)
    }
    await page.waitForTimeout(name === 'night' ? 2400 : 950)
    await page.evaluate(() => window.freeze(true))
    const frames = []
    const outlines = {}
    for (const level of ['high', 'light']) {
      await page.waitForTimeout(460)
      outlines[level] = await page.evaluate(() => window.outlines)
      const screen = await page.screenshot({ path: dir + name + '-' + level + '.png' })
      const pixels = await sharp(screen)
        .extract({ left: 0, top: 82, width: 1152, height: 359 })
        .removeAlpha()
        .raw()
        .toBuffer()
      frames.push(pixels)
      await toggle()
    }
    await page.evaluate(() => window.freeze(false))
    let error = 0,
      large = 0
    for (let i = 0; i < frames[0].length; i++) {
      const d = Math.abs(frames[0][i] - frames[1][i])
      error += d
      if (d > 55) large++
    }
    reports[name] = {
      outlines,
      meanDifference: +(error / frames[0].length).toFixed(2),
      over55Percent: +((100 * large) / frames[0].length).toFixed(2),
    }
    console.log(name, reports[name])
  }
  assert.deepEqual(errors, [])
  writeFileSync(dir + 'compare.json', JSON.stringify(reports, null, 2) + '\n')
  for (const report of Object.values(reports)) {
    assert.ok(
      report.outlines.high.includes('Head') && report.outlines.light.includes('Head') &&
        report.outlines.high.includes('Skirt') && !report.outlines.light.includes('Skirt') &&
        report.outlines.high.length > report.outlines.light.length,
      'Both modes must draw face ink. High quality must retain clothing outlines too.',
    )
    assert.ok(
      report.meanDifference < 12 && report.over55Percent < 7,
      'Large visual change between quality settings',
    )
  }
} finally {
  await browser?.close()
  await server.close()
}
