// Test the domain-grouped Mate Console and its Assets/Surfaces motion workbench.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { chromium } from 'playwright-core'
import { createConsoleServer } from '../../server/mate-console.mjs'

const root = mkdtempSync(join(tmpdir(), 'console-motions-'))
for (const d of ['public', 'dist']) mkdirSync(join(root, d))
copyFileSync(resolve('public/motions.json'), join(root, 'public/motions.json'))
writeFileSync(join(root, 'dist/index.html'), 'x')
writeFileSync(join(root, 'keepsakes.json'), JSON.stringify({ mate: { name: '晴子' } }))

const server = createConsoleServer({
  configPath: join(root, 'mate-config.json'),
  statePath: join(root, 'keepsakes.json'),
  root,
})
server.listen(0, '127.0.0.1')
await once(server, 'listening')

let browser
try {
  browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--ignore-gpu-blocklist', '--enable-webgl'] })
  const url = 'http://localhost:' + server.address().port + '/'
  const page = await browser.newPage({ viewport: { width: 1440, height: 960 } })
  page.setDefaultTimeout(15000)
  const errors = []
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push('console: ' + m.text().slice(0, 240))
  })
  page.on('dialog', (dialog) => dialog.accept())

  await page.goto(url)
  await page.waitForSelector('.domain-nav')

  // Verify semantic domain grouping: desire lives under agent; motions & expressions under assets; vr-ui & surfaces under surfaces.
  assert.equal(await page.locator('[data-domain="agent"] [data-tab="desire"]').count(), 1)
  assert.equal(await page.locator('[data-domain="assets"] [data-tab="motions"]').count(), 1)
  assert.equal(await page.locator('[data-domain="assets"] [data-tab="expressions"]').count(), 1)
  assert.equal(await page.locator('[data-domain="surfaces"] [data-tab="vr-ui"]').count(), 1)
  assert.equal(await page.locator('[data-domain="surfaces"] [data-tab="surfaces"]').count(), 1)

  // Open Motions workbench and wait for 3D model to load cleanly.
  await page.click('[data-tab="motions"]')
  await page.waitForSelector('#motionList .motion-item')
  assert.equal(await page.locator('#motionList .motion-item').count(), 27)
  await page.waitForFunction(() => document.querySelector('#stageOverlay')?.hidden === true, { timeout: 20000 })

  // Switch between Mobile and VR stage viewpoints and scrub timeline.
  await page.click('[data-surface-view="vr"]')
  assert.equal(await page.locator('#motionViewport').getAttribute('data-surface'), 'vr')
  await page.click('[data-surface-view="mobile"]')
  assert.equal(await page.locator('#motionViewport').getAttribute('data-surface'), 'mobile')
  await page.locator('#stageScrub').fill('0.5')
  await page.locator('#stageScrub').dispatchEvent('input')
  assert.equal(await page.locator('#stagePause').textContent(), '继续')

  // Create a new draft motion, save, verify persistence in public/ and dist/, and reload.
  await page.click('#motionNew')
  assert.equal(await page.locator('#motionList .motion-item').count(), 28)
  await page.click('#motionSave')
  await page.waitForFunction(() => document.querySelector('#motionStatus')?.textContent.includes('已保存'))

  const savedPublic = JSON.parse(readFileSync(join(root, 'public/motions.json'), 'utf8'))
  const savedDist = JSON.parse(readFileSync(join(root, 'dist/motions.json'), 'utf8'))
  assert.equal(savedPublic.motions.length, 28)
  assert.equal(savedPublic.motions[0].id, 'custom-motion-1')
  assert.deepEqual(savedDist, savedPublic)

  // Expressions tab: presets & micro-expression skills load and play without errors.
  await page.click('[data-tab="expressions"]')
  await page.waitForSelector('#exprList .expr-card')
  assert.ok((await page.locator('#exprPresets button').count()) >= 9)
  assert.ok((await page.locator('#exprList .expr-card').count()) >= 1)
  await page.locator('#exprPresets button').nth(2).click()
  await page.locator('#exprList .expr-card button').first().click()

  // Surfaces tab: 11 mobile zones & VR summary list render cleanly.
  await page.click('[data-tab="surfaces"]')
  assert.equal(await page.locator('#mobileZoneSummary .surface-card').count(), 11)
  assert.ok((await page.locator('#vrMotionList .surface-card').count()) > 0)

  // Responsive check across all four breakpoints without horizontal overflow.
  for (const width of [1440, 1024, 768, 360]) {
    await page.setViewportSize({ width, height: 830 })
    for (const key of ['motions', 'expressions', 'surfaces', 'persona']) {
      await page.click('[data-tab="' + key + '"]')
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth),
        width,
        key + ' overflows at ' + width,
      )
    }
  }

  assert.deepEqual(errors, [])
  console.log('Console Motions & Domain IA: 3D stage, CRUD save, expressions, surfaces, and responsive layout passed.')
} finally {
  await browser?.close()
  server.close()
  rmSync(root, { recursive: true, force: true })
}
