import { limit } from './deepseek-weight.ts'

export const lipTargets = {
  'Lip.Smile.L': ['Smile', 'corner.L'],
  'Lip.Smile.R': ['Smile', 'corner.R'],
  'Lip.Tense': ['Bashful', 'mouth'],
  'Lip.Open': ['Parted', 'mouth'],
  'Lip.Round': ['Surprise', 'mouth'],
} as const

type Lip = keyof typeof lipTargets
type Weights = Record<Lip, number>
export type Speech = { open: number, round: number, weight?: number }
export const aperture: Lip[] = ['Lip.Open', 'Lip.Round']
// V2 corner rise in millimetres for pressed lips vs. an ordinary smile.
export const pressedCornerRatio = 1.8485 / 2.6108

export function mixLips(pose: Partial<Weights> = {}, speech?: Speech): Weights {
  const out = {} as Weights
  for (const name of Object.keys(lipTargets) as Lip[]) out[name] = limit(pose?.[name])
  const scale = 1 / Math.max(1, out['Lip.Open'] + out['Lip.Round'])
  for (const name of aperture) out[name] *= scale
  // Both corners share the same midline. Normalizing them together keeps
  // the left/right split continuous when the tense lip joins a smile.
  const total = out['Lip.Tense'] + Math.max(out['Lip.Smile.L'], out['Lip.Smile.R'])
  if (total > 1) {
    out['Lip.Tense'] /= total
    out['Lip.Smile.L'] /= total
    out['Lip.Smile.R'] /= total
  }
  if (speech && Number.isFinite(speech.open) && Number.isFinite(speech.round)) {
    const weight = speech.weight === undefined ? 1 : limit(speech.weight)
    const open = limit(speech.open) * weight
    const round = limit(speech.round)
    out['Lip.Open'] = out['Lip.Open'] * (1 - weight) + open * (1 - round)
    out['Lip.Round'] = out['Lip.Round'] * (1 - weight) + open * round
  }
  // A closed-lip quiver looks like a sawtooth on an open vowel. Fade the
  // ripple, keeping its corner height as the lips separate.
  const gap = Math.min(1, out['Lip.Open'] + out['Lip.Round'])
  const release = out['Lip.Tense'] * gap * (2 - gap)
  out['Lip.Tense'] -= release
  out['Lip.Smile.L'] += release * pressedCornerRatio
  out['Lip.Smile.R'] += release * pressedCornerRatio
  return out
}
