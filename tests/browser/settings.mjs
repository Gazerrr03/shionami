// Boot the production entry point with a disposable household and no installed
// model. Only the compiled game assets are shared with the development tree.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtempSync, readFileSync, rmSync, symlinkSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { chromium } from 'playwright-core'
import { createConsoleServer } from '../../server/mate-console.mjs'

const root = mkdtempSync(join(tmpdir(), 'mate-game-'))
const configPath = join(root, '.local/mate-config.json')
const statePath = join(root, '.local/keepsakes.json')
const controller = { headers: { 'X-Mate-Console': '1' } }
const player = { headers: { 'X-Mate': '1' } }
let child, browser, other
async function listen(server) {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  return server.address().port
}
async function freePort() {
  const probe = createServer()
  const port = await listen(probe)
  await new Promise((resolve) => probe.close(resolve))
  return String(port)
}
async function run(consolePort, preview = false) {
  const port = await freePort()
  const usbPort = await freePort()
  child = spawn(
    process.execPath,
    [resolve('server/start.mjs'), ...(preview ? ['--preview', '--graphics-only'] : [])],
    {
      cwd: root,
      env: {
        PATH: process.env.PATH,
        HOME: root,
        PORT: port,
        MATE_CONSOLE_PORT: String(consolePort),
        PREVIEW_TLS_PORT: usbPort,
      },
      stdio: ['ignore', 'pipe', 'inherit'],
    },
  )
  let log = ''
  child.stdout.on('data', (chunk) => {
    log += chunk
  })
  const base = 'http://127.0.0.1:' + port
  for (let n = 0; n < 180; n++) {
    if (child.exitCode !== null) break
    if (log.includes(base) && (preview || log.includes('Mate 控制台'))) return base
    await wait(60)
  }
  throw Error('Game startup failed. ' + log)
}
async function stop() {
  if (child?.exitCode !== null || child.signalCode) return
  const done = once(child, 'exit')
  child.kill()
  await done
}

