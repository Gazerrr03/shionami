// A stand-in for the room's /api/talk, so the pet's chat can be exercised in
// tests and in the browser preview without an LLM, a journal or a running
// house server. It answers with the same NDJSON envelope the room uses:
// `{ line }` while streaming, then `{ turn }` at the end.
import { createServer } from 'node:http'

export const REPLY = '哼，今天又摸鱼了？过来坐着，我给你倒杯茶。'

// `lines` can be replaced per test to simulate a slow or failing room.
export async function createRoomStub({ lines = null, status = 200, host = '127.0.0.1' } = {}) {
  const seen = []
  const server = createServer((req, res) => {
    let body = ''
    req.on('data', (chunk) => (body += chunk))
    req.on('end', () => {
      let parsed = {}
      try {
        parsed = JSON.parse(body || '{}')
      } catch {
        // A malformed request is still recorded; the status below answers it.
      }
      seen.push({ path: req.url, headers: req.headers, body: parsed })
      if (status !== 200) {
        res.writeHead(status, { 'Content-Type': 'application/json' })
        return res.end(JSON.stringify({}))
      }
      const chunks = lines?.({ text: parsed.text }) ?? [
        { line: { text: '哼，今天又', mood: 'soft' } },
        { line: { text: '摸鱼了？过来坐着，我给你倒杯茶。', mood: 'soft' } },
        { turn: { id: 'stub-1', text: REPLY, mood: 'soft' } },
      ]
      res.writeHead(200, { 'Content-Type': 'application/x-ndjson; charset=utf-8' })
      for (const chunk of chunks) res.write(JSON.stringify(chunk) + '\n')
      res.end()
    })
  })
  await new Promise((done) => server.listen(0, host, done))
  const { port } = server.address()
  return {
    url: `http://${host}:${port}`,
    seen,
    get last() {
      return seen[seen.length - 1] || null
    },
    close: () => new Promise((done) => server.close(done)),
  }
}
