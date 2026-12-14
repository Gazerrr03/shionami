// A disposable copy of the built game and a separate editor process origin.
// No writes to the developer's own settings, game or save.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { chromium } from 'playwright-core'
import { previewAssets } from '../../studio/ui/build.mjs'
import { glassEditor } from '../../studio/ui/server.mjs'
import { defaultGlass } from '../../src/ui/glassSettings.mjs'
import { preview } from './server.mjs'
import { emulate } from './xr.mjs'
import { observe, wrist } from './watch.mjs'

const base = process.cwd()
const editorAssets = await previewAssets()
const root = mkdtempSync(join(tmpdir(), 'tide-glass-'))
const editor = glassEditor(editorAssets, root)
const saved = dir => JSON.parse(readFileSync(join(root, dir, 'vr-glass.json')))
let home, browser
try {
  cpSync(resolve(process.argv[2] || 'dist'), join(root, 'dist'), { recursive: true, dereference: true })
  symlinkSync(resolve('server'), join(root, 'server'), 'dir')
  mkdirSync(join(root, 'public'))
  for (const dir of ['public', 'dist']) writeFileSync(join(root, dir, 'vr-glass.json'), JSON.stringify(defaultGlass))
  editor.listen(0, '127.0.0.1')
  await once(editor, 'listening')
  const origin = 'http://127.0.0.1:' + editor.address().port
  process.chdir(root)
  home = await preview({ secure: false, graphics: true })
  process.chdir(base)
  browser = await chromium.launch({ channel: 'chrome', args: [...home.args, '--deny-permission-prompts'] })
  const ui = await browser.newPage({ viewport: { width: 1280, height: 760 } })
  const game = await browser.newPage({ viewport: { width: 1600, height: 800 } })
  const errors = []
  for (const p of [ui, game]) {
    p.on('pageerror', e => errors.push(e.message))
    p.on('console', m => { if (m.type() === 'error') errors.push(m.text().slice(0, 240)) })
    p.setDefaultTimeout(14000)
  }
  const xr = await emulate(game)
  await observe(game)
  const watch = wrist(game, xr)
  await game.addInitScript(() => {
    localStorage.setItem('shionami.wrist.captions', '1')
    const request = window.fetch
    window.fetch = (url, options) => {
      if (url !== '/api/talk') return request(url, options)
      return new Promise((_, reject) => options.signal.addEventListener('abort', () => reject(options.signal.reason)))
    }
  })
  const info = await (await home.call('state')).json()
  await game.route('**/api/state', route => route.fulfill({ json: { ...info, model: 'fixture', speech: false } }))
  await ui.goto(origin)
  const loaded = () => ui.getByText('与当前游戏配置一致').waitFor()
  await loaded()
  const pixels = () => ui.locator('canvas').screenshot()
  let previous = await pixels()
  const field = label => ui.getByLabel(label + '百分比')
  for (const [label, value] of [['透明度', 78], ['模糊程度', 12], ['边缘高光', 91]]) {
    await field(label).fill(String(value))
    const next = await pixels()
    assert.ok(!previous.equals(next), label + ' must change rendered glass')
    previous = next
  }
  await ui.getByRole('button', { name: '撤销调整' }).click()
  await loaded()
  await ui.getByRole('slider', { name: '模糊程度' }).press('ArrowRight')
  assert.equal(await field('模糊程度').inputValue(), '51')
  await field('透明度').fill('77')
  await field('边缘高光').fill('24')
  const next = { transparency: 77, blur: 51, highlight: 24 }
  assert.deepEqual(saved('public'), defaultGlass)
  assert.deepEqual(saved('dist'), defaultGlass)

  await game.goto(home.local)
  await game.click('#vr')
  await xr.frames(12)
  await game.evaluate(() => {
    window.original = session
    document.querySelector('#message').value = '晚安。'
    document.querySelector('#chat').requestSubmit()
  })
  await watch.tap('x')
  const check = (settings) => game.waitForFunction(expected =>
    window.session === window.original && ['WristProjection','OptInCaption'].every(name => {
      const obj = part(name)
      const style = renderer.properties.get(obj.material).uniforms?.glassStyle?.value
      return obj.visible && style?.toArray().every((v, i) => Math.abs(100 * v - expected[i]) < .001)
    }), [settings.transparency, settings.blur, settings.highlight])
  await check(defaultGlass)
  const apply = async (value) => {
    await ui.getByRole('button', { name: '应用到游戏' }).click()
    await ui.getByText(/已应用到游戏/).waitFor()
    assert.deepEqual(saved('public'), value)
    assert.deepEqual(saved('dist'), value)
    await check(value)
  }
  await apply(next)
  await ui.reload()
  await loaded()
  assert.equal(await field('透明度').inputValue(), '77')
  await ui.getByRole('button', { name: '恢复默认' }).click()
  assert.deepEqual(saved('dist'), next)
  await apply(defaultGlass)
  await game.evaluate(() => session.end())
  assert.deepEqual(errors, [])
  console.log('Passed live preview, revert, precision, explicit apply, persistence, and reset in the same stereo session.')
} finally {
  process.chdir(base)
  await browser?.close()
  editor.close()
  await home?.close()
  rmSync(root, { recursive: true, force: true })
}
