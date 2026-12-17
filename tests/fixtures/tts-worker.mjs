import { createInterface } from 'node:readline'
import { readFileSync } from 'node:fs'

const send = (data) => console.log(JSON.stringify(data))
if (process.argv.includes('--log')) process.stderr.write('x'.repeat(512 * 1024))
if (!process.argv.includes('--silent')) send({ ready: true })
for await (const line of createInterface({ input: process.stdin })) {
  const { id, text, stream, cancel } = JSON.parse(line)
  if (cancel) send({ id: cancel, done: true })
  else if (text === 'stall') continue
  else if (text === 'exit') process.exit(1)
  else {
    const seed = process.argv[2] === 'zh' ? JSON.parse(readFileSync(process.argv[5])).seed : 1
    const pcm = Buffer.from(new Float32Array([seed / 100, 0.1]).buffer).toString('base64')
    send({ id, sampleRate: 24000, pcm })
    if (stream) {
      send({ id, sampleRate: 24000, pcm })
      send({ id, done: true })
    }
    if (text === 'last') {
      process.stdin.destroy()
      break
    }
  }
}
