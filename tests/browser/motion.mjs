// Production UI + /api/talk + Pi + rendered skeleton. Only model SSE is
// replayed. A disposable cwd keeps local credentials, voices and saves out.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { preview } from 'vite'
import { chromium } from 'playwright-core'
import { observe } from './watch.mjs'
import { defaultMateConfig } from '../../server/mate-config.mjs'

const dist = resolve(process.argv[2] || 'dist')
const out = resolve(process.argv[3] || '.work/motion-review')
const cwd = process.cwd()
const tmp = mkdtempSync(join(tmpdir(), 'mate-motion-'))
mkdirSync(out, { recursive: true })
process.chdir(tmp)
const { api } = await import('../../server/api.mjs')
let plan, browser, game
const requests = []
const model = createServer(async (req, res) => {
  let data = ''
  for await (const chunk of req) data += chunk
  const payload = JSON.parse(data)
  requests.push(payload)
  const run = !!payload.tools && payload.tool_choice !== 'none' && plan
  const delta = run
    ? {
        tool_calls: [
          {
            index: 0,
            id: 'motion',
            type: 'function',
            function: {
              name: 'compose_motion',
              arguments: JSON.stringify({ steps: plan }),
            },
          },
        ],
      }
    : { content: '[smile]好呀。' }
  res.setHeader('Content-Type', 'text/event-stream')
  for (const c of [
    { delta, finish_reason: null },
    { delta: {}, finish_reason: run ? 'tool_calls' : 'stop' },
  ])
    res.write('data: ' + JSON.stringify({ choices: [{ index: 0, ...c }] }) + '\n\n')
  res.end('data: [DONE]\n\n')
})
try {
  model.listen(0, '127.0.0.1')
  await once(model, 'listening')
  const settingsPath = join(tmp, 'profile.json')
  writeFileSync(settingsPath, JSON.stringify(defaultMateConfig))
  const route = api({
    statePath: join(tmp, 'house.json'),
    settingsPath,
    config: {
      name: 'Local fixture',
      model: 'test',
      key: 'test',
      url: 'http://127.0.0.1:' + model.address().port + '/v1/chat/completions',
    },
  })
  game = await preview({
    root: tmp,
    configFile: false,
    logLevel: 'silent',
    build: { outDir: dist },
    preview: { port: 0, host: '127.0.0.1' },
    plugins: [
      {
        name: 'isolated-game',
        configurePreviewServer(s) {
          s.middlewares.use((req, res, next) =>
            req.url.startsWith('/api/') ? route(req, res, req.url) : next(),
          )
        },
      },
    ],
  })
  browser = await chromium.launch({
    channel: 'chrome', headless: true, args: ['--enable-webgl', '--ignore-gpu-blocklist'],
  })
  const page = await browser.newPage({ viewport: { width: 1152, height: 748 } })
  const errors = []
  page.setDefaultTimeout(13000)
  page.on('pageerror', (e) => {
    errors.push(e.message)
    console.error(e.message)
  })
  await observe(page)
  await page.goto('http://127.0.0.1:' + game.httpServer.address().port)
  await page.waitForSelector('#hud:visible')
  await page.click('#speaker')
  const snap = (label) => page.screenshot({ path: join(out, label + '.png') })
  const send = async (text, steps) => {
    plan = steps
    const pending = page.waitForResponse((r) => r.url().endsWith('/api/talk'))
    await page.fill('#message', text)
    await page.press('#message', 'Enter')
    const res = await pending
    const data = (await res.text())
      .trim()
      .split('\n')
      .map((row) => JSON.parse(row))
    const body = res.request().postDataJSON().body
    const agent = data.at(-1)?.agent
    console.log(text, body, agent?.tools)
    if (steps) {
      assert.deepEqual(data[0].motion, steps, JSON.stringify(data))
      assert.equal(agent?.tools[0]?.ok, true)
      assert.ok(!('motion' in data.at(-1).turn))
    } else assert.ok(data.every((row) => !row.motion))
    return body
  }
  await page.waitForFunction(() => window.part('Face')?.skeleton)
  await page.waitForTimeout(2450)
  await snap('standing')
  const before = requests.length
  await send('你能调用什么工具？')
  assert.equal(requests.length, before)
  await page.click('#stop')
  await send('举起双手', [{ part: 'both', to: 'high' }])
  await page.waitForFunction(() => {
    const at = (n) => window.part('Face').skeleton.bones.find((b) => b.name === n).matrixWorld.elements[13]
    return Math.min(at('HandR'), at('HandL')) > at('Head')
  })
  await snap('raised')
  await page.click('#stop')
  const b = await send('别走过来')
  assert.equal(b.status, 'cancelled')
  await page.click('#stop')
  await send('挥挥右手', [{ part: 'right', to: 'high', path: 'across' }])
  await page.waitForFunction(() => {
    const bone = (n) => window.part('Face').skeleton.bones.find((b) => b.name === n)
    return bone('HandR').matrixWorld.elements[13] > bone('Head').matrixWorld.elements[13] &&
      bone('HandL').matrixWorld.elements[13] < bone('Chest').matrixWorld.elements[13]
  })
  await page.fill('#message', '停！')
  await page.press('#message', 'Enter')
  await page.waitForSelector('#stop', { state: 'hidden' })
  await snap('released')
  await send('牵我的手', [{ part: 'left', to: 'palm' }])
  await page.waitForTimeout(1500)
  await snap('hand')
  await page.click('#stop')
  await page.waitForTimeout(500)
  await send('抱抱我吧', [{ part: 'both', to: 'shoulder' }])
  await page.waitForTimeout(1300)
  await snap('offer')
  await page.click('#stop')
  assert.deepEqual(errors, [])
  console.log('Browser motion and cancellation checks passed.')
} finally {
  await browser?.close()
  await game?.close()
  model.close()
  process.chdir(cwd)
  rmSync(tmp, { recursive: true, force: true })
}
