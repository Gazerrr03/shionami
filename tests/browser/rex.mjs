// Exercise the exported archive in a second renderer, using the VRM loader.
import { chromium } from 'playwright-core'
import { mkdirSync } from 'node:fs'
import assert from 'node:assert/strict'
import { preview } from './server.mjs'

const server = await preview({ dev: true, secure: false, graphics: true })
let browser
try {
  mkdirSync('output/playwright', { recursive: true })
  browser = await chromium.launch({ channel: 'chrome', headless: true, args: server.args })
  const p = await browser.newPage({ viewport: { width: 1088, height: 684 } })
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  await p.goto(server.local + '/tests/browser/rex.html')
  await p.waitForFunction(() => typeof window.play === 'function')
  const poses = [
    [-1, 0, true],
    [0, 0.35, true],
    [1, 0.85],
    [2, 0.91],
    [3, 0.85],
  ]
  for (const args of poses) {
    const stats = await p.evaluate((a) => window.play(...a), args)
    assert.ok(stats.triangles > 110000 && stats.calls > 0)
    await p.waitForTimeout(211)
    await p.screenshot({ path: 'output/playwright/rex' + args[0] + '.png' })
  }
  assert.deepEqual(errors, [])
  console.log('VRM preview rendered the rest pose and four motions')
} finally {
  await browser?.close()
  await server.close()
}
