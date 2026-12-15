import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { AnimationMixer, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { VRMLoaderPlugin } from '@pixiv/three-vrm'
import {
  VRMAnimationLoaderPlugin,
  createVRMAnimationClip,
  VRMLookAtQuaternionProxy,
} from '@pixiv/three-vrm-animation'
import { validateBytes } from 'gltf-validator'

const zip = 'output/rex/DeepSeek.zip'
const load = (name) => readFileSync('output/rex/DeepSeek/' + name)
const payload = (name) => {
  const b = load(name)
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)
}
const head = (name) => {
  const data = load(name)
  return JSON.parse(data.subarray(20, 20 + data.readUInt32LE(12)))
}
const manifest = JSON.parse(load('avatar.json'))

test('the packed manifest resolves every referenced file at the root', async () => {
  execFileSync('unzip', ['-tq', zip])
  const names = execFileSync('unzip', ['-Z1', zip], { encoding: 'utf8' }).trim().split('\n')
  const expected = [
    'avatar.json',
    manifest.vrm,
    manifest.vrma_idle,
    ...manifest.gestures.map((g) => g.vrma),
    manifest.backgrounds[0].glb,
  ]
  assert.deepEqual(names.sort(), expected.sort())
  for (const name of expected.filter((n) => n !== 'avatar.json')) {
    const result = await validateBytes(new Uint8Array(load(name)))
    assert.equal(result.issues.numErrors + result.issues.numWarnings, 0, name)
    const header = head(name)
    for (const resource of [...(header.images || []), ...(header.buffers || [])]) assert.ok(!resource.uri)
  }
  const glb = head(manifest.backgrounds[0].glb)
  const features = head(manifest.vrm).meshes.find((mesh) => mesh.name === 'Voice').extras.targetNames
  for (const name of ['aa', 'oh', 'smile', 'sad']) assert.ok(features.includes(name))
  assert.ok(glb.nodes.some((n) => n.name === 'Shionami-navmesh'))
  assert.ok(glb.images.length >= 2)
})
test('VRM 1.0 loads with its expressions and can perform every VRMA', async () => {
  const loader = new GLTFLoader()
    .register((p) => new VRMLoaderPlugin(p))
    .register((p) => new VRMAnimationLoaderPlugin(p))
  const {
    userData: { vrm },
  } = await loader.parseAsync(payload(manifest.vrm), '')
  assert.equal(vrm.meta.metaVersion, '1')
  assert.equal(Object.keys(vrm.humanoid.humanBones).length, 51)
  const proxy = new VRMLookAtQuaternionProxy(vrm.lookAt)
  proxy.name = 'DeepSeek_LookAt'
  vrm.scene.add(proxy)
  for (const key of ['aa', 'oh', 'happy', 'sad', 'blink', 'blinkRight', 'blinkLeft']) {
    assert.ok(vrm.expressionManager.getExpression(key), key)
  }
  const mixer = new AnimationMixer(vrm.scene)
  for (const name of [manifest.vrma_idle, ...manifest.gestures.map((g) => g.vrma)]) {
    const data = await loader.parseAsync(payload(name), '')
    const clip = createVRMAnimationClip(data.userData.vrmAnimations[0], vrm)
    assert.ok(clip.duration > 1.5 && clip.tracks.length >= 9)
    mixer.stopAllAction()
    mixer.clipAction(clip).play()
    mixer.setTime(0.86)
    vrm.update(0.05)
    vrm.scene.updateMatrixWorld(true)
    const wrist = vrm.humanoid.getRawBoneNode('rightHand').getWorldPosition(new Vector3())
    assert.ok(name === 'wave.vrma' ? wrist.y > 1.35 : wrist.y < 0.89)
    assert.equal(vrm.expressionManager.getValue('blink'), name === 'pat.vrma' ? 1 : 0)
  }
})
