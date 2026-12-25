import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'
import { checkSkill, occupied, performanceTake, samplePerformance } from '../../../../src/game/performance.mjs'
import { composeDeepSeekFace } from '../../../../src/game/deepseek-face.ts'

const fps = 24
const ffmpeg = resolve(import.meta.dirname, '../../../../scripts/ffmpeg.sh')

// Append exact beat samples for stills. The movie always runs at the same
// clock rate, even when a beat falls between frames.
export function previewPlan(skill) {
  const [short, long] = checkSkill(skill).duration
  const duration = (short + long) / 2
  const count = Math.ceil(fps * duration)
  const phases = Array.from({ length: count }, (_, i) => i / (fps * duration))
  phases.push(...skill.beats.map(([phase]) => phase))
  const takes = [...new Set(skill.strength)].map(amount => {
    const take = performanceTake(skill, amount, duration)
    return { strength: take.strength, samples: phases.map(phase => samplePerformance(skill, phase, take.strength)) }
  })
  const omitted = occupied(skill).filter(region => ['hair', 'fins'].includes(region))
  return { id: skill.id, version: skill.version, duration, fps, count, phases, size: 384, views: [-36, 0, 36], takes, omitted }
}

async function assemble(plan, frames, out) {
  const { size, views } = plan
  const bar = 30, width = size * views.length, height = (size + bar) * plan.takes.length
  for (const [i, phase] of plan.phases.entries()) {
    const tiles = []
    for (const [row, { strength }] of plan.takes.entries()) {
      for (const [column, angle] of views.entries()) {
        const left = column * size, top = row * (size + bar)
        const label = `${strength}×   /   ${angle}°   /   ${(phase * plan.duration).toFixed(2)} s`
        const svg = `<svg width="${size}" height="${bar}"><text x="50%" y="21" text-anchor="middle"
          font-family="sans-serif" font-size="16" fill="#334864">${label}</text></svg>`
        tiles.push({ input: join(frames, `${row}-${column}-${i}.png`), left, top },
          { input: Buffer.from(svg), left, top: top + size })
      }
    }
    const path = i < plan.count ? join(frames, i + '.png') : join(out, 'beat-' + (i - plan.count + 1) + '.png')
    await sharp({ create: { width, height, channels: 3, background: '#f6f8fc' } }).composite(tiles).png().toFile(path)
  }
  execFileSync(ffmpeg, [
    '-nostdin', '-v', 'error', '-xerror', '-framerate', String(fps), '-i', join(frames, '%d.png'),
    '-c:v', 'libx264', '-crf', '15', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', join(out, 'preview.mp4'),
  ], { stdio: 'inherit' })
}

// Render only the face, without speech, automatic blink or camera-specific adjustments.
export async function preview(skill, model, out) {
  const plan = previewPlan(skill)
  const mixer = new URL('../../../../src/game/deepseek-performance.ts', import.meta.url)
  if (!existsSync(mixer)) throw Error('面部预览需要 #8 的 src/game/deepseek-performance.ts。')
  const { layerFace } = await import(mixer)
  for (const take of plan.takes) {
    take.weights = take.samples.map(a => composeDeepSeekFace(layerFace({}, a, true)))
  }
  if (!plan.takes.some(t => t.weights.some(w => Object.values(w).some(Boolean))))
    throw Error('表演没有可预览的面部动作。')
  if (!/\.(blend|glb)$/i.test(model)) throw Error('Expected Head V3 .blend or .glb')
  plan.modelSHA256 = createHash('sha256').update(readFileSync(model)).digest('hex')
  const mac = '/Applications/Blender.app/Contents/MacOS/Blender'
  const blender = process.env.BLENDER || (existsSync(mac) ? mac : 'blender')
  execFileSync(ffmpeg, ['-version'], { stdio: ['ignore', 'ignore', 'inherit'] })
  mkdirSync(dirname(out), { recursive: true })
  mkdirSync(out)
  const frames = join(out, 'frames')
  mkdirSync(frames)
  writeFileSync(join(out, 'preview.json'), JSON.stringify(plan) + '\n')
  if (plan.omitted.length) console.warn('面部样片未演示', plan.omitted.join(', '))
  execFileSync(blender, ['-b', '-q', '--factory-startup', '--disable-autoexec', '--python-exit-code', '1',
    '-P', join(import.meta.dirname, 'render.py'), '--', resolve(model), resolve(out)], { stdio: 'inherit' })
  await assemble(plan, frames, out)
  rmSync(frames, { recursive: true })
  console.log(join(out, 'preview.mp4'))
  return plan
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [score, model, out] = process.argv.slice(2)
  if (!out) throw Error('preview.mjs SCORE.json MODEL.blend|MODEL.glb NEW_DIR')
  await preview(JSON.parse(readFileSync(score, 'utf8')), model, out)
}
