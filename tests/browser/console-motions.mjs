// Test the domain-grouped Mate Console and its Assets/Surfaces motion workbench.
import { publicSelection } from '../../server/project.mjs'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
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
  const tab = (name) => page.click('[data-tab="' + name + '"]')
  const writes = []
  page.on('request', req => {
    if (req.method() === 'PUT') writes.push(new URL(req.url()).pathname)
  })
  await page.waitForFunction(() => document.querySelector('#sp').value.length > 0)
  await page.fill('#sp', '未保存的人设草稿')
  await page.evaluate(async () => {
    const { PresentationRig } = await import('/shared/presentation-rig.js')
    const update = PresentationRig.prototype.update
    window.framesDrawn = 0
    PresentationRig.prototype.update = function (dt) {
      window.testRig = this
      window.framesDrawn++
      return update.call(this, dt)
    }
    window.seek = fraction => {
      const input = document.querySelector('#stageScrub')
      input.value = fraction
      input.dispatchEvent(new Event('input'))
    }
  })

  // Verify semantic domain grouping: desire lives under agent; motions & expressions under assets; vr-ui & surfaces under surfaces.
  assert.equal(await page.locator('[data-domain="agent"] [data-tab="desire"]').count(), 1)
  assert.equal(await page.locator('[data-domain="assets"] [data-tab="motions"]').count(), 1)
  assert.equal(await page.locator('[data-domain="assets"] [data-tab="expressions"]').count(), 1)
  assert.equal(await page.locator('[data-domain="surfaces"] [data-tab="vr-ui"]').count(), 1)
  assert.equal(await page.locator('[data-domain="surfaces"] [data-tab="surfaces"]').count(), 1)

  // Finish loading after leaving the workbench. No hidden rendering loop may start.
  const model = Promise.withResolvers()
  await page.route('**' + publicSelection.avatar.url, async route => {
    await model.promise
    await route.continue()
  }, { times: 1 })
  const request = page.waitForRequest('**' + publicSelection.avatar.url)
  await tab('motions')
  await request
  await tab('persona')
  model.resolve()
  await page.waitForFunction(() => document.querySelector('#stageOverlay').hidden, null, { timeout: 20000 })
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
  assert.equal(await page.evaluate(() => window.framesDrawn), 0)
  await tab('motions')
  await page.waitForSelector('#motionList .motion-item')
  assert.equal(await page.locator('#motionList .motion-item').count(), 27)
  await page.waitForFunction(() => window.framesDrawn > 0)
  const vrCount = await page.locator('#vrMotionStats .badge').first().textContent()

  // Switch between Mobile and VR stage viewpoints and scrub timeline.
  await page.click('[data-surface-view="vr"]')
  assert.equal(await page.locator('#motionViewport').getAttribute('data-surface'), 'vr')
  await page.click('[data-surface-view="mobile"]')
  assert.equal(await page.locator('#motionViewport').getAttribute('data-surface'), 'mobile')
  await page.locator('#stageScrub').fill('0.5')
  await page.locator('#stageScrub').dispatchEvent('input')
  assert.equal(await page.locator('#stagePause').textContent(), '继续')

  const select = id => page.locator('#motionList').getByText(id, { exact: true }).click()
  await select('tailTurn')
  const sample = await page.evaluate(() => {
    const rig = window.testRig
    const pose = () => [rig.holder.rotation.y, ...rig.bone('Head').quaternion.toArray(),
      ...rig.bone('Curl').quaternion.toArray()]
    window.seek(0.9)
    window.seek(0.5)
    const jumped = pose()
    document.querySelector('#stagePlay').click()
    for (let i = 0; i < 66; i++) rig.update(1 / 60)
    return { jumped, played: pose() }
  })
  assert.ok(Math.abs(sample.jumped[0]) > 1.5)
  assert.ok(sample.jumped.every((angle, i) => Math.abs(angle - sample.played[i]) < 1e-5), JSON.stringify(sample))
  await select('dance')
  await page.waitForFunction(() => window.testRig.oneShot?.getEffectiveWeight() > 0.95)
  await select('pat')
  assert.deepEqual(await page.evaluate(() => {
    const rig = window.testRig
    return [rig.gesture?.key, rig.mixer.existingAction(rig.clip('dance')).isRunning(), rig.baseAction.getEffectiveWeight()]
  }), ['pat', false, 1])

  // Create a new draft motion, save, verify persistence in public/ and dist/, and reload.
  await page.click('#motionNew')
  assert.equal(await page.locator('#motionList .motion-item').count(), 28)
  assert.equal(await page.locator('#vrMotionStats .badge').first().textContent(), vrCount)
  const name = page.getByLabel('中文名称', { exact: true })
  const seconds = page.getByLabel('时长（秒）', { exact: true })
  const disk = () => JSON.parse(readFileSync(join(root, 'public/motions.json'))).motions[0]
  const reply = Promise.withResolvers()
  await page.route('**/api/motions', async route => {
    const response = await route.fetch()
    await reply.promise
    await route.fulfill({ response })
  }, { times: 1 })
  await name.fill('第一版')
  const submitted = page.waitForRequest(req => req.method() === 'PUT' && req.url().endsWith('/api/motions'))
  await page.click('#motionSave')
  await submitted
  await name.fill('第二版')
  reply.resolve()
  await page.waitForFunction(() => document.querySelector('#motionStatus').textContent.includes('已保存上一版'))
  assert.equal(disk().name, '第一版')
  assert.equal(await name.inputValue(), '第二版')
  assert.equal(await page.isEnabled('#motionSave'), true)
  await seconds.fill('2.75')
  await page.keyboard.press('Meta+s')
  await page.waitForFunction(() => document.querySelector('#motionStatus').textContent === '已保存到动作库文件')
  assert.equal(disk().name, '第二版')
  assert.equal(disk().seconds, 2.75)
  await seconds.fill('2.25')
  assert.equal(await page.isEnabled('#motionSave'), true)
  await page.keyboard.press('Control+s')
  await page.waitForFunction(() => document.querySelector('#motionStatus').textContent === '已保存到动作库文件')
  assert.equal(disk().seconds, 2.25)

  const savedPublic = JSON.parse(readFileSync(join(root, 'public/motions.json'), 'utf8'))
  const savedDist = JSON.parse(readFileSync(join(root, 'dist/motions.json'), 'utf8'))
  assert.equal(savedPublic.motions.length, 28)
  assert.equal(savedPublic.motions[0].id, 'custom-motion-1')
  assert.deepEqual(savedDist, savedPublic)
  await name.fill('未保存的动作')
  const before = [...writes]
  for (const panel of ['expressions', 'surfaces', 'desire']) {
    await tab(panel)
    await page.keyboard.press('Meta+s')
  }
  await tab('motions')
  assert.equal(await name.inputValue(), '未保存的动作')
  assert.deepEqual(writes, before)
  assert.equal(existsSync(join(root, 'mate-config.json')), false)
  assert.equal(disk().name, '第二版')
  await page.click('#motionUndo')
  assert.equal(await name.inputValue(), '第二版')

  // Expressions tab: presets & micro-expression skills load and play without errors.
  await page.click('[data-tab="expressions"]')
  await page.waitForSelector('#exprList .expr-card')
  assert.ok((await page.locator('#exprPresets button').count()) >= 9)
  assert.ok((await page.locator('#exprList .expr-card').count()) >= 1)
  await page.locator('#exprPresets button').nth(2).click()
  const neutral = await page.evaluate(() => {
    window.seek(0.17)
    return window.testRig.bone('Curl').quaternion.toArray()
  })
  await page.locator('#exprList .expr-card button').first().click()
  const skill = await page.evaluate(() => {
    window.seek(0.38)
    const rig = window.testRig
    return { key: rig.gesture.key, rotation: rig.bone('Curl').quaternion.toArray(), blush: rig.faceValues.Blush }
  })
  assert.equal(skill.key, 'stifled-laugh')
  assert.ok(skill.rotation.some((v, i) => Math.abs(v - neutral[i]) > 0.02))
  assert.ok(skill.blush > 0.05)
  await page.click('[data-surface-view="vr"]')
  assert.equal(await page.evaluate(() => window.testRig.gesture.key), skill.key)
  await page.click('#stagePlay')
  assert.equal(await page.evaluate(() => window.testRig.gesture.key), skill.key)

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
