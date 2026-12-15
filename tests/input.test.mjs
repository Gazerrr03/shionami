import test from 'node:test'
import assert from 'node:assert/strict'
import { intention } from '../src/game/intent.ts'
import { Utterance } from '../src/app/listen.ts'
import { wav } from '../server/speech.mjs'
import { Wave } from '../src/game/wave.ts'
import { Euler, Quaternion, Ray, Vector3 } from 'three'
import { facingRoll, HeadTilt } from '../src/game/tilt.ts'
import { Sticks } from '../src/world/locomotion.ts'

test('thumbsticks have a continuous dead zone, and a held stick cannot restart after a jump or mode switch', () => {
  const sticks = new Sticks(false)
  assert.equal(sticks.gain(0.19, 0, false), 0)
  assert.ok(Math.abs(sticks.gain(0.201, 0, false) * 0.201) < 0.002)
  assert.ok(Math.abs(sticks.gain(0.6, 0, false) * 0.6 - 0.5) < 0.0001)
  assert.ok(Math.abs(sticks.gain(1, 1, false) * Math.SQRT2 - 1) < 0.0001)
  assert.equal(sticks.gain(0, 1, true), 0)
  assert.equal(sticks.gain(0, 1, false), 0)
  sticks.gain(0, 0, false)
  assert.equal(sticks.gain(0, 1, false), 1)
  sticks.select('still')
  assert.equal(sticks.turn([]), false)
  assert.equal(sticks.gain(0, 1, false), 0)
  sticks.select('free')
  assert.equal(sticks.turn([{ gamepad: { axes: [0, 0, 0.6, 0] } }]), false)
  assert.equal(sticks.gain(0, 1, false), 0)
  assert.equal(sticks.turn([]), true)
  assert.equal(sticks.gain(0, 1, false), 1)
  const reduced = new Sticks(true)
  assert.equal(reduced.turn([]), true)
  assert.equal(reduced.gain(1, 0, false), 0)
})

test('a name can address a direct request, never a confirmation or a story', () => {
  const ask = (line) => intention(line, false, true, 'deepseek')
  assert.equal(intention('小deepseek，听首歌吧。', false, false, 'deepseek'), 'record')
  assert.equal(ask('零先听我说完'), 'listen')
  assert.equal(ask('小铃你帮我关掉麦克风'), 'quiet')
  assert.equal(ask('您听我说完'), 'listen')
  assert.equal(ask('能陪我坐一会儿嘛')?.tea, true)
  assert.equal(ask('玲，来击个掌。'), 'five')
  assert.equal(intention('零来击个掌。', false, false, 'deepseek'), undefined)
  for (const line of [
    '零点的时候我还在等地铁',
    'deepseek我不想去海边',
    '小林过来陪陪我',
    'deepseek先别关麦克风',
    '小玲说我们去海边吧',
    '零好呀',
    'deepseek可以',
  ]) {
    assert.equal(ask(line), undefined, line)
    assert.equal(intention(line, 'save', true, 'deepseek'), undefined, line)
  }
})

test('a head tilt is relative to gravity even after turning or travelling', () => {
  const toward = new Vector3()
  const axis = new Vector3(0, 1, 0)
  for (const yaw of [0, -1.41, 2.58]) {
    for (const pitch of [-0.27, 0, 0.33]) {
      for (const bank of [-0.33, 0.25]) {
        const r = new Quaternion().setFromEuler(new Euler(pitch, 1.32, bank, 'YXZ'))
        toward.set(0, 0, -1.9).applyQuaternion(r).applyAxisAngle(axis, yaw)
        assert.ok(Math.abs(facingRoll(r, yaw, toward) - bank) < 1e-5)
        assert.equal(facingRoll(r, yaw + 0.39, toward), undefined)
        assert.equal(facingRoll(r, yaw, toward.negate()), undefined)
      }
    }
  }
})

