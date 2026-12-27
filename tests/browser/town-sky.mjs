// Render the actual sky material, with no player save or live model service.
// Shift the left/right projection centres by a known number of pixels and
// compare the rays through their overlapping field of view.
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'
import { testTownPosture } from './town-posture.mjs'

const out = 'output/playwright/kazemachi-sky'
mkdirSync(out, { recursive: true })
const server = await createServer({ configFile: false, server: { host: '127.0.0.1', port: 0, hmr: false } })
await server.listen()
let browser
try {
  browser = await chromium.launch({
    channel: 'chrome',
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  })
  const page = await browser.newPage()
  const errors = []
  page.on('console', m => {
    if (m.type() === 'error') errors.push(m.text().slice(0, 500))
  })
  page.on('pageerror', e => errors.push(e.message))
  await page.route('**/sky-test', r =>
    r.fulfill({ contentType: 'text/html', body: '<link rel="icon" href="data:,"><canvas></canvas>' }),
  )
  for (const file of ['sora', 'yoizora'])
    await page.route('**/' + file + '.png', r => r.fulfill({ path: resolve('.work/kaze/town', file + '.png') }))
  await page.goto(server.resolvedUrls.local[0] + 'sky-test')
  const report = await page.evaluate(async () => {
    const T = await import('/node_modules/three/build/three.module.js')
    const { cityArt } = await import('/studio/engine/city-art.mjs')
    const scene = new T.Scene(),
      camera = new T.PerspectiveCamera(69, 2, 0.06, 6000)
    const canvas = document.querySelector('canvas')
    const renderer = new T.WebGLRenderer({ canvas })
    const width = 960,
      height = 480
    renderer.setSize(width, height)
    const gl = renderer.getContext()
    const textures = {}
    for (const name of ['sora', 'yoizora']) {
      const tex = await new T.TextureLoader().loadAsync('/' + name + '.png')
      tex.wrapS = T.RepeatWrapping
      tex.colorSpace = T.SRGBColorSpace
      textures[name] = tex
    }
    const life = new AbortController()
    const art = cityArt(
      { scene, camera, renderer },
      { lights: [], interiors: [] },
      textures,
      life.signal,
      { address: () => null },
      { actors: new Map() },
    )
    const pics = {}
    function render(t, yaw, offset = 0, x = 0, name = '') {
      camera.position.set(-64.969 + x, 4, 31.194)
      camera.rotation.set(0.49, yaw, 0, 'YXZ')
      camera.updateProjectionMatrix()
      camera.projectionMatrix.elements[8] = (2 * offset) / width
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert()
      camera.updateMatrixWorld()
      art.update(t, true, camera.position, false, false)
      renderer.render(scene, camera)
      const pixels = new Uint8Array(width * height * 4)
      gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
      if (name) pics[name] = canvas.toDataURL('image/jpeg', 0.94)
      return pixels
    }
    function diff(a, b, skip = 0) {
      let sum = 0,
        changed = 0,
        count = 0
      for (let j = 0; j < height; j++)
        for (let i = 0; i < width - skip; i++) {
          const p = 4 * (j * width + i)
          const q = p + 4 * skip
          const d = Math.abs(a[p] - b[q]) + Math.abs(a[p + 1] - b[q + 1]) + Math.abs(a[p + 2] - b[q + 2])
          sum += d
          count++
          if (d > 8) changed++
        }
      return { mean: sum / (3 * count), fraction: changed / count }
    }
    const noon = render(0, 0.75, 0, 0, 'noon'),
      next = render(16, 0.75, 0, 0, 'wind')
    const turn = render(16, 1.6),
      back = render(16, 0.75)
    const left = render(16, 0.75, 32, -0.032),
      right = render(16, 0.75, -32, 0.032)
    const night = () => render(12, 0.75, 0, 0, 'night')
    art.weather('night')
    const stars = night()
    const report = {
      elapsed: diff(noon, next),
      turned: diff(next, turn),
      returned: diff(next, back),
      eyes: diff(left, right, 64),
      night: diff(noon, stars),
      nightWind: diff(stars, render(36, 0.75)),
      pics,
    }
    life.abort()
    renderer.dispose()
    return report
  })
  for (const [id, img] of Object.entries(report.pics))
    writeFileSync(out + '/' + id + '.jpg', Buffer.from(img.split(',')[1], 'base64'))
  delete report.pics
  console.log(report)
  const composite = await page.evaluate(async () => (await import('/tests/browser/vista-sky.mjs')).testVistaSky())
  console.log('Moving wall, sky and frozen depth', composite)
  assert.ok(composite.some(row => row.stale))
  for (const row of composite) {
    assert.ok(row.tested > 0)
    assert.equal(row.lostSky + row.leakedSky + row.wrongEye + row.error, 0)
  }
  assert.deepEqual(errors, [])
  assert.ok(report.elapsed.fraction > 0.03 && report.nightWind.fraction > 0.01)
  assert.ok(report.turned.mean > 5 && report.night.mean > 20)
  assert.ok(report.returned.mean < 0.005 && report.eyes.mean < 0.15)
  await testTownPosture(browser,server.resolvedUrls.local[0])
} finally {
  await browser?.close()
  await server.close()
}
