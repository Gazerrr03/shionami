// Offline importer for the approved V6.1 fitting. Run only on the reviewed
// local study. The game never loads a studio page, scripts, or source data.
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { chromium } from 'playwright-core'
import { resolve } from 'node:path'
import { createHash } from 'node:crypto'

const folder = resolve(process.argv[2] || '.work/whale-runtime-15')
const source = process.argv[3] || 'studio/characters/whale-01/studies/fitting-15-v6-1/whale-01-fitting-15-v6-1.html'
const html = await readFile(source, 'utf8')
if (
  createHash('sha256').update(html).digest('hex') !==
  '451734d3fec50176811b518d3f00d1faed5edec8afdd74fc8726ed02ef7dcd02'
)
  throw Error('The V6.1 importer expects the reviewed fitting 15 source')
await mkdir(folder, { recursive: true })
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
try {
  const page = await browser.newPage()
  page.on('pageerror', (e) => console.error(e))
  page.on('console', (m) => {
    if (m.type() === 'error') console.error(m.text().slice(0, 900))
  })
  const url = 'http://studio.invalid/'
  await page.route('**/*', (route) =>
    route.request().url() === url
      ? route.fulfill({
          contentType: 'text/html',
          body: html
            .replace(
              'const blend = mat(), v = V();',
              'window.attachments = { rigid, mix }; const blend = mat(), v = V();',
            )
            .replace(
              'window.draw = draw;',
              'window.draw = draw; window.fitting = { st, player, renderer, scene, cam, shadows, Vector3, Float32BufferAttribute };',
            )
            .replace(
              'renderer = new WebGLRenderer({\n\t\t\tcanvas: cv,\n\t\t\talpha: false,\n\t\t\tantialias: true',
              'renderer = new WebGLRenderer({ canvas: cv, alpha: true, antialias: false',
            ),
        })
      : route.abort(),
  )
  await page.goto(url)
  await page.waitForFunction(() => window.draw && !document.querySelector('#load'))
  const info = await page.evaluate(capture)
  console.log(info.parts.length, 'meshes')
  // Return bounded chunks instead of serializing every coordinate as a JS number.
  const data = await page.evaluate(() => window.dump.length)
  const file = []
  for (let i = 0; i < data; i += 4 * 1024 * 1024)
    file.push(Buffer.from(await page.evaluate((i) => window.dump.slice(i, i + 4 * 1024 * 1024), i), 'base64'))
  await writeFile(resolve(folder, 'parts.bin'), Buffer.concat(file))
  await writeFile(resolve(folder, 'parts.json'), JSON.stringify(info))
  const image = await page.evaluate(() => window.atlas)
  await writeFile(resolve(folder, 'atlas.rgba'), Buffer.from(image, 'base64'))
} finally {
  await browser.close()
}

