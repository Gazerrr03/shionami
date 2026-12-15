import { readFile, writeFile } from 'node:fs/promises'
import { AnimationMixer, LoopOnce } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { HairMotion, detailBone } from '../../../../src/game/deepseek-hair.ts'

globalThis.self = globalThis
globalThis.createImageBitmap = async () => ({ width: 1, height: 1 })
const bytes = await readFile(process.argv[2])
const { scene, animations } = await new GLTFLoader().parseAsync(
  bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '')
const mixer = new AnimationMixer(scene)
const frames = []
const head = scene.getObjectByName('Face').skeleton.bones.find(b => b.name === 'Head')
for (const clip of animations) {
  const action = mixer.clipAction(clip).setLoop(LoopOnce, 1)
  action.clampWhenFinished = true
  action.play()
  const motion = new HairMotion()
  const channels = Object.entries(motion.channels).filter(([name]) => detailBone.test(name))
  for (let i = 0; i < Math.round(clip.duration * 24) * 3; i++) {
    mixer.setTime(i / 72)
    motion.step(head, 1 / 72)
    if (i % 3 === 0) frames.push(Object.fromEntries(channels.map(([name, s]) => [name, [s.pitch, s.roll]])))
  }
  mixer.stopAllAction()
}
if (frames.length !== 1028) throw Error('Expected the four assembled clips')
await writeFile(process.argv[3], JSON.stringify(frames))
