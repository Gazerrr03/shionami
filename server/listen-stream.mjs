import { fork } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { serial } from './serial.mjs'

const folder = '.local/speech/sherpa-onnx-streaming-zipformer-small-ctc-zh-int8-2025-04-01'
export const hasPreview = ['model.int8.onnx', 'tokens.txt'].every(name => existsSync(join(folder, name)))

// Native online decode is synchronous. Keep it off the host event loop and
// independent of /hear, including when a broken optional model exits.
export function previewQueue() {
  const queue = serial(4)
  let worker
  let retryAt = 0
  return (packet, signal) => queue(() => new Promise((resolve, reject) => {
    if (Date.now() < retryAt) return reject(Error('busy'))
    if (!worker) {
      worker = fork(new URL('./listen-worker.mjs', import.meta.url), [folder], {
        serialization: 'advanced', execArgv: [],
      })
      const active = worker
      active.unref()
      active.once('exit', () => { if (worker === active) worker = undefined })
    }
    const child = worker
    child.channel.ref()
    function cleanup() {
      clearTimeout(timer)
      child.off('message', done)
      child.off('exit', failed)
      child.off('error', failed)
    }
    function failed() {
      cleanup()
      worker = undefined
      retryAt = Date.now() + 30000
      child.kill()
      reject(Error('busy'))
    }
    function done(result) {
      cleanup()
      child.channel?.unref()
      resolve(result)
    }
    const timer = setTimeout(failed, 2000)
    child.once('message', done)
    child.once('exit', failed)
    child.once('error', failed)
    child.send(packet)
  }), signal)
}
