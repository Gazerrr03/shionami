// Run on the production player build with a local map and a disposable save.
// Neither the studio nor the household's chat provider needs to be running.
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright-core'
import { preview } from './server.mjs'
import { emulate } from './xr.mjs'
import { observe, wrist } from './watch.mjs'

const home = await preview({ secure: false, graphics: true })
const out = 'output/playwright/kazemachi'
mkdirSync(out, { recursive: true })
let browser
try {
  assert.equal((await home.call('health')).headers.get('X-Shionami-Map'), 'kazemachi')
  for (const path of ['.local/byok.json','map.json','unknown.kz','..%2Fengine%2Fviewport.mjs'])
    assert.equal((await home.call('town/' + path)).status,404)
  assert.equal((await home.call('town/world.json', {})).status,405)
  browser = await chromium.launch({ channel: 'chrome', args: [...home.args,'--mute-audio','--deny-permission-prompts'] })
  const page = await browser.newPage({ viewport: { width: 1280, height: 780 } })
  page.setDefaultTimeout(30000)
  const errors = []
  page.on('console', m => {
    if (m.type() === 'error' || /INVALID_OPERATION|INVALID_VALUE/.test(m.text())) {
      errors.push(m.text().slice(0,1300))
      console.error(errors.at(-1))
    }
  })
  page.on('pageerror', e => { errors.push(e.message); console.error(e.stack?.slice(0,500)) })
  const xr = await emulate(page)
  await observe(page)
  const watch = wrist(page,xr)
  const shot = name => page.screenshot({ path: out + '/player-' + name + '.jpg', quality: 91 })
  await page.route('**/api/state', async route => {
    const state = await (await home.call('state')).json()
    await route.fulfill({ json: { ...state, chineseVoice: false, speech: false } })
  })
  await page.goto(home.local + '/?town=1&view=fish')
  const screen = page.locator('canvas.streetView')
  await page.locator('.streetView[data-partner]').waitFor()
  await page.locator('.talkInput:enabled').waitFor({ state:'attached' })
  await page.waitForTimeout(1100)
  assert.equal(await page.locator('.townTools:visible').count(),0)
  assert.ok(Number(await screen.getAttribute('data-triangles')) > 400)
  console.log('Player loaded',await screen.getAttribute('data-avatar'))
  const lightState = () => page.evaluate(() => {
    const face = part('Face')
    const mat = face.material
    const u = renderer.properties.get(mat).uniforms
    return {
      shaded: mat.isMeshLambertMaterial && face.castShadow && face.receiveShadow,
      iris: !face.geometry.hasAttribute('deepseekDetail') || !!u.deepseekEmotion,
      lamps: u.lamplight.value, sun: u.sunDir.value.toArray(), evening: u.evening.value,
    }
  })
  const noon = await lightState()
  assert.ok(noon.shaded && noon.iris)
  await shot('day')
  await page.keyboard.press('Tab')
  const select = label => page.locator('.townWatch').getByRole('button',{name:label,exact:true}).click()
  await shot('watch')
  await select('地图')
  await shot('route')
  await select('标记路线')
  await page.locator('.townTrip:visible').waitFor()
  for (const id of ['afternoon','sunset','dusk','night']) {
    await page.keyboard.press('t')
    await page.waitForTimeout(410)
    if (id !== 'dusk') await shot(id)
  }
  await page.keyboard.press('Tab')
  const midnight = await lightState()
  assert.notDeepEqual(midnight.sun, noon.sun)
  assert.ok(midnight.evening > noon.evening && midnight.lamps > noon.lamps)
  await select('拍照')
  const download = page.waitForEvent('download')
  await select('保存照片')
  assert.match((await download).suggestedFilename(),/\.jpg$/)
  await page.keyboard.press('Enter')
  const input = page.locator('.talkInput')
  await input.fill('我们现在在哪里？')
  await input.press('Enter')
  await page.locator('.talkCaption:visible').waitFor()
  await page.locator('.talkStop').waitFor({state:'hidden'})
  await shot('chat')
  await screen.focus()
  const here = await screen.getAttribute('data-feet')
  await page.keyboard.down('s')
  await page.waitForTimeout(440)
  await page.keyboard.up('s')
  assert.notEqual(await screen.getAttribute('data-feet'),here)
  console.log('Walk, watch, chat, photo and weather OK')
  await page.keyboard.press('t')
  await page.keyboard.press('t')
  await page.locator('.townDock button[aria-label="进入 VR"]').click()
  await page.waitForFunction(() => window.session && watch().eyes === 2)
  await xr.frames(6)
  await watch.tap('x')
  const menu = await watch.state()
  assert.ok(menu.open && menu.tracked)
  for (const title of ['地图','同行','对话','收藏','拍照','设置'])
    assert.ok(menu.items.some(i => i.value === title),title)
  await shot('stereo')
  await watch.select('地图')
  assert.ok((await watch.state()).items.some(i => i.value === '标记路线'))
  await shot('map-vr')
  await watch.tap('b')
  await watch.select('拍照')
  const photograph = page.waitForEvent('download')
  await watch.select('保存照片')
  assert.match((await photograph).suggestedFilename(), /\.jpg$/)
  await watch.tap('x')
  await watch.select('设置')
  await watch.select('切换时段')
  // Releasing this button ends the session, so there will be no next XR frame.
  await watch.aim('退出 VR')
  await watch.button('trigger',1)
  await page.evaluate(() => device.controllers.right.updateButtonValue('trigger',0))
  await page.waitForFunction(() => !renderer.xr.isPresenting)
  await page.waitForTimeout(350)
  await shot('returned')
  await page.getByRole('button', { name: '打开腕表', exact: true }).click()
  await page.locator('.watchFoot a').click()
  await page.locator('#town:visible').waitFor()
  await page.locator('#town').click()
  await page.locator('.streetView[data-partner]').waitFor()
  await page.waitForTimeout(1050)
  const map = await (await home.call('town/world.json')).json()
  const spawn = map.views.find(v => v.id === map.playerHome.entry).position
  assert.equal(await screen.getAttribute('data-feet'),spawn.map(n => n.toFixed(3)).join(','))
  await shot('engawa')
  assert.deepEqual(errors,[])
  console.log('Stereo wrist and home OK')
} finally {
  await browser?.close()
  await home.close()
}
