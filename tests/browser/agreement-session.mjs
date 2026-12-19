// Run after npm run build. Use the real call buttons, HTTP route and receipts,
// with a disposable home and a synthetic provider. No microphone or model.
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { resolve } from 'node:path'
import { chromium } from 'playwright-core'
import { preview } from 'vite'
import { api } from '../../server/api.mjs'
import { saveByokConfig } from '../../server/byok.mjs'
import { response } from '../fixtures/pi-stream.mjs'

mkdirSync('.work', { recursive: true })
const dir = mkdtempSync('.work/call-')
const byokPath = resolve(dir, 'model.json')
const prompts = [], closes = [], errors = []
const send = globalThis.fetch
let browser, server
try {
  saveByokConfig({ version: 1, activeId: 'stub', profiles: [
    { id: 'stub', name: 'offline', baseUrl: 'https://example.invalid/v1', model: 'stub' },
  ] }, byokPath)
  const route = api({ config: null, byokPath, statePath: resolve(dir, 'home.json') })
  globalThis.fetch = async (path, options) => {
    assert.equal(path, 'https://example.invalid/v1/chat/completions')
    const { messages } = JSON.parse(options.body)
    prompts.push(messages[0].content)
    const answer = prompts.at(-1).includes('玩家提出') ? '我同意。' : '我在听。'
    return response([{ content: '[soft]' }, { content: answer }])
  }
  server = await preview({
    root: resolve(dir), configFile: false, logLevel: 'error',
    build: { outDir: resolve(process.argv[2] ?? 'dist') },
    preview: { port: 0, host: '127.0.0.1' },
    plugins: [{ name: 'offline-home', configurePreviewServer(app) {
      app.middlewares.use((req, res, next) =>
        req.url.startsWith('/api/') ? route(req, res, req.url) : next())
    } }],
  })
  browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
  const page = await browser.newPage({ hasTouch: true, viewport: { width: 640, height: 800 } })
  page.setDefaultTimeout(12000)
  page.on('pageerror', err => errors.push(err.message))
  page.on('request', req => {
    if (req.url().endsWith('/api/dialogue') && req.postDataJSON().op === 'close')
      closes.push(req.postDataJSON().dialogue)
  })
  await page.goto('http://127.0.0.1:' + server.httpServer.address().port)
  await page.locator('#hang').waitFor()
  if (await page.getAttribute('#speaker', 'aria-pressed') !== 'true') await page.click('#speaker')
  async function say(text, confirm = false) {
    if (!await page.isVisible('#message')) await page.click('#type')
    await page.fill('#message', text)
    const reply = page.waitForResponse(r => r.url().endsWith('/api/talk'))
    const receipt = confirm && page.waitForResponse(r => r.url().endsWith('/api/dialogue') &&
      r.request().postDataJSON().op === 'presented')
    await page.press('#message', 'Enter')
    const result = await reply
    assert.ok(result.ok())
    await result.finished()
    if (receipt) assert.ok((await (await receipt).json()).applied)
    await page.locator('#stop').waitFor({ state: 'hidden' })
    return result.request().postDataJSON().dialogue
  }
  const invite = '我们比谁先笑，嘴角动就算，好不好？'
  const first = await say(invite, true)
  await say('行，那咱们换个玩法吧', true)
  assert.match(prompts.at(-1), /嘴角动就算.*换玩法.*尚未生效/)
  await say('我准备好了。')
  assert.doesNotMatch(prompts.at(-1), /本次互动约定|嘴角动就算/)
  await say(invite, true)
  const same = await say('我准备好了。')
  assert.equal(same.id, first.id)
  assert.match(prompts.at(-1), /双方已说定.*嘴角动就算/)
  await page.click('#hang')
  await page.click('#again')
  const next = await say('我准备好了。')
  assert.notEqual(next.id, first.id)
  assert.equal(next.turn, 1)
  assert.deepEqual(closes, [same])
  assert.doesNotMatch(prompts.at(-1), /双方已说定|嘴角动就算/)
  await page.evaluate(() => {
    for (const type of ['pagehide', 'pageshow'])
      window.dispatchEvent(new PageTransitionEvent(type, { persisted: true }))
  })
  const restored = await say('我准备好了。')
  assert.notEqual(restored.id, next.id)
  assert.equal(restored.turn, 1)
  assert.deepEqual(closes, [same, next])
  assert.deepEqual(errors, [])
  console.log('PASS: delivered switch ended the challenge, fresh agreement cleared on hangup and simulated page restoration')
} finally {
  globalThis.fetch = send
  await browser?.close()
  await server?.close()
  rmSync(dir, { recursive: true, force: true })
}
