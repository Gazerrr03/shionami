import { Matrix4, Vector3 } from 'three'
import { arrange, visibility, depthSlice, cut } from './scene.mjs'
import { clearance } from './clearance.mjs'

const mat = () => new Matrix4(),
  v3 = () => new Vector3()
function lightView(eye, direction) {
  const target = eye.clone()
  // Align the sun matrix to the shadow texel grid to prevent crawling on head movement.
  const sun = target.clone().addScaledVector(direction, 66)
  const view = mat()
    .lookAt(sun, target, new Vector3(0, 1, 0))
    .setPosition(sun)
    .invert()
  view.elements[12] = (Math.round((view.elements[12] * 1536) / 54) * 54) / 1536
  view.elements[13] = (Math.round((view.elements[13] * 1536) / 54) * 54) / 1536
  return mat().makeOrthographic(-27, 27, 27, -27, 1, 141).multiply(view)
}

// One game clock, one set of active door/ride closures and one walk state.
// A background query may prepare visibility only. Never tick actors there.
export function pipeline(gl, buffers, index, tiles, city, game, signal) {
  const { shader, fb, bind, upload, issue } = buffers
  const { world, walk } = city
  const db = arrange(world, index, game.motion, tiles),
    select = visibility(world, db, walk, game)
  const light = mat(),
    fine = clearance()
  let info,
    stats,
    instant,
    force = true,
    current
  const queued = typeof MessageChannel === 'function'
  let prepared = false,
    pending = false,
    epoch = 0,
    queuedAt = 0,
    queuedEyes,
    preparedRoom = ''
  const channel = queued ? new MessageChannel() : null
  if (channel)
    channel.port1.onmessage = ({ data }) => {
      if (data !== epoch || !pending) return
      pending = false
      if (force || performance.now() - queuedAt > 40) return
      const result = select(queuedAt, instant, 0, queuedEyes, current.feet, false, true)
      queuedEyes = null
      if (!result) return
      result.visible()
      prepared = true
      preparedRoom = result.room
    }
  const slices = [
      [mat(), mat()],
      [mat(), mat()],
    ],
    origin = v3()
  // WebGL copies each upload synchronously. A single typed staging buffer
  // avoids converting a regular JS number sequence at each uniform call.
  const uniformData = new Float32Array(16)
  function uploadMatrix(slot, matrix) {
    uniformData.set(matrix.elements)
    gl.uniformMatrix4fv(slot, false, uniformData)
  }

  signal.addEventListener(
    'abort',
    () => {
      channel?.port1.close()
      channel?.port2.close()
    },
    { once: true },
  )
  let lastSun = '',
    lastWidth = 0,
    lastHeight = 0,
    lastEyes = 0
  function step(now, state, eyes, dt, count) {
    current = state
    instant = game.time
    const feet = state.feet
    const { width, height } = eyes[0].vp
    if (lastWidth !== width || lastHeight !== height || lastEyes !== count || lastSun !== game.weather)
      force = true
    lastWidth = width
    lastHeight = height
    lastEyes = count
    lastSun = game.weather
    epoch++
    pending = false
    let invalidate = false
    if (prepared) {
      const a = eyes[0].position,
        b = eyes[1].position
      const h = walk.address(0.5 * (a.x + b.x), 0.5 * (a.z + b.z)),
        y = 0.5 * (a.y + b.y)
      const room = h && y > h.origin[2] && y < h.origin[2] + h.levels * 3.04 ? h.id : ''
      invalidate = room !== preparedRoom
    }
    info = select(now, instant, dt, eyes, feet, force || state.changed || invalidate)
    if (prepared) {
      info.refresh = true
      prepared = false
    }
    if (queued && now >= info.next - 34 && !info.refresh) {
      pending = true
      queuedAt = now
      queuedEyes = eyes
      channel.port2.postMessage(epoch)
    }
    force = false
  }
  const haze = v3(),
    soles = new Float32Array(6),
    lamp = new Float32Array(40),
    warm = new Float32Array(30)
  function render(eyes, state, now, pair, count, setLayer) {
    const split = true,
      prefill = pair
    const { sunDir, sunTint, fill, evening, horizon, falloff } = game.uniforms
    const dir = sunDir.value
    const lights = game.uniforms
    for (let i = 0; i < 2; i++) lights.soles.value[i].toArray(soles, i * 3)
    for (let i = 0; i < 10; i++) {
      lights.lamp.value[i].toArray(lamp, i * 4)
      lights.warm.value[i].toArray(warm, i * 3)
    }
    haze.copy(horizon.value)
    haze
      .set(Math.sqrt(haze.x), Math.sqrt(haze.y), Math.sqrt(haze.z))
      .lerp(dayHaze, Math.max(0, 1 - evening.value * 1.7) * 0.72)
    bind()
    let shadowTris = 0,
      shadowDraws = 0
    gl.enable(gl.DEPTH_TEST)
    gl.depthMask(true)
    gl.depthFunc(gl.LEQUAL)
    gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE)
    gl.disable(gl.CULL_FACE)
    gl.disable(gl.BLEND)
    if (info.sun) {
      const target = gl.getParameter(gl.FRAMEBUFFER_BINDING)
      light.copy(lightView(eyes[0].position, dir))
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb)
      gl.viewport(0, 0, 1536, 1536)
      gl.clear(gl.DEPTH_BUFFER_BIT)
      const { p, u } = shader.depth
      gl.useProgram(p)
      uploadMatrix(u.vp, light)
      if (u.clock) gl.uniform1f(u.clock, instant)
      gl.enable(gl.POLYGON_OFFSET_FILL)
      gl.polygonOffset(1.2, 1.1)
      const shadows = upload(info.active)
      shadowTris = shadows.tris
      shadowDraws = shadows.draws
      issue(shadows, u)
      gl.disable(gl.POLYGON_OFFSET_FILL)
      gl.bindFramebuffer(gl.FRAMEBUFFER, target)
    }
    const active = info.visible()

    fine.begin(eyes, info.panels)
    stats = upload(active, !info.refresh, fine)
    const passes = pair ? shader.pair : shader.world
    // Keep GPU arithmetic close to the observer. Use the exact same
    // integer origin and projection for the depth and colour passes.
    origin
      .copy(eyes[0].position)
      .multiplyScalar(1 / 16)
      .round()
      .multiplyScalar(16)
    for (let band = 0; band <= (split ? 1 : 0); band++) {
      const views = slices[band]
      for (let j = 0; j < 2; j++) {
        if (split)
          depthSlice(views[j], eyes[j].vpMat, band ? cut - 0.001 : eyes[j].near, band ? eyes[j].far : cut)
        else views[j].copy(eyes[j].vpMat)
        const m = views[j].elements
        for (let row = 0; row < 4; row++)
          m[row + 12] += origin.x * m[row] + origin.y * m[row + 4] + origin.z * m[row + 8]
      }
      if (split) gl.depthRange(band ? 0.34 : 0, band ? 1 : 0.34)
      // Large glass and wall surfaces can cover most of the field of view.
      // Fill the near band's depth first to reject the hidden background.
      if (prefill && !band && stats.nearEnd[2] > stats.boundary[2]) {
        const { p, u } = shader.pre
        const a = eyes[0].position,
          b = eyes[1].position,
          vp = eyes[0].vp
        gl.viewport(vp.x, vp.y, vp.width, vp.height)
        gl.useProgram(p)
        if (u.clock) gl.uniform1f(u.clock, instant)
        gl.uniform3f(u.origin, origin.x, origin.y, origin.z)
        if (u.midpoint) gl.uniform3f(u.midpoint, (a.x + b.x) * 0.5, (a.y + b.y) * 0.5, (a.z + b.z) * 0.5)
        gl.uniform3f(u.eye, a.x, a.y, a.z)
        uploadMatrix(u.vp, views[0])
        uploadMatrix(u.vpR, views[1])
        gl.colorMask(false, false, false, false)
        issue(stats, u, stats.boundary[2], stats.nearEnd[2], 2)
        gl.colorMask(true, true, true, true)
      }
      for (let k = 0; k < passes.length; k++) {
        const start = split && band ? stats.farStart[k] : stats.boundary[k]
        const end = split && !band ? stats.nearEnd[k] : stats.boundary[k + 1]
        if (start === end) continue
        if (k === 3) gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE)
        const { p, u } = passes[k]
        gl.useProgram(p)
        if (u.clock) gl.uniform1f(u.clock, instant)
        if (u['soles[0]']) gl.uniform3fv(u['soles[0]'], soles)
        if (u['lamp[0]']) gl.uniform4fv(u['lamp[0]'], lamp)
        if (u['warm[0]']) gl.uniform3fv(u['warm[0]'], warm)
        if (u.lamplight) gl.uniform1f(u.lamplight, lights.lamplight.value)
        if (u.houseLevel) gl.uniform1f(u.houseLevel, lights.houseLevel.value)
        if (u.direction) gl.uniform3f(u.direction, dir.x, dir.y, dir.z)
        if (u.skyFill) gl.uniform3f(u.skyFill, fill.value.x, fill.value.y, fill.value.z)
        if (u.lightTint) gl.uniform3f(u.lightTint, sunTint.value.x, sunTint.value.y, sunTint.value.z)
        if (u.haze) gl.uniform3f(u.haze, haze.x, haze.y, haze.z)
        if (u.mist) gl.uniform1f(u.mist, falloff.value)
        if (u.evening) gl.uniform1f(u.evening, evening.value)
        if (u.maskOut) gl.uniform1f(u.maskOut, pair ? 1 : 0)
        if (u.shadowing) gl.uniform1f(u.shadowing, 1)
        if (u.light) uploadMatrix(u.light, light)
        const a = eyes[0].position,
          b = eyes[1].position
        gl.uniform3f(u.origin, origin.x, origin.y, origin.z)
        if (u.midpoint) gl.uniform3f(u.midpoint, (a.x + b.x) * 0.5, (a.y + b.y) * 0.5, (a.z + b.z) * 0.5)
        for (let i = 0; i < count; i++) {
          if (!pair) setLayer(i)
          const e = eyes[i]
          const { x, y, width, height } = e.vp
          gl.viewport(x, y, width, height)
          uploadMatrix(u.vp, views[e === eyes[0] ? 0 : 1])
          if (u.eye) gl.uniform3f(u.eye, e.position.x, e.position.y, e.position.z)
          if (pair) uploadMatrix(u.vpR, views[1])
          issue(stats, u, start, end, pair ? 2 : 1)
          if (pair) break
        }
      }
      gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE)
    }
    if (split) gl.depthRange(0, 1)

    // Account for every submitted range, including depth-only and sun work.
    // The same per-eye instance counts apply after the last compaction.
    const totals = buffers.totals()
    return {
      triangles: totals.triangles,
      draws: totals.draws,
      shadowTris,
      shadowDraws,
      blocked: info.blocked,
      room: info.room,
      instances: stats.n,
    }
  }
  const dayHaze = new Vector3(0.633, 0.797, 0.938)
  return {
    step,
    render,
    records: db.records,
    get info() {
      return info
    },
  }
}
