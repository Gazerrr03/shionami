import type { Mesh } from 'three'
import { eyeGroups, eyeTargets, mixEyes } from './deepseek-eyes.ts'
import { lipTargets, mixLips, aperture, pressedCornerRatio, type Speech } from './deepseek-mouth.ts'
import { limit } from './deepseek-weight.ts'

export { pressedCornerRatio, type Speech } from './deepseek-mouth.ts'
export const faceTargets = { ...eyeTargets, ...lipTargets, Blush: ['Blush', 'blush'] } as const
export const faceGroups = [...eyeGroups, { members: aperture }]
type Target = keyof typeof faceTargets
type Legacy = (typeof faceTargets)[Target][0]
type Weights = Record<Target, number>
export type FacePose = Partial<Weights>
const targets = Object.keys(faceTargets) as Target[]
export const faceMinimum = (name: Target) => name === 'LookSide' ? -1 : 0
// Corners share a maximum with tension, not a sum with each other.
// Do not put them in faceGroups, whose members normalize by their sum.
const corners: Target[] = ['Lip.Smile.L', 'Lip.Smile.R', 'Lip.Tense']
export function faceControl(name: Target) {
  const [source, region] = faceTargets[name]
  const share = faceGroups.find(g => (g.members as Target[]).includes(name))
  const corner = corners.includes(name)
  return { name, source, region, minimum: faceMinimum(name), maximum: 1, rest: 0,
    sharesWith: (corner ? corners : share?.members ?? []).filter(k => k !== name),
    normalization: corner ? 'tension + max(left,right)' : share ? 'sum' : 'independent',
    release: corner ? {
      aperture: [...aperture], from: 'Lip.Tense', to: corners.slice(0, 2),
      fraction: 'gap * (2 - gap)', cornerRatio: pressedCornerRatio,
    } : undefined,
    priority: share && 'priority' in share ? share.priority : undefined,
    speech: name.startsWith('Lip.') }
}

// The recorded take already includes blink compensation. Use this mapping
// alone for playback, composeDeepSeekFace for unadjusted creative input.
export function expandHeadV2(take: Partial<Record<Legacy, number>>): Weights {
  const out = {} as Weights
  for (const name of targets) out[name] = limit(take[faceTargets[name][0]], faceMinimum(name))
  return out
}

export function composeDeepSeekFace(pose: FacePose = {}, speech?: Speech): Weights {
  return { ...mixEyes(pose), ...mixLips(pose, speech), Blush: limit(pose?.Blush) }
}

// Validate once before touching a mesh. Call after AnimationMixer.update
// when controlling the face live. Unrelated targets remain untouched.
export function bindDeepSeekFace(mesh: Pick<Mesh, 'morphTargetDictionary' | 'morphTargetInfluences'>) {
  const values = mesh.morphTargetInfluences
  const slots = targets.map(name => mesh.morphTargetDictionary?.[name] ?? -1)
  const aliases = Object.entries(mesh.morphTargetDictionary ?? {}).some(
    ([name, index]) => !Object.hasOwn(faceTargets, name) && slots.includes(index),
  )
  if (!values || aliases || new Set(slots).size !== slots.length ||
    slots.some(i => !Number.isInteger(i) || i < 0 || i >= values.length)) {
    throw new Error('Expected the complete Head V3 face on a single mesh')
  }
  function apply(pose?: FacePose, speech?: Speech) {
    const result = composeDeepSeekFace(pose, speech)
    targets.forEach((name, i) => { values![slots[i]] = result[name] })
  }
  return { apply, reset: () => apply() }
}
