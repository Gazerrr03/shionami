// Tests for the pet's loopback chat proxy. The page never talks to the room
// directly: the pet server forwards `/api/chat` to the room's `/api/talk` with
// the loopback header, keeping dialogue on the same persona and journal.
import assert from 'node:assert/strict'
import test from 'node:test'
import { createPetServer } from '../server.mjs'
import { createRoomStub, REPLY } from './room-stub.mjs'

test('the chat proxy forwards typed turns and streams the room envelope', async () => {
  const room = await createRoomStub()
  const pet = await createPetServer({ roomUrl: room.url })
  try {
    const response = await fetch(pet.url + 'api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: '今天有点累', language: 'zh' }),
    })
    assert.equal(response.status, 200)
    assert.match(response.headers.get('content-type'), /x-ndjson/)
    const body = await response.text()
    assert.match(body, /哼，今天又/)
    assert.match(body, new RegExp(REPLY))
    assert.equal(room.last.path, '/api/talk')
    assert.equal(room.last.headers['x-mate'], '1')
    assert.equal(room.last.body.text, '今天有点累')
    assert.equal(room.last.body.voice, false)
    assert.equal(room.last.body.muted, false)
    assert.equal(room.last.body.language, 'zh')
    assert.equal(room.last.body.adultSession, undefined, 'the pet cannot open a private session')
  } finally {
    await pet.close()
    await room.close()
  }
})

test('the proxy keeps the room busy/provider status instead of inventing a reply', async () => {
  const busy = await createRoomStub({ status: 409 })
  const pet = await createPetServer({ roomUrl: busy.url })
  try {
    const response = await fetch(pet.url + 'api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: '在吗' }),
    })
    assert.equal(response.status, 409)
    assert.deepEqual(await response.json(), { error: 'busy' })
  } finally {
    await pet.close()
    await busy.close()
  }
})

test('a missing room is reported as room, not as a crash', async () => {
  const pet = await createPetServer({ roomUrl: 'http://127.0.0.1:1' })
  try {
    const response = await fetch(pet.url + 'api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: '在吗' }),
    })
    assert.equal(response.status, 503)
    assert.deepEqual(await response.json(), { error: 'room' })
  } finally {
    await pet.close()
  }
})

test('the proxy rejects empty, oversized and non-POST requests locally', async () => {
  const room = await createRoomStub()
  const pet = await createPetServer({ roomUrl: room.url })
  try {
    const post = (body) =>
      fetch(pet.url + 'api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
    assert.equal((await post({ text: '   ' })).status, 400)
    assert.equal((await post({ text: 'x'.repeat(401) })).status, 400)
    const get = await fetch(pet.url + 'api/chat')
    assert.equal(get.status, 405)
    assert.equal(room.seen.length, 0, 'invalid requests must never reach the room')
  } finally {
    await pet.close()
    await room.close()
  }
})

test('cross-origin and non-JSON turns never reach the room', async () => {
  const room = await createRoomStub()
  const pet = await createPetServer({ roomUrl: room.url })
  try {
    const post = (headers) => fetch(pet.url + 'api/chat', {
      method: 'POST',
      headers,
      body: JSON.stringify({ text: '在吗' }),
    })
    const json = { 'Content-Type': 'application/json' }
    assert.equal((await post({ ...json, Origin: 'https://example.org' })).status, 403)
    assert.equal((await post({ 'Content-Type': 'text/plain' })).status, 415)
    assert.equal(room.seen.length, 0)
    const sameOrigin = await post({ ...json, Origin: new URL(pet.url).origin })
    assert.equal(sameOrigin.status, 200)
    await sameOrigin.text()
    assert.equal(room.seen.length, 1)
  } finally {
    await pet.close()
    await room.close()
  }
})
