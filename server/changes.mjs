// A version notification contains no messages. Hold one request per browser
// until something changes, or answer after 9 seconds to check the connection.
export function changes() {
  let version = Date.now(),
    cleared = version
  const pending = new Set()
  return {
    state: () => ({ version, cleared }),
    publish(erase = false) {
      version++
      if (erase) cleared = version
      for (const finish of pending) finish()
    },
    wait(after, signal) {
      if (after !== String(version) || signal.aborted) return
      return new Promise((resolve) => {
        const finish = () => {
          pending.delete(finish)
          signal.removeEventListener('abort', finish)
          clearTimeout(timer)
          resolve()
        }
        const timer = setTimeout(finish, 9000)
        signal.addEventListener('abort', finish, { once: true })
        pending.add(finish)
      })
    },
  }
}
