// The same table drives the Blender split and the runtime binding. L/R are
// Mio's left/right. Source names are only for migrating the approved V2 take.
export const eyeTargets = {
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

type Eye = keyof typeof eyeTargets
type Weights = Record<Eye, number>
type Group = { members: Eye[], priority?: Eye }
export const eyeGroups: Group[] = [
  { members: ['Lid.Soft.L', 'Lid.Wide.L'], priority: 'Blink.L' },
  { members: ['Lid.Soft.R', 'Lid.Wide.R'], priority: 'Blink.R' },
  { members: ['Brow.Warm.L', 'Brow.Inner.L', 'Brow.Lift.L'] },
  { members: ['Brow.Warm.R', 'Brow.Inner.R', 'Brow.Lift.R'] },
]
export const eyeMinimum = (name: Eye) => name === 'LookSide' ? -1 : 0

export function limit(value: number | undefined, min = 0) {
  return typeof value === 'number' && Number.isFinite(value) ? Math.max(min, Math.min(1, value)) : 0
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
