// Validate the actual shipped models, then decode them (including Meshopt).
import { readFile, realpath } from 'node:fs/promises'
import { resolve } from 'node:path'
import { publishedVoice } from '../server/voice-package.mjs'
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { MeshoptDecoder } from 'meshoptimizer'
import { validateBytes } from 'gltf-validator'

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder })
await MeshoptDecoder.ready
const { residents, projectFiles, active } = await import('../server/project.mjs').catch(error => {
  console.log(JSON.stringify({ errors: [{ reason: 'invalid-project', detail: error.message }] }))
  process.exit(1)
})
const { scene } = await import('../src/game/scene.mjs')
const { voiceStatus } = await import('../server/voices.mjs')
const mates = new Map(residents.map(({ mate }) => [mate.id, mate]))
const report = {
  errors: [], models: [], projectFiles, activeResident: active.residentId, scene: scene.id,
  localVoices: [...mates.values()].flatMap(voiceStatus),
}
// Validate shipped voices even when a developer has a working private override.
for (const mate of mates.values()) {
  for (const language of Object.keys(mate.voices)) {
    try {
      const voice = publishedVoice(mate, language)
      if (voice) projectFiles.push(voice.meta, voice.audio)
    } catch (error) {
      report.errors.push({ mate: mate.id, language, reason: error.message })
    }
  }
}
const models = new Map([...mates.values()].map(mate => ['public' + mate.avatar.url, []]))
models.set('public' + scene.model, [scene.nodes.cup, scene.nodes.guitar, scene.nodes.chime])
for (const [file, anchors] of models) {
  try {
    if ((await realpath(file)) !== resolve(file)) throw Error('Redirected model file')
    const bytes = await readFile(file)
    const { issues } = await validateBytes(new Uint8Array(bytes))
    if (issues.numErrors) throw Error(issues.messages.find(m => m.severity === 0)?.message || 'GLB validation failed')
    const model = (await io.readBinary(bytes)).getRoot()
    const nodes = new Set(model.listNodes().map(n => n.getName()))
    for (const name of anchors) if (!nodes.has(name)) throw Error('Missing node ' + name)
    if (!model.listMeshes().length) throw Error('Empty model')
    if (!anchors.length && !model.listSkins().length) throw Error('Missing character skin')
    report.models.push({ file, meshes: model.listMeshes().length, warnings: issues.numWarnings })
  } catch (error) {
    report.errors.push({ file, reason: error.message })
  }
}
console.log(JSON.stringify(report))
if (report.errors.length) process.exitCode = 1
