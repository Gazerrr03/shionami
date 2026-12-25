import { publicSelection } from '../server/project.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { MeshBasicMaterial, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { Body } from '../src/game/body.ts'
import { DeepSeek } from '../src/game/deepseek.ts'
import { composeDeepSeekFace } from '../src/game/deepseek-face.ts'
import { DeepSeekPerformance, layerFace } from '../src/game/deepseek-performance.ts'
import { PartArbitration, finRoll } from '../src/game/part-arbitration.ts'
import poses from '../studio/quest3/deepseek/face/v4-poses.json' with { type: 'json' }
import draft from '../studio/quest3/deepseek/expressions/remembered.json' with { type: 'json' }

const voice = { active: true, open: .8, round: .25 }
const near = (a, b) => assert(Math.abs(a - b) < 1e-10, a + ' vs ' + b)
const file = await readFile(new URL('..' + publicSelection.avatar.url, import.meta.url))
const loader = new GLTFLoader()
loader.register(() => ({ name: 'skipImages', loadMaterial: async () => new MeshBasicMaterial() }))
const glb = await loader.parseAsync(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength), '')
const face = glb.scene.getObjectByName('Face')

// V4+ Eye.L/R | rim, last 46 vertices. Same paired edge check as
// studio/quest3/deepseek/face/validate_geometry.py, in GLB Y-up metres.
function checkGap(weights, side, closed) {
  const first = side === 'L' ? 4768 : 9195
  const y = i => {
    let v = face.geometry.attributes.position.getY(first + i)
    for (const [key, weight] of Object.entries(weights)) {
      if (weight) v += weight * face.geometry.morphAttributes.position[face.morphTargetDictionary[key]].getY(first + i)
    }
    return v
  }
  for (let j = 1; j <= 22; j++) {
    const gap = (y(j) - y(46 - j)) * 1000
    assert(gap >= 0 && (!closed || gap <= .2), side + ' lid ' + j + ' gap mm ' + gap)
  }
}

test('authored closures and smile lids consume a blink locally, including its tail, then rearm', () => {
  for (const stem of ['Blink', 'Lid.Happy', 'Lid.Squint']) {
    const parts = new PartArbitration()
    const pose = Object.freeze({ [stem + '.L']: 1, 'Brow.Warm.L': .6, LookSide: -.7 })
    for (let i = 0; i <= 100; i++) {
      const blink = 1 - Math.abs(i - 50) / 50
      const f = parts.face(.002, i < 40 ? pose : { LookSide: -.7, 'Brow.Warm.L': .6 }, blink)
      near(f[stem + '.L'], i < 40 ? 1 : 0)
      near(f['Blink.L'], stem === 'Blink' && i < 40 ? 1 : 0)
      near(f['Blink.R'], blink)
      near(f['Brow.Warm.L'], .6)
      near(f.LookSide, -.7)
      checkGap(f, 'L', i < 40 && stem !== 'Lid.Squint')
      checkGap(f, 'R', blink === 1)
    }
    near(parts.face(.01, {}, 1)['Blink.L'], 1)
  }
})

test('both rims stay ordered throughout a pat over squint, soft lids and a moving blink', () => {
  const parts = new PartArbitration()
  for (let i = 0; i <= 100; i++) {
    const pat = 1 - Math.abs(50 - i) / 50
    const blink = Math.max(0, 1 - Math.abs(54 - i) / 10)
    const pose = { ...poses.A4_shy_happy, 'Blink.L': pat, 'Blink.R': pat }
    const f = parts.face(.01, pose, blink, voice)
    for (const side of ['L', 'R']) {
      near(f['Blink.' + side], pat)
      checkGap(f, side, pat === 1)
    }
  }
})

