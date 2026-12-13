// Record only this page and its Web Audio output. Neither desktop audio nor
// any hardware microphone is requested. CDP frames carry their own times.
import { mkdtempSync, mkdirSync, linkSync, rmSync, writeFileSync, renameSync } from 'node:fs'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'

export async function recorder(page, id, fixture) {
  mkdirSync('output/showcase', { recursive: true })
  const dir = mkdtempSync('.work/' + id + '-')
  const client = await page.context().newCDPSession(page)
  const frames = []
  if (fixture)
    await page.addInitScript(() => {
      // Only note when Chrome starts the virtual input. Never capture mic data.
      const devices = navigator.mediaDevices
      const open = devices.getUserMedia.bind(devices)
      devices.getUserMedia = async (opts) => {
        const stream = await open(opts)
        window.inputAt = (performance.timeOrigin + performance.now()) / 1000
        return stream
      }
    })
  await page.addInitScript(() => {
    const connect = AudioNode.prototype.connect
    AudioNode.prototype.connect = function (dest, ...args) {
      const result = connect.call(this, dest, ...args)
      if (dest === this.context.destination && this instanceof GainNode && !window.outputCapture) {
        const bus = this.context.createMediaStreamDestination()
        connect.call(this, bus)
        const recorder = new MediaRecorder(bus.stream, {
          mimeType: 'audio/webm;codecs=opus',
          audioBitsPerSecond: 160000,
        })
        const packet = [],
          record = { recorder, packet }
        window.outputCapture = record
        recorder.ondataavailable = (e) => packet.push(e.data)
        recorder.onstart = () => (record.start = (performance.timeOrigin + performance.now()) / 1000)
        recorder.start(500)
      }
      return result
    }
  })
  const collect = (e) => {
    void client.send('Page.screencastFrameAck', { sessionId: e.sessionId }).catch(() => {})
    if (!e.metadata.timestamp) return
    if (frames.length && e.metadata.timestamp - frames.at(-1).time < 1 / 50) return
    const file = join(dir, frames.length + '.jpg')
    writeFileSync(file, Buffer.from(e.data, 'base64'))
    frames.push({ time: e.metadata.timestamp, file })
  }
  async function begin() {
    await page.waitForSelector('#hud:visible')
    client.on('Page.screencastFrame', collect)
    await client.send('Page.startScreencast', { format: 'jpeg', quality: 94, everyNthFrame: 1 })
    await page.dblclick('#speaker')
    await page.waitForFunction(() => window.outputCapture?.start)
    assert.equal(await page.getAttribute('#speaker', 'aria-pressed'), 'false')
  }
  async function finish() {
    const sound = await page.evaluate(async () => {
      const { start, recorder, packet } = window.outputCapture
      const stopped = new Promise((resolve) => (recorder.onstop = resolve))
      recorder.stop()
      await stopped
      const reader = new FileReader()
      const ready = new Promise((resolve) => (reader.onload = resolve))
      reader.readAsDataURL(new Blob(packet))
      await ready
      return { start, inputAt: window.inputAt, base64: reader.result.split(',')[1] }
    })
    await client.send('Page.stopScreencast')
    // Queued CDP messages can arrive after the stop reply, especially
    // while FFmpeg blocks the JS loop. Freeze the frame list before encoding.
    client.off('Page.screencastFrame', collect)
    await client.detach()
    const file = join(dir, 'sound.webm')
    writeFileSync(file, Buffer.from(sound.base64, 'base64'))
    const first = sound.start,
      end = frames.at(-1).time
    const fps = 30,
      count = Math.floor((end - first) * fps)
    // A nominal 30 fps file can still hide long gaps under load. Measure
    // distinct page captures during the clip, before resampling or encoding.
    const gaps = frames
      .slice(1)
      .map(({ time }, i) => 1000 * (time - Math.max(first, frames[i].time)))
      .filter((ms) => ms > 0)
      .sort((a, b) => a - b)
    const stats = {
      frames: frames.length,
      count,
      duration: end - first,
      offset: first - frames[0].time,
      capturedHz: Math.round((10 * gaps.length) / (end - first)) / 10,
      p95Ms: Math.round(gaps[Math.floor(gaps.length * 0.95)]),
      slowestMs: Math.round(gaps.at(-1)),
      over250Ms: gaps.filter((ms) => ms > 250).length,
    }
    console.log(id, dir, stats)
    writeFileSync(join(dir, 'clock.json'), JSON.stringify({ stats, frames }))
    assert.ok(count > 25 && count < fps * 180, 'Invalid capture length')
    if (process.env.CAPTURE_STRICT === '1')
      assert.ok(stats.capturedHz >= 21 && stats.p95Ms < 95 && stats.over250Ms <= 1, 'Uneven capture')
    let j = 0
    for (let i = 0; i < count; i++) {
      const when = first + i / fps
      while (j < frames.length - 1 && when > (frames[j].time + frames[j + 1].time) * 0.5) j++
      linkSync(frames[j].file, join(dir, 'n' + String(i).padStart(5, '0') + '.jpg'))
    }
    const output = 'output/showcase/' + id + '.mp4'
    const encoded = join(dir, 'finished.mp4')
    const mix = []
    if (fixture) {
      const delay = Math.round(1000 * (sound.inputAt - first))
      assert.ok(delay > 0 && delay < 1000 * stats.duration)
      const filter =
        '[2:a]aresample=48000,aformat=channel_layouts=stereo,adelay=' +
        delay +
        '|' +
        delay +
        '[caller];' +
        '[1:a][caller]amix=inputs=2:normalize=0:duration=first[mix]'
      mix.push('-i', fixture, '-filter_complex', filter, '-map', '0:v', '-map', '[mix]')
    }
    execFileSync(
      'scripts/ffmpeg.sh',
      [
        '-nostdin',
        '-y',
        '-loglevel',
        'error',
        '-framerate',
        String(fps),
        '-start_number',
        '0',
        '-i',
        join(dir, 'n%05d.jpg'),
        '-i',
        file,
        ...mix,
        '-vf',
        'scale=in_range=full:out_range=tv:out_color_matrix=bt709,format=yuv420p',
        '-colorspace',
        'bt709',
        '-color_trc',
        'bt709',
        '-color_primaries',
        'bt709',
        '-c:v',
        'libx264',
        '-crf',
        '16',
        '-threads',
        '4',
        '-preset',
        'fast',
        '-c:a',
        'aac',
        '-b:a',
        '160k',
        '-movflags',
        '+faststart',
        '-shortest',
        encoded,
      ],
      { stdio: 'inherit' },
    )
    execFileSync(
      'scripts/ffmpeg.sh',
      [
        '-nostdin',
        '-v',
        'error',
        '-xerror',
        '-i',
        encoded,
        '-map',
        '0:v',
        '-map',
        '0:a',
        '-f',
        'null',
        '-',
      ],
      { stdio: 'inherit' },
    )
    renameSync(encoded, output)
    mkdirSync('output/qa', { recursive: true })
    writeFileSync(
      'output/qa/capture-' + id + '.json',
      JSON.stringify(
        {
          scope: 'Chrome screencast intervals before resampling. Not headset or game FPS.',
          ...stats,
        },
        null,
        2,
      ),
    )
    console.log(output)
  }
  // A failed interaction can also leave hundreds of MB of temporary frames.
  const dispose = () => rmSync(dir, { recursive: true, force: true })
  return { begin, finish, dispose }
}
