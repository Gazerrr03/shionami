// All creative poses in the tests and the proof film pass through the game mixer.
import { composeDeepSeekFace, expandHeadV2, headV3Targets as faceTargets, faceGroups, faceControl, faceMinimum, pressedCornerRatio } from '../../../../src/game/deepseek-face.ts'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'

const [work, destination] = process.argv.slice(2)
const names = Object.keys(faceTargets)
const minimum = Object.fromEntries(names.map(name => [name, faceMinimum(name)]))
// The historic Head V3 authoring pipeline only knows its own 21 regions.
const legacy = name => Object.hasOwn(faceTargets, name)
const groups = faceGroups.map(g => ({ ...g, members: g.members.filter(legacy) })).filter(g => g.members.length)
const inventory = names.map(name => {
  const entry = faceControl(name)
  if (entry.sharesWith) entry.sharesWith = entry.sharesWith.filter(legacy)
  if (entry.release) entry.release.aperture = entry.release.aperture.filter(legacy)
  return entry
})
const controls = { inventory, targets: faceTargets, minimum, maximum: 1, default: 0, groups, pressedCornerRatio }
writeFileSync(join(destination, 'review/controls.json'), JSON.stringify(controls, null, 2) + '\n')

const samples = []
function sample(label, pose, speech) {
  const composed = composeDeepSeekFace(pose, speech)
  const weights = Object.fromEntries(names.map(name => [name, composed[name]]))
  samples.push({ label, pose, speech, weights })
  return weights
}
const shy = expandHeadV2({ Bashful: 1, Blush: 1, LookSide: -.77, LookDown: .7 })
const bright = expandHeadV2({ Surprise: 1 })
const smile = expandHeadV2({ Smile: 1, Blush: .36 })
function blink(b) {
  return { 'Blink.L': b, 'Blink.R': b }
}
for (const [key, pose] of Object.entries({ neutral: {}, shy, bright })) {
  for (let t = 0; t <= 100; t++) {
    sample('blink/' + key, { ...pose, ...blink(t / 100) })
  }
  for (const b of [0, .5, 1]) for (const x of [-1, 0, 1]) for (const y of [0, 1]) {
    sample('gaze/' + key, { ...pose, LookSide: x, LookDown: y, 'Blink.L': b, 'Blink.R': 1 - b })
  }
}
for (const [key, pose] of Object.entries({ smile, shy, bright, half: { 'Lip.Smile.L': 1 } })) {
  for (let t = 0; t <= 100; t++) {
    const u = t / 100
    sample('speech/' + key, pose, {
      weight: Math.min(1, 5 * u, 5 * (1 - u)),
      open: Math.min(1, u * 3), round: Math.max(0, Math.min(1, (t - 34) / 33)),
    })
  }
}
for (const name of names) sample('single/' + name, { [name]: 1 })
sample('conflict', Object.fromEntries(names.map(name => [name, 1])))
sample('asymmetric', { ...shy, 'Lid.Wide.R': .85, 'Blink.R': .71, 'Lip.Smile.L': .5 })
sample('quiver', { ...shy, 'Lip.Round': .36, 'Lip.Smile.R': .7 })

// Authored phrases, with a separate blink envelope and speaking track.
const smooth = x => x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x)
const pulse = (t, center, halfWidth) => smooth(1 - Math.abs(t - center) / halfWidth)
const beats = [
  [0, smile], [12, smile], [30, shy], [51, shy], [66, bright], [88, bright],
  [102, smile], [122, { ...smile, 'Brow.Lift.R': .8, 'Lip.Smile.R': .4 }], [143, smile],
]
for (let t = 0; t < 144; t++) {
  const i = beats.findIndex(([end]) => end > t)
  const [start, a] = beats[i === -1 ? beats.length - 2 : i - 1]
  const [end, b] = beats[i === -1 ? beats.length - 1 : i]
  const u = smooth((t - start) / (end - start))
  const pose = Object.fromEntries(names.map(name => [name, a[name] * (1 - u) + b[name] * u]))
  const close = pulse(t, 41, 4) + pulse(t, 75, 4)
  Object.assign(pose, blink(close))
  pose['Blink.L'] += pulse(t, 122, 5)
  const speaking = t >= 91 && t < 117
  sample('film', pose, t >= 30 && t < 41 ? {
    open: .78 * pulse(t, 35, 5), round: .6,
  } : speaking ? {
    open: .9 * pulse(t, 98, 7) + .98 * pulse(t, 110, 7),
    round: smooth((t - 100) / 7), weight: Math.min(smooth((t - 91) / 5), smooth((117 - t) / 5)),
  } : undefined)
}
writeFileSync(join(work, 'samples.json'), JSON.stringify(samples))
