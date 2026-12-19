import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { MathUtils } from 'three'
import { lipTrack } from '../../src/game/lips.ts'
import { DeepSeekPerformance, layerFace } from '../../src/game/deepseek-performance.ts'
import samples from '../../src/game/expression-samples.json' with { type: 'json' }
import voice from '../../assets/mates/whale-01/voices/whale-zh-v1/voice.json' with { type: 'json' }

export const draft = samples.find(s => s.id === 'speech-smile')
const hold = draft.beats[0][1]
const serious = { suppress: 1, brow: -.42 }
const sustained = pose => ({ ...draft, beats: [[.13, pose], [.81, pose]] })
export const comparisons = { serious: sustained(serious), held: sustained(hold), release: draft }

// One public take for every view. The last phrase spans the opening, slip and release.
export const audio = 'assets/mates/whale-01/voices/whale-zh-v1/' + voice.audio
export const offset = 6.8
const wav = readFileSync(audio)
assert.equal(voice.distribution, 'public')
assert.equal(createHash('sha256').update(wav).digest('hex'), voice.sha256)
assert.equal(wav.toString('ascii', 36, 40), 'data')
assert.equal(wav.readUInt16LE(22), 1)
assert.equal(wav.readUInt16LE(34), 16)
const start = 44 + 2 * offset * voice.sampleRate
const pcm = Float32Array.from({ length: (wav.length - start) / 2 }, (_, i) => wav.readInt16LE(start + i * 2) / 32768)
const track = lipTrack(pcm, voice.sampleRate)
export const fps = track.framesPerSecond

// Fixed clock, blink and camera-independent inputs. Match Body's vowel damping.
export function replay({ take = draft, smile = 1, voiced = true, stop, seriousAt } = {}) {
  const actor = new DeepSeekPerformance()
  assert.ok(actor.rehearse(take))
  let open = 0, round = .28
  return Array.from({ length: 3 * fps }, (_, i) => {
    if (i === stop) actor.release()
    const accent = actor.step(i ? 1 / fps : 0)
    const blink = Math.max(0, 1 - Math.abs(i - 57) / 5)
    const base = i >= seriousAt ? 0 : smile
    const pose = layerFace({
      'Lip.Smile.L': base, 'Lip.Smile.R': base, 'Blink.L': blink, 'Blink.R': blink,
      'Brow.Lift.L': .12 * base, 'Brow.Lift.R': .12 * base, Blush: .16 * base,
    }, accent, true)
    open = MathUtils.damp(open, track.open[i] ?? 0, 32, 1 / fps)
    round = MathUtils.damp(round, track.round[i] ?? .27, 18, 1 / fps)
    const speech = voiced && (i < track.open.length || open > .002) ? { open, round } : undefined
    return { pose, speech }
  })
}
