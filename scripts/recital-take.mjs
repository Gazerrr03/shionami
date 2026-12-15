// Time the two lines and the change of camera around the in-game performance.
// Blender receives ordinary animation curves. It does not run the JS rig.
import { mkdirSync, writeFileSync } from 'node:fs'
import { Vector3 } from 'three'
import { Body } from '../src/game/body.ts'
import { Guitar, instrument } from '../src/game/guitar.ts'
import { score } from '../src/game/recital.ts'
import { sofa } from '../src/game/tea.ts'
import { ambience } from './ambience.mjs'
import { windowLines, soundtrack, motion } from './film.mjs'
import { source } from './rex/format.mjs'

const fps = 24,
  start = 44
const notes = score.map((n) => ({
  frame: Math.round(n.time * fps) + start,
  bar: n.bar,
  fret: n.fret,
  string: n.string,
}))
const finish = notes.at(-1).frame,
  cut = finish + 74,
  count = cut + 73
const audio = soundtrack(
  [
    { frame: 13, line: windowLines[0] },
    { frame: finish + 23, line: windowLines[1] },
  ],
  fps,
)
const model = await source('deepseek'),
  house = await source('house')
const body = new Body(model)
const guitar = house.getObjectByName('Guitar')
const song = (body.guitar = new Guitar()),
  place = instrument(house, model)
const viewer = new Vector3(...sofa.feet)
viewer.y += 1.532 - sofa.drop
model.position.fromArray(sofa.partner)
model.rotation.y = sofa.facing
const curves = motion(model)
const random = Math.random
let seed = 309
Math.random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
for (let frame = -24; frame <= count; frame++) {
  if (frame === 4 || frame === cut + 42) body.acknowledge()
  if (frame === cut - 8) body.notice(new Vector3(-0.865, 5.08, 3.788), 'mentioned')
  body.mood = frame < 46 || frame > finish - 10 || (frame >= 235 && frame < 276) ? 'smile' : 'soft'
  audio.speak(body, frame)
  for (let i = 2; i >= 0; i--) {
    song.time = Math.max(0, (frame - start - i / 3) / fps)
    body.update(1 / fps / 3, viewer)
  }
  if (frame < 1) continue
  place(song)
  model.traverse(curves.sample)
  curves.sample(guitar)
}
Math.random = random
const tracks = curves.finish()
mkdirSync('.work', { recursive: true })
const data = {
  fps,
  count,
  cut,
  notes,
  start,
  tracks,
  voices: audio.voices,
  music: { frame: start, path: '.work/recital.wav', name: '给窗留一条缝', gain: 0.78 },
  ambience: ambience({ count, cut, door: 0, fps, path: '.work/window.wav', breeze: 338 }),
}
writeFileSync('.work/window.json', JSON.stringify(data))
console.log(
  'Window',
  count + ' frames',
  Object.keys(tracks).length + ' pivots',
  notes.length + ' notes',
  audio.voices.length + ' lines',
)
