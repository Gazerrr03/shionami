import { limit } from './deepseek-weight.ts'

// Face V4+ mouth, jaw, and cheek morph targets.
export const headV3LipTargets = {
  'Lip.Smile.L': ['Smile', 'corner.L'],
  'Lip.Smile.R': ['Smile', 'corner.R'],
  'Lip.Tense': ['Bashful', 'mouth'],
  'Lip.Open': ['Parted', 'mouth'],
  'Lip.Round': ['Surprise', 'mouth'],
} as const

export const lipTargets = {
  ...headV3LipTargets,
  'Lip.Open.Laugh': ['Lip.Open.Laugh', 'mouth.aperture'],
  'Lip.Open.Tall': ['Lip.Open.Tall', 'mouth.aperture'],
  'Lip.Open.Small': ['Lip.Open.Small', 'mouth.aperture'],
  'Lip.Open.Worry': ['Lip.Open.Worry', 'mouth.aperture'],
  'Lip.Flat.L': ['Lip.Flat.L', 'mouth.corners'],
  'Lip.Flat.R': ['Lip.Flat.R', 'mouth.corners'],
  'Lip.Pinch': ['Lip.Pinch', 'mouth.purse'],
  'Lip.Pout': ['Lip.Pout', 'mouth.purse'],
  'Lip.Slip.L': ['Lip.Slip.L', 'mouth.corners'],
  'Lip.Slip.R': ['Lip.Slip.R', 'mouth.corners'],
  'Jaw.Open': ['Jaw.Open', 'jaw'],
  'Cheek.Puff.L': ['Cheek.Puff.L', 'cheeks.left'],
  'Cheek.Puff.R': ['Cheek.Puff.R', 'cheeks.right'],
  'Cheek.Raise.L': ['Cheek.Raise.L', 'cheeks.left'],
  'Cheek.Raise.R': ['Cheek.Raise.R', 'cheeks.right'],
} as const

export type Lip = keyof typeof lipTargets
type Weights = Record<Lip, number>
export type Speech = { open: number; round: number; weight?: number }

export const aperture: readonly Lip[] = [
  'Lip.Open',
  'Lip.Round',
  'Lip.Open.Laugh',
  'Lip.Open.Tall',
  'Lip.Open.Small',
  'Lip.Open.Worry',
] as const

export const pressedCornerRatio = 1.8485 / 2.6108

function fadeOut(value: number) {
  const t = Math.min(1, value)
  return 1 - t * t * (3 - 2 * t)
}

