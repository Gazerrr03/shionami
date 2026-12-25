import assert from 'node:assert/strict'
import test from 'node:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { EventEmitter } from 'node:events'
import { api } from '../server/api.mjs'
import {
  buildExpressionPrompt,
  extractJudgmentJson,
  judgeExpression,
  shouldJudgeExpression,
} from '../server/express.mjs'

function post(route, path, body) {
  return new Promise((resolve) => {
    const req = new EventEmitter()
    req.method = 'POST'
    req[Symbol.asyncIterator] = async function* () {
      yield Buffer.from(JSON.stringify(body))
    }
    const res = new EventEmitter()
    let data = ''
    res.statusCode = 200
    res.headers = {}
    res.setHeader = (k, v) => { res.headers[k] = v }
    res.write = (chunk) => { data += chunk }
    res.end = (chunk) => {
      if (chunk) data += chunk
      resolve({ status: res.statusCode, json: data ? JSON.parse(data) : null })
    }
    void route(req, res, path, false)
  })
}

test('extractJudgmentJson parses strict JSON and rejects malformed or out-of-range payloads', () => {
  const valid = extractJudgmentJson('```json\n{"feeling":{"kind":"amused","level":3,"cause":"耳鳍雨刷","novelty":0.9},"intent":{"stance":"restrain","effort":0.85}}\n```')
  assert.deepEqual(valid, {
    feeling: { kind: 'amused', level: 3, cause: '耳鳍雨刷', novelty: 0.9 },
    intent: { stance: 'restrain', effort: 0.85 },
  })
  assert.equal(extractJudgmentJson('not json'), null)
  assert.equal(extractJudgmentJson('{"feeling":{"kind":"invalid","level":3},"intent":{"stance":"natural"}}'), null)
  assert.equal(shouldJudgeExpression({ text: '我昨天' }), false)
  assert.equal(shouldJudgeExpression({ text: '先停，别闹了' }), false)
  assert.equal(shouldJudgeExpression({ text: '它说这是一对雨刷' }), true)
})

test('judgeExpression builds scoped prompt and degrades silently on failure or abort', async () => {
  const prompt = buildExpressionPrompt({
    text: '它说这是一对雨刷',
    mateName: 'Mate',
    agreement: { terms: { activity: '比谁先笑', rule: '嘴角动就算' } },
    observed: 'unknown',
    phase: 'tentative',
  })
  assert.equal(prompt.length, 2)
  assert.match(prompt[1].content, /比谁先笑/)
  assert.match(prompt[1].content, /它说这是一对雨刷/)

  const ok = await judgeExpression(
    { name: 'DeepSeek', model: 'deepseek-v4-flash' },
    { text: '它说这是一对雨刷' },
    undefined,
    {
      transport: async () => ({
        json: async () => ({
          choices: [{
            message: {
              content: JSON.stringify({
                feeling: { kind: 'amused', level: 3, cause: '意外比喻', novelty: 0.95 },
                intent: { stance: 'restrain', effort: 0.85 },
              }),
            },
          }],
        }),
      }),
    },
  )
  assert.equal(ok.feeling.kind, 'amused')
  assert.equal(ok.intent.stance, 'restrain')

  const aborted = new AbortController()
  aborted.abort()
  const failed = await judgeExpression(
    { name: 'DeepSeek', model: 'deepseek-v4-flash' },
    { text: '它说这是一对雨刷' },
    aborted.signal,
    { transport: async () => { throw new Error('aborted') } },
  )
  assert.equal(failed, null)
})

test('/api/express enforces private-session isolation, returns structured judgment, and never blocks local talk', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'shionami-express-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))

  const calls = []
  const route = api({
    statePath: join(dir, 'keepsakes.json'),
    config: { name: 'DeepSeek', model: 'deepseek-v4-flash', local: false },
    judge: async (_config, input) => {
      calls.push(input)
      return {
        feeling: { kind: 'amused', level: 3, cause: '雨刷笑话', novelty: 0.9 },
        intent: { stance: 'restrain', effort: 0.85 },
      }
    },
  })

  // Private adult turns are rejected with 403.
  const denied = await post(route, '/api/express', { text: '它说这是一对雨刷', private: true })
  assert.equal(denied.status, 403)

  // Normal request returns structured Layer 1 + Layer 2 judgment.
  const ok = await post(route, '/api/express', {
    text: '它说这是一对雨刷',
    speaker: 'user',
    agreement: { terms: { activity: '比谁先笑', rule: '嘴角动就算' } },
    observed: 'unknown',
    phase: 'tentative',
  })
  assert.equal(ok.status, 200)
  assert.equal(ok.json.judgment.feeling.kind, 'amused')
  assert.equal(ok.json.judgment.intent.stance, 'restrain')
  assert.equal(calls.length, 1)
  assert.equal(calls[0].agreement.terms.activity, '比谁先笑')

  // Unconfigured provider degrades cleanly with judgment: null.
  const offlineRoute = api({
    statePath: join(dir, 'offline.json'),
    config: null,
  })
  const offline = await post(offlineRoute, '/api/express', { text: '它说这是一对雨刷' })
  assert.equal(offline.status, 200)
  assert.equal(offline.json.judgment, null)
  assert.equal(offline.json.skipped, 'unconfigured')
})
