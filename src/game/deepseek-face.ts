import type { Mesh } from 'three'
import { eyeGroups, headV3EyeTargets, eyeMinimum, eyeTargets, mixEyes, type Eye } from './deepseek-eyes.ts'
import { aperture, headV3LipTargets, lipTargets, mixLips, pressedCornerRatio, type Speech, type MouthCue } from './deepseek-mouth.ts'
import { limit } from './deepseek-weight.ts'

export { pressedCornerRatio }
export const headV3Targets = { ...headV3EyeTargets, ...headV3LipTargets, Blush: ['Blush', 'blush'] } as const
export const faceTargets = { ...eyeTargets, ...lipTargets, Blush: ['Blush', 'blush'] } as const
export const faceGroups = [
  ...eyeGroups,
  { members: aperture },
  { members: ['Lip.Pinch', 'Lip.Pout'] as const },
]

export type Target = keyof typeof faceTargets
type Weights = Record<Target, number>
export type FacePose = Partial<Weights>
export type { Speech, MouthCue }

const targets = Object.keys(faceTargets) as Target[]
const legacy = Object.keys(headV3Targets) as (keyof typeof headV3Targets)[]

export function faceMinimum(name: Target) {
  return name in eyeTargets ? eyeMinimum(name as Eye) : 0
}

const corners: Target[] = ['Lip.Smile.L', 'Lip.Smile.R', 'Lip.Tense']
export function faceControl(name: Target) {
  const [source, region] = faceTargets[name]
  const share = faceGroups.find(g => (g.members as readonly Target[]).includes(name))
  const corner = corners.includes(name)
  const purse = name === 'Lip.Pinch' || name === 'Lip.Pout'
  return { name, source, region, minimum: faceMinimum(name), maximum: 1, rest: 0,
    sharesWith: (corner ? corners : share?.members ?? []).filter(k => k !== name),
    normalization: corner ? 'tension + max(left,right)' : share ? 'sum' : 'independent',
    release: corner ? {
      aperture: [...aperture], from: 'Lip.Tense', to: corners.slice(0, 2),
      fraction: 'gap * (2 - gap)', cornerRatio: pressedCornerRatio,
    } : purse ? { aperture: [...aperture] } : undefined,
    priority: share && 'priority' in share ? share.priority : undefined,
    speech: /^(Lip|Jaw|Teeth|Tongue)\./.test(name) }
}

// Legacy 9-key Head V2 recordings expand onto the 21 legacy targets without a
// second live compensation pass, leaving post-V3 additions at rest (0).
export function expandHeadV2(take: Record<string, number> = {}): Weights {
  const out = {} as Weights
  for (const name of targets) out[name] = 0
  for (const name of legacy) out[name] = limit(take?.[headV3Targets[name][0]], faceMinimum(name))
  return out
}

export function composeDeepSeekFace(pose: FacePose = {}, speech?: Speech, cue?: MouthCue): Weights {
  return { ...mixEyes(pose), ...mixLips(pose, speech, cue), Blush: limit(pose?.Blush) }
}

type MorphMesh = Pick<Mesh, 'morphTargetDictionary' | 'morphTargetInfluences'>

function bindSlots(mesh: MorphMesh, names: readonly Target[]) {
  const values = mesh.morphTargetInfluences
  const dict = mesh.morphTargetDictionary
  const slots = names.map(name => dict?.[name] ?? -1)
  const used = new Set(slots)
  const aliases = Object.entries(dict ?? {}).some(([name, index]) => !names.includes(name as Target) && used.has(index))
  if (!values || aliases || used.size !== slots.length ||
    slots.some(i => !Number.isInteger(i) || i < 0 || i >= values.length)) {
    throw new Error('Expected unique, complete Face morph targets')
  }
  return (weights: Weights) => {
    for (let i = 0; i < names.length; i++) values[slots[i]] = weights[names[i]]
  }
}

// The studio still builds the 21-key Head V3. Never treat a partial V5.1 as V3.
// Validate both meshes before writing, then use the same final weights for both.
export function bindDeepSeekFace(mesh: MorphMesh, headLine?: MorphMesh | null) {
  const v3 = Object.keys(mesh.morphTargetDictionary ?? {}).length === legacy.length
  const face = bindSlots(mesh, v3 ? legacy : targets)
  const lineNames = targets.filter(name => Object.hasOwn(headLine?.morphTargetDictionary ?? {}, name))
  const line = headLine && !v3 ? bindSlots(headLine, lineNames) : undefined
  // Pet overlays have already gone through composeDeepSeekFace. Applying the
  // release or eyelid budget a second time would change the intended pose.
  function write(weights: Weights) {
    face(weights)
    line?.(weights)
  }
  function apply(pose?: FacePose, speech?: Speech, cue?: MouthCue) {
    write(composeDeepSeekFace(pose, speech, cue))
  }
  return { apply, write, reset: () => apply() }
}
