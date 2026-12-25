import { createHash } from 'node:crypto'
import { lstatSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { publishedVoice } from '../../server/voice-package.mjs'
import { resolveClips } from '../../shared/character-rig.js'

const digest = bytes => createHash('sha256').update(bytes).digest('hex')
const types = new Map([['image/png', 'png'], ['image/jpeg', 'jpeg'], ['image/webp', 'webp']])
const standaloneImages = new Map([['.png', 'image/png'], ['.jpg', 'image/jpeg'], ['.jpeg', 'image/jpeg'], ['.webp', 'image/webp']])
const standaloneAudio = new Map([['.mp3', 'audio/mpeg'], ['.wav', 'audio/wav']])

// Only embedded GLB images may be followed. Never resolve asset-supplied URLs on the host.
function inspect(bytes) {
  const length = bytes.readUInt32LE(12), bin = length + 28
  if (bytes.toString('ascii', 0, 4) !== 'glTF' || bytes.readUInt32LE(4) !== 2 ||
      bytes.readUInt32LE(8) !== bytes.length || bytes.toString('ascii', 16, 20) !== 'JSON' ||
      bytes.toString('ascii', bin - 4, bin) !== 'BIN\0' || bin + bytes.readUInt32LE(bin - 8) !== bytes.length) throw Error('Invalid GLB')
  const g = JSON.parse(bytes.toString('utf8', 20, 20 + length))
  if (g.buffers.some((b, i) => b.uri != null || (i && !b.extensions?.EXT_meshopt_compression?.fallback))) throw Error('External buffer')
  const pictures = (g.images ?? []).map((image, i) => {
    const view = g.bufferViews[image.bufferView]
    const start = view?.byteOffset ?? 0, size = view?.byteLength
    if (image.uri || !types.has(image.mimeType) || view?.buffer !== 0 ||
      !Number.isSafeInteger(start) || !Number.isSafeInteger(size) || start < 0 || size <= 0 ||
      bin + start + size > bytes.length) throw Error('Invalid embedded image')
    return { name: image.name ?? 'image-' + i, mime: image.mimeType, offset: bin + start, size }
  })
  const materials = (g.materials ?? []).map((m, i) => {
    const maps = []
    for (const [slot, v] of Object.entries({ ...m, ...m.pbrMetallicRoughness })) {
      if (!slot.endsWith('Texture') || !Number.isInteger(v?.index)) continue
      const image = g.textures[v.index].source
      if (!pictures[image]) throw Error('Missing texture')
      maps.push({ slot, image })
    }
    return { name: m.name ?? 'material-' + i, maps }
  })
  const meshes = g.nodes.flatMap((n, index) => n.mesh == null ? [] : [{
    node: n.name ?? 'node-' + index, index, mesh: g.meshes[n.mesh].name ?? n.mesh,
    materials: g.meshes[n.mesh].primitives.map(p => p.material ?? null),
    vertexColors: g.meshes[n.mesh].primitives.some(p => 'COLOR_0' in p.attributes),
  }])
  const bones = (g.skins ?? []).reduce((n, s) => n + (s.joints?.length ?? 0), 0)
  const morphs = (g.meshes ?? []).reduce((n, m) => Math.max(n, m.primitives?.[0]?.targets?.length ?? 0), 0)
  const clips = (g.animations ?? []).map((a, i) => a.name ?? 'animation_' + i)
  const boundRoles = Object.keys(resolveClips(clips.map(name => ({ name }))))
  return { meshes, materials, pictures, bones, morphs, clips, boundRoles }
}

function extOf(name) {
  const idx = name.lastIndexOf('.')
  return idx >= 0 ? name.slice(idx).toLowerCase() : ''
}

export function resources(root, locate) {
  const cache = new Map()
  function register(files) {
    const rows = []
    function add(path, kind, owner, title, describe) {
      try {
        const file = locate(path)
        const info = statSync(file)
        if (!info.isFile() || info.size > 128 * 1024 * 1024) throw Error('Invalid resource')
        const key = [info.ino, info.ctimeMs, info.size].join('-')
        let row = cache.get(path)
        if (!row || row.key !== key) {
          const data = readFileSync(file)
          row = { key, meta: { revision: digest(data), bytes: data.length, value: describe(data) } }
          cache.set(path, row)
        }
        rows.push({ path, kind, owner, title, writable: false, ...row.meta })
      } catch {
        rows.push({
          path, kind, owner, title, writable: false, revision: 'missing', bytes: 0,
          error: '资源不可用，请检查清单、源文件或内嵌贴图。', value: {},
        })
      }
    }
    for (const f of files) {
      if (f.error) continue
      if (f.kind === 'scene' && /^\/models\/(?:[\w-]+\/)*[\w.-]+\.glb$/.test(f.value.model)) {
        add('public' + f.value.model, 'model', f.path, f.value.id === 'seaside-home' ? '神乐坂住宅' : f.title, inspect)
      }
      if (f.kind !== 'mate' || f.path !== 'assets/mates/' + f.value.id + '/mate.json') continue
      const url = f.value.avatar?.url
      if (typeof url === 'string' && url.startsWith('/assets/mates/' + f.value.id + '/models/') &&
          /^\/assets\/mates\/[a-z0-9-]+\/models\/[\w.-]+\.glb$/.test(url)) {
        add(url.slice(1), 'model', f.path, 'Whale 角色 (' + url.split('/').pop().slice(0, -4) + ')', inspect)
      }
      for (const lang of ['zh', 'ja']) {
        if (!f.value.voices?.[lang]?.bundled) continue
        try {
          const { audio, meta } = publishedVoice(f.value, lang, root)
          const config = JSON.parse(readFileSync(locate(meta), 'utf8'))
          add(audio, 'voice', f.path, config.name, bytes => ({
            mime: 'audio/wav', language: lang, engine: config.engine, rate: config.sampleRate,
            seconds: (bytes.length - 44) / (2 * config.sampleRate), meta,
          }))
          if (rows.at(-1).revision !== config.sha256) rows.pop()
        } catch { /* Unverified recordings are never exposed. */ }
      }
    }
    // Experiential art graphics (public/art/*) and ambient/instrument audio (public/audio/*)
    const artDir = locate('public/art')
    if (lstatSync(artDir, { throwIfNoEntry: false })?.isDirectory()) {
      for (const name of readdirSync(artDir).sort()) {
        const mime = standaloneImages.get(extOf(name))
        if (mime && /^[\w.-]+$/.test(name)) {
          add('public/art/' + name, 'graphic', 'project.json', name.replace(/\.[^.]+$/, ''), () => ({ mime, file: name }))
        }
      }
    }
    const audioDir = locate('public/audio')
    if (lstatSync(audioDir, { throwIfNoEntry: false })?.isDirectory()) {
      for (const name of readdirSync(audioDir).sort()) {
        const mime = standaloneAudio.get(extOf(name))
        if (mime && /^[\w.-]+$/.test(name)) {
          add('public/audio/' + name, 'sound', 'project.json', name.replace(/\.[^.]+$/, ''), () => ({ mime, file: name }))
        }
      }
    }
    return rows
  }

  function binary(files, revision, index) {
    const f = files.find(r => ['model', 'voice', 'graphic', 'sound'].includes(r.kind) && !r.error && r.revision === revision)
    if (!f) return
    const bytes = readFileSync(locate(f.path))
    if (digest(bytes) !== f.revision) return
    if (index == null) {
      const type = f.kind === 'model' ? 'model/gltf-binary'
        : f.value?.mime ?? 'audio/wav'
      return { type, bytes }
    }
    const picture = f.value.pictures?.[index]
    if (picture) return { type: picture.mime, bytes: bytes.subarray(picture.offset, picture.offset + picture.size) }
  }
  return { register, binary }
}
