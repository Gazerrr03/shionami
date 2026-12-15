// Face model for the deepseek娘 GLB.
//
// The head mesh ships 21 morph targets (see `targetNames` in the GLB). The
// project's game code mixes left/right lids, brows and lips so that authored
// faces never overdrive a region. The same rules are reused here, with a
// smaller preset vocabulary suited to a desk pet.
export const TARGETS = [
  'Blink.L', 'Blink.R', 'LookSide', 'LookDown', 'Blush',
  'Lid.Soft.L', 'Lid.Soft.R', 'Lid.Wide.L', 'Lid.Wide.R',
  'Brow.Warm.L', 'Brow.Warm.R', 'Brow.Inner.L', 'Brow.Inner.R',
  'Brow.Lift.L', 'Brow.Lift.R', 'Iris.Soft',
  'Lip.Smile.L', 'Lip.Smile.R', 'Lip.Tense', 'Lip.Open', 'Lip.Round',
]

const LIMITS = Object.fromEntries(TARGETS.map((name) => [name, 0]))
LIMITS.LookSide = -1

export const zeroFace = () => ({ ...LIMITS })

// Presets are the pet's emotional vocabulary. Values are the same 0..1 domain
// the game uses, so they can be swapped with the stage library later.
export const PRESETS = {
  neutral: {},
  smile: {
    'Lip.Smile.L': 0.85, 'Lip.Smile.R': 0.85,
    'Brow.Warm.L': 0.7, 'Brow.Warm.R': 0.7,
    'Lid.Soft.L': 0.3, 'Lid.Soft.R': 0.3,
    'Iris.Soft': 0.2,
  },
  happy: {
    'Lip.Smile.L': 1, 'Lip.Smile.R': 1,
    'Lip.Open': 0.28, 'Lid.Soft.L': 0.55, 'Lid.Soft.R': 0.55,
    'Brow.Warm.L': 0.85, 'Brow.Warm.R': 0.85,
    'Blush': 0.3, 'Iris.Soft': 0.25,
  },
  shy: {
    'Blush': 0.95, 'Lid.Soft.L': 0.85, 'Lid.Soft.R': 0.85,
    'Brow.Inner.L': 0.75, 'Brow.Inner.R': 0.75,
    'Lip.Smile.L': 0.35, 'Lip.Smile.R': 0.35, 'Lip.Tense': 0.45,
    'LookDown': 0.35, 'Iris.Soft': 0.3,
  },
  surprise: {
    'Lid.Wide.L': 1, 'Lid.Wide.R': 1,
    'Brow.Lift.L': 1, 'Brow.Lift.R': 1,
    'Lip.Open': 0.5, 'Lip.Round': 0.4, 'Blush': 0.12,
  },
  sad: {
    'Brow.Inner.L': 1, 'Brow.Inner.R': 1,
    'Lid.Soft.L': 0.45, 'Lid.Soft.R': 0.45,
    'Lip.Tense': 0.7, 'LookDown': 0.4,
  },
  sleepy: {
    'Lid.Soft.L': 0.75, 'Lid.Soft.R': 0.75,
    'LookDown': 0.3, 'Brow.Inner.L': 0.2, 'Brow.Inner.R': 0.2,
    'Lip.Tense': 0.25,
  },
  pout: {
    'Brow.Inner.L': 0.8, 'Brow.Inner.R': 0.8,
    'Lip.Tense': 1, 'Lip.Smile.L': 0.2, 'Lip.Smile.R': 0.2,
    'LookSide': -0.25,
  },
  attention: {
    'Lid.Wide.L': 0.25, 'Lid.Wide.R': 0.25,
    'Brow.Lift.L': 0.3, 'Brow.Lift.R': 0.3,
  },
}

const lidGroups = [
  { members: ['Lid.Soft.L', 'Lid.Wide.L'], priority: 'Blink.L' },
  { members: ['Lid.Soft.R', 'Lid.Wide.R'], priority: 'Blink.R' },
]
const browGroups = [
  ['Brow.Warm.L', 'Brow.Inner.L', 'Brow.Lift.L'],
  ['Brow.Warm.R', 'Brow.Inner.R', 'Brow.Lift.R'],
]
const aperture = ['Lip.Open', 'Lip.Round']
// Corners and the tense lip share one budget so a pressed mouth does not
// double up into a pout.
const corners = ['Lip.Smile.L', 'Lip.Smile.R', 'Lip.Tense']

const clamp01 = (value) => (Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0)

// Blend a base face with transient overlays: a blink, cursor gaze and a
// speaking mouth. Returns the exact morph influences to write.
export function composeFace(base, { blink, look, speech } = {}) {
  const out = {}
  for (const name of TARGETS) out[name] = Number.isFinite(base?.[name]) ? base[name] : 0
  out.LookSide = Math.min(1, Math.max(-1, out.LookSide))
  out.LookDown = clamp01(out.LookDown)

  if (Number.isFinite(blink)) {
    out['Blink.L'] = clamp01(blink)
    out['Blink.R'] = clamp01(blink)
  }
  if (look) {
    out.LookSide = Math.min(1, Math.max(-1, out.LookSide + (look.x || 0)))
    out.LookDown = clamp01(out.LookDown + (look.y || 0))
  }
  if (speech && speech.active) {
    const open = clamp01(speech.open)
    const round = clamp01(speech.round ?? 0)
    // Rounded vowels trade aperture for `Lip.Round`; the preset mouth keeps a
    // little of its own shape so the muzzle does not snap to a hole.
    out['Lip.Open'] = Math.max(out['Lip.Open'] * 0.2, open * (1 - round * 0.75))
    out['Lip.Round'] = Math.max(out['Lip.Round'] * 0.2, open * round)
  }

  for (const { members, priority } of lidGroups) {
    const room = 1 - out[priority]
    const sum = members.reduce((total, name) => total + out[name], 0)
    const scale = room / Math.max(1, sum)
    for (const name of members) out[name] *= scale
  }
  for (const group of browGroups) {
    const sum = group.reduce((total, name) => total + out[name], 0)
    const scale = 1 / Math.max(1, sum)
    for (const name of group) out[name] *= scale
  }

  const apertureSum = out['Lip.Open'] + out['Lip.Round']
  const apertureScale = 1 / Math.max(1, apertureSum)
  for (const name of aperture) out[name] *= apertureScale

  const cornerSum = out['Lip.Tense'] + Math.max(out['Lip.Smile.L'], out['Lip.Smile.R'])
  if (cornerSum > 1) for (const name of corners) out[name] /= cornerSum

  // Pressed lips should part rather than quiver once the mouth opens.
  const gap = Math.min(1, out['Lip.Open'] + out['Lip.Round'])
  const release = out['Lip.Tense'] * gap * (2 - gap)
  out['Lip.Tense'] -= release
  out['Lip.Smile.L'] += release * 0.7
  out['Lip.Smile.R'] += release * 0.7

  for (const name of TARGETS) {
    const min = LIMITS[name]
    out[name] = Math.min(1, Math.max(min, out[name]))
  }
  return out
}
