// Compute once per short spoken line. A 30 ms window follows vowels while
// unvoiced gaps stay closed. Brightness is only a cue, not a phoneme decoder.
export function lipTrack(pcm: Float32Array, rate: number) {
  const step = Math.max(1, Math.round(rate / 60))
  const samples = Math.ceil(pcm.length / step)
  const open = new Float32Array(samples)
  const round = new Float32Array(samples)
  const alpha = 1 - Math.exp((-2 * Math.PI * 840) / rate)
  let peak = 0
  for (let i = 0; i < samples; i++) {
    let total = 0,
      low = 0,
      filtered = 0
    const a = Math.max(0, i * step - step)
    const b = Math.min((i + 1) * step, pcm.length)
    for (let j = a; j < b; j++) {
      const v = pcm[j]
      filtered += alpha * (v - filtered)
      total += v * v
      low += filtered * filtered
      peak = Math.max(peak, Math.abs(v))
    }
    open[i] = Math.sqrt(total / Math.max(1, b - a))
    const tone = low / Math.max(total, 1e-6)
    round[i] = Math.max(0.045, Math.min(0.9, (tone - 0.345) * 1.48))
  }
  const sorted = open.slice().sort()
  const strong = Math.max(0.022, sorted[Math.floor(samples * 0.94)])
  const gate = Math.min(0.006, strong * 0.081)
  for (let i = 0; i < samples; i++) {
    open[i] = Math.pow(Math.max(0, Math.min(1, (open[i] - gate) / strong)), 0.81)
  }
  return {
    open,
    round,
    framesPerSecond: rate / step,
    gain: Math.min(2.97, 0.92 / Math.max(0.001, peak), 0.126 / strong),
  }
}
