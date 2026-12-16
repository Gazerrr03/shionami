// Use two clients and an isolated household so a rename never touches a real save.
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { publicSelection } from '../../server/project.mjs'
import { preview } from './server.mjs'

const server = await preview({ graphics: true, secure: false })
const state = async () => (await server.call('state')).json()
const errors = []
let browser
try {
  const response = await fetch(server.local + '/api/devices', {
    method: 'POST',
    headers: { 'X-Mate': '1', 'X-Link': 'usb' },
  })
  const link = await response.json()
  assert.equal((await state()).mate.name, 'mate')
  assert.deepEqual((await state()).selection, publicSelection)
  for (const name of [null, '', 'a'.repeat(13), '<b>名字</b>']) {
    assert.equal((await server.call('mate', { name })).status, 400)
  }
  browser = await chromium.launch({ channel: 'chrome', headless: true, args: server.args })
  const desktop = await browser.newPage({ viewport: { width: 1280, height: 760 } })
  const phone = await browser.newPage({
    isMobile: true,
    hasTouch: true,
    viewport: { width: 390, height: 844 },
  })
  for (const page of [desktop, phone]) {
    page.on('pageerror', (e) => errors.push(e.message))
    page.setDefaultTimeout(20000)
  }
  await desktop.goto(server.local)
  await desktop.waitForSelector('#hud:visible')
  assert.equal(await desktop.innerText('#who'), 'mate')
  await desktop.click('#speaker')
  await desktop.click('#settings')
  await phone.goto(link.address)
  await phone.fill('#pin', link.code)
  await phone.press('#pin', 'Enter')
  await phone.waitForSelector('#hud:visible')
  await phone.click('#settings')
  const input = phone.getByLabel('伴侣名字')
  assert.equal(await input.inputValue(), 'mate')
  await input.fill('  ')
  assert.ok(await phone.isDisabled('.mate-name button'))
  await input.fill('海音')
  await phone.click('.mate-name button')
  await phone.getByText('已保存，现在叫海音', { exact: false }).waitFor()
  await desktop.getByText('回到海音身边').waitFor()
  assert.equal(await desktop.inputValue('#mate-name'), '海音')
  assert.equal(await desktop.getAttribute('#message', 'placeholder'), '和海音说点什么…')
  assert.equal(await desktop.getAttribute('#focus', 'aria-label'), '看向海音')
  assert.equal(await desktop.title(), '潮间 · 和海音在海边')
  assert.equal(await phone.locator('#sheet').evaluate((el) => el.scrollWidth <= el.clientWidth), true)
  await phone.screenshot({ path: 'output/playwright/mate-phone.png' })
  await desktop.screenshot({ path: 'output/playwright/mate-settings.png' })
  await desktop.click('#close')
  const send = async (text) => {
    await desktop.fill('#message', text)
    await desktop.press('#message', 'Enter')
  }
  await send('海音，你叫什么名字？')
  await desktop.getByText('我叫海音。', { exact: true }).waitFor()
  assert.equal(await desktop.innerText('#who'), '海音')
  await desktop.waitForSelector('#stop', { state: 'hidden' })
  await send('海音，请记住，以后叫我小树。')
  await desktop.waitForSelector('#offer:visible')
  await desktop.click('#accept')
  await desktop.getByText('好，这一段留在收藏里了。').waitFor()
  assert.equal((await state()).greetingName, '小树')
  await desktop.waitForSelector('#stop', { state: 'hidden' })
  await send('海音，先听我说完。')
  await desktop.getByText('轮到海音说', { exact: true }).waitFor()
  await input.fill('Luna')
  await input.press('Enter')
  await desktop.getByText('轮到Luna说', { exact: true }).waitFor()
  assert.equal(await desktop.innerText('#who'), 'Luna')
  await desktop.click('#decline')
  await desktop.click('#journal')
  await desktop.locator('.entry.saved').waitFor()
  assert.match(await desktop.innerText('.entry.saved'), /海音，请记住，以后叫我小树。\s+Luna/)
  await desktop.reload()
  await desktop.waitForSelector('#hud:visible')
  assert.equal(await desktop.innerText('#who'), 'Luna')
  assert.equal(await desktop.innerText('#words'), '小树，回来啦。')
  await desktop.click('#moments')
  await desktop.getByText('跟Luna打个招呼').waitFor()
  assert.deepEqual(errors, [])
  console.log('Passed rename, paired sync, self-introduction, live captions, original quote and greeting')
} finally {
  await browser?.close()
  await server.close()
}
