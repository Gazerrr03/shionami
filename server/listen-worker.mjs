import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import sherpa from 'sherpa-onnx-node'

const folder = process.argv[2]
const engine = new sherpa.OnlineRecognizer({
  featConfig: { sampleRate: 16000, featureDim: 80 },
  modelConfig: {
    zipformer2Ctc: { model: join(folder, 'model.int8.onnx') },
    tokens: join(folder, 'tokens.txt'), numThreads: 2, provider: 'cpu',
  },
  decodingMethod: 'greedy_search',
})

const streams = new Map()
process.on('disconnect', () => process.exit())
setInterval(() => {
  for (const [id, state] of streams) if (performance.now() - state.last > 3000) streams.delete(id)
}, 1000)

function accept({ id, offset, raw }) {
  if (!id && offset === 0 && raw.length && streams.size < 4) {
    id = randomUUID()
    // Stagger two 640 ms decoders. Silence is internal, never counted
    // towards the microphone cursor or included in the final reading.
    const early = engine.createStream()
    early.acceptWaveform({ samples: new Float32Array(5120), sampleRate: 16000 })
    streams.set(id, { main: engine.createStream(), early, offset: 0, text: '' })
  }
  const state = streams.get(id)
  if (!state) return null
  if (!raw.length || offset !== state.offset) {
    streams.delete(id)
    return null
  }
  state.last = performance.now()
  const samples = Float32Array.from(new Int16Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length)), x => x / 32768)
  // Drain in capture order even after a delayed HTTP response.
  let text, decoded
  for (let i = 0; i < samples.length; i += 320) {
    state.offset++
    for (const stream of [state.main, state.early]) {
      stream.acceptWaveform({ samples: samples.subarray(i, i + 320), sampleRate: 16000 })
      while (engine.isReady(stream)) {
        engine.decode(stream)
        const next = engine.getResult(stream).text.trim()
        if (stream === state.early && !next.startsWith(state.text)) continue
        if (next && next !== state.text) {
          text = state.text = next
          decoded = state.offset
        }
      }
    }
  }
  return { id, text, decoded }
}
process.on('message', packet => process.send(accept(packet)))
