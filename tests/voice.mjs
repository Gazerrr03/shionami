// Exercise the real, offline Chinese voice pathway using fictional test lines.
// This test does not use a microphone, a conversation model or a save file.
import { mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs'
import { intention, walkingPace } from '../src/game/intent.ts'
import { synthesize, recognize, openRecognizer } from '../server/speech.mjs'
import assert from 'node:assert/strict'

const examples = [
  ['来击个掌。', 'five'],
  ['过来陪陪我。', 'come'],
  ['今天好累，能陪我坐一会儿吗？', 'tea'],
  ['我们一起去看看夜光浪吧。', 'coast'],
  ['好呀。', 'accept'],
  ['捡起海玻璃。', 'pick'],
  ['我们一起去海边踩踩水吧。', 'tide'],
  ['我们回家吧。', 'room'],
  ['把它挂到风铃上。', 'hang'],
  ['我们去阳台吧。', 'deck'],
  ['一起看一会儿海吧。', 'watch'],
  ['看看我。', 'turn'],
  ['让我安静一会儿。', 'quiet'],
  ['先别过来。', 'wait'],
  ['我不想去海边。', undefined],
  ['我不是要叫你过来。', undefined],
  ['我今天心情有点低落。', undefined],
  ['好久没听到风铃了。', undefined],
  ['别叫我一起回家。', undefined],
  ['我不太想去海边。', undefined],
  ['如果我们一起回家会怎么样？', undefined],
  ['我下班回家之后就不想动了。', undefined],
  ['今天开会的时候我一句话也没说。', undefined],
  ['现在我只想让你听我说完。', undefined],
  ['你能不能别总是给我建议？', undefined],
  ['今天过得不太好，能听我说一会儿吗？', undefined],
  ['昨天晚上我去海边散步了。', undefined],
  ['请记住，以后叫我小树。', undefined],
  ['你还记得我的名字吗？', undefined],
  ['不是不想和你聊天，我只是不知道该说什么。', undefined],
  ['现在已经好多了，谢谢你听我说。', undefined],
]
const addressed = [
  ['deepseek，看看我。', 'turn'],
  ['deepseek，我们到阳台去吧。', 'deck'],
  ['小deepseek，过来陪陪我。', 'come'],
  ['deepseek，来击个掌。', 'five'],
  ['deepseek，能牵一下我的手吗？', 'palm'],
  ['deepseek，先听我说完。', 'listen'],
  ['deepseek，能陪我坐一会儿吗？', 'tea'],
  ['deepseek，关掉麦克风。', 'quiet'],
  ['deepseek，让我安静一会儿。', 'quiet'],
  ['deepseek，一起听首歌吧。', 'record'],
  ['deepseek，把音乐关掉。', 'stopRecord'],
  ['deepseek，我们一起等流星吧。', 'coast'],
  ['deepseek，我们去海边吧。', 'coast'],
  ['deepseek，我不想去海边。'],
  ['deepseek，昨天我跟朋友去看海了。'],
  ['deepseek，我没叫你过来。'],
  ['deepseek，你记得我喜欢的颜色吗？'],
  ['deepseek，我真的不知道今天该做什么了。'],
  ['我昨天跟小玲说，我们去海边吧。'],
  ['小玲说，明天和我去看海吧。'],
  ['零点的时候我还在等地铁。'],
  ['deepseek，今天先不放音乐了。'],
  ['deepseek，你先别关麦克风。'],
  ['deepseek，你还记得那次陪我喝茶吗？'],
  ['deepseek，我今天很高兴。'],
  ['deepseek，别叫我一起回家。'],
]
// Keep later activities separate so the original recognizer comparison
// can still be replayed against the same lines and room noise.
const outings = [
  ['deepseek，今天有点累，可以给我弹一小段吗？', 'recital'],
  ['能给我弹一段吉他吗？', 'recital'],
  ['我想听你弹吉他。', 'recital'],
  ['你能弹首曲子给我听吗？', 'recital'],
  ['先别弹吉他了。', 'stopGuitar'],
  ['停止演奏吧。', 'stopGuitar'],
  ['陪我散散步吧。', 'stroll'],
  ['你能陪我散步吗？', 'stroll'],
  ['我们一起走到海边吧。', 'stroll'],
  ['我们走路去海边吧。', 'stroll'],
  ['你能走慢一点吗？', 0.66],
  ['正常走吧。', 1],
  ['deepseek，等等我。', 'pause'],
  ['你能等我一下吗？', 'pause'],
  ['接着走吧。', 'resume'],
  ['继续散步吧。', 'resume'],
  ['别走了。', 'wait'],
  ['我小时候学过弹琴。'],
  ['我今天没让她弹吉他。'],
  ['弹吉他很难吧。'],
  ['上次弹的曲子叫什么？'],
  ['我在听同事弹琴。'],
  ['你是不是想弹吉他？'],
  ['我今天不想去散步了。'],
  ['别等我。'],
  ['你不用等我了。'],
  ['他说让我们继续走。'],
  ['昨天我们一起去海边散步了。'],
  ['我没说要走到海边。'],
  ['明天我们可以一起散步吗？'],
  ['我陪妈妈散步的时候聊了好多。'],
  ['他说他会等我一下。'],
  ['我想再听你讲一件事。'],
  ['你能别走那么快吗？', 0.66],
]
import { Utterance } from '../src/app/listen.ts'
import { execFileSync } from 'node:child_process'
import { rmSync } from 'node:fs'
import sherpa from 'sherpa-onnx-node'
import { createHash } from 'node:crypto'
import { parseArgs } from 'node:util'
import { join, basename } from 'node:path'

const {
  values: { fixtures, voice, asr, kind, address, out, activities },
} = parseArgs({
  options: {
    address: { type: 'boolean' },
    activities: { type: 'boolean' },
    kind: { type: 'string' },
    voice: { type: 'string' },
    fixtures: { type: 'string' },
    asr: { type: 'string' },
    out: { type: 'string' },
  },
})
if (fixtures) mkdirSync(fixtures, { recursive: true })

// Feed the same 20 ms packets and speech gate as public/pcm.js. Silence at
// either end matters for recognizing the first and last words of an utterance.
function microphone({ samples, sampleRate }) {
  const gate = new Utterance(),
    frame = new Int16Array(320)
  for (let i = 0; i < 20; i++) gate.accept(frame)
  let i = 0,
    phase = 0,
    sum = 0,
    count = 0
  for (const sample of samples) {
    sum += sample
    count++
    phase += 16000
    if (phase < sampleRate) continue
    phase -= sampleRate
    frame[i++] = Math.round(32767 * Math.min(1, Math.max(-1, sum / count)))
    sum = count = 0
    if (i === 320) {
      if (gate.accept(frame.slice()).end) return gate.finish()
      i = 0
    }
  }
  frame.fill(0, i)
  gate.accept(frame.slice())
  frame.fill(0)
  for (let n = 0; n < 37; n++) if (gate.accept(frame).end) break
  return gate.finish()
}

function systemSpeech(text) {
  // A different speaker for testing only. Never packaged or used in the game.
  mkdirSync('.work', { recursive: true })
  const tmp = '.work/say-' + process.pid + '.wav'
  try {
    execFileSync('/usr/bin/say', ['-v', voice, '--data-format=LEI16@16000', '-o', tmp, text])
    return sherpa.readWave(tmp)
  } finally {
    rmSync(tmp, { force: true })
  }
}
async function input(text) {
  const file =
    fixtures &&
    join(
      fixtures,
      createHash('sha256')
        .update((voice ?? '') + text)
        .digest('hex') + '.pcm',
    )
  if (file && existsSync(file)) {
    const raw = readFileSync(file)
    return new Int16Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length))
  }
  const pcm = microphone(voice ? systemSpeech(text) : await synthesize(text))
  assert.ok(pcm, 'Speech gate discarded the whole line')
  if (file) writeFileSync(file, pcm)
  return pcm
}

