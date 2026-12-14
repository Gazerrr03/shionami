// Fetch may split one JSON record across reads, or return several at once.
export async function* records<T>(response: Response) {
  const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader()
  let pending = ''
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      const lines = (pending + value).split('\n')
      pending = lines.pop()!
      for (const line of lines) if (line) yield JSON.parse(line) as T
    }
    if (pending) yield JSON.parse(pending) as T
  } finally {
    void reader.cancel().catch(() => {})
    reader.releaseLock()
  }
}

type Chunk = { sampleRate: number; pcm: string }

// Web Audio schedules ahead. When available, use the device's estimate of
// which sample is reaching the listener, in the same timebase as node.start().
export function outputTime(ctx: AudioContext) {
  const stamp = ctx.getOutputTimestamp?.()
  if (!stamp?.performanceTime || stamp.contextTime === undefined) return ctx.currentTime
  const elapsed = (performance.now() - stamp.performanceTime) / 1000
  return Math.min(ctx.currentTime, stamp.contextTime + Math.max(0, elapsed))
}

// Test the waveform, not the HTTP headers or the start of a silent packet.
export function speechOnset(audio: AudioBuffer, speed: number) {
  const first = audio.getChannelData(0).findIndex((v) => Math.abs(v) > 0.009)
  return first < 0 ? Infinity : first / audio.sampleRate / speed
}

export async function* voiceBuffers(ctx: AudioContext, response: Response) {
  // Presets, Japanese and older servers return an ordinary WAV.
  if (!response.headers.get('content-type')?.startsWith('application/x-ndjson')) {
    yield await ctx.decodeAudioData(await response.arrayBuffer())
    return
  }
  for await (const { sampleRate, pcm } of records<Chunk>(response)) {
    const raw = atob(pcm)
    if (!raw.length || raw.length % 4 || !Number.isInteger(sampleRate)) throw Error('invalid audio')
    const bytes = new Uint8Array(raw.length)
    for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i)
    const audio = ctx.createBuffer(1, raw.length / 4, sampleRate)
    audio.copyToChannel(new Float32Array(bytes.buffer), 0)
    yield audio
  }
}

// Seconds still needed before playback can catch up with synthesis. Keep
// one packet in reserve for the discrete arrivals of a slow producer.
export function speechWait(text: string, buffered: number, first: number, elapsed: number) {
  const produced = buffered - first
  if (elapsed <= produced) return 0
  const remaining = Math.max(0, text.length * 0.27 - buffered)
  const shortfall = remaining * (elapsed / produced - 1)
  return Math.max(0, shortfall + 0.32 - buffered)
}