export function mixLips(pose: Partial<Record<Lip, number>> = {}, speech?: Speech): Weights {
  const out = {} as Weights
  for (const name of Object.keys(lipTargets) as Lip[]) out[name] = limit(pose?.[name])

  const openSum = aperture.reduce((sum, key) => sum + out[key], 0)
  if (openSum > 1) {
    for (const name of aperture) out[name] /= openSum
  }

  // Corners on each side compete smoothly between lift (Smile), flat suppression,
  // and asymmetric leakage (Slip).
  for (const side of ['L', 'R'] as const) {
    const cornerSum = out[`Lip.Smile.${side}`] + out[`Lip.Flat.${side}`] + out[`Lip.Slip.${side}`]
    const cScale = 1 / Math.max(1, cornerSum)
    out[`Lip.Smile.${side}`] *= cScale
    out[`Lip.Flat.${side}`] *= cScale
    out[`Lip.Slip.${side}`] *= cScale
  }

  // Both corners share the same midline with Lip.Tense.
  const total = out['Lip.Tense'] + Math.max(out['Lip.Smile.L'], out['Lip.Smile.R'])
  if (total > 1) {
    out['Lip.Tense'] /= total
    out['Lip.Smile.L'] /= total
    out['Lip.Smile.R'] /= total
  }

  // Pinch & Pout share the midline compression headroom remaining after Lip.Tense.
  const purseSum = out['Lip.Pinch'] + out['Lip.Pout']
  const purseRoom = Math.max(0, 1 - out['Lip.Tense'])
  if (purseSum > purseRoom && purseSum > 0) {
    const pScale = purseRoom / purseSum
    out['Lip.Pinch'] *= pScale
    out['Lip.Pout'] *= pScale
  }

  // Each Slip deforms the whole lip seam, so both sides share one budget.
  const slipTotal = out['Lip.Slip.L'] + out['Lip.Slip.R']
  if (slipTotal > 1) {
    out['Lip.Slip.L'] /= slipTotal
    out['Lip.Slip.R'] /= slipTotal
  }

  if (speech && Number.isFinite(speech.open) && Number.isFinite(speech.round)) {
    const weight = speech.weight === undefined ? 1 : limit(speech.weight)
    const open = limit(speech.open) * weight
    const round = limit(speech.round)
    for (const name of aperture) out[name] *= 1 - weight
    out['Lip.Open'] += open * (1 - round)
    out['Lip.Round'] += open * round
  }

  // The pinched lip and raised corners pull the same inner rim in
  // opposite directions. Release pressure first, then allow the corner
  // through. Smooth both gates so a reversed transition follows the same path.
  const lift = Math.max(out['Lip.Slip.L'], out['Lip.Slip.R'], out['Lip.Open.Laugh'] + out['Lip.Open.Small'])
  if (lift > 0) {
    const pressureLeft = fadeOut(lift / 0.5)
    out['Lip.Pinch'] *= pressureLeft
    out['Lip.Pout'] *= pressureLeft
    out['Lip.Tense'] *= pressureLeft
    const pressure = out['Lip.Pinch'] + out['Lip.Pout'] + out['Lip.Tense']
    const free = fadeOut(pressure / 0.2)
    out['Lip.Slip.L'] *= free
    out['Lip.Slip.R'] *= free
    // Preserve the opening with a plain vowel while the corners are held.
    out['Lip.Open'] += (out['Lip.Open.Laugh'] + out['Lip.Open.Small']) * (1 - free)
    out['Lip.Open.Laugh'] *= free
    out['Lip.Open.Small'] *= free
  }

  // Even a weak baseline smile can pierce the rim on the way into a pinch.
  // Tense also lifts the corners. Cancel opposing pulls through neutral before
  // speech relaxes the pinch, or each vowel would bring the smile back.
  const pinch = out['Lip.Pinch']
  const raised = out['Lip.Tense'] + Math.max(out['Lip.Smile.L'], out['Lip.Smile.R'])
  if (pinch > 0 && raised > 0) {
    const remaining = Math.max(0, 1 - pinch / raised)
    out['Lip.Pinch'] = Math.max(0, pinch - raised)
    out['Lip.Smile.L'] *= remaining
    out['Lip.Smile.R'] *= remaining
    out['Lip.Tense'] *= remaining
  }

  const gap = Math.min(
    1,
    aperture.reduce((sum, key) => sum + out[key], 0) + out['Jaw.Open'] * 0.7,
  )
  // Pressing or pinching lips cannot hold once the mouth opens to speak or laugh.
  const release = out['Lip.Tense'] * gap * (2 - gap)
  out['Lip.Tense'] -= release
  out['Lip.Smile.L'] = Math.min(1, out['Lip.Smile.L'] + release * pressedCornerRatio)
  out['Lip.Smile.R'] = Math.min(1, out['Lip.Smile.R'] + release * pressedCornerRatio)

  const ease = gap * (2 - gap)
  out['Lip.Pinch'] *= 1 - ease
  out['Lip.Pout'] *= 1 - ease
  out['Lip.Slip.L'] *= 1 - 0.55 * gap
  out['Lip.Slip.R'] *= 1 - 0.55 * gap
  out['Lip.Flat.L'] *= 1 - 0.45 * gap
  out['Lip.Flat.R'] *= 1 - 0.45 * gap
  out['Cheek.Puff.L'] *= 1 - 0.85 * gap
  out['Cheek.Puff.R'] *= 1 - 0.85 * gap
  out['Jaw.Open'] *= 1 - 0.65 * Math.min(1, out['Lip.Pinch'] + out['Lip.Pout'])
  return out
}
