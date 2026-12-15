import assert from 'node:assert/strict'
import test from 'node:test'
import { bindDeepSeekFace, composeDeepSeekFace, expandHeadV2, faceControl, faceTargets } from '../src/game/deepseek-face.ts'

const keys = Object.keys(faceTargets)
const shy = expandHeadV2({ Bashful: 1, Blush: .8, LookSide: -.77, LookDown: .7 })

test('a blink only replaces the lid shape on the closing side', () => {
  for (const side of ['L', 'R']) {
    const blink = 'Blink.' + side
    for (const lift of [shy, expandHeadV2({ Surprise: 1 })]) {
      for (let i = 0; i <= 100; i++) {
        const t = i / 100
        const next = composeDeepSeekFace({ ...lift, [blink]: t })
        for (const k of keys) {
          const lid = k.startsWith('Lid.') && k.endsWith('.' + side)
          assert.equal(next[k], k === blink ? t : lid ? lift[k] * (1 - t) : lift[k], k)
        }
      }
      assert.deepEqual(composeDeepSeekFace(lift), lift)
    }
  }
})

test('recorded weights are expanded without a second live compensation pass', () => {
  const old = { 'Blink.L': .75, 'Blink.R': .25, Smile: .4, Parted: .1, Bashful: .25,
    LookDown: .63, LookSide: -.31, Blush: .9, Surprise: .11 }
  const take = expandHeadV2(old)
  assert.equal(take['Lid.Soft.L'], .25)
  assert.equal(take['Lip.Tense'], .25)
  assert.equal(take['Brow.Warm.R'], .4)
  assert.equal(take['Lip.Open'], .1)
  assert.equal(take['Lip.Round'], .11)
  assert.equal(take.LookSide, -.31)
  assert.deepEqual(new Set(Object.values(faceTargets).map(([src]) => src)), new Set(Object.keys(old)))
})

test('speech controls aperture and rounding, releases back to the underlying pose', () => {
  for (const pose of [shy, expandHeadV2({ Smile: 1 }), expandHeadV2({ Surprise: 1 })]) {
    const full = composeDeepSeekFace(pose, { open: .8, round: .25 })
    assert(Math.abs(full['Lip.Open'] - .6) < 1e-12)
    assert.equal(full['Lip.Round'], .2)
    for (const k of keys.filter(k => !k.startsWith('Lip.'))) assert.equal(full[k], pose[k])
    const closed = composeDeepSeekFace(pose, { open: 0, round: 1 })
    assert.equal(closed['Lip.Open'] + closed['Lip.Round'], 0)
    assert.deepEqual(composeDeepSeekFace(pose, { open: .8, round: .25, weight: 0 }), pose)
    assert.deepEqual(composeDeepSeekFace(pose), pose)
  }
  const vowel = composeDeepSeekFace(shy, { open: 1, round: 1 })
  assert.equal(vowel['Lip.Tense'], 0)
  assert(Math.abs(vowel['Lip.Smile.L'] * 2.6108 - 1.8485) < .001)
  assert.equal(composeDeepSeekFace(shy, { open: 0, round: .2 })['Lip.Tense'], 1)
})

test('overlapping groups share room, arbitrary order and malformed numbers are safe', () => {
  const inputs = Object.fromEntries(keys.map(k => [k, 2]))
  inputs['Blink.L'] = .6
  inputs.LookSide = -4
  const result = composeDeepSeekFace(inputs)
  assert.deepEqual(result, composeDeepSeekFace(Object.fromEntries(Object.entries(inputs).reverse())))
  assert.equal(result.LookSide, -1)
  assert.equal(result['Lid.Wide.L'] + result['Lid.Soft.L'], .4)
  assert.equal(result['Brow.Warm.R'], 1 / 3)
  assert.equal(result['Lip.Open'] + result['Lip.Round'], 1)
  for (const bad of [NaN, Infinity, -Infinity, null, undefined, '1', {}, true]) {
    assert.deepEqual(composeDeepSeekFace({ Blush: bad, LookSide: bad, unknown: 23 }), composeDeepSeekFace())
    assert.deepEqual(composeDeepSeekFace(shy, { open: bad, round: .8 }), shy)
  }
  assert.deepEqual(composeDeepSeekFace(null), composeDeepSeekFace())
  for (const open of [-1, 0, .15, .9, 1, 3]) for (const round of [-.5, .4, 1.3]) {
    const p = composeDeepSeekFace(inputs, { open, round, weight: .74 })
    assert(p['Lip.Open'] + p['Lip.Round'] <= 1 + 1e-12)
    assert(p['Lip.Tense'] + Math.max(p['Lip.Smile.L'], p['Lip.Smile.R']) <= 1 + 1e-12)
    for (const [key, v] of Object.entries(p)) assert(v >= (key === 'LookSide' ? -1 : 0) && v <= 1)
  }
})

