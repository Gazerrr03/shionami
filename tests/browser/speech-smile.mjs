// Standalone fixed-camera review. No game server, microphone, save slot or model service.
import { publicSelection } from '../../server/project.mjs'
import { build } from 'vite'
import { chromium } from 'playwright-core'
import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { randomInt } from 'node:crypto'
import { comparisons, replay, audio, offset, fps } from '../fixtures/speech-smile.mjs'

const out = process.argv[2]
if (!out) throw Error('Supply a fresh review directory under .work/')
mkdirSync(out)
const views = [
  // angle, distance, target x, height, depth, vertical field of view
  [0, .58, .024, 1.47, .07, 32],
  [72, .58, .024, 1.47, .09, 32],
  [0, .24, .024, 1.414, .098, 22],
]
const order = Object.keys(comparisons)
for (let i = order.length - 1; i > 0; i--) {
  const j = randomInt(i + 1)
  const selected = order[j]
  order[j] = order[i]
  order[i] = selected
}
writeFileSync(join(out, 'key.json'), JSON.stringify({ order, views, audio, offset }, null, 2))

// Bundle the game's loader and shaders directly into the disposable page.
const [bundle] = await build({
  configFile: false, logLevel: 'error',
  build: { write: false, lib: { entry: 'src/game/deepseek.ts', name: 'review', formats: ['iife'] } },
  plugins: [{
    name: 'review',
    transform(code, id) {
      if (id.endsWith('/src/game/deepseek.ts')) return code + `
        export { Scene, PerspectiveCamera, WebGLRenderer } from 'three'
        export { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'`
    },
  }],
})
const browser = await chromium.launch({ channel: 'chrome', args: ['--ignore-gpu-blocklist', '--enable-webgl'] })
try {
  const page = await browser.newPage()
  page.on('pageerror', console.error)
  await page.route('http://review.test/**', route => route.request().url().endsWith('.glb')
    ? route.fulfill({ path: publicSelection.avatar.url.slice(1) })
    : route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }))
  await page.goto('http://review.test/')
  await page.addScriptTag({ content: bundle.output[0].code })
  await page.evaluate(async views => {
    const { Scene, PerspectiveCamera, WebGLRenderer, GLTFLoader, DeepSeek } = window.review
    const model = new DeepSeek(await new GLTFLoader().loadAsync('/face.glb'), { value: 0 })
    const scene = new Scene()
    scene.add(model)
    const size = 544
    const renderer = new WebGLRenderer({ antialias: true })
    renderer.setSize(size * views.length, size)
    renderer.setClearColor(0xabbeca)
    renderer.setScissorTest(true)
    const cameras = views.map(([angle, distance, x, height, depth, fov]) => {
      const camera = new PerspectiveCamera(fov, 1, .01, 4)
      const yaw = angle * Math.PI / 180
      camera.position.set(x + distance * Math.sin(yaw), height, depth + distance * Math.cos(yaw))
      camera.lookAt(x, height, depth)
      return camera
    })
    window.frame = ({ pose, speech }) => {
      model.face.apply(pose, speech)
      cameras.forEach((camera, i) => {
        renderer.setViewport(i * size, 0, size, size)
        renderer.setScissor(i * size, 0, size, size)
        renderer.render(scene, camera)
      })
      return renderer.domElement.toDataURL('image/png').split(',')[1]
    }
  }, views)
  for (const voiced of [true, false]) for (const [i, name] of order.entries()) {
    const label = 'ABC'[i] + (voiced ? '' : '-silent')
    const frames = replay({ take: comparisons[name], voiced })
    const images = []
    for (let t = 0; t < frames.length; t += 2) {
      const png = await page.evaluate(sample => window.frame(sample), frames[t])
      images.push(Buffer.from(png, 'base64'))
    }
    execFileSync('scripts/ffmpeg.sh', [
      '-nostdin', '-v', 'error', '-framerate', String(fps / 2), '-f', 'image2pipe', '-i', 'pipe:0',
      ...(voiced ? ['-ss', String(offset), '-i', audio, '-c:a', 'aac'] : []),
      '-c:v', 'libx264', '-crf', '14', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', join(out, label + '.mp4'),
    ], { input: Buffer.concat(images), stdio: ['pipe', 'ignore', 'inherit'] })
    console.log(label)
  }
} finally {
  await browser.close()
}
copyFileSync(new URL('./speech-smile.html', import.meta.url), join(out, 'index.html'))
