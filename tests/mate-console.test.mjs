import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { mkdtempSync, rmSync, readFileSync, statSync, writeFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createConsoleServer } from '../server/mate-console.mjs'
import { defaultMateConfig, gameSettings, saveMateConfig } from '../server/mate-config.mjs'
import { prepareTurn } from '../server/mate-context.mjs'

function directory(t) {
  const root = mkdtempSync(join(tmpdir(), 'mate-settings-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  return root
}

async function serve(t, server) {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => new Promise((resolve) => server.close(resolve)))
  return 'http://127.0.0.1:' + server.address().port
}

const call = (base, path, method = 'GET', body, extra) =>
  fetch(base + '/api/' + path, {
    method,
    headers: { 'Content-Type': 'application/json', 'X-Mate-Console': '1', ...extra },
    body: body && JSON.stringify(body),
  })

test('local editor protects saves, rejects foreign requests and stale or invalid writes', async (t) => {
  const dir = directory(t)
  const configPath = join(dir, 'settings.json')
  const statePath = join(dir, 'save.json')
  const original = JSON.stringify({ mate: { name: '晴子' }, saved: [{ user: '我最爱的咖啡是冷萃。' }] })
  writeFileSync(statePath, original)
  const base = await serve(t, createConsoleServer({ configPath, statePath }))
  assert.equal((await fetch(base + '/api/config')).status, 403)
  assert.equal((await call(base, 'config', 'GET', null, { Origin: 'https://example.org' })).status, 403)
  assert.equal((await call(base, 'config', 'GET', null, { 'Sec-Fetch-Site': 'cross-site' })).status, 403)
  assert.equal((await fetch(base + '/.local/keepsakes.json')).status, 403)
  const data = await (await call(base, 'config')).json()
  assert.equal(data.mateName, '晴子')
  assert.equal(data.revision, 'default')
  assert.deepEqual(data.config, defaultMateConfig)
  assert.doesNotMatch(JSON.stringify(data), /冷萃/)
  const { config, revision } = data
  config.systemPrompt = '和{{mate.name}}聊聊海边。'
  config.memory.notes.push({ enabled: true, text: '喜欢远足。' })
  const preview = (args) =>
    call(base, 'preview', 'POST', { config, input: { text: '想喝杯咖啡。' }, ...args }).then((r) =>
      r.json(),
    )
  const safe = await preview({ name: '小雨', example: true })
  assert.match(safe.prompt[0].content, /小雨/)
  assert.match(safe.prompt[0].content, /远足/)
  assert.doesNotMatch(JSON.stringify(safe), /冷萃/)
  assert.deepEqual(safe.memory, { recentTurns: 1, notes: 1, saved: 0 })
  assert.match((await preview({ useSaved: true })).prompt[0].content, /冷萃/)
  const scene = await preview({ input: { text: '你叫什么名字？' } })
  assert.equal(scene.source, 'scene')
  assert.match(scene.reply, /晴子/)
  assert.equal(scene.prompt, undefined)
  const tool = await preview({ input: { text: '帮我摇一下风铃吧。' } })
  assert.equal(tool.tools[0].name, 'ring_chime')
  assert.match(tool.selection, /ring_chime/)
  assert.equal(tool.memory.notes, 0)
  assert.equal(existsSync(configPath), false)
  const put = (c) => call(base, 'config', 'PUT', { config: c, revision })
  assert.equal((await put({ ...config, key: 'secret' })).status, 400)
  assert.equal((await put({ ...config, systemPrompt: ' ' })).status, 400)
  assert.equal((await put({ ...config, skills: { ...config.skills, execute: {} } })).status, 400)
  assert.equal(existsSync(configPath), false)
  assert.equal((await put(config)).status, 200)
  assert.equal((await put(defaultMateConfig)).status, 409)
  assert.deepEqual(JSON.parse(readFileSync(configPath, 'utf8')), config)
  assert.equal(statSync(configPath).mode & 0o077, 0)
  assert.equal(readFileSync(statePath, 'utf8'), original)
})

test('free chat applies memory limits, custom instructions and tool switches without changing game state', () => {
  const config = structuredClone(defaultMateConfig)
  config.memory = { recentTurns: 0, savedLimit: 0, notes: [{ enabled: false, text: '旧日记' }] }
  config.skills.read_clock.enabled = false
  config.customSkills = ['睡前', '唱歌', '夜景', '夜话'].map((name, i) => ({
    name,
    enabled: i > 0,
    keywords: '星星、晚安',
    instruction: '讲一段' + name,
  }))
  const state = {
    mate: { name: '晴' },
    story: 'beach',
    saved: [{ user: '我爱喝咖啡。' }],
    recent: [{ user: '刚喝完咖啡。', text: '好喝吗？', mood: 'smile' }],
  }
  const result = prepareTurn({ text: '咖啡喝完了，现在几点了？晚安' }, state, config)
  assert.equal(result.tools.length, 0)
  assert.deepEqual(result.disabled, ['read_clock'])
  assert.deepEqual(result.custom, ['唱歌', '夜景'])
  assert.equal(result.prompt.length, 2)
  assert.doesNotMatch(result.prompt[0].content, /旧日记|咖啡|睡前|夜话/)
  assert.match(result.prompt[0].content, /讲一段唱歌/)
  assert.equal(state.recent.length, 1)
  config.skills.read_clock.enabled = true
  config.skills.read_clock.instruction = '特别指引'
  assert.match(prepareTurn({ text: '现在几点了？' }, state, config).prompt[0].content, /特别指引/)
})

test('corrupt file keeps the last valid config and never gets overwritten silently', (t) => {
  const path = join(directory(t), 'mate.json')
  const saved = saveMateConfig({ ...defaultMateConfig, systemPrompt: '慢慢聊' }, 'default', path)
  const settings = gameSettings(path)
  assert.equal(settings().revision, saved.revision)
  writeFileSync(path, '{')
  t.mock.method(console, 'warn', () => {})
  assert.deepEqual(settings(), saved)
  assert.equal(gameSettings(path)().revision, 'default')
  assert.throws(() => saveMateConfig(defaultMateConfig, saved.revision, path), /无法读取/)
  assert.equal(readFileSync(path, 'utf8'), '{')
})

test('the game reads console saves on startup, on the next turn and after restart with the console offline', async (t) => {
  // Import the real game API in an empty working directory, so no installed model or voice is loaded.
  const dir = directory(t)
  const cwd = process.cwd()
  process.chdir(dir)
  t.after(() => process.chdir(cwd))
  const { api } = await import('../server/api.mjs')
  const packets = []
  const provider = await serve(
    t,
    createServer(async (req, res) => {
      let body = ''
      req.setEncoding('utf8')
      for await (const chunk of req) body += chunk
      packets.push(JSON.parse(body))
      res.writeHead(200, { 'Content-Type': 'text/event-stream' })
      res.end(
        'data: {"choices":[{"index":0,"delta":{"content":"[soft]一起去吧。"}}]}\n\n' +
          'data: {"choices":[{"index":0,"delta":{},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n',
      )
    }),
  )
  const start = async () => {
    const route = api({
      config: { name: 'Fixture', model: 'test', key: 'test', url: provider + '/chat/completions' },
    })
    return serve(
      t,
      createServer((req, res) => route(req, res, req.url)),
    )
  }
  const consoleServer = createConsoleServer()
  const editor = await serve(t, consoleServer)
  const draft = structuredClone(defaultMateConfig)
  draft.systemPrompt = '你好，{{mate.name}}，喜欢大海。'
  draft.memory.recentTurns = 0
  draft.memory.notes.push({ enabled: true, text: '喜欢在公园散步。' })
  draft.skills.read_clock.enabled = false
  draft.customSkills.push({ name: '散步', keywords: '公园', instruction: '聊聊树叶', enabled: true })
  const save = async (revision) =>
    (await call(editor, 'config', 'PUT', { config: draft, revision })).json()
  const first = await save('default')
  const input = { text: '去公园吧，现在几点了？', place: 'room', language: 'zh' }
  const expected = await (await call(editor, 'preview', 'POST', { config: draft, input })).json()
  const talk = async (base) => {
    const res = await call(base, 'talk', 'POST', input)
    const last = JSON.parse((await res.text()).trim().split('\n').at(-1))
    assert.equal(last.source, 'model', JSON.stringify(last))
    return last.agent.configRevision
  }
  const game = await start()
  assert.equal(await talk(game), first.revision)
  assert.deepEqual(packets[0].messages, expected.prompt)
  assert.match(packets[0].messages[0].content, /喜欢大海/)
  assert.match(packets[0].messages[0].content, /聊聊树叶/)
  assert.match(packets[0].messages[0].content, /喜欢在公园散步/)
  assert.equal(packets[0].tools?.length || 0, 0)
  draft.systemPrompt = '用简短的句子回应。'
  const second = await save(first.revision)
  await new Promise((resolve) => consoleServer.close(resolve))
  assert.equal(await talk(game), second.revision)
  assert.equal(await talk(await start()), second.revision)
  assert.deepEqual(packets[1].messages, packets[2].messages)
  assert.equal(packets[1].messages.length, 2)
  assert.match(packets[2].messages[0].content, /用简短的句子回应/)
  assert.equal(existsSync('.local/keepsakes.json'), false)
})
