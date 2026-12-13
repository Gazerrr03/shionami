import assert from 'node:assert/strict'
import test from 'node:test'
import { messages } from '../server/agent.mjs'
import { provider, streamText } from '../server/model.mjs'

// Exercise the cloud protocol without an account, network call or user data.
const cloud = provider({ DEEPSEEK_API_KEY: 'synthetic-local-test-only' })
const prompt = messages({ text: '我把那支曲子写完了。', hand: [88232], samples: 'fake-audio' }, [], [])
const receive = () => Array.fromAsync(streamText(cloud, prompt, new AbortController().signal))

test('cloud sends the key in the request header and streams only spoken content', async (t) => {
  const sent = t.mock.method(globalThis, 'fetch', async (url, opts) => {
    assert.equal(url, 'https://api.deepseek.com/chat/completions')
    assert.equal(opts.redirect, 'error')
    assert.equal(opts.headers.Authorization, 'Bearer ' + cloud.key)
    assert.doesNotMatch(opts.body, /synthetic-local-test-only|fake-audio|88232/)
    const body = JSON.parse(opts.body)
    assert.equal(body.stream, true)
    assert.deepEqual(body.messages, prompt)
    assert.equal(body.messages.at(-1).content, '我把那支曲子写完了。')
    const event = (delta) => 'data: ' + JSON.stringify({ choices: [{ delta }] }) + '\r\n\r\n'
    const data =
      event({ reasoning_content: 'Never speak this.' }) +
      event({ content: '[smile]' }) +
      event({ content: '最后一句也写好啦。' }) +
      'data: [DONE]\n'
    return new Response(
      new ReadableStream({
        start(stream) {
          // Split Chinese code points across network packets.
          for (const byte of Buffer.from(data)) stream.enqueue(Uint8Array.of(byte))
          stream.close()
        },
      }),
    )
  })
  assert.deepEqual(await receive(), ['[smile]', '最后一句也写好啦。'])
  assert.equal(sent.mock.callCount(), 1)
})

test('a provider failure is reported once and never silently resent', async (t) => {
  for (const status of [401, 429, 503]) {
    const sent = t.mock.method(globalThis, 'fetch', async () => new Response(cloud.key, { status }))
    await assert.rejects(receive(), { message: status === 401 ? 'credentials' : 'unavailable' })
    assert.equal(sent.mock.callCount(), 1)
    sent.mock.restore()
  }
})