test('binding is name based, rejects incompatible meshes before writing, and resets just its own slots', () => {
  const dictionary = Object.fromEntries(['Extra', ...keys.slice().reverse()].map((k, i) => [k, i]))
  const values = Array(keys.length + 1).fill(.31)
  const mesh = { morphTargetDictionary: dictionary, morphTargetInfluences: values }
  for (const wrong of [undefined, -1, 2.5, values.length, dictionary.LookDown]) {
    assert.throws(() => bindDeepSeekFace({ ...mesh, morphTargetDictionary: { ...dictionary, Blush: wrong } }))
  }
  assert(values.every(v => v === .31))
  const face = bindDeepSeekFace(mesh)
  face.apply(shy)
  assert.equal(values[dictionary.LookSide], -.77)
  face.apply({ 'Lip.Smile.R': .8 })
  assert.equal(values[dictionary.LookSide], 0)
  assert.equal(values[dictionary['Lip.Smile.L']], 0)
  assert.equal(values[dictionary['Lip.Smile.R']], .8)
  face.reset()
  assert.equal(values[0], .31)
  assert(values.slice(1).every(v => v === 0))
})

test('control inventory is queryable before binding a mesh', () => {
  for (const name of keys) {
    const entry = faceControl(name)
    assert.equal(entry.minimum, name === 'LookSide' ? -1 : 0)
    assert.equal(entry.rest, 0)
    assert.equal(entry.maximum, 1)
    assert.deepEqual([entry.source, entry.region], faceTargets[name])
  }
  assert.equal(faceControl('Lid.Soft.R').priority, 'Blink.R')
  assert.deepEqual(faceControl('Lip.Open').sharesWith, ['Lip.Round'])
})

test('the inventory describes tension sharing and aperture-driven release', () => {
  const rule = faceControl('Lip.Tense')
  assert.deepEqual(rule.sharesWith, ['Lip.Smile.L', 'Lip.Smile.R'])
  assert.equal(rule.normalization, 'tension + max(left,right)')
  assert.deepEqual(rule.release.aperture, ['Lip.Open', 'Lip.Round'])
  const pressed = { 'Lip.Tense': 1, 'Lip.Smile.L': 1, 'Lip.Smile.R': .5 }
  const pose = composeDeepSeekFace(pressed)
  assert.equal(pose['Lip.Smile.L'], .5)
  assert.equal(pose['Lip.Smile.R'], .25)
  assert.equal(pose['Lip.Tense'], .5)
  const moving = composeDeepSeekFace({ ...pressed, 'Lip.Round': .5 })
  assert.equal(moving['Lip.Tense'], .125)
  assert.equal(moving['Lip.Smile.R'], .25 + .375 * rule.release.cornerRatio)
})

test('an unrelated morph alias cannot be overwritten during reset', () => {
  const slots = Object.fromEntries(keys.map((key, i) => [key, i]))
  const values = keys.map(() => .3)
  assert.throws(() => bindDeepSeekFace({ morphTargetDictionary: { ...slots, other: slots.Blush },
    morphTargetInfluences: values }), /complete Head/)
  assert.ok(values.every(v => v === .3))
})