test('wait for the head to settle and reply once. Looking away or a missing pose breaks the gesture', () => {
  for (const hz of [24, 60, 72, 90, 120])
    for (const side of [1, -1]) {
      const tilt = new HeadTilt()
      const hold = (angle, time) => {
        const result = []
        for (let i = 0; i < Math.floor(hz * time); i++) result.push(tilt.update(1 / hz, angle))
        return result
      }
      const neutral = () => hold(0.041, 0.25)
      const ask = (t) => hold(0.32 * side, t)
      assert.ok(ask(1).every((n) => n === 0))
      neutral()
      assert.ok([...ask(0.19), ...hold(undefined, 0.12), ...ask(0.43)].every((n) => n === 0))
      neutral()
      assert.ok([...hold(0.13, 1), ...hold(0.6, 0.38), ...ask(0.7)].every((n) => n === 0))
      neutral()
      const sequence = ask(7)
      const first = sequence.findIndex(Boolean)
      assert.ok((first + 1) / hz >= 0.26 && (first + 1) / hz < 0.31)
      assert.ok(sequence[first] * side > 0.105)
      assert.ok(sequence.every((v) => Math.abs(v) <= 0.136))
      assert.ok(sequence.slice(hz * 2.1).every((v) => v === 0))
      neutral()
      assert.ok(ask(0.42).at(-1) * side > 0.105)
      assert.ok(hold(undefined, 0.1).every((n) => n === 0))
    }
})
test('a raised hand needs a deliberate wave, not drift, a reach or a lost pose', () => {
  const pattern = [0, 0.16, 0.21, 0.14, 0.05, 0.01, 0.13, 0.23]
  const head = { x: 0, y: 1.63, z: 0 }
  const feed = (tracker, pattern, y = 1.5, step = 97, at = 0) =>
    pattern.filter((x, i) => tracker.sample(at + i * step, { x, y, z: -0.42 }, head)).length
  const tracker = new Wave()
  assert.equal(feed(tracker, pattern), 1)
  assert.equal(feed(tracker, pattern, 1.6, 100, 900), 0)
  assert.equal(feed(tracker, pattern, 1.6, 100, 6000), 1)
  assert.equal(feed(new Wave(), pattern, 1.1), 0)
  assert.equal(feed(new Wave(), pattern, 1.5, 450), 0)
  assert.equal(
    feed(
      new Wave(),
      pattern.map((x) => x * 0.24),
    ),
    0,
  )
  assert.equal(feed(new Wave(), pattern.slice(0, 6)), 0)
  const reach = new Wave()
  assert.ok(pattern.every((v, i) => !reach.sample(i * 110, { x: 0, y: 1.65, z: -0.3 - v }, head)))
})
test('a wave can start at any point after raising either hand', () => {
  for (const hz of [30, 60, 72, 90]) {
    for (const side of [1, -1]) {
      for (let hold = 0; hold <= 3000; hold += 41) {
        const tracker = new Wave()
        const head = { x: 0, y: 1.6, z: 0 }
        let hits = 0
        for (let frame = 0; (frame * 1000) / hz < hold + 1050; frame++) {
          const ms = (frame * 1000) / hz
          const hand =
            ms < hold
              ? { x: side * 0.254, y: 1.484, z: -0.35 }
              : {
                  x: side * (0.164 + 0.152 * Math.sin((Math.PI * 4.68 * (ms - hold)) / 1000)),
                  y: 1.541,
                  z: -0.407,
                }
          if (tracker.sample(ms, hand, head)) hits++
        }
        assert.equal(hits, 1, `${hz} Hz after ${hold} ms, side ${side}`)
      }
    }
  }
})
test('moving the whole body or slowly moving a hand around does not greet', () => {
  for (const sway of [true, false]) {
    const tracker = new Wave()
    for (let ms = 0; ms < 5000; ms += 25) {
      const x = 0.19 * Math.sin(ms * (sway ? 0.012 : 0.0029))
      const hand = { x: 0.06 + x, y: 1.5, z: -0.39 }
      assert.equal(tracker.sample(ms, hand, { x: sway ? x : 0, y: 1.6, z: 0 }), false)
    }
  }
})
test('inviting a trip never counts as accepting one', () => {
  assert.equal(intention('今天有点累，可以陪我去海边走走吗？', false).place, 'coast')
  assert.deepEqual(intention('一起去看夜光浪吧', false), { place: 'coast', night: true })
  for (const t of ['好啊', '我不想去海边', '如果我们去海边呢', '他说“我们去海边”', '想听你说点什么'])
    assert.equal(intention(t, false), undefined)
  assert.deepEqual(intention('一起去看看夜光浪吧', false), { place: 'coast', night: true })
  assert.deepEqual(intention('我想去阳台一起看海', false), { place: 'deck', night: false, watch: true })
  assert.equal(intention('好呀', true), 'accept')
  assert.equal(intention('不去了', true), 'decline')
  assert.equal(intention('能不能过来陪我？', false), 'come')
  assert.equal(intention('让我安静一会儿吧', false), 'quiet')
  assert.equal(intention('别过来', false), 'wait')
  assert.equal(intention('把海玻璃挂到风铃上吧', false), 'hang')
})
test('the gate keeps quiet lead-in, tolerates pauses, and stops at thirty seconds', () => {
  const gate = new Utterance(),
    quiet = new Int16Array(320),
    loud = new Int16Array(320).fill(3840)
  const feed = (frame, n) => Array.from({ length: n }, () => gate.accept(frame)).at(-1)
  assert.equal(feed(quiet, 160).talking, false)
  assert.equal(feed(loud, 2).talking, false)
  assert.equal(feed(loud, 1).talking, true)
  assert.equal(feed(quiet, 24).end, false)
  feed(loud, 36)
  assert.equal(feed(quiet, 37).end, true)
  const pcm = gate.finish()
  assert.ok(pcm.length < 320 * 100)
  assert.equal(pcm[0], 0)
  assert.equal(gate.finish(), null)
  assert.equal(feed(loud, 1499).end, true)
})
test('a pause can cue one nod while keeping the same speech turn', () => {
  const gate = new Utterance()
  const feed = (amplitude, packets) => {
    const pcm = new Int16Array(320).fill(amplitude)
    return Array.from({ length: packets }, () => gate.accept(pcm))
  }
  feed(3840, 5)
  assert.equal(
    feed(0, 20).some((p) => p.pause),
    false,
  )
  feed(3840, 46)
  const breath = feed(0, 31)
  assert.deepEqual(
    breath.findIndex((p) => p.pause),
    11,
  )
  assert.equal(breath.filter((p) => p.pause).length, 1)
  assert.ok(breath.every((p) => p.talking && !p.end))
  feed(3840, 45)
  assert.ok(feed(0, 37).at(-1).end)
  assert.ok(gate.finish().length > 2 * 16000)
})
test('a clear question can finish in 400 ms without submitting a breath or changing the ASR audio', async () => {
  const gate = new Utterance()
  const drafts = []
  const recognize = async (pcm, signal) => {
    drafts.push({ pcm, signal })
    return drafts.length === 1 ? '你呢' : '你呢也想去吗'
  }
  const feed = (amplitude, packets) => {
    const pcm = new Int16Array(320).fill(amplitude)
    return Array.from({ length: packets }, () => gate.accept(pcm, recognize))
  }
  feed(3200, 42)
  feed(0, 11)
  assert.equal(drafts.length, 0)
  feed(0, 1)
  await Promise.resolve()
  assert.equal(drafts.length, 1)
  assert.ok(feed(0, 7).every((p) => !p.end))
  feed(3200, 24)
  assert.equal(drafts[0].signal.aborted, true)
  feed(0, 12)
  await Promise.resolve()
  assert.equal(feed(0, 8).findIndex((p) => p.end), 7)
  const reading = gate.takeReading()
  assert.deepEqual(gate.finish(), new Int16Array(drafts[1].pcm))
  assert.equal(await reading.result, '你呢也想去吗')
  assert.equal(drafts[1].signal.aborted, false)
})
test('an unfinished phrase buys time for the next breath without committing a partial transcript', async () => {
  const gate = new Utterance()
  const drafts = []
  const recognize = async (pcm, signal) => {
    drafts.push({ pcm, signal })
    return drafts.length === 1 ? '我其实想' : '我其实想回去看奶奶。'
  }
  const feed = (amplitude, packets) => {
    const pcm = new Int16Array(320).fill(amplitude)
    return Array.from({ length: packets }, () => gate.accept(pcm, recognize))
  }
  feed(3100, 49)
  feed(0, 22)
  await Promise.resolve()
  assert.ok(feed(0, 50).every((p) => !p.end && p.talking))
  feed(3000, 41)
  assert.ok(drafts[0].signal.aborted)
  feed(0, 22)
  await Promise.resolve()
  const last = feed(0, 15)
  assert.equal(
    last.findIndex((p) => p.end),
    14,
  )
  const reading = gate.takeReading()
  const full = gate.finish()
  assert.equal(await reading.result, '我其实想回去看奶奶。')
  assert.equal(drafts[1].signal.aborted, false)
  assert.equal(drafts.length, 2)
  assert.deepEqual(new Int16Array(drafts[1].pcm), full)
  assert.equal(full.length, (49 + 72 + 41 + 11) * 320)
})

