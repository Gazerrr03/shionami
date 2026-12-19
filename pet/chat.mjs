// Loopback chat proxy for the desk pet.
//
// The pet does not have its own brain: it talks to the same companion agent as
// the room, so a conversation on the desktop and a conversation in the house
// share one memory. The room's API is loopback-only and requires the `X-Mate`
// header, so the page cannot call it directly; this proxy keeps that contract
// on the server side and avoids CORS.
//
// The upstream response is NDJSON (one JSON object per line: `line`, `turn`,
// `motion`, `error`). It is piped through unchanged, so the renderer can show
// clauses as they arrive while the voice is synthesised separately by the pet.
const DEFAULT_ROOM = process.env.PET_ROOM_URL || 'http://127.0.0.1:5173'
const LIMIT = 8 * 1024

function reply(res, status, value) {
  const body = JSON.stringify(value)
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
  })
  res.end(body)
}

async function readBody(req) {
  let size = 0
  const chunks = []
  for await (const chunk of req) {
    size += chunk.length
    if (size > LIMIT) throw new Error('limit')
    chunks.push(chunk)
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'))
}

// Kept separate from `createPetServer` so the transport can be tested against a
// fake room without starting Electron or a browser.
export function createChatProxy({
  roomUrl = DEFAULT_ROOM,
  fetchImpl = globalThis.fetch,
  timeout = 60_000,
} = {}) {
  const endpoint = roomUrl.replace(/\/+$/, '') + '/api/talk'
  return async function chat(req, res) {
    if (req.method !== 'POST') {
      res.setHeader('Allow', 'POST')
      return reply(res, 405, { error: 'method' })
    }
    // Only the pet page may initiate a journal-writing turn in the browser.
    const port = req.socket.localPort
    const host = req.headers.host
    if (![`127.0.0.1:${port}`, `localhost:${port}`].includes(host) ||
        (req.headers.origin && req.headers.origin !== 'http://' + host)) {
      return reply(res, 403, { error: 'origin' })
    }
    if (req.headers['content-type']?.split(';')[0].trim().toLowerCase() !== 'application/json') {
      return reply(res, 415, { error: 'body' })
    }
    let body
    try {
      body = await readBody(req)
    } catch (error) {
      return reply(res, error?.message === 'limit' ? 413 : 400, { error: 'body' })
    }
    const text = typeof body?.text === 'string' ? body.text.trim() : ''
    if (!text || text.length > 400) return reply(res, 400, { error: 'text' })

    // A typed turn, in the room's normal Chinese/Japanese lane. `voice: false`
    // is what tells the room's prefix parser that this did not come from a mic.
    const payload = { text, voice: false, muted: false }
    if (body.language === 'zh' || body.language === 'ja') payload.language = body.language

    const abort = new AbortController()
    const timer = setTimeout(() => abort.abort(), timeout)
    timer.unref?.()
    res.on('close', () => abort.abort())

    let upstream
    try {
      upstream = await fetchImpl(endpoint, {
        method: 'POST',
        headers: { 'X-Mate': '1', 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        redirect: 'error',
        signal: abort.signal,
      })
    } catch {
      clearTimeout(timer)
      if (!res.writableEnded && !res.destroyed) reply(res, 503, { error: 'room' })
      return
    }

    if (!upstream.ok) {
      clearTimeout(timer)
      const error = upstream.status === 409 ? 'busy' : upstream.status === 503 ? 'provider' : 'room'
      return reply(res, upstream.status, { error })
    }
    if (!upstream.body) {
      clearTimeout(timer)
      return reply(res, 502, { error: 'room' })
    }

    res.writeHead(200, {
      'Content-Type': 'application/x-ndjson; charset=utf-8',
      'Cache-Control': 'no-store',
    })
    try {
      const reader = upstream.body.getReader()
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        res.write(Buffer.from(value))
      }
      res.end()
    } catch {
      // The client went away or the room cut the stream; either way there is
      // nothing useful left to write.
      if (!res.writableEnded) res.destroy()
    } finally {
      clearTimeout(timer)
    }
  }
}
