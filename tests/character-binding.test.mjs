// Character binding regression for the shipped GLB.
//
// The game (DeepSeek/AvatarRig) and the lightweight clients (PetRig, reused by
// the phone stage) must parse the same skeleton, Face mesh and outline mesh,
// and drive Face + outline morphs through the same binding. Pure helper tests
// cannot catch a renamed node, a lost outline variant or a broken /game mount,
// so both real loading paths are exercised against the published avatar.glb.
//
// PetRig is browser code that imports `/game/...` root-absolute modules and
// loads the GLB over HTTP (GLTFLoader needs fetch). A tiny test-only resolve
// hook maps those prefixes onto the repository files; the real pet static
// server supplies the GLB, three.js and the same URL surface as the clients.
import assert from 'node:assert/strict'
import { register } from 'node:module'
import { test } from 'node:test'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Group, MeshBasicMaterial, Scene } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { publicSelection } from '../server/project.mjs'
import { DeepSeek } from '../src/game/deepseek.ts'
import { bindCharacterRig, CHARACTER_CLIPS } from '../shared/character-rig.js'
import { bindDeepSeekFace } from '../src/game/deepseek-face.ts'
import { createPetServer } from '../pet/server.mjs'
import { createConsoleServer } from '../server/mate-console.mjs'

// Three's GLTF image path reaches `self.URL` and FileLoader constructs
// ProgressEvent; Node has neither global. The GLB's painted textures fail to
// decode here with a warning, which is sufficient for geometry/morph/binding
// assertions (the game parse below replaces materials entirely).
if (!globalThis.self) globalThis.self = globalThis
if (!globalThis.ProgressEvent) {
  globalThis.ProgressEvent = class ProgressEvent extends Event {
    constructor(type, init = {}) {
      super(type)
      this.lengthComputable = Boolean(init.lengthComputable)
      this.loaded = init.loaded ?? 0
      this.total = init.total ?? 0
    }
  }
}

register(new URL('./character-binding-hook.mjs', import.meta.url))

// Three's FileLoader touches browser globals while decoding the (already
// unlit) materials. Replace materials wholesale, exactly like avatar.test.mjs,
// so the check never depends on native image decoding.
function parseGlb(bytes) {
  const loader = new GLTFLoader()
  loader.register(() => ({ name: 'no-images', loadMaterial: async () => new MeshBasicMaterial() }))
  return loader.parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length), '')
}

function morphWeight(mesh, key) {
  return mesh.morphTargetInfluences[mesh.morphTargetDictionary[key]]
}

// The same pose written through both bindings. It deliberately mixes eyes,
// speech, a held shape and an out-of-range value so slot mapping is exercised.
const POSE = {
  'Blink.L': 0.6,
  'Blink.R': 0.25,
  'Lip.Pinch': 0.75,
  'Lip.Smile.R': 0.8,
  'Jaw.Open': 0.4,
  'Cheek.Puff.L': 0.6,
  Blush: 0.9,
}