test('reset drops an early reading, late results do not affect the next turn, and waiting is bounded', async () => {
  const gate = new Utterance()
  let release, signal
  const slow = (_, current) => {
    signal = current
    return new Promise((resolve) => (release = resolve))
  }
  const send = (n, high = false) =>
    Array.from({ length: n }, () => gate.accept(new Int16Array(320).fill(high ? 3200 : 0), slow))
  send(32, true)
  send(22)
  const finishFirst = release
  gate.reset()
  assert.ok(signal.aborted)
  send(52, true)
  send(22)
  finishFirst('我觉得')
  await Promise.resolve()
  assert.equal(
    send(30).findIndex((x) => x.end),
    29,
  )
  release('我想说')
  await Promise.resolve()
  assert.equal(
    send(42).findIndex((x) => x.end),
    41,
  )
  gate.reset()
  assert.ok(signal.aborted)
})

test('wave header, sample rate and clipping', () => {
  const b = wav({ sampleRate: 16000, samples: [-1.5, 0, 1.2] })
  assert.equal(b.subarray(0, 4).toString(), 'RIFF')
  assert.equal(b.readUInt32LE(24), 16000)
  assert.equal(b.readUInt32LE(40), 6)
  assert.equal(b.readInt16LE(44), -32767)
  assert.equal(b.readInt16LE(48), 32767)
})

