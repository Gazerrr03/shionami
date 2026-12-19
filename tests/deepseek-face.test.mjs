import assert from 'node:assert/strict'
import test from 'node:test'
import { bindDeepSeekFace, composeDeepSeekFace, expandHeadV2, faceControl, faceTargets, headV3Targets } from '../src/game/deepseek-face.ts'

const keys = Object.keys(faceTargets)
const shy = expandHeadV2({ Bashful: 1, Blush: .8, LookSide: -.77, LookDown: .7 })

test('a blink only replaces the lid shape on the closing side', () => {
  for (const side of ['L', 'R']) {
    const blink = 'Blink.' + side
    for (const raw of [shy, expandHeadV2({ Surprise: 1 })]) {
      const lift = composeDeepSeekFace(raw)
      for (let i = 0; i <= 100; i++) {
        const t = i / 100
        const next = composeDeepSeekFace({ ...raw, [blink]: t })
        for (const k of keys) {
          const lid = k.startsWith('Lid.') && k.endsWith('.' + side)
          assert.equal(next[k], k === blink ? t : lid ? lift[k] * (1 - t) : lift[k], k)
        }
      }
      assert.deepEqual(composeDeepSeekFace(raw), lift)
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
  const legacyKeys = new Set([
    'Blink.L', 'Blink.R', 'LookSide', 'LookDown', 'Blush',
    'Lid.Soft.L', 'Lid.Soft.R', 'Lid.Wide.L', 'Lid.Wide.R',
    'Brow.Warm.L', 'Brow.Warm.R', 'Brow.Inner.L', 'Brow.Inner.R', 'Brow.Lift.L', 'Brow.Lift.R',
    'Iris.Soft', 'Lip.Smile.L', 'Lip.Smile.R', 'Lip.Tense', 'Lip.Open', 'Lip.Round',
  ])
  const sources = Object.entries(faceTargets)
    .filter(([k]) => legacyKeys.has(k))
    .map(([, [src]]) => src)
  assert.deepEqual(new Set(sources), new Set(Object.keys(old)))
  assert.equal(keys.length, 59)
  assert.deepEqual(new Set(Object.keys(headV3Targets)), legacyKeys)
  const migrated = expandHeadV2({ ...old, 'Brow.Worry.L': 1, 'Lip.Pinch': 1 })
  for (const key of keys) if (!legacyKeys.has(key)) assert.equal(migrated[key], 0, key)
})

test('speech controls aperture and rounding, releases back to the underlying pose', () => {
  for (const pose of [shy, expandHeadV2({ Smile: 1 }), expandHeadV2({ Surprise: 1 })]) {
    const full = composeDeepSeekFace(pose, { open: .8, round: .25 })
    assert(Math.abs(full['Lip.Open'] - .6) < 1e-12)
    assert.equal(full['Lip.Round'], .2)
    for (const k of keys.filter(k => !/^(Lip|Jaw|Tongue|Teeth)\./.test(k))) assert.equal(full[k], pose[k])
    const closed = composeDeepSeekFace(pose, { open: 0, round: 1 })
    assert.equal(closed['Lip.Open'] + closed['Lip.Round'], 0)
    assert.deepEqual(composeDeepSeekFace(pose, { open: .8, round: .25, weight: 0 }), composeDeepSeekFace(pose))
    assert(full['Tongue.Lift'] > 0 && full['Teeth.Drop'] > 0)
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
  inputs['Tongue.Out'] = 0
  const result = composeDeepSeekFace(inputs)
  assert.deepEqual(result, composeDeepSeekFace(Object.fromEntries(Object.entries(inputs).reverse())))
  assert.equal(result.LookSide, -1)
  assert.equal(result['Lid.Wide.L'] + result['Lid.Soft.L'] + result['Lid.Happy.L'] + result['Lid.Squint.L'] + result['Lid.Firm.L'], .4)
  assert.equal(result['Brow.Warm.R'], 1 / 5)
  const openTotal = result['Lip.Open'] + result['Lip.Round'] + result['Lip.Open.Laugh'] + result['Lip.Open.Tall'] + result['Lip.Open.Small'] + result['Lip.Open.Worry']
  assert(Math.abs(openTotal - 1) < 1e-12)
  for (const bad of [NaN, Infinity, -Infinity, null, undefined, '1', {}, true]) {
    assert.deepEqual(composeDeepSeekFace({ Blush: bad, LookSide: bad, unknown: 23 }), composeDeepSeekFace())
    assert.deepEqual(composeDeepSeekFace(shy, { open: bad, round: .8 }), shy)
  }
  assert.deepEqual(composeDeepSeekFace(null), composeDeepSeekFace())
  for (const open of [-1, 0, .15, .9, 1, 3]) for (const round of [-.5, .4, 1.3]) {
    const p = composeDeepSeekFace(inputs, { open, round, weight: .74 })
    assert(p['Lip.Open'] + p['Lip.Round'] + p['Lip.Open.Laugh'] + p['Lip.Open.Tall'] + p['Lip.Open.Small'] + p['Lip.Open.Worry'] <= 1 + 1e-12)
    assert(p['Lip.Tense'] + Math.max(p['Lip.Smile.L'], p['Lip.Smile.R']) <= 1 + 1e-12)
    assert(p['Lip.Pinch'] + p['Lip.Pout'] <= 1 + 1e-12)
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
  assert.deepEqual(faceControl('Lip.Open').sharesWith, ['Lip.Round', 'Lip.Open.Laugh', 'Lip.Open.Tall', 'Lip.Open.Small', 'Lip.Open.Worry'])
})

test('speech relaxes pinch, pout, and cheek puff cleanly while syncing Head | Line morphs', () => {
  const held = composeDeepSeekFace({ 'Lip.Pinch': .85, 'Cheek.Puff.L': .8, 'Cheek.Puff.R': .8 })
  assert.equal(held['Lip.Pinch'], .85)
  assert.equal(held['Cheek.Puff.L'], .8)
  const talking = composeDeepSeekFace({ 'Lip.Pinch': .85, 'Lip.Pout': .4, 'Cheek.Puff.L': .8 }, { open: .8, round: 0 })
  assert(talking['Lip.Pinch'] < .06)
  assert(talking['Lip.Pout'] < .03)
  assert(talking['Cheek.Puff.L'] < .3)

  const faceDict = Object.fromEntries(keys.map((k, i) => [k, i]))
  const faceValues = Array(keys.length).fill(0)
  const lineKeys = ['Blink.L', 'Lip.Pinch', 'Jaw.Open', 'Cheek.Puff.L']
  const lineDict = Object.fromEntries(lineKeys.map((k, i) => [k, i]))
  const lineValues = Array(lineKeys.length).fill(0)
  const bound = bindDeepSeekFace(
    { morphTargetDictionary: faceDict, morphTargetInfluences: faceValues },
    { morphTargetDictionary: lineDict, morphTargetInfluences: lineValues },
  )
  bound.apply({ 'Blink.L': .4, 'Lip.Pinch': .7, 'Jaw.Open': 0, 'Cheek.Puff.L': .6 })
  assert.equal(lineValues[lineDict['Blink.L']], .4)
  assert.equal(lineValues[lineDict['Lip.Pinch']], .7)
  assert.equal(lineValues[lineDict['Cheek.Puff.L']], .6)
  bound.reset()
  assert.ok(lineValues.every(v => v === 0))
})

test('the inventory describes tension sharing and aperture-driven release', () => {
  const rule = faceControl('Lip.Tense')
  assert.deepEqual(rule.sharesWith, ['Lip.Smile.L', 'Lip.Smile.R'])
  assert.equal(rule.normalization, 'tension + max(left,right)')
  assert.deepEqual(rule.release.aperture, ['Lip.Open', 'Lip.Round', 'Lip.Open.Laugh', 'Lip.Open.Tall', 'Lip.Open.Small', 'Lip.Open.Worry'])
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
    morphTargetInfluences: values }), /Face/)
  assert.ok(values.every(v => v === .3))
})

test('the 21-key studio asset still binds but damaged V4 meshes cannot fall back to it', () => {
  const names = Object.keys(headV3Targets)
  const dictionary = Object.fromEntries(names.map((name, i) => [name, i]))
  const mesh = { morphTargetDictionary: dictionary, morphTargetInfluences: names.map(() => 0) }
  const legacy = bindDeepSeekFace(mesh, {})
  legacy.apply({ 'Lip.Smile.L': .7, 'Lip.Open.Laugh': 0 })
  assert.equal(mesh.morphTargetInfluences[dictionary['Lip.Smile.L']], .7)
  assert.throws(() => bindDeepSeekFace({
    morphTargetDictionary: { ...dictionary, 'Lip.Pinch': names.length },
    morphTargetInfluences: [...mesh.morphTargetInfluences, 0],
  }), /Face/)
})

test('V5.1 laugh and pinch survive in isolation and hand the mouth to the current speech sample', () => {
  const laugh = { 'Lip.Open.Laugh': 1, 'Jaw.Open': .92, 'Blink.L': 1 }
  assert.equal(composeDeepSeekFace(laugh)['Lip.Open.Laugh'], 1)
  const vowel = composeDeepSeekFace(laugh, { open: .4, round: .5 })
  assert.equal(vowel['Lip.Open.Laugh'], .214659)
  assert(Math.abs(vowel['Lip.Round'] - .0621) < 1e-10)
  assert.equal(vowel['Blink.L'], 1)
  assert.equal(composeDeepSeekFace(laugh, { open: 0, round: 0 })['Lip.Open.Laugh'], 0)
  const held = { 'Lip.Pinch': 1 }
  const slip = { 'Lip.Slip.L': .95 }
  assert.equal(composeDeepSeekFace(held)['Lip.Pinch'], 1)
  assert.equal(composeDeepSeekFace(slip)['Lip.Slip.L'], .95)
  assert.equal(composeDeepSeekFace({ ...held, ...slip })['Lip.Pinch'], 0)
  assert.equal(composeDeepSeekFace(slip, { open: 0, round: 0, weight: 0 })['Lip.Slip.L'], .95)
})

test('V5.1 rolls independently, yields to a vowel and restores the current pose', () => {
  const lower = composeDeepSeekFace({ 'Lip.RollLower': 1 })
  assert.equal(lower['Lip.RollLower'], 1)
  assert.equal(lower['Lip.RollUpper'], 0)
  const cue = { roll: 1, press: 1 }
  const folded = composeDeepSeekFace({}, undefined, cue)
  assert.equal(folded['Lip.RollUpper'], .82)
  assert.equal(folded['Lip.RollLower'], .86)
  assert(folded['Lip.Press'] < .03)
  const talking = composeDeepSeekFace({}, { open: .8, round: .2 }, cue)
  assert.equal(talking['Lip.RollLower'] + talking['Lip.RollUpper'] + talking['Lip.Press'], 0)
  assert(talking['Tongue.Lift'] > 0 && talking['Teeth.Drop'] > 0)
  assert.deepEqual(composeDeepSeekFace({}, { open: .8, round: .2, weight: 0 }, cue), folded)
})

test('V5.1 guides the tongue through the arch and retracts before a closed consonant', () => {
  const pose = { 'Tongue.Out': 1, 'Teeth.Show': 1, 'Lip.UpperUp': 1, 'Lip.LowerDown': 1 }
  const extended = composeDeepSeekFace(pose)
  assert.equal(extended['Tongue.Out'], 1)
  assert.equal(extended['Tongue.Guide'], 0)
  const midway = composeDeepSeekFace(pose, { open: 0, round: 0, weight: .6 })
  assert.equal(midway['Tongue.Out'], 0)
  assert.equal(midway['Tongue.Guide'], 1)
  assert(midway['Teeth.Drop'] >= .78)
  const closed = composeDeepSeekFace(pose, { open: 0, round: 0 })
  for (const key of ['Tongue.Out', 'Tongue.Guide', 'Tongue.Lift', 'Teeth.Show', 'Lip.Open', 'Lip.UpperUp', 'Lip.LowerDown'])
    assert.equal(closed[key], 0, key)
})
