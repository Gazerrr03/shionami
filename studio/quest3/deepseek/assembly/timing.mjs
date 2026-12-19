// V5's body take already has beats for looking, blinking and replying.
import assert from 'node:assert/strict'
import { readFile, writeFile } from 'node:fs/promises'
import { composeDeepSeekFace, expandHeadV2, headV3Targets } from '../../../../src/game/deepseek-face.ts'

const [source, output] = process.argv.slice(2)
const { names, frames } = JSON.parse(await readFile(source))
assert.equal(frames.length, 1028)
const motion = frames.map(([row, ...camera], i) => {
  const take = Object.fromEntries(names.map((name, j) => [name, row[j]]))
  const pose = expandHeadV2(take)
  // The 720-frame listening take has already eased surprise out during a
  // blink. Undo only that compensation before handing the lids to V3.
  if (i < 720) {
    for (const side of ['L', 'R']) {
      const room = 1 - pose['Blink.' + side]
      pose['Lid.Wide.' + side] = room > 1e-5 ? pose['Lid.Wide.' + side] / room : 0
    }
  }
  const current = composeDeepSeekFace(pose)
  return [Object.fromEntries(Object.keys(headV3Targets).map(k => [k, current[k]])), ...camera]
})
await writeFile(output, JSON.stringify(motion))
