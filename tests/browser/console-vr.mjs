// The VR 界面 tab of the unified console renders the glass preview and applies settings.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { chromium } from 'playwright-core'
import { createConsoleServer } from '../../server/mate-console.mjs'
import { previewAssets } from '../../studio/ui/build.mjs'
import { defaultGlass } from '../../src/ui/glassSettings.mjs'

const root = mkdtempSync(join(tmpdir(), 'console-vr-'))
for (const d of ['public', 'dist']) mkdirSync(join(root, d))
for (const d of ['public', 'dist']) writeFileSync(join(root, d, 'vr-glass.json'), JSON.stringify(defaultGlass))
writeFileSync(join(root, 'dist/index.html'), 'x')
writeFileSync(join(root, 'keepsakes.json'), JSON.stringify({ mate: { name: '晴子' } }))
const server = createConsoleServer({ configPath: join(root, 'c.json'), statePath: join(root, 'keepsakes.json'), root, vrAssets: await previewAssets() })
server.listen(0, '127.0.0.1')
await once(server, 'listening')
let browser
try {
  browser = await chromium.launch({ channel: 'chrome', args: ['--ignore-gpu-blocklist', '--enable-webgl'] })
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)) })
  await page.goto('http://localhost:' + server.address().port + '/#vr-ui')
  await page.getByText('与当前游戏配置一致').waitFor({ timeout: 20000 })
  assert.equal(await page.locator('[data-vr="mate-speaker"]').textContent(), '晴子')
  const shot = () => page.locator('#vrCanvas').screenshot()
  const before = await shot()
  await page.getByLabel('透明度百分比').fill('80')
  assert.ok(!before.equals(await shot()))
  await page.getByRole('button', { name: '应用到游戏' }).click()
  await page.getByText(/已应用到游戏/).waitFor()
  assert.equal(JSON.parse(readFileSync(join(root, 'dist/vr-glass.json'))).transparency, 80)
  await page.click('[data-tab="persona"]')
  await page.click('[data-tab="vr-ui"]')
  assert.equal(await page.getByLabel('透明度百分比').inputValue(), '80')
  assert.deepEqual(errors, [])
  console.log('Console VR 界面 tab: preview, apply, tab switch passed.')
} finally {
  await browser?.close()
  server.close()
  rmSync(root, { recursive: true, force: true })
}
