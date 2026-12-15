// Visual harness: drives the pet in headless Chrome and writes stills.
// `node pet/test/shoot.mjs [outDir]`
import { chromium } from 'playwright-core'
import { mkdir, writeFile } from 'node:fs/promises'
import { createPetServer } from '../server.mjs'

const out = process.argv[2] || '.work/pet-shots'
await mkdir(out, { recursive: true })
const server = await createPetServer()
const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--enable-webgl', '--ignore-gpu-blocklist', '--use-angle=metal'],
})
const context = await browser.newContext({
  viewport: { width: 420, height: 620 },
  deviceScaleFactor: 2,
})
const page = await context.newPage()
const errors = []
page.on('pageerror', (error) => errors.push(error.message))
page.on('console', (message) => {
  if (message.type() === 'error') errors.push(message.text().slice(0, 400))
})

const wait = (ms) => page.waitForTimeout(ms)
const shot = async (name) => {
  const path = `${out}/${name}.png`
  await page.screenshot({ path, omitBackground: true })
  return path
}

try {
  await page.goto(server.url)
  await page.waitForFunction(() => window.pet?.ready === true, null, { timeout: 30000 })
  await page.evaluate(() => window.pet.idle(false))
  await wait(600)
  const info = await page.evaluate(() => window.pet.modelInfo())
  console.log('model', JSON.stringify(info))
  await shot('01-idle')

  const zones = ['head', 'cheek', 'hand', 'tail', 'body']
  for (const zone of zones) {
    const point = await page.evaluate((z) => window.pet.zonePoint(z), zone)
    const hit = await page.evaluate(([x, y]) => window.pet.hitAt(x, y), [point.x, point.y])
    console.log('zone', zone, 'point', point && [Math.round(point.x), Math.round(point.y)], 'hit', hit)
    if (!point) continue
    await page.mouse.click(point.x, point.y)
    await wait(450)
    const state = await page.evaluate(() => window.pet.state())
    console.log('click', zone, '->', state.gesture, state.expression)
    await shot(`02-click-${zone}`)
    await wait(1800)
  }

  await page.evaluate(() => window.pet.do('dance'))
  await wait(900)
  await shot('03-dance')
  await wait(3800)

  await page.evaluate(() => window.pet.expression('shy'))
  await wait(700)
  await shot('04-shy')
  await page.evaluate(() => window.pet.expression('surprise'))
  await wait(700)
  await shot('05-surprise')
  await page.evaluate(() => window.pet.expression('sad'))
  await wait(700)
  await shot('06-sad')
  await page.evaluate(() => window.pet.expression('happy'))
  await wait(700)
  await shot('07-happy')

  // drag: grab the chest, move, release
  const chest = await page.evaluate(() => window.pet.zonePoint('body'))
  await page.evaluate(() => window.pet.expression('neutral'))
  await page.mouse.move(chest.x, chest.y)
  await page.mouse.down()
  await page.mouse.move(chest.x + 40, chest.y - 30, { steps: 6 })
  await wait(120)
  await shot('08-drag')
  await page.mouse.up()
  await wait(500)
  await shot('09-drop')

  await page.evaluate(() => window.pet.do('wink'))
  await wait(260)
  await shot('10-wink')

  await page.evaluate(() => window.pet.menu())
  await wait(200)
  await shot('11-menu')

  const report = { info, errors, shots: out }
  await writeFile(`${out}/report.json`, JSON.stringify(report, null, 2))
  console.log(JSON.stringify({ errors }))
  if (errors.length) process.exitCode = 1
} finally {
  await browser.close()
  await server.close()
}