test('silent consonants close the jaw, vowels keep corners and brows, release tracks a changing pose', () => {
  const parts = new PartArbitration()
  const laugh = Object.freeze({ ...poses.B4_big_laugh, 'Lip.Smile.L': .48 })
  for (const open of [0, .8, 1, 0]) {
    const f = parts.face(.01, laugh, .8, { ...voice, open })
    const vowel = Math.min(1, open * 1.035)
    near(f['Lip.Round'], vowel * .075)
    near(f['Lip.Open'], vowel * .925 * .39)
    near(f['Jaw.Open'], open * .14 * 1.92)
    near(f['Lip.Open.Laugh'], vowel * .925 * .61)
    near(f['Lip.Smile.L'], .48)
    near(f['Brow.Warm.L'], .95)
  }
  const mid = parts.face(.075, laugh, 0)
  near(mid['Lip.Open.Laugh'], .5)
  near(mid['Jaw.Open'], .46)
  const current = poses.A1_worry
  const next = parts.face(.025, current, 0)
  assert(next['Lip.Open.Worry'] > .45 && next['Lip.Open.Worry'] < .9)
  near(next['Lip.Open.Laugh'], 0)
  near(next['Lip.Smile.L'], 0)
  assert.deepEqual(parts.face(.06, current, 0), composeDeepSeekFace(current))
})

test('single, paired and combined inputs settle independently or together across refresh rates', () => {
  for (const hz of [30, 72, 120]) for (let mask = 0; mask <= 7; mask++) {
    for (const [handEnd, voiceEnd] of [[.7, 1.2], [1.2, .7], [.7, .7]]) {
      const parts = new PartArbitration(), player = new DeepSeekPerformance()
      assert(player.rehearse(draft))
      for (let i = 0; i < hz * 2; i++) {
        const t = i / hz, dt = 1 / hz
        const accent = player.step(dt)
        const pat = mask & 1 && t < handEnd ? 1 : 0
        const speaking = mask & 2 && t < voiceEnd
        const blink = mask & 4 ? Math.max(0, 1 - Math.abs(t - .5) * 10) : 0
        const base = { ...poses.A4_shy_happy, 'Blink.L': pat, 'Blink.R': pat }
        const pose = layerFace(base, accent, false)
        const f = parts.face(dt, pose, blink, speaking ? voice : undefined)
        const hair = parts.hair(accent, pat, player.releasing)
        near(f['Blink.L'], pat)
        near(f['Lip.Smile.L'], Math.min(accent.smile ?? 0, 1 - .52 * f['Lip.Open.Small']))
        if (speaking) near(f['Lip.Open'] + f['Lip.Round'] + f['Lip.Open.Small'], voice.open * (1 - .27 * .95))
        if (t > voiceEnd + .15) near(f['Lip.Open.Small'], .95)
        near(finRoll(1, hair, pat), pat ? -.32 : .223 * (accent.fins ?? 0))
        if (t > 1.6) assert.deepEqual(f, composeDeepSeekFace(poses.A4_shy_happy))
      }
    }
  }
})

test('lifting a hand during cancellation cannot reveal hidden fin lift or tilt', () => {
  for (const coverage of [.5, 1]) for (const sign of [-1, 1]) {
    const parts = new PartArbitration(), player = new DeepSeekPerformance()
    assert(player.rehearse(draft))
    player.step(.25)
    const peak = { ...player.step(.29), tilt: .4 }
    const visible = parts.hair(peak, coverage, false)
    const cap = Math.abs(finRoll(sign, visible, coverage) - finRoll(sign, {}, coverage))
    const token = player.token
    player.release()
    assert.equal(player.rehearse(draft, token), false)
    for (let i = 0; i < 20; i++) {
      const accent = player.step(.01)
      const hair = parts.hair({ ...accent, tilt: player.releasing ? .4 : 0 }, 0, player.releasing)
      assert(Math.abs(finRoll(sign, hair, 0)) <= cap + 1e-10)
    }
    near(finRoll(sign, parts.hair(peak, 0, false), 0), finRoll(sign, peak, 0))
  }
})

