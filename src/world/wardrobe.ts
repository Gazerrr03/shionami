// This module is a lazy chunk. The core game has no VRM dependency at startup.
import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { VRMLoaderPlugin, VRMUtils, type VRM, type VRMHumanBoneName } from '@pixiv/three-vrm'
import { restArm } from '../game/arms'
import type { Stage } from './stage'

export type Costume = {
  update: (dt: number) => void
  remove: () => void
  point: (name: string) => T.Object3D | undefined
}

export async function fit(world: Stage, file: File): Promise<Costume> {
  if (file.size > 48 * 1024 ** 2) throw Error('请选择小于 48 MB 的 VRM 1.0 模型')
  const bytes = await file.arrayBuffer()
  const header = new DataView(bytes)
  if (header.byteLength < 24 || header.getUint32(0, true) !== 0x46546c67)
    throw Error('需要 VRM 1.0 格式的模型')
  const json = JSON.parse(new TextDecoder().decode(new Uint8Array(bytes, 20, header.getUint32(12, true))))
  if (json.extensions?.VRMC_vrm?.specVersion !== '1.0') throw Error('目前支持 VRM 1.0 格式')
  for (const item of [...(json.buffers ?? []), ...(json.images ?? [])]) {
    if (item.uri && !item.uri.startsWith('data:')) throw Error('请使用贴图已嵌入的单文件模型')
  }
  const manager = new T.LoadingManager()
  manager.setURLModifier((url) => {
    if (!/^(blob:|data:)/.test(url)) throw Error('拒绝载入外部文件')
    return url
  })
  const loader = new GLTFLoader(manager).register((parser) => new VRMLoaderPlugin(parser))
  const result = await loader.parseAsync(bytes, '')
  const vrm: VRM = result.userData.vrm
  if (!vrm?.humanoid) throw Error('未找到人物骨骼')
  const { actor, scene, night } = world
  const native = actor.getObjectByName('DeepSeek')!
  const get = (key: string) => native.getObjectByName(key)!
  const joint = (name: VRMHumanBoneName) => vrm.humanoid.getNormalizedBoneNode(name)
  const height = joint('head')!.getWorldPosition(new T.Vector3()).y
  if (!Number.isFinite(height) || height < 0.03) throw Error('模型头部高度不正确')
  const scale = 1.485 / height
  vrm.scene.scale.setScalar(scale)
  const tracks: (() => void)[] = []
  const points = new Map<string, T.Object3D>()
  function link(src: string, key: VRMHumanBoneName, before?: T.Quaternion, after?: T.Quaternion) {
    const dst = joint(key),
      source = get(src)
    if (!dst) return
    points.set(src, dst)
    const tail = after?.clone().invert()
    tracks.push(() => {
      const rot = dst.quaternion.copy(source.quaternion)
      if (before) rot.premultiply(before)
      if (tail) rot.multiply(tail)
    })
  }
  link('Hips', 'hips')
  link('Spine', 'spine')
  link('Chest', 'chest')
  link('Neck', 'neck')
  link('Head', 'head')
  for (const s of [-1, 1]) {
    const side = s > 0 ? 'left' : 'right',
      id = s > 0 ? 'R' : 'L'
    const [arm, forearm, hand] = restArm(s, get('Lower' + id).position, get('Hand' + id).position)
    link('Upper' + id, (side + 'UpperArm') as VRMHumanBoneName, undefined, arm)
    link('Lower' + id, (side + 'LowerArm') as VRMHumanBoneName, arm, forearm)
    link('Hand' + id, (side + 'Hand') as VRMHumanBoneName, forearm, hand)
    link('Thigh' + id, (side + 'UpperLeg') as VRMHumanBoneName)
    link('Calf' + id, (side + 'LowerLeg') as VRMHumanBoneName)
    link('Shoe' + id, (side + 'Foot') as VRMHumanBoneName)
  }
  const root = joint('hips')!,
    hip = root.position.clone(),
    hips = get('Hips')
  const expression = vrm.expressionManager
  const shape = (part: string, name: string, key: string) => {
    const mesh = get(part) as T.Mesh
    const index = mesh.morphTargetDictionary![name]
    if (expression?.getExpression(key))
      tracks.push(() => expression.setValue(key, mesh.morphTargetInfluences![index]))
  }
  shape('Voice', 'aa', 'aa')
  shape('Voice', 'oh', 'oh')
  shape('Voice', 'smile', 'happy')
  shape('Voice', 'sad', 'sad')
  if (expression?.getExpression('blinkLeft') && expression.getExpression('blinkRight')) {
    shape('LidsR', 'blink', 'blinkLeft')
    shape('LidsL', 'blink', 'blinkRight')
  } else shape('LidsL', 'blink', 'blink')
  const sky = new T.HemisphereLight(0xfff7ef, 0xd8cde2, 2)
  const key = new T.DirectionalLight(0xffe6ce, 1.41)
  key.position.set(-4, 3, 4)
  scene.add(sky, key)
  actor.add(vrm.scene)
  native.visible = false
  world.glass.costume(true)
  const update = (dt: number) => {
    for (const run of tracks) run()
    root.position.copy(hip)
    root.position.x += hips.position.x / scale
    root.position.y += (hips.position.y - 0.876) / scale
    key.intensity = 1.41 - 0.74 * night.value
    sky.intensity = 2 - 0.42 * night.value
    vrm.update(dt)
  }
  update(0)
  return {
    update,
    point: (name) => points.get(name),
    remove() {
      scene.remove(sky, key)
      actor.remove(vrm.scene)
      VRMUtils.deepDispose(vrm.scene)
      world.glass.costume(false)
      native.visible = true
    },
  }
}
