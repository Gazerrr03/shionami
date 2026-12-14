import { webkit } from 'playwright-core'
import assert from 'node:assert/strict'
import { preview } from './server.mjs'
import { mkdirSync } from 'node:fs'

mkdirSync('output/playwright', { recursive: true })
const server = await preview({ secure: false })
let browser
try {
  browser = await webkit.launch({ headless: true })
  const p = await browser.newPage({
    isMobile: true,
    hasTouch: true,
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
  })
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  p.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text().slice(0, 370))
  })
  await p.goto(server.local)
  try {
    await p.waitForSelector('body.phone #hang:visible', { timeout: 16000 })
    await p.waitForTimeout(2700)
    await p.screenshot({ path: 'output/playwright/webkit-hello.png' })
    await p.tap('#speaker')
    await p.tap('#where')
    await p.getByRole('button', { name: '阳台', exact: true }).tap()
    await p.tap('#day')
    await p.waitForTimeout(1560)
    await p.screenshot({ path: 'output/playwright/webkit-deck.png' })
    assert.equal(await p.innerText('#place'), '阳台')
    await p.tap('#type')
    await p.fill('#message', '听到了，风铃真好听。')
    await p.tap('#send')
    await p.waitForFunction(
      () =>
        document.querySelector('#who').textContent === 'mate' &&
        !document.querySelector('#words').textContent.includes('风铃又响'),
    )
    await p.screenshot({ path: 'output/playwright/webkit-chat.png' })
    await p.tap('#hang')
    assert.ok(await p.isVisible('#again'))
    assert.deepEqual(errors, [])
    console.log('WebKit phone layout, scene change, night, text, closing the call passed')
  } catch (e) {
    console.error('browser', errors.slice(0, 4))
    await p.screenshot({ path: 'output/playwright/webkit-failure.png' })
    throw e
  }
} finally {
  await browser?.close()
  await server.close()
}
