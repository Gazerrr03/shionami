import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { mkdtempSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  maskByok,
  normalizeChatUrl,
  readByokConfig,
  resolveProvider,
  saveByokConfig,
} from '../server/byok.mjs'
import { createConsoleServer } from '../server/mate-console.mjs'
import { sampling } from '../server/model.mjs'

function directory(t) {
  const root = mkdtempSync(join(tmpdir(), 'mate-byok-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  return root
}

async function serve(t, server) {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => new Promise((resolve) => server.close(resolve)))
  return 'http://127.0.0.1:' + server.address().port
}

test('normalizeChatUrl handles root, /v1 and full chat/completions paths', () => {
  assert.equal(normalizeChatUrl('https://api.deepseek.com'), 'https://api.deepseek.com/chat/completions')
  assert.equal(normalizeChatUrl('https://openrouter.ai/api/v1/'), 'https://openrouter.ai/api/v1/chat/completions')
  assert.equal(
    normalizeChatUrl('http://127.0.0.1:11434/v1/chat/completions'),
    'http://127.0.0.1:11434/v1/chat/completions',
  )
  assert.throws(() => normalizeChatUrl('ftp://example.com'))
})

test('byok router persists masked keys, preserves existing keys and resolves active provider', (t) => {
  const dir = directory(t)
  const byokPath = join(dir, 'byok.json')
  const fallback = { name: 'Local', local: true, model: 'local', key: 'x' }

  assert.equal(resolveProvider(fallback, byokPath), fallback)

  const saved = saveByokConfig(
    {
      version: 1,
      activeId: 'ds-flash',
      profiles: [
        {
          id: 'ds-flash',
          name: 'DeepSeek Flash',
          enabled: true,
          baseUrl: 'https://api.deepseek.com',
          model: 'deepseek-flash',
          apiKey: 'sk-1234567890abcdef',
          temperature: 0.8,
          maxTokens: 180,
          thinking: 'disabled',
        },
      ],
    },
    byokPath,
  )
  assert.equal(statSync(byokPath).mode & 0o077, 0)
  assert.equal(maskByok(saved).profiles[0].apiKey, undefined)
  assert.equal(maskByok(saved).profiles[0].hasKey, true)
  assert.equal(maskByok(saved).profiles[0].apiKeyPreview, 'sk-123…cdef')

  const resolved = resolveProvider(fallback, byokPath)
  assert.equal(resolved.byok, true)
  assert.equal(resolved.url, 'https://api.deepseek.com/chat/completions')
  assert.equal(resolved.key, 'sk-1234567890abcdef')
  assert.deepEqual(sampling(resolved), {
    max_tokens: 180,
    temperature: 0.8,
    thinking: { type: 'disabled' },
  })

  // Updating settings without resending apiKey preserves the stored key.
  saveByokConfig(
    {
      version: 1,
      activeId: 'default',
      profiles: [
        {
          id: 'ds-flash',
          name: 'DeepSeek Flash',
          enabled: true,
          baseUrl: 'https://api.deepseek.com',
          model: 'deepseek-flash',
          apiKey: '',
          keepKey: true,
          temperature: 0.7,
          maxTokens: 160,
          thinking: 'auto',
        },
      ],
    },
    byokPath,
  )
  assert.equal(readByokConfig(byokPath).profiles[0].apiKey, 'sk-1234567890abcdef')
  assert.equal(resolveProvider(fallback, byokPath), fallback)
})

test('console server exposes /api/byok GET, PUT and /api/byok/test without leaking secrets', async (t) => {
  const dir = directory(t)
  const configPath = join(dir, 'settings.json')
  const statePath = join(dir, 'save.json')
  const byokPath = join(dir, 'byok.json')

  let seenAuth = ''
  const mockProvider = await serve(
    t,
    createServer((req, res) => {
      seenAuth = req.headers.authorization || ''
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ choices: [{ message: { content: 'ok' } }] }))
    }),
  )

  const base = await serve(t, createConsoleServer({ configPath, statePath, byokPath }))
  const call = (path, method = 'GET', body) =>
    fetch(base + '/api/' + path, {
      method,
      headers: { 'Content-Type': 'application/json', 'X-Mate-Console': '1' },
      body: body && JSON.stringify(body),
    })

  const initial = await (await call('byok')).json()
  assert.equal(initial.activeId, 'default')
  assert.ok(Array.isArray(initial.presets) && initial.presets.length >= 3)

  const putRes = await call('byok', 'PUT', {
    version: 1,
    activeId: 'mock',
    profiles: [
      {
        id: 'mock',
        name: 'Mock Route',
        enabled: true,
        baseUrl: mockProvider + '/v1',
        model: 'test-model',
        apiKey: 'sk-test-99887766',
        temperature: 0.75,
        maxTokens: 160,
        thinking: 'disabled',
      },
    ],
  })
  assert.equal(putRes.status, 200)
  const putBody = await putRes.json()
  assert.equal(putBody.activeId, 'mock')
  assert.equal(putBody.profiles[0].hasKey, true)
  assert.doesNotMatch(JSON.stringify(putBody), /sk-test-99887766/)

  const testRes = await (await call('byok/test', 'POST', { id: 'mock' })).json()
  assert.equal(testRes.ok, true)
  assert.equal(seenAuth, 'Bearer sk-test-99887766')
})