test('game and lightweight clients bind one skeleton, Face and outline from the shipped GLB', async (t) => {
  const bytes = await readFile(new URL('..' + publicSelection.avatar.url, import.meta.url))
  const gltf = await parseGlb(bytes)

  // The shared binding entry resolves the contract once from the parsed GLTF:
  // the exact 111/59/38 counts and the four named clips are the regression
  // baseline (counts are asserted, never hard-coded as a runtime gate).
  const core = bindCharacterRig(gltf, bindDeepSeekFace)
  assert.equal(Object.keys(core.bones).length, 111)
  assert.equal(Object.keys(core.face.morphTargetDictionary).length, 59)
  assert.equal(Object.keys(core.outline.morphTargetDictionary).length, 38)
  assert.deepEqual(Object.keys(core.clips).sort(), ['dance', 'idle', 'kick', 'run'])
  assert.equal(core.clips.idle.name, CHARACTER_CLIPS.idle)
  assert.equal(core.clips.dance.name, CHARACTER_CLIPS.dance)

  // --- game path: DeepSeek/AvatarRig construction and its hot replacement ---
  const actor = new DeepSeek(gltf, { value: 0 })
  const face = actor.getObjectByName('Face')
  const outline = actor.getObjectByName('Head_|_Line') ?? actor.getObjectByName('Head | Line')
  assert.ok(face?.isSkinnedMesh, 'game must find the skinned Face mesh')
  assert.ok(outline?.isSkinnedMesh, 'game must find the outline mesh under either name variant')
  assert.equal(Object.keys(face.morphTargetDictionary).length, 59)
  assert.equal(Object.keys(outline.morphTargetDictionary).length, 38)
  assert.equal(Object.keys(actor.bones).length, 111)
  assert.deepEqual(Object.keys(actor.bones).sort(), Object.keys(core.bones).sort(),
    'game uses the single shared bone contract')
  assert.ok(actor.bones.Head && actor.bones.Chest && actor.bones['SkirtFrontL'])

  // The game writes final composed weights; a direct write keeps this test
  // focused on slot discovery rather than the expression composer.
  actor.face.write(POSE)
  for (const [key, value] of Object.entries(POSE)) {
    assert.equal(morphWeight(face, key), value, `game Face slot ${key}`)
    if (key in outline.morphTargetDictionary) {
      assert.equal(morphWeight(outline, key), value, `game outline slot ${key}`)
    }
  }

  // --- lightweight path: the real PetRig.load used by pet/ and mobile/ ---
  const server = await createPetServer({ roomUrl: 'http://127.0.0.1:1' })
  t.after(() => server.close())
  const { PetRig } = await import('../shared/rig.js')
  const rig = new PetRig({ scene: new Scene(), camera: {} })
  await rig.load(server.url + 'model/avatar.glb')

  assert.equal(rig.bones.size, 111)
  assert.equal(Object.keys(rig.boneMap).length, 111)
  assert.ok(rig.bone('Head') && rig.bone('Chest') && rig.bone('SkirtFrontL'))
  assert.equal(rig.clips.size, 4)
  assert.ok(rig.face?.morphTargetDictionary, 'pet must find Face')
  assert.ok(rig.faceBinding, 'pet must bind Face + outline controls')
  assert.equal(rig.face.name, 'Face')
  const petOutline = rig.model.getObjectByName('Head_|_Line') ?? rig.model.getObjectByName('Head | Line')
  assert.equal(petOutline.name, outline.name)
  assert.equal(Object.keys(rig.face.morphTargetDictionary).length, 59)
  assert.equal(Object.keys(petOutline.morphTargetDictionary).length, 38)

  // PetRig composes through its face pipeline; drive the shared binding
  // directly with the same weights to compare the control wiring, and also run
  // one real frame so the mixer/face path is not left unexercised.
  rig.faceBinding.write(POSE)
  for (const [key, value] of Object.entries(POSE)) {
    assert.equal(morphWeight(rig.face, key), value, `pet Face slot ${key}`)
    if (key in petOutline.morphTargetDictionary) {
      assert.equal(morphWeight(petOutline, key), value, `pet outline slot ${key}`)
    }
  }
  rig.update(1 / 60)
  assert.ok(Number.isFinite(rig.faceValues['Blink.L']))

  // The shared skirt/contact solver remains optional but must resolve on the
  // real workspace, matching pet/test/run.mjs expectations.
  assert.equal(typeof rig.skirtSolver, 'function')

  // The lean presentation core used by the phone and console resolves the same
  // contract but carries none of the desk-pet-only interaction state.
  const { PresentationRig } = await import('../shared/presentation-rig.js')
  const presentation = new PresentationRig({ scene: new Scene(), camera: {} })
  await presentation.load(server.url + 'model/avatar.glb')
  assert.equal(presentation.bones.size, 111)
  assert.equal(Object.keys(presentation.face.morphTargetDictionary).length, 59)
  assert.equal(presentation.clips.size, 4)
  assert.equal(presentation.clip('idle').name, CHARACTER_CLIPS.idle)
  assert.equal(typeof presentation.faceBinding.write, 'function')
  assert.equal(presentation.touch, undefined, 'touch zones are pet-only')
  assert.equal(presentation.classify, undefined, 'hit classification is pet-only')
  assert.equal(presentation.carry, undefined, 'drag/carry state is pet-only')
  presentation.update(1 / 60)
})

test('a failed hot replacement leaves the live game model and its bindings intact', async () => {
  const bytes = await readFile(new URL('..' + publicSelection.avatar.url, import.meta.url))
  const gltf = await parseGlb(bytes)
  const actor = new DeepSeek(gltf, { value: 0 })
  const liveFace = actor.getObjectByName('Face')
  const liveSkin = actor.getObjectByName('Body')
  const root = actor.controls

  // An empty scene is an invalid candidate and must throw during binding; the
  // old avatar stays mounted with the same object identities.
  assert.throws(() => actor.replaceAvatar({ scene: new Group(), animations: [] }))
  assert.equal(actor.getObjectByName('Face'), liveFace)
  assert.equal(actor.getObjectByName('Body'), liveSkin)
  assert.equal(actor.controls, root)

  // A valid replacement swaps the scene and rebinds to the new Face; the
  // persistent control group and player state object are not rebuilt.
  const replacement = await parseGlb(bytes)
  const old = actor.replaceAvatar(replacement)
  assert.equal(old.parent, null)
  assert.equal(actor.controls, root)
  assert.notEqual(actor.getObjectByName('Face'), liveFace)
  assert.equal(Object.keys(actor.bones).length, 111)
  actor.animate(1 / 60, 0, 0, 0, false, 0)
})

test('the console serves shared modules through its exact whitelist and rejects unlisted paths', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'console-binding-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const server = createConsoleServer({
    configPath: join(dir, 'mate-config.json'),
    statePath: join(dir, 'keepsakes.json'),
    root: dir,
  })
  await new Promise((resolveListen) => server.listen(0, '127.0.0.1', resolveListen))
  t.after(() => new Promise((close) => server.close(close)))
  const base = 'http://127.0.0.1:' + server.address().port + '/'

  for (const name of ['rig.js', 'presentation-rig.js', 'character-rig.js', 'expressions.js', 'motions.js']) {
    const allowed = await fetch(base + 'shared/' + name)
    assert.equal(allowed.status, 200, name + ' must be whitelisted')
  }
  // The new browser module's own import must resolve through the same mount.
  const core = await (await fetch(base + 'shared/presentation-rig.js')).text()
  assert.match(core, /from '\.\/character-rig\.js'/)
  assert.match(core, /from '\/game\/deepseek-face\.js'/)
  // Exact whitelist: a non-shipped or unlisted module is still a 404.
  const blocked = await fetch(base + 'shared/private-helper.js')
  assert.equal(blocked.status, 404)
  const traversal = await fetch(base + 'shared/..%2f..%2fpackage.json')
  assert.notEqual(traversal.status, 200)
})
