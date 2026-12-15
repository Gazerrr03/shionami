// Validate the actual shipped models, then decode them (including Meshopt).
import { readFile } from 'node:fs/promises'
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { MeshoptDecoder } from 'meshoptimizer'
import { validateBytes } from 'gltf-validator'

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder })
await MeshoptDecoder.ready
const report = { errors: [], models: [] }
for (const [file, anchors] of [
  ['public/models/quest3/deepseek.glb', []],
  ['public/models/quest3/kagurazaka.glb', ['BlueMug', 'Guitar', 'Furin']],
]) {
  try {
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
