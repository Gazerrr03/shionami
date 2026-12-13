import { chromium } from 'playwright-core'
import { mkdirSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { preview } from './server.mjs'

const angles = {
  foot: [
    [-3.84, 1.49, -2.85],
    [-1.0, 3.12, -2.85],
  ],
  climb: [
    [-2.55, 2.55, -2.79],
    [-0.35, 3.9, -2.83],
  ],
  rail: [
    [-1.92, 3.3, -2.74],
    [-2.65, 1.4, -1.2],
  ],
  opening: [
    [-0.4, 4.38, -2.65],
    [-3.8, 0.6, -2.82],
  ],
  landing: [
    [-0.95, 3.82, -2.76],
    [-3.25, 1.05, -2.95],
  ],
  outside: [
    [2.5, 1.47, 6.65],
    [-0.1, 3.1, 0.1],
  ],
  ceiling: [
    [1.8, 1.55, 1.95],
    [0.54, 3, -2.1],
  ],
  balcony: [
    [-2.1, 4.36, 4.18],
    [1.51, -0.2, 0.65],
  ],
  kitchen: [
    [2.1, 4.37, -1.81],
    [0.53, 2, 1.27],
  ],
  bed: [
    [0.056, 1.45, 2.32],
    [-1.21, 1.9, -0.384],
  ],
  room: [
    [-0.53, 4.45, -0.01],
    [-1.25, 3.7, 1.1],
  ],
}
const server = await preview({ dev: true, secure: false, graphics: true })
let browser
try {
  for (const name of ['qa', 'playwright']) mkdirSync('output/' + name, { recursive: true })
  mkdirSync('.work/stairs', { recursive: true })
  const viewport = { width: 896, height: 560 }
  browser = await chromium.launch({ channel: 'chrome', headless: true, args: server.args })
  const page = await browser.newPage({ viewport })
  const errors = [],
    results = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(server.local + '/tests/browser/stairs.html')
  await page.waitForFunction(() => typeof window.compare === 'function')
  for (const light of [false, true])
    for (const [name, [position, target]] of Object.entries(angles)) {
      for (const offset of [-0.033, 0.033]) {
        const save = !light && offset > 0
        const { screenshot, ...stats } = await page.evaluate((a) => window.compare(a), {
          position,
          target,
          light,
          offset,
          save,
        })
        if (save) {
          const image = Buffer.from(screenshot, 'base64')
          writeFileSync('.work/stairs/' + name + '.png', image)
          if (name === 'opening') writeFileSync('output/playwright/stair-opening.png', image)
        }
        results.push({ name, light, offset, ...stats })
      }
    }
  assert.deepEqual(errors, [])
  writeFileSync(
    'output/qa/stair-sight.json',
    JSON.stringify(
      {
        unit: 'WebGL2. Two parallel views at 66 mm separation. Changed RGBA channels comparing floor rejection on/off.',
        viewport,
        angles,
        results,
      },
      null,
      2,
    ) + '\n',
  )
  assert.ok(results.filter((s) => s.hidden > 0).length >= 28)
  assert.deepEqual(
    results.filter((s) => s.changed !== 0),
    [],
  )
  console.log(results.length + ' eyes × views × qualities, every RGBA channel matches the reference')
} finally {
  await browser?.close()
  await server.close()
}