function capture() {
  const { st, player, renderer, scene, cam, shadows, Vector3, Float32BufferAttribute } = window.fitting
  const V = () => new Vector3(),
    size = 2048
  window.draw({ take: 1, frame: 0, grade: 1, az: 0, el: 3, Y: 1.13, Z: 0, H: 1.95, on: false, live: true })
  for (const [, mesh] of shadows) mesh.visible = false
  const bones = st.body.skeleton.bones
  const ids = Object.fromEntries(bones.map((b, i) => [b.name, i]))
  const fitted = new Map(window.attachments.rigid.map(([o, n]) => [o, { a: n, b: n }]))
  for (const row of window.attachments.mix) fitted.set(row.o, row)
  const list = []
  scene.traverseVisible((o) => {
    if (o.isMesh) list.push(o)
  })
  let offset = 0
  const buffers = []
  function data(a) {
    const at = offset
    const bytes = new Uint8Array(a.buffer, a.byteOffset, a.byteLength)
    buffers.push(bytes)
    offset += bytes.length
    return [at, bytes.length]
  }
  const base = /^(Face|Head_\|_Line|Hairstyle|Hair_\|_)/
  const meta = {
    bones: bones.map((b, i) => ({
      name: b.name,
      position: b.position.toArray(),
      world: b.matrixWorld.toArray(),
      inverse: st.body.skeleton.boneInverses[i].toArray(),
    })),
    parts: [],
  }
  const point = V()
  for (const o of list) {
    const g = o.geometry,
      n = g.attributes.position.count,
      row = fitted.get(o)
    const feature = base.test(o.name)
    if (!g.index) g.setIndex(Array.from({ length: n }, (_, i) => i))
    const part = {
      name: o.name,
      n,
      feature,
      section: o.userData.section,
      part: o.userData.part,
      layer: o.userData.layer,
      ink: o.userData.ink,
      side: o.material.side,
      transparent: o.material.transparent,
      index: data(new Uint32Array(g.index.array)),
    }
    const xyz = new Float32Array(n * 3),
      normal = new Float32Array(n * 3)
    const joints = new Uint8Array(n * 4),
      weights = new Float32Array(n * 4)
    for (let i = 0; i < n; i++) {
      if (feature) point.fromBufferAttribute(g.attributes.position, i)
      else o.getVertexPosition(i, point).applyMatrix4(o.matrixWorld)
      point.toArray(xyz, i * 3)
      point.fromBufferAttribute(g.attributes.normal, i)
      if (!o.isSkinnedMesh) point.transformDirection(o.matrixWorld)
      point.normalize().toArray(normal, i * 3)
      if (o.isSkinnedMesh) {
        for (let j = 0; j < 4; j++) {
          joints[i * 4 + j] = g.attributes.skinIndex.getComponent(i, j)
          weights[i * 4 + j] = g.attributes.skinWeight.getComponent(i, j)
        }
      } else if (row) {
        joints[i * 4] = ids[row.a]
        joints[i * 4 + 1] = ids[row.b]
        weights[i * 4 + 1] = row.weights?.[i] ?? 0
        weights[i * 4] = 1 - weights[i * 4 + 1]
      }
    }
    part.pos = data(xyz)
    part.normal = data(normal)
    part.skin = !!o.isSkinnedMesh
    if (o.isSkinnedMesh || row) {
      part.joints = data(joints)
      part.weights = data(weights)
    }
    meta.parts.push(part)
  }
  // A unit load at the two centres captures the designed support field including
  // the bending of seams, rigid fasteners and the different motion of the lining.
  for (const [slot, key] of [
    [2, 'body'],
    [3, 'cloth'],
  ]) {
    player.tracks[1][slot === 2 ? 'supported' : 'relaxed'][0] = Object.fromEntries(
      ['body', 'cloth'].map((k) => [k, [0, k === key ? 15 : 0, 0, 0, k === key ? 15 : 0, 0]]),
    )
    player.grade(slot)
    for (const [j, o] of list.entries()) {
      const part = meta.parts[j]
      if (part.feature || !(o === st.body || o.name === 'V6BaseInk' || fitted.has(o))) continue
      const a = new Float32Array(part.n * 3)
      for (let i = 0; i < part.n; i++)
        o.getVertexPosition(i, point)
          .applyMatrix4(o.matrixWorld)
          .toArray(a, 3 * i)
      part[key] = data(a)
    }
  }
  player.grade(1)
  // Rasterize procedural cloth, embroidery and hems in panel coordinates.
  // The finer trims get a single shaded colour sample at each vertex.
  const tiles = {
    Skirt: [128, 0, 0, 2048, 632],
    Yoke: [49, 0, 632, 604, 636],
    Flounce: [463, 0, 1268, 1152, 96],
    'Dress · side drape L': [137, 604, 632, 720, 544],
    'Dress · side drape R': [137, 1324, 632, 724, 544],
    'Petticoat · scalloped organdy': [513, 1152, 1268, 896, 96],
    'bodice · pintucks': [149, 0, 1364, 512, 276],
    'corset · shell': [145, 512, 1364, 720, 224],
    'bodice · silk': [133, 1232, 1364, 816, 276],
    'PuffL · gathered satin': [137, 0, 1640, 384, 268],
    'PuffR · gathered satin': [137, 384, 1640, 384, 268],
    'PuffL · arm': [137, 768, 1640, 284, 404],
    'PuffR · arm': [137, 1052, 1640, 284, 404],
    HoseL: [40, 1336, 1640, 240, 404, 64],
    HoseR: [40, 1576, 1640, 240, 404, 64],
  }
  const gl = renderer.getContext()
  const original = gl.drawElements.bind(gl)
  const styles = new Set()
  scene.background = null
  renderer.setClearColor(0x000000, 0)
  renderer.setSize(size, size, false)
  renderer.setScissorTest(false)
  renderer.setViewport(0, 0, size, size)
  for (const o of list) {
    const mat = o.material
    if (styles.has(mat)) continue
    styles.add(mat)
    const before = mat.onBeforeCompile.bind(mat)
    const key = mat.customProgramCacheKey()
    mat.customProgramCacheKey = () => key + '-bake'
    mat.onBeforeCompile = (shader, r) => {
      before(shader, r)
      // A panel grid can reverse screen winding. Bake its outer face.
      shader.fragmentShader = shader.fragmentShader.replaceAll('gl_FrontFacing', 'true')
      const v = shader.vertexShader
      const end = v.lastIndexOf('}')
      shader.vertexShader =
        'attribute vec2 captureCoord;\n' +
        v.slice(0, end) +
        '\n gl_PointSize=1.; gl_Position=vec4(captureCoord*2.-1.,0.,1.);\n' +
        v.slice(end)
    }
    mat.side = 2
    mat.transparent = false
    mat.blending = 0
    mat.depthTest = false
    mat.depthWrite = false
    mat.needsUpdate = true
  }
  for (let grid of [false, true]) {
    let next = 0
    for (const [j, o] of list.entries()) {
      const part = meta.parts[j],
        g = o.geometry,
        tile = tiles[o.name]
      o.visible = !part.feature && !!tile === grid && !part.ink
      if (!o.visible) continue
      const coord = new Float32BufferAttribute(new Float32Array(2 * part.n), 2)
      if (grid) {
        const [stride, x, y, w, h, rows = part.n / stride] = tile
        if (!Number.isInteger(rows)) throw Error('Non-grid ' + o.name)
        for (let i = 0; i < part.n; i++) {
          const u = (i % stride) / (stride - 1),
            v = Math.min(1, Math.floor(i / stride) / (rows - 1))
          coord.setXY(i, (x + 4.5 + u * (w - 9)) / size, (y + 4.5 + v * (h - 9)) / size)
        }
        // Omit closing triangles from the drawing pass to prevent painting
        // across a wrapped UV seam. The exported mesh retains its closure.
        const idx = []
        for (let i = 0; i < g.index.count; i += 3) {
          let a = g.index.getX(i),
            b = g.index.getX(i + 1),
            c = g.index.getX(i + 2)
          const cols = [a % stride, b % stride, c % stride]
          if (Math.max(...cols) - Math.min(...cols) < stride / 2) idx.push(a, b, c)
        }
        g.setIndex(idx)
        part.tile = tile
        part.uv = data(coord.array)
      } else {
        part.pixel = next
        for (let i = 0; i < part.n; i++, next++)
          coord.setXY(i, ((next % size) + 0.5) / size, (Math.floor(next / size) + 0.5) / size)
      }
      g.setAttribute('captureCoord', coord)
    }
    gl.drawElements = grid ? original : (_, ...args) => original(gl.POINTS, ...args)
    renderer.render(scene, cam)
    const pixels = new Uint8Array(size * size * 4)
    gl.readPixels(0, 0, size, size, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
    if (grid) window.atlas = btoaBytes(pixels)
    else meta.pixels = data(pixels.subarray(0, next * 4))
  }
  const bytes = new Uint8Array(offset)
  let p = 0
  for (const b of buffers) {
    bytes.set(b, p)
    p += b.length
  }
  function btoaBytes(src) {
    let a = ''
    for (let i = 0; i < src.length; i += 16384) a += String.fromCharCode(...src.subarray(i, i + 16384))
    return btoa(a)
  }
  window.dump = btoaBytes(bytes)
  return meta
}
