import { limit } from './deepseek-weight.ts'

// Face V5.1 mouth, jaw, and cheek morph targets.
export const headV3LipTargets = {
  'Lip.Smile.L': ['Smile', 'corner.L'],
  'Lip.Smile.R': ['Smile', 'corner.R'],
  'Lip.Tense': ['Bashful', 'mouth'],
  'Lip.Open': ['Parted', 'mouth'],
  'Lip.Round': ['Surprise', 'mouth'],
} as const

export const lipTargets = {
  ...headV3LipTargets,
  'Lip.UpperUp': ['Lip.UpperUp', 'mouth.lip'],
  'Lip.LowerDown': ['Lip.LowerDown', 'mouth.lip'],
  'Lip.Width': ['Lip.Width', 'mouth.lip'],
  'Lip.RollUpper': ['Lip.RollUpper', 'mouth.lip'],
  'Lip.RollLower': ['Lip.RollLower', 'mouth.lip'],
  'Lip.Press': ['Lip.Press', 'mouth.lip'],
  'Teeth.Show': ['Teeth.Show', 'mouth.teeth'],
  'Teeth.Drop': ['Teeth.Drop', 'mouth.teeth'],
  'Tongue.Lift': ['Tongue.Lift', 'mouth.tongue'],
  'Tongue.Out': ['Tongue.Out', 'mouth.tongue'],
  'Tongue.Curl': ['Tongue.Curl', 'mouth.tongue'],
  'Tongue.RestLow': ['Tongue.RestLow', 'mouth.tongue'],
  'Tongue.Guide': ['Tongue.Guide', 'mouth.tongue'],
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

// Art-directed tracks remain separate from direct lip controls. For example,
// a performed smile yields to speech while a manual upper-lip offset can persist.
export type MouthCue = Partial<Record<'kind' | 'wonder' | 'burst' | 'upper' | 'lower' |
  'width' | 'roll' | 'press' | 'show' | 'bite' | 'tongue', number>>

export const aperture = [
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

export function mixLips(pose: Partial<Record<Lip, number>> = {}, speech?: Speech, cue: MouthCue = {}): Weights {
  const out = {} as Weights
  for (const name of Object.keys(lipTargets) as Lip[]) out[name] = limit(pose?.[name])

  const valid = speech && Number.isFinite(speech.open) && Number.isFinite(speech.round)
  const weight = valid ? limit(speech.weight ?? 1) : 0
  const energy = weight * limit(speech?.open)
  const round = limit(speech?.round)
  const laugh = limit(cue.burst ?? out['Lip.Open.Laugh'])
  const surprise = limit(cue.wonder ?? out['Lip.Open.Tall'])
  const gentle = limit(cue.kind ?? out['Lip.Open.Small'])
  const vowel = energy * (1 - .27 * gentle + .035 * laugh)
  const rounded = limit(round * (1 - .7 * laugh - .54 * gentle) + .15 * surprise)
  const plain = vowel * (1 - rounded)
  for (const name of aperture) out[name] *= 1 - weight
  out['Lip.Open'] += plain * Math.max(0, 1 - .49 * surprise - .61 * laugh - .31 * gentle)
  out['Lip.Round'] += vowel * rounded
  out['Lip.Open.Small'] += plain * .31 * gentle
  out['Lip.Open.Laugh'] += plain * .61 * laugh
  out['Lip.Open.Tall'] += plain * .49 * surprise
  const jaw = out['Jaw.Open']
  out['Jaw.Open'] = jaw * (1 - weight) + energy * (.14 + .14 * jaw)

  // Make room before the tongue goes through the teeth. Reverse on speech takeover.
  const extension = out['Tongue.Out'] * (1 - weight)
  const clearance = ramp(extension, 0, .4)
  const sticking = ramp(extension, .44, .98)
  if (clearance) {
    for (const key of [...aperture, 'Lip.Pinch', 'Lip.Pout', 'Lip.Tense', 'Jaw.Open',
      'Lip.Smile.L', 'Lip.Smile.R', 'Lip.Flat.L', 'Lip.Flat.R', 'Lip.Slip.L', 'Lip.Slip.R'] as const)
      out[key] *= 1 - clearance
    out['Lip.Open'] += .86 * clearance
    out['Jaw.Open'] += .55 * clearance
    out['Lip.Smile.L'] += .2 * clearance
    out['Lip.Smile.R'] += .2 * clearance
  }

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
  coordinateOral(out, cue, { weight, energy, round, laugh, surprise, gentle, clearance, sticking })
  return out
}

function ramp(value: number, lo: number, hi: number) {
  return 1 - fadeOut(limit((value - lo) / (hi - lo)))
}

// Face V5.1 lip-ring separation in mm at full weight, measured on this mesh.
const gapMm = {
  'Lip.Open': 9.32, 'Lip.Round': 9.27, 'Lip.Open.Small': 5.08,
  'Lip.Open.Laugh': 14.91, 'Lip.Open.Tall': 16.19, 'Lip.Open.Worry': 2.20,
} as const

function coordinateOral(w: Weights, cue: MouthCue, state: {
  weight: number, energy: number, round: number, laugh: number,
  surprise: number, gentle: number, clearance: number, sticking: number
}) {
  const { weight, energy, round, laugh, surprise, gentle, clearance, sticking } = state
  const relax = 1 - ramp(aperture.reduce((sum, key) => sum + w[key], 0), .09, .54)
  w['Lip.Pinch'] *= relax
  w['Lip.Pout'] *= relax
  const held = w['Lip.Pinch'] + w['Lip.Pout']
  const freeLaugh = w['Lip.Open.Laugh'] + w['Lip.Open.Small']
  for (const side of ['L', 'R'] as const) {
    w[`Lip.Smile.${side}`] = Math.min(w[`Lip.Smile.${side}`] * (1 - ramp(held, 0, .14)), 1 - .52 * freeLaugh)
    w[`Lip.Flat.${side}`] *= 1 - ramp(held, 0, .16)
  }
  const baseGap = aperture.reduce((sum, k) => sum + gapMm[k] * w[k], 0)
  const relaxed = 1 - clearance
  const room = relaxed * (1 - ramp(Math.max(w['Lip.Pinch'], w['Lip.Pout'], w['Lip.Slip.L'], w['Lip.Slip.R']), .06, .74))
  const margin = (1 - .79 * ramp(baseGap, 4.8, 12)) * (1 - weight + energy)
  const upper = w['Lip.UpperUp'] = limit((limit(cue.upper) * (1 - weight) + energy * (.37 * laugh + .24 * surprise + .04 * gentle) + w['Lip.UpperUp'] * margin) * room)
  const lower = w['Lip.LowerDown'] = limit((limit(cue.lower) * (1 - weight) + energy * .29 * laugh + w['Lip.LowerDown'] * margin) * room)
  const gap = baseGap + 3.65 * upper + 4.25 * lower
  const roll = limit(cue.roll)
  const fold = Math.max(roll, w['Lip.RollUpper'], w['Lip.RollLower'])
  const foldRoom = room * (1 - ramp(gap, .01, 2.2)) * (1 - ramp(held, .02, .21))
  w['Lip.Press'] = Math.max(w['Lip.Press'], limit(cue.press)) * foldRoom * (1 - .98 * fold)
  w['Lip.RollUpper'] = Math.max(w['Lip.RollUpper'], .82 * roll) * foldRoom
  w['Lip.RollLower'] = Math.max(w['Lip.RollLower'], .86 * roll) * foldRoom
  const stretch = Math.max(w['Lip.Smile.L'], w['Lip.Smile.R']) + .57 * freeLaugh
  w['Lip.Width'] = Math.max(w['Lip.Width'], limit(cue.width)) * room * (1 - .76 * w['Lip.Round']) * (1 - .61 * w['Lip.Open.Laugh']) * (1 - .27 * upper)
    * (1 - .91 * ramp(stretch, .46, .89)) * (1 - ramp(held, 0, .135))
    * (1 - .69 * Math.max(w['Lip.Flat.L'], w['Lip.Flat.R'], w['Lip.RollUpper'], w['Lip.RollLower'], w['Lip.Press']))

  // Drop, Guide and RestLow are corrective shapes, derived once for both meshes.
  const show = w['Teeth.Show'] = limit(limit(cue.show) * (1 - .57 * weight) + w['Teeth.Show']) * room * ramp(gap, 0, 2.2)
  w['Teeth.Drop'] = gap || clearance || w['Jaw.Open']
    ? Math.min(.85, Math.max((gap + .16 + show * .58 - upper * 2.15) / 15.5, w['Jaw.Open'] * .84, clearance * .78)) : 0
  w['Teeth.Drop'] *= 1 - .996 * limit(cue.bite) * relaxed * (1 - weight) * (1 - ramp(gap, 5, 8))
  w['Tongue.Out'] = sticking
  w['Tongue.Guide'] = clearance * (1 - sticking)
  const oral = relaxed * ramp(gap, .1, 3.5)
  w['Tongue.Curl'] = limit(w['Tongue.Curl'] + .22 * energy * (1 - round)) * oral
  w['Tongue.Lift'] = limit(.11 + .65 * energy + limit(cue.tongue) * (1 - weight) + w['Tongue.Lift']) * oral * (1 - .48 * w['Tongue.Curl'])
    + .61 * Math.sin(Math.PI * sticking)
  w['Tongue.RestLow'] = limit(.19 * ramp(gap, 7, 16) * (1 - w['Tongue.Lift'])) * relaxed
}
