import { selectionStream } from './selection.mjs'
import { crowns } from './scene.mjs'
import { programs } from './shaders.mjs'

export function resources(gl) {
  const allocated = []
  return {
    create(type) {
      const object = gl['create' + type]()
      if (!object) throw Error('无法分配 VR 资源 ' + type)
      allocated.push([type, object])
      return object
    },
    dispose() {
      for (const [type, obj] of allocated) gl['delete' + type](obj)
      allocated.length = 0
    },
  }
}

function compiler(gl, create) {
  function program(v, f) {
    const p = create('Program')
    for (const [t, s] of [
      [gl.VERTEX_SHADER, v],
      [gl.FRAGMENT_SHADER, f],
    ]) {
      const o = gl.createShader(t)
      const pre = s.match(/^(?:#extension [^\n]+\n)+/)?.[0] || ''
      gl.shaderSource(o, '#version 300 es\n' + pre + 'precision highp float;\n' + s.slice(pre.length))
      gl.compileShader(o)
      if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(o))
      gl.attachShader(p, o)
      gl.deleteShader(o)
    }
    gl.linkProgram(p)
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p))
    let u = {}
    for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) {
      const n = gl.getActiveUniform(p, i).name
      u[n] = gl.getUniformLocation(p, n)
    }
    return { p, u }
  }
  return program
}

// Read directly into a single recycled BYOB block. A reader transfers ownership
// on every read, including EOF. Return the final block to the allocator before
// entering XR. Never stage both the response body and a second full asset.
async function blocks(url, bytes, write, signal) {
  const response = await fetch(url, { signal })
  if (!response.ok || !response.body || Number(response.headers.get('Content-Length')) !== bytes)
    throw Error('Incorrect city cache: ' + url)
  let reader,
    byob = true
  try {
    reader = response.body.getReader({ mode: 'byob' })
  } catch {
    reader = response.body.getReader()
    byob = false
  }
  const cap = Math.min(bytes, 4096000)
  let page = new Uint8Array(cap),
    offset = 0,
    used = 0,
    parts = 0
  function send() {
    if (!used) return
    if (offset + used > bytes) throw Error('Excess cache data: ' + url)
    write(offset, page.subarray(0, used))
    parts++
    offset += used
    used = 0
  }
  try {
    for (;;) {
      const { value, done } = byob
        ? await reader.read(page.subarray(used), { min: page.length - used })
        : await reader.read()
      if (byob) {
        if (value) page = new Uint8Array(value.buffer)
        if (value) used += value.byteLength
        if (used === cap) send()
      } else if (!done) {
        for (let j = 0; j < value.length; ) {
          const n = Math.min(cap - used, value.length - j)
          page.set(value.subarray(j, j + n), used)
          j += n
          used += n
          if (used === cap) send()
        }
      }
      if (done) break
    }
    send()
    if (offset !== bytes) throw Error('Truncated city cache: ' + url + ' ' + offset + ' of ' + bytes)
    return { bytes, byob, cap, parts }
  } finally {
    reader.releaseLock()
    if (page.byteLength && page.buffer.transfer) page.buffer.transfer(0)
  }
}

// Keep the first level's exact positions and indices for line-of-sight tests
// and the watch relief. UVs, colours and all remote levels stay GPU-only.
async function geometry(gl, index, create, assets, signal) {
  const v = index.vertices * 20,
    n = index.indices
  const cpu = selectionStream(index)
  const [cv, ci] = crowns(index)
  for (const [target, size, pad] of [
    [gl.ARRAY_BUFFER, v, cv],
    [gl.ELEMENT_ARRAY_BUFFER, n, ci],
  ]) {
    gl.bindBuffer(target, create('Buffer'))
    gl.bufferData(target, size + pad.byteLength, gl.STATIC_DRAW)
    gl.bufferSubData(target, size, pad)
  }
  await blocks(
    assets + 'cache.bin',
    v + n,
    (off, data) => {
      const first = Math.max(0, Math.min(data.byteLength, v - off))
      if (first) {
        gl.bufferSubData(gl.ARRAY_BUFFER, off, data.subarray(0, first))
        cpu.vertices(off / 20, new Uint32Array(data.buffer, data.byteOffset, first / 4))
      }
      if (first === data.byteLength) return
      const start = off + first - v
      gl.bufferSubData(gl.ELEMENT_ARRAY_BUFFER, start, data.subarray(first))
      cpu.indices(start, new Uint32Array(data.buffer, data.byteOffset + first, (data.byteLength - first)/4))
    },
    signal,
  )
  cpu.finish()
}