import { lipTrack } from '../src/game/lips.ts'
test('mouth closes between phrases and adapts to different speaking levels', () => {
  const sound = Float32Array.from({ length: 24000 }, (_, i) =>
    i < 5600 || i > 15600 ? 0.046 * Math.sin(i * 0.083) : 0,
  )
  const lips = lipTrack(sound, 24000)
  assert.ok(lips.open[6] > 0.75)
  assert.equal(lips.open[28], 0)
  assert.ok(lips.open[55] > 0.75)
  const bright = lipTrack(
    Float32Array.from({ length: 24000 }, (_, i) => 0.21 * Math.sin(i * 0.49)),
    24000,
  )
  assert.ok(bright.round[3] < lips.round[3])
  assert.ok(bright.gain < lips.gain)
})
test('quiet, watching and high-five are distinct gestures', () => {
  assert.equal(intention('陪我一起看一会儿海吧', false), 'watch')
  assert.equal(intention('我不想看海', false), undefined)
  assert.equal(intention('看着我', false), 'turn')
  assert.equal(intention('来击个掌吧', false), 'five')
})
test('sitting requires an invitation and never follows a quoted wish', () => {
  for (const text of ['能陪我坐一会儿吗？', '一起喝杯茶吧', '我们坐坐吧']) {
    assert.deepEqual(intention(text, false), { place: 'room', night: false, tea: true })
  }
  for (const text of ['他只想坐坐', '我不想喝茶', '如果我说坐一会儿', '一个人坐着真舒服'])
    assert.equal(intention(text, false), undefined)
})

