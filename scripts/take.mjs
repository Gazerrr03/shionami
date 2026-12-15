// Sample the same expressions and joints the player sees. No second animation rig.
import { mkdirSync, writeFileSync } from 'node:fs'
import { Vector3 } from 'three'
import { motion, vector, soundtrack } from './film.mjs'
import { Body } from '../src/game/body.ts'
import { Tea, sofa } from '../src/game/tea.ts'
import { followHands } from '../src/world/mug.ts'
import { steam } from '../src/world/steam.ts'
import { locations, reactions } from '../src/game/home.ts'
import { source } from './rex/format.mjs'
import { ambience } from './ambience.mjs'

const fps = 24
const mist = steam(),
  cup = mist.mesh.geometry
const warmth = { frames: [], triangles: [...cup.index.array], alpha: [] }
for (let i = 0; i < cup.attributes.color.count; i++) warmth.alpha.push(cup.attributes.color.getW(i))
const pt = new Vector3()
const model = await source('deepseek'),
  house = await source('house')
const body = new Body(model),
  adjust = followHands(house, model)
const viewer = new Vector3()
const door = 73,
  tea = door + 176,
  cut = tea + 338,
  count = cut + 200
const voices = [
  { frame: door + 8, line: { text: locations.room.line, mood: 'soft' } },
  { frame: door + 117, line: reactions.pat },
  { frame: tea + 10, line: reactions.tea },
  { frame: cut + 12, line: { text: locations.deck.line, mood: 'soft' } },
]
const audio = soundtrack(voices, fps)
const { sample, finish } = motion(model)
function place({ partner, feet, drop = 0, facing }) {
  viewer.set(...feet)
  viewer.y += 1.532 - drop
  model.position.set(...partner)
  model.rotation.y = facing ?? Math.atan2(viewer.x - model.position.x, viewer.z - model.position.z)
}
place(locations.room)
let seed = 181
const random = Math.random
Math.random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
for (let f = 1; f <= count; f++) {
  if (f === door) body.react('wave')
  if (f === door + 110) body.react('pat')
  if (f === tea) {
    place(sofa)
    body.tea = new Tea()
    body.react('tea')
  }
  if (f === cut) {
    body.tea = undefined
    place(locations.deck)
    body.react('chime')
  }
  if (f === cut + 41) body.view = 'rail'
  body.listening =
    (f >= door + 66 && f < door + 105) || (f >= tea + 97 && f < tea + 121) || f >= cut + 160
  if (f === door + 83 || f === tea + 106 || f === cut + 181) body.acknowledge()
  audio.speak(body, f)
  body.mood = (f >= door + 110 && f < door + 166) || (f >= tea + 270 && f < cut) ? 'smile' : 'soft'
  for (let i = 0; i < 3; i++) body.update(1 / fps / 3, viewer)
  adjust(body)
  model.traverse(sample)
  const mug = house.getObjectByName('BlueMug')
  sample(mug)
  if (body.tea && ((f - tea) % 4 === 0 || f === cut - 1)) {
    mist.update(mug, f / fps, body.tea.sip)
    const points = []
    const top = pt.set(0, 0.111, 0).applyQuaternion(mug.quaternion).add(mug.position).clone()
    for (let j = 0; j < cup.attributes.position.count; j++) {
      pt.fromBufferAttribute(cup.attributes.position, j)
      if (!mist.mesh.visible) pt.set(0, 0, 0)
      points.push(vector(pt.add(top)).map((n) => +n.toFixed(6)))
    }
    warmth.frames.push([f, points])
  }
}
Math.random = random
const tracks = finish()
mkdirSync('.work', { recursive: true })
writeFileSync(
  '.work/take.json',
  JSON.stringify({
    count,
    fps,
    cut,
    door,
    tea,
    tracks,
    warmth,
    ambience: ambience({ count, cut, door, fps }),
    voices: audio.voices,
    room: locations.room.feet,
    deck: locations.deck.feet,
    sofa: sofa.feet,
  }),
)
console.log('Evening', count + ' frames', Object.keys(tracks).length + ' pivots')
