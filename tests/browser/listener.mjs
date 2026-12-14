// Send separated phrases through Chrome's capture stack. The virtual
// microphone cannot record sound from the room.
import { chromium } from 'playwright-core'
import { resolve } from 'node:path'
import { mkdirSync, writeFileSync } from 'node:fs'
import { preview } from './server.mjs'
import { wav } from '../../server/speech.mjs'
import sherpa from 'sherpa-onnx-node'
import assert from 'node:assert/strict'

const server = await preview({ secure: false })
let browser
try {
  const chunks = []
  let rate
  const arrival = process.argv.includes('--arrival')
  const breath = process.argv.includes('--breath')
  const spoken = process.argv.includes('--spoken')
  const lines = breath
    ? ['我其实想', '回去看看外婆。']
    : spoken
      ? ['今天有点累，先听我说完。', '回到家，屋里安静得有点不习惯。', '你可以说了。']
      : arrival
        ? ['我今天加班到很晚。', '回到家，屋里安静得有点不习惯。', '你可以说了。']
        : ['今天开会的时候，我一句话也没说。', '我其实准备了好几天。', '你可以说了。']
  const path = resolve(
    arrival
      ? 'tests/audio/arrival.wav'
      : breath
        ? '.work/breath.wav'
        : spoken
          ? '.work/heard-first.wav'
          : '.work/three-remarks.wav',
  )
  const pauses = breath ? [1.15] : arrival ? [2.6, 2.65] : [3.64, 3.23]
  if (!arrival && !process.argv.includes('--reuse')) {
    for (const [i, text] of lines.entries()) {
      const r = await server.call('say', { text })
      assert.equal(r.status, 200)
      writeFileSync(path, new Uint8Array(await r.arrayBuffer()))
      const { sampleRate, samples } = sherpa.readWave(path)
      rate ??= sampleRate
      assert.equal(rate, sampleRate)
      chunks.push(new Float32Array(Math.floor(rate * [1.32, ...pauses][i])), samples)
    }
    chunks.push(new Float32Array(4 * rate))
    const clips = new Float32Array(chunks.reduce((n, part) => n + part.length, 0))
    let pos = 0
    for (const part of chunks) {
      clips.set(part, pos)
      pos += part.length
    }
    writeFileSync(path, wav({ samples: clips, sampleRate: rate }))
  }
  browser = await chromium.launch({
    channel: 'chrome',
    headless: true,
    args: [
      ...server.args,
      '--use-fake-device-for-media-stream',
      '--use-fake-ui-for-media-stream',
      '--use-file-for-fake-audio-capture=' + path + '%noloop',
    ],
  })
  const page = await browser.newPage({ viewport: { width: 1216, height: 742 } })
  page.setDefaultTimeout(60000)
  const errors = [],
    recognized = [],
    attempts = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('response', async (r) => {
    if (r.url().endsWith('/api/hear')) {
      const text = (await r.json()).text
      recognized.push(text)
      console.log('Recognized', text)
    }
  })
  page.on('request', (r) => {
    if (r.url().endsWith('/api/talk')) attempts.push(r.postDataJSON())
  })
  await page.goto(server.local)
  await page.click('#speaker')
  if (!breath && !spoken) {
    await page.click('#moments')
    await page.getByRole('button', { name: '先听我说完' }).click()
  }
  await page.click('#mic')
  await page.waitForSelector('#mic[aria-pressed=true]')
  if (breath) {
    await page.waitForResponse((r) => r.url().endsWith('/api/talk'))
    await page.waitForTimeout(2600)
  } else {
    await page.waitForFunction(
      (part) => document.querySelector('#words').textContent.includes(part),
      arrival ? '加班' : spoken ? '接着说' : '开会',
    )
    await page.waitForTimeout(arrival ? 810 : 1610)
    assert.equal(attempts.length, 0)
    assert.equal(await page.innerText('#proposal'), '轮到mate说')
    mkdirSync('output/playwright', { recursive: true })
    await page.screenshot({
      path:
        'output/playwright/' + (arrival ? 'arrival' : spoken ? 'heard-first' : 'hearing') + '-pause.png',
    })
    await page.waitForFunction(() => document.querySelector('#offer').hidden)
  }
  await page.waitForSelector('#stop', { state: 'hidden' })
  const { recent, saved } = await (await server.call('state')).json()
  assert.equal(recognized.length, lines.length)
  assert.equal(attempts.length, 1)
  assert.equal(attempts[0].held, !breath)
  assert.ok(attempts[0].voice)
  if (spoken) {
    assert.match(recognized[0], /(?:先|你|您)听我说完/)
    assert.equal(attempts[0].text, '今天有点累\n' + recognized[1])
  } else assert.equal(attempts[0].text, breath ? recognized.at(-1) : recognized.slice(0, 2).join('\n'))
  if (breath) assert.match(attempts[0].text, /想.*外婆/)
  assert.equal(saved.length, 0)
  assert.equal(recent.length, 1)
  assert.equal(recent[0].user, attempts[0].text)
  assert.ok(recent[0].text)
  assert.doesNotMatch(recent[0].text, /(终于|至少|总算).{0,4}(开口|发言)|没(有)?机会|不敢开口/)
  assert.deepEqual(errors, [])
  if (arrival) assert.match(attempts[0].text, /加班.*\n.*安静/)
  const result = {
    synthetic: true,
    model: (await (await server.call('state')).json()).model,
    pauses,
    lines,
    recognized,
    turns: attempts.length,
    reply: recent[0].text,
  }
  mkdirSync('output/qa', { recursive: true })
  writeFileSync(
    'output/qa/' +
      (arrival ? 'caller' : breath ? 'breath' : spoken ? 'heard-first' : 'listener') +
      '.json',
    JSON.stringify(result, null, 2) + '\n',
  )
  console.log(result)
} finally {
  await browser?.close()
  await server.close()
}
