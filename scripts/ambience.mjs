// Stereo film mix. The waves at the window use the same timing as the game.
import { writeFileSync } from 'node:fs'
import { wav } from '../server/speech.mjs'
import { surfTrack, surfRate } from '../src/game/surf.ts'

const clamp = (t) => Math.min(1, Math.max(0, t))

export function ambience({ count, cut, door, fps, path = '.work/ambience.wav', breeze }) {
  const length = Math.ceil((count / fps) * surfRate)
  const samples = new Float32Array(length * 2)
  const chime = [
    [0.07, 1318.51, 0.048],
    [0.106, 1975.53, 0.028],
    [0.39, 2637.02, 0.021],
    [4.6, 1318.51, 0.026],
    [4.71, 1975.53, 0.019],
  ]
  for (const side of [-1, 1]) {
    const wave = surfTrack(side)
    for (let i = 0; i < length; i++) {
      const t = i / surfRate,
        after = t - cut / fps
      const window = breeze ? Math.exp(-((t - breeze / fps) ** 2) * 0.54) : 0
      const sea = Math.max(clamp(after * 1.53 + 1), clamp((door / fps - t) * 1.17), window)
      let v = wave[(i + 6 * surfRate) % wave.length] * (0.108 + sea * 0.271)
      for (const [dt, f, level] of chime) {
        const x = after - dt - 0.00034 * side
        if (x > 0 && x < 2.97) {
          const w = x * f * Math.PI * 2
          v +=
            (1 - 0.29 * side) *
            level *
            clamp(x * 167) *
            (Math.sin(w) + 0.14 * Math.sin(w * 2.091)) *
            Math.exp(-2.41 * x)
        }
      }
      samples[i * 2 + (side + 1) / 2] = v * clamp(t * 3) * clamp((count / fps - t) * 1.42)
    }
  }
  writeFileSync(path, wav({ samples, sampleRate: surfRate, channels: 2 }))
  return path
}
