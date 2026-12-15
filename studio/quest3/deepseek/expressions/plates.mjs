// Rehearsal only. Contact sheets are evidence for a human, never approval.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import sharp from 'sharp'
import { composeDeepSeekFace } from '../../../../src/game/deepseek-face.ts'
import { layerFace } from '../../../../src/game/deepseek-performance.ts'
import { checkSkill, samplePerformance } from '../../../../src/game/performance.mjs'
import { revision } from '../../../../src/game/expression-library.mjs'

const [library, model, dest] = process.argv.slice(2)
if (!dest) throw Error('plates.mjs LIBRARY.json Head.blend NEW_DIRECTORY')
const catalog = JSON.parse(readFileSync(library, 'utf8'))
const out = resolve(dest)
mkdirSync(out)
mkdirSync(join(out, 'frames'))
const plan = {
  modelSHA256: createHash('sha256').update(readFileSync(model)).digest('hex'),
  scope: 'Head only. Rows: low, medium, high, vowel, blink. Columns: front, turn, profile.',
  size: 384, views: [0, 36, 90], takes: [],
}
for (const skill of catalog.skills) {
  checkSkill(skill)
  const [lo, hi] = skill.strength
  const mid = (lo + hi) / 2
  const phase = skill.beats[Math.floor(skill.beats.length / 2)][0]
  const weights = [lo, mid, hi, mid, mid].map((strength, i) => {
    const blink = i === 4 ? 1 : 0
    const pose = layerFace({ 'Blink.L': blink, 'Blink.R': blink }, samplePerformance(skill, phase, strength), true)
    return composeDeepSeekFace(pose, i === 3 ? { open: .78, round: .53 } : undefined)
  })
  plan.takes.push({ id: skill.id, version: skill.version, revision: revision(skill), phase, weights })
}
writeFileSync(join(out,'preview.json'), JSON.stringify(plan, null, 2))
execFileSync(process.env.BLENDER || 'blender', [
  '-b', '--factory-startup', '--disable-autoexec', '--python-exit-code', '1',
  '-P', join(import.meta.dirname, 'render.py'), '--', resolve(model), out,
], { stdio: 'inherit' })
for (const [row, take] of plan.takes.entries()) {
  const tiles = take.weights.flatMap((_, i) => plan.views.map((_, col) => ({
    input: join(out, 'frames', `${row}-${col}-${i}.png`), left: col * plan.size, top: i * plan.size,
  })))
  await sharp({ create: { width: plan.size * plan.views.length, height: plan.size * take.weights.length, channels: 3, background: '#ffffff' } })
    .composite(tiles).png().toFile(join(out, `${take.id}-v${take.version}.png`))
}