test('changing the endpoint cannot carry a stored key into a test or saved route', async (t) => {
  const path = join(directory(t), 'byok.json')
  const profile = {
    id: 'fixture', name: 'Fixture', model: 'test',
    baseUrl: 'https://one.example/v1', apiKey: 'synthetic-previous-secret',
  }
  const data = { version: 1, activeId: profile.id, profiles: [profile] }
  saveByokConfig(data, path)
  const { testByokProfile } = await import('../server/byok.mjs')
  const changed = { ...profile, apiKey: '', baseUrl: 'https://two.example/v1' }
  const fetch = t.mock.method(globalThis, 'fetch', async () => { throw Error('unexpected call') })
  await assert.rejects(testByokProfile(changed, path), /重新输入密钥/)
  assert.equal(fetch.mock.callCount(), 0)
  assert.throws(() => saveByokConfig({ ...data, profiles: [changed] }, path), /重新输入密钥/)
  assert.equal(resolveProvider(null, path).key, profile.apiKey)
})

test('a running game picks the saved provider for each new turn, keeping the key out of client state', async (t) => {
  const { api } = await import('../server/api.mjs')
  const dir = directory(t)
  const byokPath = join(dir, 'byok.json')
  const seen = []
  const baseUrl = await serve(t, createServer(async (req, res) => {
    let body = ''
    for await (const chunk of req) body += chunk
    seen.push([req.headers.authorization, JSON.parse(body).model])
    res.writeHead(200, { 'Content-Type': 'text/event-stream' })
    for (const delta of [{ content: '[smile]好呀。' }, {}])
      res.write('data: ' + JSON.stringify({ choices: [{ index: 0, delta, finish_reason: delta.content ? null : 'stop' }] }) + '\n\n')
    res.end('data: [DONE]\n\n')
  }))
  const route = api({ config: null, byokPath, statePath: join(dir, 'saves.json') })
  const game = await serve(t, createServer((req, res) => route(req, res, req.url, true)))
  for (const id of ['first', 'second']) {
    saveByokConfig({
      version: 1, activeId: id, profiles: [{ id, baseUrl, model: id, name: id, apiKey: 'secret-' + id }],
    }, byokPath)
    const state = await (await fetch(game + '/api/state')).json()
    assert.equal(state.model, id)
    assert.equal(state.externalProvider, true)
    assert.doesNotMatch(JSON.stringify(state), /secret-|apiKey|baseUrl/)
    const result = await fetch(game + '/api/talk', { method: 'POST', body: JSON.stringify({ text: '聊聊天吧' }) })
    assert.match(await result.text(), /好呀。/)
  }
  assert.deepEqual(seen, [['Bearer secret-first', 'first'], ['Bearer secret-second', 'second']])
})