test('a new turn during release and disabling during a peak keep voice but never replay the old cue', () => {
  for (const end of ['replace', 'disable']) {
    const player = new DeepSeekPerformance(), parts = new PartArbitration()
    assert(player.rehearse(draft))
    const old = player.token
    player.step(.26)
    const peak = player.step(.28)
    assert(peak.fins > .6 && peak.smile > .3)
    parts.hair(peak, 1, false)
    if (end === 'replace') {
      player.release()
      player.step(.04)
      assert(player.rehearse(draft))
    } else player.step(.01, true)
    assert(!player.rehearse(draft, old))
    const fresh = player.step(.01)
    const hair = parts.hair(fresh, 0, player.releasing)
    assert(Math.abs(finRoll(1, hair, 0)) < .01)
    const f = parts.face(.01, layerFace({}, fresh, false), 0, voice)
    near(f['Lip.Smile.L'], 0)
    near(f['Lip.Open'] + f['Lip.Round'], .8)
    if (end === 'disable') {
      for (let i = 0; i < 8; i++) assert.deepEqual(player.step(.25), {})
    } else assert(player.step(.2).fins > .4)
  }
})

test('new speech, reset and invalid samples cannot restore the previous take', () => {
  const parts = new PartArbitration()
  for (const dt of [.5, NaN, -1, Infinity]) {
    parts.face(.016, poses.A4_shy_happy, .4, voice)
    assert.deepEqual(parts.face(dt, {}, .9), composeDeepSeekFace())
    near(parts.face(.01, {}, 1)['Blink.L'], 1)
  }
  parts.face(.01, {}, 0, voice)
  parts.face(.04, {}, 0)
  near(parts.face(.01, {}, 0, { ...voice, round: 1 })['Lip.Round'], .8)
  parts.reset()
  const bad = parts.face(.01, poses.A4_shy_happy, NaN, { ...voice, open: Infinity })
  assert.deepEqual(bad, composeDeepSeekFace(poses.A4_shy_happy))
  near(finRoll(1, { fins: NaN, tilt: Infinity }, NaN), 0)
})

test('Body with missing fin bindings still speaks, reacts, cancels and writes matching outlines', () => {
  for (const name of ['FinL', 'FinR']) glb.scene.getObjectByName(name).name = 'Unbound' + name
  const actor = new DeepSeek(glb, { value: 0 }), body = new Body(actor)
  assert(!actor.bones.FinL && !actor.bones.FinR)
  const eyes = new Vector3(0, 1.54, 1.26)
  const tick = n => {
    for (let i = 0; i < n; i++) {
      body.senses.begin()
      body.update(1 / 60, eyes)
      actor.updateMatrixWorld(true)
    }
  }
  const key = name => face.morphTargetInfluences[face.morphTargetDictionary[name]]
  tick(10)
  assert(body.performance.rehearse(draft))
  body.speaking = true
  body.amplitude = body.rounding = NaN
  tick(1)
  body.rounding = .28
  body.amplitude = .8
  body.patted = true
  tick(35)
  assert(key('Blink.L') > .99 && key('Lip.Smile.L') > .5)
  assert(key('Lip.Open') + key('Lip.Round') > .79)
  body.patted = false
  body.touches.trigger({ zone: 'fin', side: 1, point: eyes }, 'touch')
  tick(6)
  assert(body.touches.active)
  const token = body.performance.token
  body.performance.reset()
  tick(1)
  assert(!body.performance.rehearse(draft, token))
  assert(key('Lip.Open') + key('Lip.Round') > .79)
  body.speaking = false
  body.amplitude = 0
  body.relocate()
  tick(1)
  near(key('Lip.Open'), 0)
  near(key('Lip.Round'), 0)
  const line = actor.getObjectByName('Head_|_Line')
  for (const [name, slot] of Object.entries(line.morphTargetDictionary))
    near(line.morphTargetInfluences[slot], key(name))
})
