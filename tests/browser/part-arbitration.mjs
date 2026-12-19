// Fixed inputs, production stage/rig, no chat, account, device or save.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdir, writeFile } from 'node:fs/promises'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'
import poses from '../../studio/quest3/deepseek/face/v4-poses.json' with { type: 'json' }
import draft from '../../studio/quest3/deepseek/expressions/remembered.json' with { type: 'json' }

const out = '.work/parts'
const fps = 24
const frames = 120
await mkdir(out, { recursive: true })
const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false } })
let browser
try {
  await server.listen()
  browser = await chromium.launch({ channel: 'chrome', args: ['--ignore-gpu-blocklist', '--enable-webgl'] })
  const page = await browser.newPage()
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.route(server.resolvedUrls.local[0], route => route.fulfill({ contentType: 'text/html', body: '<canvas></canvas>' }))
  await page.goto(server.resolvedUrls.local[0])
  await page.evaluate(async ({ fps, draft, pose }) => {
    const { stage } = await import('/src/world/stage.ts')
    const { PartArbitration, finRoll } = await import('/src/game/part-arbitration.ts')
    const { DeepSeekPerformance, layerFace } = await import('/src/game/deepseek-performance.ts')
    const canvas = document.querySelector('canvas')
    const { renderer, camera, actor } = await stage(canvas)
    const w = 448, h = 320
    renderer.setPixelRatio(1)
    renderer.setSize(w, h)
    renderer.setClearColor(0xe3ecf3)
    camera.position.set(0, 1.48, .87)
    camera.fov = 23
    camera.aspect = w / h
    camera.updateProjectionMatrix()
    camera.updateWorldMatrix(true, false)
    const sheet = document.createElement('canvas')
    sheet.width = w * 3
    sheet.height = (h + 40) * 2
    const ctx = sheet.getContext('2d')
    // Share one loaded rig, but advance each panel's springs independently.
    const { bindHair } = await import('/src/game/deepseek-hair.ts')
    const panels = [
      ['神态 + 短反应', false, 0, 0],
      ['加入眨眼', true, 0, 0],
      ['加入语音', false, 1.4, 0],
      ['加入摸头', false, 0, 1.4],
      ['全部 · 先松手', true, 1.4, .75],
      ['全部 · 先停语音', true, .75, 1.4],
    ].map(([label, blink, voice, pat]) => {
      const player = new DeepSeekPerformance()
      if (!player.rehearse(draft)) throw Error('Rehearsal failed')
      return { label, blink, voice, pat, player, parts: new PartArbitration(), hair: bindHair(actor.bones), open: 0 }
    })
    window.frame = i => {
      const interrupt = i >= 60
      const t = (i % 60) / fps, dt = t ? 1 / fps : 0
      const pulse = at => Math.max(0, 1 - Math.abs(t - at) * 10)
      const fade = Math.min(1, Math.max(0, (1.75 - t) / .35))
      const rows = panels.map((p, index) => {
        if (i === 60) {
          p.hair.reset()
          p.parts.reset()
          p.player.rehearse(draft)
          p.open = 0
        }
        if (i === 72 && index !== 0) p.player.release()
        const accent = p.player.step(dt)
        const blink = p.blink ? Math.max(pulse(.5), pulse(2)) : 0
        const pat = Math.max(0, Math.min(1, (t - .25) / .16, (p.pat - t) / .25))
        const speaking = t >= .25 && t < p.voice
        const amplitude = speaking ? .9 * Math.sin((t - .25) * Math.PI * 4) ** 2 : 0
        p.open += (amplitude - p.open) * (1 - Math.exp(-32 * dt))
        const base = Object.fromEntries(Object.entries(pose).map(([key, v]) => [key, v * fade]))
        const input = layerFace({ ...base, 'Lip.Smile.L': .22, 'Lip.Smile.R': .22,
          'Blink.L': pat, 'Blink.R': pat }, accent, false)
        const face = p.parts.face(dt, input, blink, { active: speaking, open: p.open, round: .2 })
        const hair = p.parts.hair(accent, pat, p.player.releasing)
        actor.hair = p.hair
        actor.elapsed = t - dt
        actor.animate(dt, 0, 0, 0, false, pat, hair)
        actor.face.write(face)
        renderer.render(actor, camera)
        const x = index % 3 * w, y = Math.floor(index / 3) * (h + 40)
        ctx.drawImage(canvas, x, y)
        const pixels = ctx.getImageData(x + w / 2, y, 1, h).data
        if (!pixels.some((v, i) => i % 4 === 0 && v < 160)) throw Error('Empty actor frame ' + i)
        ctx.fillStyle = '#17334b'
        ctx.fillRect(x, y + h, w, 40)
        ctx.fillStyle = 'white'
        ctx.font = '18px sans-serif'
        const label = interrupt ? (index ? '中断 · ' : '继续 · ') + p.label : p.label
        ctx.fillText(label, x + 16, y + h + 26)
        ctx.font = '16px monospace'
        ctx.fillText(t.toFixed(2) + ' s', x + w - 88, y + h + 26)
        return { label, t, blink, pat, speaking, open: p.open, releasing: p.player.releasing, accent, hair, input, face,
          finTarget: finRoll(1, hair, pat), finBone: actor.bones.FinL.quaternion.toArray() }
      })
      return { rows, image: sheet.toDataURL().split(',')[1] }
    }
  }, { fps, draft, pose: poses.A4_shy_happy })
  const trace = []
  for (let i = 0; i < frames; i++) {
    const { rows, image } = await page.evaluate(i => window.frame(i), i)
    trace.push(rows)
    await writeFile(out + '/' + i + '.png', Buffer.from(image, 'base64'))
  }
  assert.deepEqual(errors, [])
  assert.deepEqual(trace[12][0].face, trace[12][1].face)
  assert.equal(trace[12][4].finTarget, -.32)
  assert.equal(trace[21][4].face['Blink.L'], 0)
  assert.equal(trace[21][5].face['Blink.L'], 1)
  assert.equal(trace[21][4].face['Lip.Smile.L'], trace[21][5].face['Lip.Smile.L'])
  assert.ok(trace[21][4].face['Lip.Open'] > .6 && trace[21][5].face['Lip.Open'] === 0)
  assert.equal(trace[75][4].hair.fins, 0)
  assert.equal(trace[48][1].face['Blink.L'], 1)
  assert.ok(trace[81][0].face['Lip.Smile.L'] > .7)
  assert.equal(trace[81][4].face['Lip.Smile.L'], .22)
  assert.deepEqual(trace.at(-1)[0].face, trace.at(-1)[5].face)
  await writeFile(out + '/trace.json', JSON.stringify(trace) + '\n')
  execFileSync('scripts/ffmpeg.sh', ['-v', 'error', '-y', '-framerate', String(fps), '-i', out + '/%d.png',
    '-frames:v', String(frames), '-c:v', 'libx264', '-crf', '19', '-pix_fmt', 'yuv420p', '-movflags', '+faststart',
    out + '/compare.mp4'])
} finally {
  await browser?.close()
  await server.close()
}
