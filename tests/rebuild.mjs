// Rebuild the original GLBs and the shipped meshes without opening or saving
// the artist's .blend files. Test copies live outside studio/ and public/.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { resolve, join } from 'node:path'
import { source } from '../scripts/rex/format.mjs'
import { levels } from '../src/world/display.ts'

const blender = process.env.BLENDER || '/Applications/Blender.app/Contents/MacOS/Blender'
const sha = (path) => createHash('sha256').update(readFileSync(path)).digest('hex')
const models = { house: 'build', deepseek: 'deepseek' }
const report = {
  blender: execFileSync(blender, ['--version'], { encoding: 'utf8' }).split('\n')[0],
  inputs: ['studio/*.py', 'studio/art', 'src/game/layout.json'],
  rawGLB: {},
}
mkdirSync('.work', { recursive: true })
const cwd = mkdtempSync(resolve('.work', 'unpacked-'))
try {
  for (const file of [
    ...readdirSync('studio')
      .filter((f) => f.endsWith('.py'))
      .map((f) => 'studio/' + f),
    ...report.inputs.slice(1),
  ]) {
    cpSync(file, join(cwd, file), { recursive: true })
  }
  const run = (tool, args) => execFileSync(tool, args, { cwd, stdio: 'inherit' })
  for (const module of Object.values(models)) {
    run(blender, [
      '-b',
      '--factory-startup',
      '--python-exit-code',
      '1',
      '-t',
      '4',
      '-P',
      'studio/' + module + '.py',
      '--',
      'final',
    ])
  }
  run(process.execPath, [resolve('scripts/pack.mjs')])
  for (const name of Object.keys(models)) {
    const raw = '.work/' + name + '.glb',
      file = 'public/models/' + name + '.glb'
    const original = existsSync(raw) ? sha(raw) : undefined
    const clean = sha(join(cwd, raw))
    if (original) assert.equal(original, clean, name + ' raw export changed')
    const runtime = sha(file)
    assert.equal(sha(join(cwd, file)), runtime, name + ' is out of date or built with different tools')
    const group = await source(name)
    const detail = levels(group)
    function triangles(light) {
      detail(light)
      let count = 0
      group.traverse((node) => {
        if (node.isMesh) count += node.geometry.index.count / 3
      })
      return count
    }
    report.rawGLB[name] = {
      original,
      clean,
      runtime: {
        sha256: runtime,
        high: triangles(false),
        light: triangles(true),
        bytes: readFileSync(file).length,
      },
    }
  }
  mkdirSync('output/qa', { recursive: true })
  const text = JSON.stringify(report, null, 2) + '\n'
  writeFileSync('output/qa/rebuild.json', text)
  console.log(text)
} finally {
  rmSync(cwd, { recursive: true, force: true })
}