import { tide } from '../src/world/tide.ts'
test('a beach trip needs permission, a step stirs the shore and a stationary head never walks', () => {
  const request = intention('我们一起去海边踩踩水吧', false)
  assert.deepEqual(request, { place: 'coast', night: true, tide: true })
  assert.equal(intention('我不想踩水了', false), undefined)
  assert.equal(intention('如果一起去踩水会怎么样？', true), undefined)
  const clock = { value: 1 },
    surf = tide(clock)
  const head = new Vector3(0.84, -0.57, 16.2)
  const body = new Vector3(0, -2.1, 16.11)
  const emitted = () => surf.uniforms.tideMarks.value.filter((p) => p.z > 0).length
  surf.update(head, body)
  assert.equal(emitted(), 0)
  head.z = 16.4
  surf.update(head, body)
  head.z = 16.81
  surf.update(head, body)
  assert.equal(emitted(), 1)
  for (let i = 0; i < 75; i++) {
    head.x += 0.001
    surf.update(head, body)
    clock.value += 1 / 75
  }
  assert.equal(emitted(), 1)
  const ray = new Ray(new Vector3(0, 0, 17), new Vector3(0, -1, 0))
  assert.equal(surf.tap(ray, 0.8), false)
  assert.equal(surf.tap(ray, Infinity), true)
  assert.equal(emitted(), 2)
  body.z = 17.42
  surf.update(head, body)
  assert.equal(emitted(), 3)
})

test('natural requests can include the day, but quotes, negatives and ambiguous sounds are inert', () => {
  for (const text of [
    '今天好累能陪我坐一会儿吗',
    '这两天心情很差，能不能陪我坐坐？',
    '今晚特别孤单，想有人坐一会儿。',
  ]) {
    assert.ok(intention(text, false)?.tea, text)
  }
  for (const text of [
    '你刚才说陪我坐一会儿',
    '不需要你陪我坐坐',
    '我不想有人陪我坐一会儿',
    '如果有人能陪我坐坐',
    '还记得我们一起去海边吗',
  ]) {
    assert.equal(intention(text, true, true), undefined, text)
  }
  assert.equal(intention('来击个长', false), undefined)
  assert.equal(intention('来击个长', false, true), 'five')
  assert.equal(intention('盐气海玻璃', 'hang', true), undefined)
  assert.equal(intention('盐气海玻璃', 'pick'), undefined)
  assert.equal(intention('盐气海玻璃', 'pick', true), 'pick')
})

