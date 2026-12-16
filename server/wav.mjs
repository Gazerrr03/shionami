// 16-bit PCM WAV helpers, shared by the room's speech service and the desk pet.
//
// Both wrote the same 44-byte RIFF header before this module existed. Keeping
// one writer means a fix to the header (channels, block align, clamping) cannot
// reach one client and miss the other.
import { closeSync, openSync, readSync } from 'node:fs'

const HEADER = 44

// Little-endian mono/stereo 16-bit PCM. Samples outside [-1, 1] are clamped.
export function pcmToWav({ sampleRate, samples, channels = 1 }) {
  const data = Buffer.alloc(HEADER + samples.length * 2)
  data.write('RIFF')
  data.writeUInt32LE(data.length - 8, 4)
  data.write('WAVEfmt ', 8)
  data.writeUInt32LE(16, 16)
  data.writeUInt16LE(1, 20)
  data.writeUInt16LE(channels, 22)
  data.writeUInt32LE(sampleRate, 24)
  data.writeUInt32LE(sampleRate * 2 * channels, 28)
  data.writeUInt16LE(channels * 2, 32)
  data.writeUInt16LE(16, 34)
  data.write('data', 36)
  data.writeUInt32LE(samples.length * 2, 40)
  for (let i = 0; i < samples.length; i++) {
    data.writeInt16LE(32767 * Math.max(-1, Math.min(1, samples[i])), HEADER + i * 2)
  }
  return data
}

// Join the chunks a streaming worker produced, then write one file.
export function chunksToWav(chunks, sampleRate) {
  const total = chunks.reduce((sum, part) => sum + part.length, 0)
  const samples = new Float32Array(total)
  let offset = 0
  for (const part of chunks) {
    samples.set(part, offset)
    offset += part.length
  }
  return pcmToWav({ sampleRate, samples })
}

// Read just the header of a WAV to get its exact play time, in seconds.
export function wavDuration(file) {
  let fd
  try {
    fd = openSync(file, 'r')
    const head = Buffer.alloc(4096)
    const read = readSync(fd, head, 0, head.length, 0)
    const buffer = head.subarray(0, read)
    let offset = 12
    let rate = 22050
    let bits = 16
    let channels = 1
    while (offset + 8 <= buffer.length) {
      const id = buffer.toString('ascii', offset, offset + 4)
      const size = buffer.readUInt32LE(offset + 4)
      if (id === 'fmt ') {
        channels = buffer.readUInt16LE(offset + 10)
        rate = buffer.readUInt32LE(offset + 12)
        bits = buffer.readUInt16LE(offset + 22)
      } else if (id === 'data') {
        const bytesPerFrame = (bits / 8) * channels
        return bytesPerFrame ? size / bytesPerFrame / rate : 0
      }
      offset += 8 + size + (size % 2)
    }
    return 0
  } catch {
    return 0
  } finally {
    if (fd !== undefined) closeSync(fd)
  }
}
