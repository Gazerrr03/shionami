// The test server supplies a blank save and no microphone, model or camera.
// This entry point replaces the animation loop only for --views. It works
// without a headset session and never records pixels or uploads an image.
export async function inspectViews(world, player, draw) {
  const { renderer, screen } = world
  const gl = renderer.getContext()
  const standard = screen.light
  const quest = /Quest/i.test(navigator.userAgent)
  const supports = await navigator.xr?.isSessionSupported('immersive-vr').catch(() => false)
  const report = async (phase, fields = {}) => {
    const response = await fetch('/sample', {
      method: 'POST',
      headers: { 'X-Mate': '1' },
      body: JSON.stringify({ phase, quest, supports, light: screen.light, ...fields }),
    })
    if (!response.ok) throw Error('View report failed')
  }
  const note = document.getElementById('loading')
  document.getElementById('hud').hidden = true
  document.getElementById('lobby').hidden = false
  note.textContent = '正在检查小屋画面。没有开启麦克风或相机。'
  let t = performance.now()
  try {
    for (const light of [true, false]) {
      if (screen.light !== light) screen.toggle()
      for (const place of ['room', 'studio', 'garden', 'deck', 'coast', 'night']) {
        player.travel(place === 'night' ? 'coast' : place)
        if (place === 'night') document.getElementById('day').click()
        world.night.value = Number(place === 'night')
        draw((t += 16))
        const { calls, triangles } = renderer.info.render
        const width = gl.drawingBufferWidth,
          height = gl.drawingBufferHeight
        const samples = new Uint8Array(width * 4),
          bins = new Set()
        for (let i = 1; i <= 5; i++) {
          gl.readPixels(0, Math.floor((height * i) / 6), width, 1, gl.RGBA, gl.UNSIGNED_BYTE, samples)
          for (let j = 0; j < samples.length; j += 16)
            bins.add((samples[j] >> 4) * 256 + (samples[j + 1] >> 4) * 16 + (samples[j + 2] >> 4))
        }
        const glError = gl.getError()
        await report(place, { width, height, calls, triangles, colours: bins.size, glError })
        if (place === 'night') document.getElementById('day').click()
        if (glError || gl.isContextLost() || !calls || triangles < 10000 || bins.size < 12)
          throw Error('Empty or incomplete view')
      }
    }
    await report('done')
    note.textContent = '两档画质共十二个视角已检查。可以关闭测试页。'
  } catch (error) {
    await report('error')
    throw error
  } finally {
    if (screen.light !== standard) screen.toggle()
    if (RETURN_TO_HOUSE) location.replace('http://localhost:5174/')
  }
}