test('a refusal, a recollection or a later plan is never an invitation', () => {
  for (const text of [
    '别叫我一起回家',
    '也叫我一起回家',
    '我们不太想去海边',
    '我们以前一起去过海边',
    '你说我们一起去海边吗',
    '明天我们去海边吧',
    '你叫我一起回家的时候下雨了',
    '我本来想去阳台',
    '我还没打算回家',
    '别陪我去海边',
    '一起看看昨天的电影吧',
    '你去海边做什么',
    '你怎么一个人回家的',
  ]) {
    assert.equal(intention(text, true, true), undefined, text)
  }
  for (const text of ['我们一起去海边走走吧', '今天有点不开心，可以陪我去看海吗', '一起去吹海风吧']) {
    assert.equal(intention(text, false)?.place, 'coast', text)
  }
  assert.equal(intention('拿起来', 'pick'), 'pick')
  assert.equal(intention('拿起来', false), undefined)
  assert.equal(intention('捡气海波里', 'pick', true), 'pick')
  assert.equal(intention('捡气海波里', 'hang', true), undefined)
  assert.equal(intention('把它挂到枫林上', 'hang', true), 'hang')
  assert.equal(intention('把它挂到枫林上', false, true), undefined)
  assert.ok(intention('一起采踩水吧', false, true)?.tide)
  assert.equal(intention('一起采踩水吧', false), undefined)
  assert.equal(intention('好呀', false, true), undefined)
  assert.equal(intention('请记住，以后叫我小树。', true, true), undefined)
})

test('an acknowledgement or a request to leave cannot approve a save', () => {
  for (const text of ['嗯', '出发', '去吧', '走吧', '那就去吧', '我在想要不要收藏', '你说好呀']) {
    assert.notEqual(intention(text, 'save', true), 'accept', text)
  }
  assert.equal(intention('好呀', 'save', true), 'accept')
  assert.equal(intention('保存吧', 'save', true), 'accept')
  assert.equal(intention('不了', 'save', true), 'decline')
})

test('only a request plays or stops a record', () => {
  for (const text of [
    '一起听首歌吧',
    '想听点音乐',
    '我们一起听会儿歌',
    '给我放一张唱片',
    '能陪我听听音乐吗',
  ])
    assert.equal(intention(text, false), 'record', text)
  for (const text of ['把音乐关掉', '关掉音乐吧', '音乐停一下', '先不听歌了', '收起唱片'])
    assert.equal(intention(text, false), 'stopRecord', text)
  for (const text of [
    '你想听哪首歌',
    '这首歌叫什么',
    '不想听音乐',
    '风停以前',
    '我好喜欢听歌',
    '上次听的音乐叫什么',
  ])
    assert.equal(intention(text, false), undefined, text)
})

test('holding hands is an explicit request and release is immediate', () => {
  for (const text of ['牵牵手吧', '可以把手借我一会儿吗', '能牵一下我的手吗', '握住我的手']) {
    assert.equal(intention(text, false), 'palm', text)
  }
  for (const text of ['松开手', '不牵了', '放开我的手'])
    assert.equal(intention(text, false), 'release', text)
  for (const text of [
    '朋友握住我的手',
    '不想牵手',
    '我们还牵着手吗',
    '明天我们牵手吧',
    '他说牵手',
    '如果我们牵手',
  ]) {
    assert.equal(intention(text, true), undefined, text)
  }
})

test('a guitar request offers the couch, reported and negative speech never seats either person', () => {
  for (const text of [
    '今天有点累，可以给我弹一小段吗？',
    '可以给我弹一段吉他吗？',
    '我想听你弹琴',
    'mate，给我弹一首曲子吧',
    '再弹一遍',
    '你能弹吉他给我听吗',
    '想听一段吉他',
    '你可以再弹一段吗？',
  ]) {
    assert.deepEqual(intention(text, false), { place: 'room', night: false, recital: true }, text)
  }
  for (const text of [
    '我今天不想听你弹琴',
    '我以前学过弹吉他',
    '刚刚他说能弹吉他吗',
    '你会弹吉他吗',
    '这不是说你弹琴不好',
    '如果我想听吉他呢',
    '你弹的是什么曲子',
    '请记住我喜欢弹吉他',
  ]) {
    assert.equal(intention(text, false), undefined, text)
  }
  for (const text of ['先别弹了', 'mate，不用弹吉他了', '停下弹奏吧', '别再弹了'])
    assert.equal(intention(text, false), 'stopGuitar', text)
  assert.equal(intention('好呀', true), 'accept')
})
