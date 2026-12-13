// The native synthesizer cannot cancel a running calculation. Release queued
// jobs on disconnect and let a new utterance start as soon as the old one ends.
export function serial(limit = 4) {
  const pending = []
  let running = false
  async function drain() {
    if (running) return
    running = true
    while (pending.length) {
      const { run, resolve, reject, signal, cancel } = pending.shift()
      signal.removeEventListener('abort', cancel)
      try {
        signal.throwIfAborted()
        resolve(await run())
      } catch (error) {
        reject(error)
      }
    }
    running = false
  }
  return function enqueue(run, signal) {
    return new Promise((resolve, reject) => {
      signal.throwIfAborted()
      if (pending.length >= limit) return reject(new Error('busy'))
      const cancel = () => {
        const index = pending.findIndex((item) => item.cancel === cancel)
        if (index !== -1) pending.splice(index, 1)
        reject(signal.reason)
      }
      signal.addEventListener('abort', cancel, { once: true })
      pending.push({ run, resolve, reject, signal, cancel })
      void drain()
    })
  }
}
