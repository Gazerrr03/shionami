import { limit } from './deepseek-weight.ts'

// Face V5.1 eye, brow, gaze, and iris controls matching the GLB morph targets.
export const headV3EyeTargets = {
  'Blink.L': ['Blink.L', 'lid.L'],
  'Blink.R': ['Blink.R', 'lid.R'],
  'Lid.Soft.L': ['Bashful', 'lid.L'],
  'Lid.Soft.R': ['Bashful', 'lid.R'],
  'Lid.Wide.L': ['Surprise', 'lid.L'],
  'Lid.Wide.R': ['Surprise', 'lid.R'],
  'Brow.Warm.L': ['Smile', 'brow.L'],
  'Brow.Warm.R': ['Smile', 'brow.R'],
  'Brow.Inner.L': ['Bashful', 'brow.L'],
  'Brow.Inner.R': ['Bashful', 'brow.R'],
  'Brow.Lift.L': ['Surprise', 'brow.L'],
  'Brow.Lift.R': ['Surprise', 'brow.R'],
  'Iris.Soft': ['Bashful', 'iris'],
  LookSide: ['LookSide', 'iris'],
  LookDown: ['LookDown', 'iris'],
} as const

export const eyeTargets = {
  ...headV3EyeTargets,
  'Lid.Happy.L': ['Lid.Happy.L', 'lids.left'],
  'Lid.Squint.L': ['Lid.Squint.L', 'lids.left'],
  'Lid.Firm.L': ['Lid.Firm.L', 'lids.left'],
  'Lid.Happy.R': ['Lid.Happy.R', 'lids.right'],
  'Lid.Squint.R': ['Lid.Squint.R', 'lids.right'],
  'Lid.Firm.R': ['Lid.Firm.R', 'lids.right'],
  'Brow.Furrow.L': ['Brow.Furrow.L', 'brows.left'],
  'Brow.Worry.L': ['Brow.Worry.L', 'brows.left'],
  'Brow.Furrow.R': ['Brow.Furrow.R', 'brows.right'],
  'Brow.Worry.R': ['Brow.Worry.R', 'brows.right'],
} as const

export type Eye = keyof typeof eyeTargets
type Weights = Record<Eye, number>

const sides = ['L', 'R'] as const
const lidShapes = ['Lid.Soft', 'Lid.Wide', 'Lid.Happy', 'Lid.Squint', 'Lid.Firm'] as const
const browShapes = ['Brow.Inner', 'Brow.Lift', 'Brow.Warm', 'Brow.Furrow', 'Brow.Worry'] as const

export const eyeGroups: { members: Eye[], priority?: Eye }[] = sides.flatMap(side => [
  {
    priority: ('Blink.' + side) as Eye,
    members: lidShapes.map(stem => `${stem}.${side}` as Eye),
  },
  {
    members: browShapes.map(stem => `${stem}.${side}` as Eye),
  },
])

export function eyeMinimum(name: Eye) {
  return name === 'LookSide' ? -1 : 0
}

export function mixEyes(pose: Partial<Weights> = {}): Weights {
  const out = {} as Weights
  for (const name of Object.keys(eyeTargets) as Eye[]) out[name] = limit(pose?.[name], eyeMinimum(name))
  for (const { members, priority } of eyeGroups) {
    const room = priority ? 1 - out[priority] : 1
    const scale = room / Math.max(1, members.reduce((sum, name) => sum + out[name], 0))
    for (const name of members) out[name] *= scale
  }
  return out
}
