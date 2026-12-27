// Live town + the active, published model. Use an isolated browser profile.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'
import { browse } from '../../studio/engine/cli.mjs'
import { workspace } from '../../studio/engine/files.mjs'

const root = fileURLToPath(new URL('../../', import.meta.url))
const town = workspace(root)
const entry = town.assets().find(item => item.city === 'kazemachi')
assert.ok(entry?.modelRevision, 'Build the town and select the active resident first')
const output = 'output/playwright/kazemachi/'
mkdirSync(output, { recursive: true })
const server = browse(town)
server.listen(0, '127.0.0.1')
await once(server, 'listening')
let browser
try {
  browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--mute-audio'] })
  const page = await browser.newPage({ viewport: { width: 1376, height: 830 } })
  page.setDefaultTimeout(90000)
  const failures = [], models = []
  page.on('pageerror', error => failures.push(error.message))
  page.on('console', line => {
    if (line.type() === 'error' && !line.location().url.endsWith('/favicon.ico')) failures.push(line.text())
  })
  page.on('response', response => {
    const path = new URL(response.url()).pathname
    if (!response.ok() && path !== '/favicon.ico') failures.push(path)
    if (path === '/media/' + entry.modelRevision) models.push(path)
  })
  const shot = async name => {
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true)))))
    await page.screenshot({path: output + name + '.jpg', quality: 94})
  }
  const canvas = page.locator('canvas.screen[data-partner]')
  const partner = () => canvas.evaluate(el => el.dataset.partner.split(',').map(Number))
  const url = 'http://127.0.0.1:' + server.address().port + '/?walk=1&companion=1#' + entry.id + '@engawa'
  await page.goto(url)
  await canvas.waitFor()
  assert.equal(await canvas.getAttribute('data-avatar'), entry.modelRevision)
  assert.match(await page.locator('.townTheater .vpHudBadge').textContent(), /橘の屋敷/)
  await page.waitForTimeout(720)
  await shot('together-home')
  await page.locator('.townView').selectOption('windroad')
  await page.waitForFunction(() => Number(document.querySelector('canvas[data-partner]')?.dataset.partner.split(',')[0]) < -550)
  const before = await partner()
  await page.keyboard.down('w')
  try {
    await page.waitForFunction(p => {
      const q = document.querySelector('canvas[data-partner]')?.dataset.partner.split(',').map(Number)
      return q && Math.hypot(p[0]-q[0], p[2]-q[2]) > 2
    }, before, { timeout: 18000 })
  } finally {
    await page.keyboard.up('w')
  }
  await page.waitForTimeout(1200)
  await page.keyboard.press('q')
  await page.waitForTimeout(750)
  await shot('together-road')
  const after = await partner()
  await page.keyboard.press('m')
  await page.locator('.townHomes').waitFor()
  await page.keyboard.press('Escape')
  await page.locator('.townPartner').click()
  await canvas.waitFor({state: 'detached'})
  await page.locator('.townPartner').click()
  await canvas.waitFor()
  assert.equal(models.length, 1, 'An invitation should reuse the loaded character')
  assert.deepEqual(failures, [])
  console.log('Companion OK', entry.modelRevision, before, after)
} finally {
  await browser?.close()
  server.close()
}
