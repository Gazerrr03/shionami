// macOS, optional ASR weights. Only synthetic WAVs. Run from repository root.
import { createServer } from 'node:http'
import { execFileSync } from 'node:child_process'
import { mkdirSync, rmSync } from 'node:fs'
import { once } from 'node:events'
import { setTimeout as wait } from 'node:timers/promises'
import assert from 'node:assert/strict'
import sherpa from 'sherpa-onnx-node'
import { api } from '../server/api.mjs'
import { Utterance } from '../src/app/listen.ts'

const dir = '.work/listen-' + process.pid
mkdirSync(dir, { recursive: true })
const route = api({ statePath: dir + '/journal.json', config: null })
const server = createServer((req, res) => route(req, res, req.url))
server.listen(0, '127.0.0.1')
await once(server, 'listening')
const base = 'http://127.0.0.1:' + server.address().port + '/api/'
function wave(path) {
  const { samples, sampleRate } = sherpa.readWave(path)
  assert.equal(sampleRate, 16000)
  return Int16Array.from(samples, n => Math.round(n * 32767))
}
function speak(line) {
  const file = dir + '/clip.wav'
  execFileSync('/usr/bin/say', ['-v','Tingting','-r','176','--data-format=LEI16@16000','-o',file,line])
  const samples = wave(file)
  const loud = n => Math.abs(n) > 400
  return samples.slice(samples.findIndex(loud), samples.findLastIndex(loud) + 1)
}
async function replay(samples, mode) {
  const events = []
  const calls = []
  const start = performance.now()
  const now = () => Math.round(performance.now() - start)
  const record = event => events.push({ ms: now(), ...event })
  async function post(path, body, signal, headers) {
    const call = { path, ms: now(), bytes: body.byteLength }
    calls.push(call)
    try {
      const res = await fetch(base + path, { method:'POST', body, signal, headers })
      assert.ok(res.ok, String(res.status))
      return await res.json()
    } catch (e) {
      if (!signal.aborted) call.error = e.message
      throw e
    } finally { call.returnMs = now() }
  }
  const hear = async (pcm, signal) => (await post('hear', pcm, signal)).text
  const preview = (pcm, signal, offset, id) => post('hear-preview', pcm, signal,
    { 'X-Frame': String(offset), ...(id ? { 'X-Stream': id } : {}) })
  const gate = new Utterance(record, undefined, mode === 'base' ? undefined : preview)
  const pcm = new Int16Array(samples.length + 32000)
  pcm.set(samples)
  for (let i = 320; i <= pcm.length; i += 320) {
    await wait(Math.max(0, start + i / 16 - performance.now()))
    const state = gate.accept(pcm.subarray(i - 320, i), hear)
    if (mode === 'cancel' && i === 32000) {
      gate.cancel()
      record({kind:'cancel'})
    }
    if (state.end) {
      const reading = gate.takeReading()
      const full = gate.finish()
      const text = (await reading?.result) ?? await hear(full.buffer, new AbortController().signal)
      record({kind:'final', text, audioMs:full.length / 16})
      break
    }
  }
  await wait(150)
  console.log(JSON.stringify({mode, spokenEndMs: samples.findLastIndex(n => Math.abs(n)>400)/16, events, calls}))
  assert.ok(!calls.some(c => c.error))
  assert.ok(events.some(e => e.kind === 'tentative'))
  if (mode === 'cancel') assert.equal(events.at(-1).kind,'cancel')
  else assert.equal(events.at(-1).kind,'final')
  return events.at(-1).text
}
try {
  assert.ok((await (await fetch(base+'state')).json()).streamingSpeech, 'install both ASR models')
  // Warm the full recognizer so its first model load does not bias the baseline.
  assert.ok((await fetch(base+'hear', {method:'POST',body:new Int16Array(8000)})).ok)
  const correction = Int16Array.from([...speak('请把会议安排在星期三'), ...new Int16Array(8000),
    ...speak('不对，我说错了，改到星期五下午三点。')])
  for (const clip of [...process.argv.slice(2).map(wave), correction,
    speak('我没有把钥匙放在书包里，我把它放在门口的桌子上了。'),
    speak('如果明天下雨，我们就不去公园了，留在家里听音乐吧。')]) {
    const baseline = await replay(clip, 'base')
    assert.equal(await replay(clip, 'stream'), baseline)
  }
  await replay(correction, 'cancel')
  // Two independent clients, same frame offsets. A missing packet on A
  // must expire only A. Neither stream should borrow the other's prefix.
  const a = speak('我们今天一起去图书馆看书吧')
  const b = speak('请把会议安排在星期三下午')
  const ids = []
  const send = (clip, i, frame) => fetch(base + 'hear-preview', {
    method:'POST', body:clip.slice(frame * 320, (frame + 16) * 320),
    headers:{'X-Frame': String(frame), ...(ids[i] ? {'X-Stream': ids[i]} : {})},
  })
  const start = performance.now()
  const latest = []
  for (let frame = 0; frame < 80; frame += 16) {
    await wait(Math.max(0, start + (frame + 16) * 20 - performance.now()))
    await Promise.all([a,b].map(async (clip,i) => {
      const result = await (await send(clip,i,frame)).json()
      assert.ok(result.id)
      ids[i] = result.id
      if (result.text) latest[i] = result.text
    }))
    assert.notEqual(ids[0],ids[1])
  }
  assert.match(latest[0], /我们/)
  assert.match(latest[1], /会议/)
  await wait(640)
  assert.equal((await send(a,0,96)).status,409)
  assert.equal((await send(a,0,80)).status,409)
  assert.equal((await send(b,1,80)).status,200)
} finally {
  server.close()
  rmSync(dir, {recursive:true, force:true})
}
