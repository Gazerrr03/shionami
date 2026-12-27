// Fixed-camera WebXR submission counts. Emulation is not a headset FPS test.
// Run both profiles against the same build and map with the same IPD and FOV.
import { chromium } from 'playwright-core'
import { preview } from './server.mjs'
import { emulate } from './xr.mjs'
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'

const home = await preview({ secure: false, graphics: true })
const output = 'output/playwright/kazemachi-profile'
mkdirSync(output, { recursive: true })
const results = []
try {
  const { vista: revision } = await (await home.call('town/now.json')).json()
  assert.ok(revision, 'Run npm run town:prepare before profiling')
  for (const optimized of [false, true]) {
    const args = [...home.args, '--mute-audio', '--deny-permission-prompts']
    if (optimized && process.platform === 'darwin')
      args.push('--use-angle=swiftshader', '--enable-unsafe-swiftshader')
    const browser = await chromium.launch({ channel: 'chrome', args })
    try {
      for (const view of ['engawa', 'station', 'fish']) {
        const page = await browser.newPage({ viewport: { width: 1080, height: 690 } })
        page.setDefaultTimeout(100000)
        const errors = []
        page.on('pageerror', e => errors.push(e.message))
        page.on('console', m => {
          if (m.type() === 'error' || /INVALID_OPERATION|CONTEXT_LOST/.test(m.text()))
            errors.push(m.text().slice(0, 180))
        })
        await emulate(page, true)
        await page.goto(home.local + '/?town=1&view=' + view + '&vista=' + Number(optimized))
        const canvas = page.locator('.streetView[data-partner]')
        await canvas.waitFor()
        assert.equal((await canvas.getAttribute('data-renderer')) === 'vista', optimized)
        await page.locator('.townDock button[aria-label="进入 VR"]').click()
        await page.waitForFunction(() => window.framesRendered >= 3)
        const capture = await page.evaluate(async () => {
          const d = document.querySelector('.streetView').dataset
          const frame = () => new Promise(resolve => session.requestAnimationFrame(resolve))
          const fixed = []
          for (let i = 0; i < 10; i++) {
            await frame()
            fixed.push({
              triangles: +d.triangles,
              calls: +d.draws,
              feet: d.feet,
              street: +d.streetTriangles || 0,
            })
          }
          const left = device.controllers.left
          left.updateAxes('thumbstick', 0, -1)
          for (let i = 0; i < 7; i++) await frame()
          left.updateAxes('thumbstick', 0, 0)
          return { fixed, after: d.feet, avatar: d.avatar, mode: d.vistaMode || 'desktop' }
        })
        await page.screenshot({ path: output + '/' + view + '-' + capture.mode + '.jpg', quality: 91 })
        const values = capture.fixed.map(f => f.triangles).sort((a, b) => a - b)
        assert.ok(values[0] > 10000)
        assert.notEqual(capture.after, capture.fixed.at(-1).feet)
        assert.deepEqual(errors, [])
        console.log(view, capture.mode, 'min, median, peak', values[0], (values[4] + values[5]) / 2, values[9])
        results.push({ view, optimized, ...capture })
        await page.close()
      }
    } finally {
      await browser.close()
    }
  }
  for (const run of results.filter(r => r.optimized)) {
    const base = results.find(r => r.view === run.view && !r.optimized)
    assert.equal(base.avatar, run.avatar)
    assert.equal(base.fixed[0].feet, run.fixed[0].feet)
    assert.ok(Math.max(...run.fixed.map(f => f.triangles)) < Math.max(...base.fixed.map(f => f.triangles)))
  }
  writeFileSync(output + '/submissions.json', JSON.stringify({ revision, results }, null, 2))
} finally {
  await home.close()
}