export async function gpu(gl, index, mv, create, city, signal) {
  const assets = city.assets + 'vr/'
  const program = compiler(gl, create)
  const ext = gl.getExtension('WEBGL_multi_draw')
  const shader = programs(program, !!ext, mv, index.atlas)
  const vao = create('VertexArray')
  gl.bindVertexArray(vao)
  await geometry(gl, index, create, assets, signal)
  for (const [i, n, type, offset] of [
    [0, 3, gl.FLOAT, 0],
    [1, 2, gl.HALF_FLOAT, 12],
    [2, 4, gl.UNSIGNED_BYTE, 16],
  ]) {
    gl.enableVertexAttribArray(i)
    gl.vertexAttribPointer(i, n, type, i === 2, 20, offset)
  }
  const tex = (slot, f, w, h) => {
    gl.activeTexture(gl.TEXTURE0 + slot)
    const t = create('Texture')
    gl.bindTexture(gl.TEXTURE_2D, t)
    gl.texStorage2D(gl.TEXTURE_2D, 1, f, w, h)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST)
    return t
  }
  const matrices = tex(3, gl.RGBA32F, 1024, 256)
  const depth = tex(5, gl.DEPTH_COMPONENT24, 1536, 1536)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
  const fb = create('Framebuffer')
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb)
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depth, 0)
  gl.drawBuffers([gl.NONE])
  gl.readBuffer(gl.NONE)
  if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE)
    throw Error('Invalid sun depth target')
  gl.bindFramebuffer(gl.FRAMEBUFFER, null)
  for (const { p, u } of Object.values(shader).flat()) {
    gl.useProgram(p)
    if (ext && u.drawBase) {
      const block = gl.getUniformBlockIndex(p, 'StartTable')
      if (block === gl.INVALID_INDEX) throw Error('Missing draw start table')
      gl.uniformBlockBinding(p, block, 0)
    }
    for (let [n, id] of Object.entries({ swatch: 0, signs: 1, xforms: 3, sun: 5, fascia: 6, forest: 7 }))
      if (u[n]) gl.uniform1i(u[n], id)
  }

  const fascia = shopAtlas(gl, city.world, create)
  const grove = create('Texture')
  gl.activeTexture(gl.TEXTURE7)
  gl.bindTexture(gl.TEXTURE_2D, grove)
  const { dim = 2048, height = 5120 } = index.atlas || {}
  gl.texStorage2D(gl.TEXTURE_2D, 6, gl.RGBA8, dim, height)
  await blocks(
    assets + 'groves.bin',
    dim * height * 4,
    (off, pixels) => {
      const row = dim * 4
      if (off % row || pixels.length % row) throw Error('Incomplete forest atlas')
      gl.texSubImage2D(
        gl.TEXTURE_2D,
        0,
        0,
        off / row,
        dim,
        pixels.length / row,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        pixels,
      )
    },
    signal,
  )
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAX_LEVEL, 5)
  gl.generateMipmap(gl.TEXTURE_2D)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)

  const textures = [
    material(gl, city.textures.surfaces.image, 0, create),
    material(gl, city.textures.lettering.image, 1, create),
    null,
    matrices,
    null,
    depth,
    fascia,
    grove,
  ]
  const stream = instanceStream(gl, ext, create)
  const err = gl.getError()
  if (err) throw Error('VR 缓存装配失败 ' + err)
  function bind() {
    for (let i = 0; i < textures.length; i++)
      if (textures[i]) {
        gl.activeTexture(gl.TEXTURE0 + i)
        gl.bindTexture(i ? gl.TEXTURE_2D : gl.TEXTURE_2D_ARRAY, textures[i])
      }
    stream.bind()
    gl.bindVertexArray(vao)
  }
  return { shader, vao, fb, bind, upload: stream.upload, issue: stream.issue, totals: stream.totals }
}
export function instanceStream(gl, ext, create) {
  let transformData = new Float32Array(1024 * 256 * 4),
    starts = new Int32Array(16384),
    counts = new Int32Array(16384),
    offset = new Int32Array(16384),
    instances = new Int32Array(16384)
  // Keep the original draw order, including coplanar trim. Only the transform
  // indices are permuted. Moving batches occupy a prefix of the matrix texture.
  // The uniform table supplies the first instance without a dependent
  // vertex texture lookup. Only a refreshed list needs an upload.
  const table = ext ? create('Buffer') : null
  if (table) {
    gl.bindBuffer(gl.UNIFORM_BUFFER, table)
    gl.bufferData(gl.UNIFORM_BUFFER, starts.byteLength, gl.DYNAMIC_DRAW)
    gl.bindBufferRange(gl.UNIFORM_BUFFER, 0, table, 0, 16384)
  }
  const animated = [],
    ordered = [],
    boundary = new Int32Array(5),
    nearEnd = new Int32Array(4),
    farStart = new Int32Array(4)
  let cached = null
  // The first matrix slot and reserved extent stay fixed through the
  // refresh interval. Changing visibility only changes the active count.
  const liveIDs = new Int32Array(16384)
  const previous = []
  const trees = new Set(['trees','medium','treeFar','woods','garden'])
  let liveCount = 0
  function compact(fine,force=false) {
    // Item handles are pooled across full rebuilds, including shadow passes.
    if (force) previous.length = 0
    let dirty = 0
    let skip = 0,
      hidden = 0
    for (let j = 0; j < liveCount; j++) {
      const index = liveIDs[j],
        g = ordered[index],
        at = starts[index]
      let n = 0
      for (let i = 0; i < g.active; i++) {
        const it = g.items[i]
        if (g.foliage ? fine.hidden(it,true) : g.testBounds && it.dist >= 15 && fine.hidden(it)) continue
        const dst = at + n++
        if (force || it.anim || previous[dst] !== it) {
          it.copyTo(transformData, dst * 12)
          previous[dst] = it
          dirty = Math.max(dirty,dst+1)
        }
      }
      instances[index] = n
      const d = g.active - n
      hidden += d
      skip += ((d * g.count) / 3) * ((g.span === 3 ? 2 : 1) + (g.span & 1 && g.kind === 2 ? 1 : 0))
    }
    cached.rejected = skip
    cached.hidden = hidden
    return dirty
  }
  function upload(groups, reuse = false, fine = null) {
    if (reuse && cached) {
      const dirty = fine ? compact(fine) : animated.length
      if (!fine) for (let i = 0; i < animated.length; i++) animated[i].copyTo(transformData, 12 * i)
      const lines = Math.ceil((dirty * 3) / 1024)
      if (lines) {
        gl.activeTexture(gl.TEXTURE3)
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 1024, lines, gl.RGBA, gl.FLOAT, transformData)
      }
      cached.bytes = lines * 16384
      return cached
    }
    liveCount = 0
    animated.length = ordered.length = 0
    let n = 0,
      draws = 0,
      tris = 0,
      live = 0,
      movingCount = 0
    for (let j = 0; j < groups.length; j++) {
      const draw = groups[j]
      if (!draw.active || !draw.count) continue
      const num = draw.active
      let moving = false
      for (let i = 0; i < num; i++)
        if (draw.items[i].anim) {
          moving = true
          break
        }
      const first = draw.items[0]
      // Material pass 0 has no vertex displacement. Include dense rigid
      // kits in the same exact-frustum test. Never apply it to billboards.
      draw.testBounds =
        !!fine &&
        (first.l === 'walkers' ||
          first.l === 'people' ||
          first.id.startsWith('person/') ||
          (draw.kind === 0 && draw.count >= 360 && first.r < 80))
      draw.foliage = !!fine && !moving && draw.kind === 1 && draw.count >= 360 &&
        first.geo?.tight === true && trees.has(first.l) && !first.geo.canopy
      draw.moving = moving
      if (moving) movingCount += num
      draw.live = moving || draw.testBounds || draw.foliage
      if (draw.live) {
        live += num
        liveIDs[liveCount++] = draws
      }
      ordered.push(draw)
      instances[draws] = num
      offset[draws] = draw.offset
      counts[draws] = draw.count
      draws++
      tris += (num * draw.count) / 3
      n += num
    }
    // gl_DrawID starts at zero on each multi-draw call. Each interval
    // in the shared transform table therefore needs its original base.
    let cursor = 0,
      extra = 0,
      extraDraws = 0,
      preTris = 0
    for (let p = 0; p < 4; p++) {
      boundary[p] = cursor
      while (cursor < draws && ordered[cursor].kind === p && ordered[cursor].span === 1) cursor++
      farStart[p] = cursor
      while (cursor < draws && ordered[cursor].kind === p && ordered[cursor].span === 3) {
        extra += (instances[cursor] * counts[cursor]) / 3
        extraDraws++
        cursor++
      }
      nearEnd[p] = cursor
      while (cursor < draws && ordered[cursor].kind === p) cursor++
    }
    boundary[4] = draws
    for (let i = boundary[2]; i < nearEnd[2]; i++) preTris += (counts[i] * instances[i]) / 3
    // Animated, occasionally compacted, then static. Draw IDs never change.
    let dynamic = 0, bounded = movingCount, stable = live
    for (let j = 0; j < draws; j++) {
      const g = ordered[j]
      starts[j] = g.moving ? dynamic : g.live ? bounded : stable
      if (g.moving) dynamic += g.active
      else if (g.live) bounded += g.active
      else stable += g.active
      for (let i = 0; i < g.active; i++) {
        const item = g.items[i]
        if (g.live) animated[starts[j]+i] = item
        if (!fine || !g.live) item.copyTo(transformData, (starts[j] + i) * 12)
      }
    }
    const rows = Math.ceil((n * 3) / 1024),
      tableRows = Math.ceil(draws / 1024)
    if (rows > 256 || tableRows > 16 || stable !== n || animated.length !== live)
      throw Error('Instance table overflow')
    cached = {
      instances,
      hidden: 0,
      rejected: 0,
      draws,
      boundary,
      farStart,
      nearEnd,
      extra,
      extraDraws,
      preTris,
      tris,
      n,
      live,
      bytes: rows * 16384 + (ext ? tableRows * 4096 : 0),
      fullBytes: rows * 16384 + (ext ? tableRows * 4096 : 0),
    }
    if (fine) compact(fine,true)
    gl.activeTexture(gl.TEXTURE3)
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 1024, rows, gl.RGBA, gl.FLOAT, transformData)
    if (table) {
      gl.bufferSubData(gl.UNIFORM_BUFFER, 0, starts, 0, tableRows * 1024)
    }
    return cached
  }
  // WebGL 2 guarantees a 16 KiB uniform block. Page the table, not
  // the city, when the number of visible draw ranges grows beyond 4096.
  let page = 0,
    triangles = 0,
    drawCalls = 0
  function issue(d, u, start = 0, end = d.draws, views = 1) {
    for (let i = start; i < end; i++) triangles += (views * instances[i] * counts[i]) / 3
    drawCalls += ext ? Math.ceil(end / 4096) - Math.floor(start / 4096) : end - start
    if (ext)
      while (start < end) {
        const next = start >> 12,
          stop = Math.min(end, (next + 1) * 4096)
        if (next !== page) {
          gl.bindBufferRange(gl.UNIFORM_BUFFER, 0, table, next * 16384, 16384)
          page = next
        }
        gl.uniform1i(u.drawBase, start & 4095)
        ext.multiDrawElementsInstancedWEBGL(
          gl.TRIANGLES,
          counts,
          start,
          gl.UNSIGNED_INT,
          offset,
          start,
          instances,
          start,
          stop - start,
        )
        start = stop
      }
    else
      for (let j = start; j < end; j++) {
        gl.uniform1i(u.start, starts[j])
        gl.drawElementsInstanced(gl.TRIANGLES, counts[j], gl.UNSIGNED_INT, offset[j], instances[j])
      }
  }
  return {
    upload,
    issue,
    totals: () => ({ triangles, draws: drawCalls }),
    bind() {
      triangles = drawCalls = 0
      if (!table) return
      gl.bindBuffer(gl.UNIFORM_BUFFER, table)
      gl.bindBufferRange(gl.UNIFORM_BUFFER, 0, table, page * 16384, 16384)
    },
  }
}