function distance(a, b) {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 0; i < a.length; i++) {
    let diag = row[0]
    row[0]++
    for (let j = 0; j < b.length; j++) {
      const prev = row[j + 1]
      row[j + 1] = Math.min(row[j] + 1, prev + 1, diag + Number(a[i] !== b[j]))
      diag = prev
    }
  }
  return row[b.length]
}

const lines = []
for (const [text, expected] of activities ? outings : address ? addressed : examples)
  lines.push({ text, expected, pcm: await input(text) })
const engine = await openRecognizer(asr, kind)
const results = []
const normalized = (text) => text.replace(/[^\p{L}\d]/gu, '')
for (const { text, expected, pcm } of lines) {
  const start = performance.now()
  const transcript = await recognize(
    Float32Array.from(pcm, (s) => s / 32768),
    engine,
  )
  const ms = Math.round(performance.now() - start)
  const action = intention(
    transcript,
    expected === 'pick' || expected === 'hang' ? expected : !activities,
    true,
    'deepseek',
  )
  const actual =
    (activities ? walkingPace(transcript, true, 'deepseek') : undefined) ??
    (typeof action === 'object'
      ? ['tea', 'tide', 'recital', 'stroll'].find((k) => action[k]) || action.place
      : action)
  const pass = actual === expected
  results.push({ text, transcript, expected: expected ?? null, actual: actual ?? null, pass, ms })
  console.log(pass ? 'OK' : 'Review', text, transcript, actual ?? '-', ms)
}
const negative = results.filter((r) => r.expected === null)
const errors = results.reduce((n, r) => n + distance(normalized(r.text), normalized(r.transcript)), 0)
const characters = results.reduce((n, r) => n + normalized(r.text).length, 0)
const summary = {
  model: asr ? basename(asr) : 'default',
  synthetic: true,
  voice: voice ?? 'Qwen3-TTS-12Hz-0.6B-Base-8bit',
  commands: results.length - negative.length,
  matched: results.filter((r) => r.expected !== null && r.pass).length,
  neutralOrRefusal: negative.length,
  falsePositive: negative.filter((r) => !r.pass).length,
  errors,
  characters,
  medianAsrMs: results.map((r) => r.ms).sort((a, b) => a - b)[Math.floor(results.length / 2)],
}
mkdirSync('output/qa', { recursive: true })
const suffix = voice ? 'system' : 'qwen3'
const report =
  out ||
  (activities
    ? 'output/qa/activities-' + suffix + '.json'
    : address
      ? 'output/qa/address-' + suffix + '.json'
      : 'output/qa/voice.json')
writeFileSync(report, JSON.stringify({ summary, results }, null, 2) + '\n')
console.log(summary)
assert.equal(summary.falsePositive, 0, 'Ordinary speech or a refusal triggered a command')
