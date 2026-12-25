// Local publishing command. Never mount this as an HTTP route.
import { readFile, realpath, rename, rm, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { randomUUID } from 'node:crypto'
import { validateBytes } from 'gltf-validator'
import { MeshBasicMaterial } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { DeepSeek } from '../src/game/deepseek.ts'
import { faceTargets } from '../src/game/deepseek-face.ts'
import { readMotions } from './motions.mjs'
import { avatarPath, publishedAvatar } from './avatar.mjs'
import { publicSelection } from './project.mjs'

export async function validateAvatar(bytes) {
  const { issues } = await validateBytes(bytes)
  if (issues.numErrors) throw Error(issues.messages.find((m) => m.severity === 0)?.message || 'Invalid GLB')
  const loader = new GLTFLoader()
  // Only allow embedded resources. Bind the actual game skeleton, animation
  // and face controls without requiring a window, image decoder or GPU.
  loader.register((parser) => {
    if ([...parser.json.buffers, ...(parser.json.images ?? [])].some((x) => x.uri))
      throw Error('请把贴图和网格一起打包到 GLB。')
    return { name: 'offline-materials', loadMaterial: async () => new MeshBasicMaterial() }
  })
  const gltf = await loader.parseAsync(
    bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
    '',
  )
  for (const mesh of ['Body', 'Face', 'Head_|_Line', 'Tail', 'Hairstyle']) {
    if (!gltf.scene.getObjectByName(mesh)?.isSkinnedMesh) throw Error('缺少蒙皮网格 ' + mesh)
  }
  const face = gltf.scene.getObjectByName('Face')
  for (const key of Object.keys(faceTargets)) {
    if (!Object.hasOwn(face.morphTargetDictionary ?? {}, key)) throw Error('缺少表情控制 ' + key)
  }
  for (const { clip } of readMotions().library.clips) {
    if (!gltf.animations.some((a) => a.name === clip)) throw Error('缺少动作 ' + clip)
  }
  await MeshoptDecoder.ready
  gltf.scene.traverse((node) => {
    if (Object.hasOwn(node.morphTargetDictionary ?? {}, '')) throw Error('缺少形变名称 ' + node.name)
    const alt = node.userData.lightIndex
    if (!alt) return
    const vertices = node.geometry.attributes.position.count
    if (
      !Number.isSafeInteger(alt.count) ||
      alt.count <= 0 ||
      alt.count % 3 ||
      alt.count > node.geometry.index.count
    )
      throw Error('轻量模式索引数量错误 ' + node.name)
    const indices = vertices < 65536 ? new Uint16Array(alt.count) : new Uint32Array(alt.count)
    MeshoptDecoder.decodeIndexBuffer(
      new Uint8Array(indices.buffer),
      indices.length,
      indices.BYTES_PER_ELEMENT,
      new Uint8Array(Buffer.from(alt.bytes, 'base64')),
    )
    if (indices.some((i) => i >= vertices)) throw Error('轻量模式索引越界 ' + node.name)
  })
  const actor = new DeepSeek(gltf, { value: 0 })
  actor.animate(1 / 60, 0, 0, 1, false, 0)
}

export async function publishAvatar(source, target = avatarPath) {
  const bytes = await readFile(source)
  await validateAvatar(bytes)
  if ((await realpath(dirname(target))) !== dirname(target)) throw Error('拒绝发布到重定向目录')
  const temp = target + '.' + randomUUID() + '.tmp'
  try {
    await writeFile(temp, bytes, { flag: 'wx' })
    await rename(temp, target)
  } finally {
    await rm(temp, { force: true })
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  if (process.argv.length !== 3) throw Error('用法 npm run avatar:publish -- <已验收的 GLB>')
  await publishAvatar(process.argv[2])
  console.log(publicSelection.mateId, publicSelection.avatar.url, await publishedAvatar.revision())
}
