// The heel and sole hit a little apart. A short noise burst excites a
// different set of resonances on floorboards, paving and packed sand.
export type Surface = 'timber' | 'paving' | 'sand'
export const stepRate = 24000
export const surfaceAt = (z: number): Surface => (z > 10.85 ? 'sand' : z > 3.9 ? 'paving' : 'timber')

export function footstep(surface: Surface, right = false): Float32Array<ArrayBuffer> {
  const board = surface === 'timber',
    sand = surface === 'sand'
  const samples = new Float32Array(stepRate * 0.36)
  let seed = (board ? 51 : sand ? 122 : 71) + (right ? 549 : 0)
  let bass = 0,
    mid = 0,
    low = 0,
    grains = 0
  const interval = (sand ? 0.076 : 0.057) + (right ? 0.009 : -0.004)
  for (let i = 0; i < samples.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    const t = i / stepRate,
      noise = seed / 2147483648 - 1
    mid += (noise - mid) * (sand ? 0.42 : 0.27)
    low += (mid - low) * 0.135
    bass += (low - bass) * 0.046
    grains = grains * 0.974 + (noise > 0.984 ? 0.71 : 0)
    const heel = (1 - Math.exp(-2460 * t)) * Math.exp(-t * (sand ? 27 : board ? 26 : 47))
    const u = Math.max(0, t - interval)
    const pad = (1 - Math.exp(-510 * u)) * Math.exp(-u * (sand ? 23 : 40))
    const rub = Math.exp(-(((t - interval * 1.72) / (sand ? 0.071 : 0.044)) ** 2))
    const tone = (f: number) => Math.sin(2 * Math.PI * f * t)
    const tread = (0.428 * bass + 0.14 * low + 0.032 * tone(board ? 109 : 81)) * (heel + pad * 0.73)
    const tap =
      (0.061 * tone(board ? 226 : 395) +
        0.046 * tone(board ? 398 : 787) +
        0.027 * tone(board ? 558 : 1785) +
        0.078 * (noise - low)) *
      Math.exp(-115 * t)
    const knock = board ? (0.044 * tone(138) + 0.029 * tone(292)) * heel : 0
    const scuff = (mid - low) * (sand ? 0.096 * (0.56 + grains) : 0.012)
    samples[i] =
      (1 - t / 0.36) *
      ((sand ? 0.52 : 1) * tread + (sand ? 0 : tap + knock) + scuff * (rub + 0.46 * pad + 0.36 * heel))
  }
  return samples
}