try {
  symlinkSync(resolve(process.argv[2] || 'dist'), join(root, 'dist'), 'dir')
  const port = await freePort()
  const consoleUrl = 'http://localhost:' + port + '/'
  const health = () => fetch(consoleUrl + 'api/health', controller)
  const game = await run(port)
  assert.equal((await health()).status, 200)
  assert.equal((await fetch(consoleUrl + 'api/game')).status, 403)
  assert.deepEqual(await (await fetch(consoleUrl + 'api/game', controller)).json(), { connected: true })
  const jump = (base) => fetch(base + '/console', { redirect: 'manual' })
  assert.equal((await jump(game)).headers.get('location'), consoleUrl)
  assert.equal((await fetch(game + '/api/config', player)).status, 405)
  browser = await chromium.launch({
    channel: 'chrome',
    headless: true,
    args: ['--ignore-gpu-blocklist', '--enable-webgl'],
  })
  const page = await browser.newPage({ viewport: { width: 1400, height: 880 } })
  page.setDefaultTimeout(30000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  // This household has no voice files. A stale Japanese preference must
  // not block Mandarin chat or expose a broken switch.
  await page.addInitScript(() => localStorage.setItem('shionami.dialogueLanguage', 'ja'))
  await page.goto(game)
  await page.click('#settings')
  const languages = page.getByRole('group', { name: '对话语言' })
  const mandarin = languages.getByRole('button', { name: '中文' })
  assert.equal(await mandarin.getAttribute('aria-pressed'), 'true')
  assert.match(await mandarin.innerText(), /仅字幕/)
  assert.ok(await languages.getByRole('button', { name: '日语' }).isDisabled())
  const link = page.getByRole('link', { name: 'Mate 控制台' })
  assert.equal(await link.getAttribute('href'), '/console')
  const screenshot = async (name) => {
    if (process.env.SETTINGS_SHOTS)
      await page.screenshot({ path: join(process.env.SETTINGS_SHOTS, name + '.png') })
  }
  await page.waitForTimeout(350)
  await screenshot('settings')
  const pop = page.waitForEvent('popup')
  await link.click()
  const editor = await pop
  await editor.waitForSelector('#result .packet')
  await editor.locator('#gameConnection').filter({ hasText: '游戏已连接' }).waitFor()
  assert.equal(editor.url(), consoleUrl)
  assert.equal(await editor.evaluate(() => window.opener), null)
  await editor.fill('#sp', '你叫{{mate.name}}，喜欢在海边看星星。')
  await editor.click('#save')
  await editor.getByText('已保存', { exact: true }).waitFor()
  assert.match(JSON.parse(readFileSync(configPath, 'utf8')).systemPrompt, /星星/)
  await editor.close()
  await page.bringToFront()
  assert.equal(await page.locator('#sheet').isVisible(), true)
  await page.fill('#mate-name', '铃音')
  for (const name of ['轻量画面', '减少动态效果', '戴耳机时允许语音打断']) {
    const button = page.getByRole('button', { name, exact: true })
    const old = await button.getAttribute('aria-pressed')
    await button.click()
    assert.notEqual(await button.getAttribute('aria-pressed'), old)
    assert.equal(await page.inputValue('#mate-name'), '铃音')
    await button.click()
  }
  await page.click('.mate-name button')
  await page.getByText('回到铃音身边').waitFor()
  assert.equal(JSON.parse(readFileSync(statePath, 'utf8')).mate.name, '铃音')
  await page.getByText('对话与隐私', { exact: false }).first().click()
  await page.getByText(/最近 12 轮只留在内存/).waitFor()
  await page.click('#close')
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 })
    await page.click('#settings')
    await page.waitForTimeout(300)
    assert.equal(await page.locator('#sheet').evaluate((s) => s.scrollWidth <= s.clientWidth), true)
    await screenshot('settings-' + width)
    await page.click('#close')
  }
  await page.setViewportSize({ width: 1400, height: 880 })
  await page.fill('#message', '请用一句话形容海风的味道。')
  await page.press('#message', 'Enter')
  await page.locator('#toast').filter({ hasText: 'Mate 控制台检查「路由」' }).waitFor()
  await page.close()
  await stop()
  await assert.rejects(health)
  console.log('Production startup, jump, save, display controls, mobile layout and shutdown passed.')

  // Start with the closed test owner, then simulate a console regaining focus
  // once a new game is available. Never probe an actual household.
  process.env.PORT = new URL(game).port
  other = createConsoleServer({ configPath, statePath })
  const standalone = await listen(other)
  const target = 'http://localhost:' + standalone + '/'
  const standalonePage = await browser.newPage()
  await standalonePage.goto(target)
  const indicator = standalonePage.locator('#gameConnection')
  await indicator.filter({ hasText: '仅编辑配置' }).waitFor()
  const shared = await run(standalone)
  process.env.PORT = new URL(shared).port
  await standalonePage.evaluate(() => window.dispatchEvent(new Event('focus')))
  await indicator.filter({ hasText: '游戏已连接' }).waitFor()
  await standalonePage.close()
  assert.equal((await jump(shared)).headers.get('location'), target)
  await new Promise((resolve) => other.close(resolve))
  assert.equal((await jump(shared)).headers.get('location'), target)
  assert.equal((await fetch(target + 'api/health', controller)).status, 200)
  await stop()

  other = createServer((_req, res) => res.end('Unrelated app'))
  const occupied = await listen(other)
  const fallback = await run(occupied)
  const url = (await jump(fallback)).headers.get('location')
  assert.notEqual(url, 'http://localhost:' + occupied + '/')
  assert.equal((await (await fetch(url + 'api/health', controller)).json()).service, 'mate-console')
  await stop()
  console.log('Existing editor reuse, recovery and occupied-port fallback passed.')

  const preview = await run(port, true)
  assert.equal((await jump(preview)).status, 404)
  const info = await (await fetch(preview + '/api/state', player)).json()
  assert.equal(info.consolePath, null)
  assert.equal(info.graphicsOnly, true)
  assert.equal((await fetch(preview + '/api/health', player)).headers.has('X-Mate-Workspace'), false)
  await assert.rejects(health)
  const pair = await (
    await fetch(preview + '/api/devices', {
      method: 'POST',
      headers: { 'X-Mate': '1', 'X-Link': 'usb' },
    })
  ).json()
  assert.equal((await jump(pair.address)).status, 404)
  const phone = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  })
  phone.on('pageerror', (e) => errors.push(e.message))
  await phone.goto(pair.address)
  await phone.fill('#pin', pair.code)
  await phone.press('#pin', 'Enter')
  await phone.click('#settings')
  assert.equal(await phone.locator('.mate-console').count(), 0)
  assert.equal(await phone.getByText('连接手机或 Quest').count(), 0)
  assert.equal(await phone.locator('#sheet').evaluate((s) => s.scrollWidth <= s.clientWidth), true)
  await phone.click('#close')
  await phone.click('#type')
  await phone.fill('#message', '请用一句话形容海风的味道。')
  await phone.press('#message', 'Enter')
  await phone.locator('#toast').filter({ hasText: '画面测试不启用自由对话' }).waitFor()
  assert.deepEqual(errors, [])
  console.log('Preview and paired browser have no admin entry.')
} finally {
  await browser?.close()
  await stop()
  if (other?.listening) other.close()
  rmSync(root, { recursive: true, force: true })
}
