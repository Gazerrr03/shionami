// A resident python TTS worker, spoken to over newline-delimited JSON.
//
// Loading the weights costs 8–40 seconds, so a caller starts one worker and
// keeps it; every line after that is about a second. Two clients need this
// protocol — the room's speech service and the desk pet — and both used to
// carry their own copy of the handshake, the base64 PCM decode and the
// cancellation rules. This is that code, once.
//
// The worker streams by default: packets arrive every ~120 ms, so playback can
// start while the rest of the line is still being generated. A caller that
// passes `onChunk` receives them as they land; a caller that does not gets the
// whole take as one Float32Array when the line is done.
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'

export function openWorker({
  python,
  script,
  args = [],
  cwd = undefined,
  onClose = () => {},
  onStderr = null,
  readyTimeout = 120_000,
  requestTimeout = 90_000,
} = {}) {
  if (!python || !script) throw new Error('openWorker needs a python and a script')
  const child = spawn(python, [script, ...args], { cwd, stdio: ['pipe', 'pipe', 'pipe'] })
  const pending = new Map()
  let nextId = 1

  // A ready, idle worker must not keep a CLI script (or a test) alive.
  function retain(active) {
    const method = active ? 'ref' : 'unref'
    for (const handle of [child, child.stdin, child.stdout]) handle[method]?.()
  }
  if (onStderr) {
    child.stderr.on('data', (chunk) => onStderr(chunk.toString().trim()))
  }
  return new Promise((resolve, reject) => {
    const timeout = (ms) => new Error(`${script} timed out`)
    const loading = setTimeout(() => fail(timeout(readyTimeout)), readyTimeout)
    const fail = (error) => {
      clearTimeout(loading)
      onClose()
      for (const item of pending.values()) {
        item.dispose()
        item.reject(error)
      }
      pending.clear()
      reject(error)
      if (child.exitCode === null && !child.killed) child.kill()
    }
    const close = () => {
      clearTimeout(loading)
      try {
        child.stdin.end()
        child.kill()
      } catch {}
      pending.clear()
    }
    const ready = {
      close,
      // Text in, audio out. With `onChunk` the packets are handed over as they
      // arrive and the promise resolves with no value; without it the promise
      // resolves to { sampleRate, samples } for the whole line.
      synthesize(text, { onChunk, signal, timeout: requestTimeoutMs = requestTimeout } = {}) {
        signal?.throwIfAborted()
        const id = nextId++
        retain(true)
        return new Promise((resolveLine, rejectLine) => {
          const timer = setTimeout(() => timeout(requestTimeoutMs), requestTimeoutMs)
          const cancel = () => child.stdin.write(JSON.stringify({ cancel: id }) + '\n')
          const dispose = () => {
            clearTimeout(timer)
            signal?.removeEventListener('abort', cancel)
          }
          pending.set(id, { resolve: resolveLine, reject: rejectLine, dispose, onChunk, signal })
          signal?.addEventListener('abort', cancel, { once: true })
          // Only ask for packets when the caller wants them: a whole-take
          // caller would otherwise receive the first 120 ms and stop, because
          // the worker closes the line on the first packet it delivers.
          child.stdin.write(JSON.stringify({ id, text, stream: !!onChunk }) + '\n')
        })
      },
    }
    createInterface({ input: child.stdout }).on('line', (line) => {
      let msg
      try {
        msg = JSON.parse(line)
      } catch {
        return
      }
      if (msg.ready) {
        clearTimeout(loading)
        retain(false)
        resolve(ready)
        return
      }
      const req = pending.get(msg.id)
      if (!req) return
      if (req.onChunk && msg.pcm) {
        if (!req.signal?.aborted) req.onChunk({ sampleRate: msg.sampleRate, pcm: msg.pcm })
        return
      }
      pending.delete(msg.id)
      req.dispose()
      if (!pending.size) retain(false)
      if (req.signal?.aborted) return req.reject(req.signal.reason)
      if (msg.error) return req.reject(new Error(msg.error))
      if (msg.done && req.onChunk) return req.resolve()
      const buf = Buffer.from(msg.pcm || '', 'base64')
      if (!buf.length || buf.length % 4 || !Number.isInteger(msg.sampleRate))
        return req.reject(new Error('invalid audio'))
      const samples = new Float32Array(buf.buffer, buf.byteOffset, buf.byteLength / 4)
      req.resolve({ sampleRate: msg.sampleRate, samples })
    })
    child.stdin.on('error', fail)
    child.on('error', fail)
    child.on('close', (code) => fail(new Error(`${script} exited with code ${code}`)))
  })
}
