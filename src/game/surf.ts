// The same five uneven breakers are heard in the game and in the film.
// Make the sound locally. No microphone, recordings, or runtime fetch.
export const surfRate = 24000
const period = 27.9
const fronts = [
  // Arrival, size, time to crest, retreat, stereo offset.
  [0.34, 0.69, 1.28, 2.81, 0.33],
  [5.81, 0.98, 1.51, 4.02, -0.61],
  [10.46, 0.47, 0.84, 2.37, -0.23],
  [15.63, 0.79, 1.79, 3.61, 0.52],
  [22.11, 0.92, 1.31, 4.19, -0.41],
]
const ease = (n: number) => (n < 0 ? 0 : n > 1 ? 1 : n * n * (3 - 2 * n))
function shell(t: number, side: number) {
  let rolling = 0.193,
    splash = 0.037,
    hiss = 0.016
  for (const [at, size, rise, fall, offset] of fronts) {
    const age = (t + period - at - side * offset) % period
    rolling += size * ease(age / rise) * (1 - ease((age - rise) / (fall * 1.55)))
    splash += size * ease((age - 0.49 * rise) / (0.64 * rise)) * (1 - ease((age - rise) / fall))
    hiss += size * ease((age - rise) * 2.86) * (1 - ease((age - rise - 0.372) / fall))
  }
  return [rolling, splash, hiss]
}

export function surfTrack(side: -1 | 1) {
  const samples = new Float32Array(Math.round(surfRate * period))
  let seed = 312 + 47 * side,
    deep = 0,
    middle = 0,
    crest = 0,
    sub = 0
  const stride = 240
  let [a, b, c] = shell(0, side)
  for (let i = 0; i < samples.length; i += stride) {
    const [u, v, w] = shell((i + stride) / surfRate, side)
    for (let j = 0; j < stride; j++) {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
      const x = seed / 2147483648 - 1
      // Breakers first arrive as a low rolling sound. The hiss follows
      // the impact and takes longer to recede. Remove the very low rumble.
      crest += 0.53 * (x - crest)
      middle += 0.146 * (crest - middle)
      deep += 0.058 * (middle - deep)
      sub += 0.021 * (deep - sub)
      const q = j / stride
      samples[i + j] =
        (deep - sub) * (a + q * (u - a)) * 0.496 +
        (middle - deep) * (b + q * (v - b)) * 0.118 +
        (crest - middle) * (c + q * (w - c)) * 0.049
    }
    a = u
    b = v
    c = w
  }
  for (let i = 0; i < 240; i++) {
    samples[i] *= i / 240
    samples[samples.length - 1 - i] *= i / 240
  }
  return samples
}
