// Offline only. Keep VRM metadata out of the main WebXR renderer.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { Document, NodeIO } from '@gltf-transform/core'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { validateBytes } from 'gltf-validator'

export const destination = 'output/rex/DeepSeek/'
mkdirSync(destination, { recursive: true })

export async function source(name) {
  const bytes = readFileSync('public/models/' + name + '.glb')
  const gltf = await new GLTFLoader()
    .setMeshoptDecoder(MeshoptDecoder)
    .parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length), '')
  gltf.scene.updateWorldMatrix(true, true)
  return gltf.scene
}
export function document() {
  const doc = new Document()
  const buffer = doc.createBuffer()
  const scene = doc.createScene('Shionami')
  doc.getRoot().setDefaultScene(scene)
  const attr = (data, type = 'VEC3') =>
    doc.createAccessor().setType(type).setArray(data).setBuffer(buffer)
  return { doc, scene, attr }
}

// Attach extensions after serialization so node references use the final indices.
// Only the JSON chunk changes; the aligned binary chunk stays byte-identical.
export async function write(name, doc, edit) {
  const data = Buffer.from(await new NodeIO().writeBinary(doc))
  const split = 20 + data.readUInt32LE(12)
  const gltf = JSON.parse(data.subarray(20, split))
  const index = (label) => {
    const node = gltf.nodes.findIndex((n) => n.name === label)
    if (node < 0) throw Error('Missing ' + label)
    return node
  }
  edit(gltf, index)
  const json = Buffer.from(JSON.stringify(gltf))
  const length = (json.length + 3) & ~3
  const out = Buffer.concat([
    data.subarray(0, 20),
    json,
    Buffer.alloc(length - json.length, 32),
    data.subarray(split),
  ])
  out.writeUInt32LE(out.length, 8)
  out.writeUInt32LE(length, 12)
  const result = await validateBytes(new Uint8Array(out), { maxIssues: 100 })
  if (result.issues.numErrors)
    throw Error(JSON.stringify(result.issues.messages.filter((m) => m.severity === 0).slice(0, 6)))
  writeFileSync(destination + name, out)
  console.log(name, Math.round(out.length / 1024) + ' KiB', result.issues.numWarnings, 'warnings')
}
export function colors(attribute, dim = 3) {
  const result = new Float32Array(attribute.count * dim)
  for (let i = 0; i < attribute.count; i++) {
    result[i * dim] = attribute.getX(i)
    result[i * dim + 1] = attribute.getY(i)
    result[i * dim + 2] = attribute.getZ(i)
  }
  return result
}
