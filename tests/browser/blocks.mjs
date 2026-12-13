// Compare two real WebGL render paths. Time is pinned, but the game keeps
// drawing. Disabling the extension is scoped to a disposable browser page.
import { chromium } from 'playwright-core'
import { mkdirSync, writeFileSync } from 'node:fs'
import sharp from 'sharp'
import { preview } from './server.mjs'
import assert from 'node:assert/strict'

const server = await preview({ secure: false, graphics: true })
let browser
const output = 'output/qa'
const capture = '.work/frustum'
mkdirSync(output, { recursive: true })
mkdirSync(capture, { recursive: true })
const errors = []
const angles = {
  room: '客厅',
  studio: '卧室',
  garden: '庭院',
  deck: '阳台',
  coast: '海边',
  night: '海边',
}
const width = 1044,
  height = 624
async function open(fallback) {
  const page = await browser.newPage({ viewport: { width, height }, reducedMotion: 'reduce' })
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text().slice(0, 350))
  })
  page.setDefaultTimeout(65000)
  await page.addInitScript((disable) => {
    const web = WebGL2RenderingContext.prototype
    const extension = web.getExtension
    const modified = new WeakSet()
    const frame = window.requestAnimationFrame
    const render = web.drawElements
    let next, seen
    const note = (n, count) => {
      if (next) {
        next.triangles += n / 3
        next.calls++
        next.blocks += count
      }
    }
    web.drawElements = function (...args) {
      note(args[1], 0)
      return render.apply(this, args)
    }
    web.getExtension = function (name) {
      if (name.toLowerCase() !== 'webgl_multi_draw') return extension.call(this, name)
      if (disable) return null
      const m = extension.call(this, name)
      if (m && !modified.has(m)) {
        modified.add(m)
        const draw = m.multiDrawElementsWEBGL.bind(m)
        m.multiDrawElementsWEBGL = (...args) => {
          const [, counts, start, , , , length] = args
          let n = 0
          for (let i = start; i < start + length; i++) n += counts[i]
          note(n, length)
          return draw(...args)
        }
      }
      return m
    }
    window.requestAnimationFrame = (cb) =>
      frame(() => {
        next = { calls: 0, triangles: 0, blocks: 0 }
        cb(0)
        if (next.calls) seen = next
      })
    window.readFrame = () => seen
  }, fallback)
  await page.goto(server.local)
  await page.waitForSelector('#hud:visible')
  await page.click('#speaker')
  await page.addStyleTag({ content: '#hud,#toast{opacity:0!important}' })
  return page
}

try {
  browser = await chromium.launch({ channel: 'chrome', headless: true, args: server.args })
  const results = {}
  for (const path of ['fallback', 'multi']) {
    const p = await open(path === 'fallback')
    for (const quality of ['high', 'light']) {
      if (quality === 'light') {
        await p.click('#day')
        await p.click('#settings')
        await p.getByRole('button', { name: '轻量画面' }).click()
        await p.click('#close')
      }
      for (const [area, label] of Object.entries(angles)) {
        const key = quality + '-' + area
        results[key] ??= {}
        if (area === 'night') await p.click('#day')
        else if ((await p.innerText('#place')) !== label) {
          await p.click('#where')
          await p.getByRole('button', { name: label, exact: true }).click()
          await p.waitForFunction(
            (label) => document.querySelector('#place').textContent === label,
            label,
          )
        }
        await p.waitForTimeout(320)
        const stats = await p.evaluate(() => window.readFrame())
        console.log(key, path, stats)
        results[key][path] = stats
        await p.screenshot({ path: capture + '/' + key + '-' + path + '.png' })
      }
    }
    await p.close()
  }
  assert.deepEqual(errors, [])
  for (const [key, result] of Object.entries(results)) {
    const a = await sharp(capture + '/' + key + '-fallback.png')
      .removeAlpha()
      .raw()
      .toBuffer()
    const b = await sharp(capture + '/' + key + '-multi.png')
      .removeAlpha()
      .raw()
      .toBuffer()
    let diff = 0,
      changed = 0
    for (let i = 0; i < a.length; i++) {
      const d = Math.abs(a[i] - b[i])
      diff += d
      if (d > 28) changed++
    }
    result.meanAbsoluteError = +(diff / a.length).toFixed(4)
    result.over28Percent = +((100 * changed) / a.length).toFixed(4)
    assert.equal(result.fallback.blocks, 0)
    assert.ok(result.multi.blocks > 0, 'No WEBGL_multi_draw on this browser')
    assert.ok(result.multi.triangles < result.fallback.triangles, key)
    assert.ok(
      result.meanAbsoluteError < 0.55 && result.over28Percent < 0.4,
      key + ' ' + JSON.stringify(result),
    )
  }
  const report = {
    unit: 'Chrome WebGL2, pinned pose. Indexed draws and triangles include actor and sky. No hardware FPS estimate.',
    width,
    height,
    results,
  }
  writeFileSync(output + '/blocks.json', JSON.stringify(report, null, 2) + '\n')
} finally {
  await browser?.close()
  await server.close()
}