function material(gl, image, unit, create) {
  const tex = create('Texture')
  gl.activeTexture(gl.TEXTURE0 + unit)
  gl.bindTexture(gl.TEXTURE_2D, tex)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image)
  // Make sixteen independent mip pyramids. A footprint near a repeating
  // roof edge now wraps on the same material instead of sampling its neighbour.
  let output = tex,
    target = gl.TEXTURE_2D
  if (unit === 0) {
    const f = create('Framebuffer')
    gl.bindFramebuffer(gl.FRAMEBUFFER, f)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0)
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE)
      throw Error('Surface atlas incomplete')
    target = gl.TEXTURE_2D_ARRAY
    output = create('Texture')
    gl.bindTexture(target, output)
    gl.texStorage3D(target, 11, gl.RGBA8, 1024, 1024, 16)
    for (let t = 0; t < 16; t++)
      gl.copyTexSubImage3D(target, 0, 0, 0, t, (t % 4) * 1024, (3 - (t >> 2)) * 1024, 1024, 1024)
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    gl.deleteFramebuffer(f)
    gl.deleteTexture(tex)
  }
  gl.generateMipmap(target)
  gl.texParameteri(target, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
  gl.texParameteri(target, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
  const an = gl.getExtension('EXT_texture_filter_anisotropic')
  if (unit !== 2 && an)
    gl.texParameterf(
      target,
      an.TEXTURE_MAX_ANISOTROPY_EXT,
      Math.min(8, gl.getParameter(an.MAX_TEXTURE_MAX_ANISOTROPY_EXT)),
    )
  return output
}

function shopAtlas(gl, world, create) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 2048
  const c = canvas.getContext('2d')
  const colors = ['#284c5a', '#723426', '#454e3d', '#153d5e', '#3d3d58', '#502f29', '#225655']
  const livery = {
    tea: '#185939',
    sushi: '#213865',
    fish: '#115989',
    flower: '#964056',
    florist: '#94435c',
    cafe: '#653f2c',
    bakery: '#974f1b',
    pharmacy: '#127052',
    market: '#993e25',
  }
  const symbols = {
    tea: '茶',
    sushi: '鮨',
    fish: '魚',
    flower: '花',
    florist: '花',
    cafe: '珈',
    bakery: '麦',
    market: '菜',
    book: '本',
    pharmacy: '薬',
    barber: '髪',
    hotel: '宿',
    repair: '修',
    post: '〒',
    bath: 'ゆ',
  }
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  c.fillStyle = '#243b49'
  c.fillRect(0, 0, 2048, 2048)
  world.houses
    .filter(h => h.use !== 'home')
    .forEach((h, i) => {
      const x = (i % 8) * 256,
        y = Math.floor(i / 8) * 80,
        col = livery[h.use] || colors[i % colors.length]
      c.fillStyle = col
      c.fillRect(x, y, 256, 80)
      c.fillStyle = '#fff0ca'
      c.fillRect(x + 6, y + 5, 67, 70)
      c.fillStyle = col
      c.font = 'bold 58px sans-serif'
      c.fillText(symbols[h.use] || h.name[0], x + 39, y + 43, 62)
      c.fillStyle = '#fff5e4'
      c.font = 'bold 55px sans-serif'
      c.fillText(h.name, x + 163, y + 43, 165)
    })
  const texture = create('Texture')
  gl.activeTexture(gl.TEXTURE6)
  gl.bindTexture(gl.TEXTURE_2D, texture)
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas)
  gl.generateMipmap(gl.TEXTURE_2D)
  canvas.width = canvas.height = 1
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false)
  const an = gl.getExtension('EXT_texture_filter_anisotropic')
  if (an)
    gl.texParameterf(
      gl.TEXTURE_2D,
      an.TEXTURE_MAX_ANISOTROPY_EXT,
      Math.min(8, gl.getParameter(an.MAX_TEXTURE_MAX_ANISOTROPY_EXT)),
    )
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
  return texture
}
