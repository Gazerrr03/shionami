// Test the actual console with a disposable save and configuration.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { chromium } from 'playwright-core'
import { createConsoleServer } from '../../server/mate-console.mjs'

const dir = mkdtempSync(join(tmpdir(), 'mate-browser-'))
const configPath = join(dir, 'mate-config.json')
const statePath = join(dir, 'keepsakes.json')
const player = JSON.stringify({ mate: { name: '晴子' }, saved: [{ user: '我喜欢喝桂花乌龙茶。' }] })
writeFileSync(statePath, player)
const server = createConsoleServer({ configPath, statePath })
server.listen(0, '127.0.0.1')
await once(server, 'listening')
let browser
try {
  browser = await chromium.launch({ channel: 'chrome', headless: true })
  const url = 'http://localhost:' + server.address().port + '/'
  const errors = []
  const page = await browser.newPage({ viewport: { width: 1440, height: 960 } })
  page.setDefaultTimeout(5500)
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('dialog', (dialog) => dialog.accept())
  const tab = (key) => page.click('[data-tab="' + key + '"]')
  const waitFor = (text) => page.locator('#result').getByText(text, { exact: false }).first().waitFor()
  const stable = () => page.waitForSelector('#result[aria-busy="false"]')
  const status = (text) =>
    page.waitForFunction((value) => document.querySelector('#status').textContent === value, text)
  await page.goto(url)
  await waitFor('晴子')
  assert.equal(existsSync(configPath), false)
  const stale = await browser.newPage()
  await stale.goto(url)
  await stale.waitForSelector('#sp')
  await page.fill('#sp', '你叫{{mate.name}}，大海是你的故乡。')
  await waitFor('你叫晴子')
  await page.click('#conditions summary')
  await page.fill('#name', '小晴')
  await waitFor('你叫小晴')
  await page.selectOption('#language', 'ja')
  await waitFor('日语口语')
  await page.check('#history')
  await waitFor('周末终于有空了')
  await page.fill('#line', '想喝杯茶。')
  await stable()
  assert.doesNotMatch(await page.textContent('#result'), /桂花乌龙/)
  await page.check('#useSaved')
  await waitFor('桂花乌龙')
  await page.uncheck('#useSaved')
  await page.click('#conditions summary')
  await tab('memory')
  await page.locator('#recent').press('Home')
  await stable()
  assert.doesNotMatch(await page.textContent('#result'), /周末终于有空了/)
  await page.click('#addNote')
  await page.fill('#notes textarea', '喜欢晴天散步。')
  await waitFor('喜欢晴天散步')
  await page.click('#notes .toggle')
  await stable()
  assert.doesNotMatch(await page.textContent('#result'), /喜欢晴天散步/)
  await page.click('#notes .toggle')
  await tab('skills')
  await page.selectOption('#example', { label: '询问时间' })
  await waitFor('read_clock')
  await page.getByRole('switch', { name: '启用查看时间' }).click()
  await waitFor('已停用')
  await page.fill('#line', '晚安。')
  await page.click('#addSkill')
  await page.getByLabel('技能名称').fill('睡前故事')
  await page.getByLabel('触发词', { exact: true }).fill('晚安，睡觉')
  await page.getByLabel('技能指引', { exact: true }).fill('讲一个海边小故事。')
  await waitFor('讲一个海边小故事')
  await page.click('[data-view="json"]')
  const draft = JSON.parse(await page.textContent('#raw'))
  assert.equal(draft.skills.read_clock.enabled, false)
  assert.equal(draft.memory.recentTurns, 0)
  assert.doesNotMatch(JSON.stringify(draft), /小晴|桂花乌龙/)
  await page.click('#save')
  await status('已保存')
  assert.deepEqual(JSON.parse(readFileSync(configPath, 'utf8')), draft)
  await stale.fill('#sp', '冲突草稿')
  await stale.click('#save')
  await stale.getByText(/另一处已更新/).waitFor({ timeout: 4000 })
  assert.deepEqual(JSON.parse(readFileSync(configPath, 'utf8')), draft)
  await stale.close()
  await page.reload()
  await status('已保存')
  await waitFor('你叫晴子')
  assert.equal(await page.inputValue('#sp'), draft.systemPrompt)
  await page.click('#reset')
  await status('未保存')
  assert.notEqual(await page.inputValue('#sp'), draft.systemPrompt)
  await page.click('#undo')
  await status('已保存')
  assert.equal(await page.inputValue('#sp'), draft.systemPrompt)
  await page.selectOption('#example', { label: '确认名字' })
  await waitFor('游戏场景规则')
  for (const width of [1440, 1024, 768, 360]) {
    await page.setViewportSize({ width, height: 830 })
    for (const key of ['persona', 'memory', 'skills']) {
      await tab(key)
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth),
        width,
        key + ' overflows at ' + width,
      )
    }
  }
  assert.equal(readFileSync(statePath, 'utf8'), player)
  assert.deepEqual(errors, [])
  console.log('Chrome · 人设、记忆、工具、技能、JSON、保存、重载、冲突保护和多尺寸布局通过。')
} finally {
  await browser?.close()
  server.close()
  rmSync(dir, { recursive: true, force: true })
}
