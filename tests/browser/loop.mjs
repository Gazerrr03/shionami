// End-to-end check with the installed local model, a disposable save and
// synthesized Web Audio in a test page. No microphone or cloud credentials.
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { preview } from './server.mjs'

const home = await preview({ secure: false })
const state = async () => (await home.call('state')).json()
let browser
function read(data) {
  const frames = data
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line))
  assert.equal(frames.filter((f) => f.turn).length, 1, data)
  const { agent, turn } = frames.at(-1)
  const lines = frames.flatMap((f) => f.line ?? [])
  assert.equal(agent?.runtime, 'pi', data)
  assert.equal(turn.text, lines.map((line) => line.text).join(''))
  assert.doesNotMatch(turn.text, /tool_call|read_clock|inspect_keepsake|ring_chime|<think>/)
  console.log(turn.user, '→', turn.text, JSON.stringify(agent))
  return { turn, lines, agent }
}
async function say(text, tools, extra) {
  const before = await state()
  const begin = performance.now()
  const result = read(await (await home.call('talk', { text, place: 'room', ...extra })).text())
  const { agent, turn } = result
  assert.deepEqual(
    agent.tools
      .filter((t) => t.ok)
      .map((t) => t.name)
      .sort(),
    tools,
  )
  assert.ok(tools.length ? agent.steps >= 2 && agent.steps <= 3 : agent.steps === 1)
  const after = await state()
  assert.equal(after.recent.length, before.recent.length + 1)
  assert.deepEqual(after.recent.at(-1), turn)
  assert.equal(after.story, before.story)
  assert.equal(after.saved.length, 0)
  assert.equal('agent' in turn, false)
  console.log('  ', Math.round(performance.now() - begin), 'ms')
  return turn.text
}

try {
  const { model } = await state()
  assert.match(model, /本地/, 'Install the local model first')
  console.log(model)
  await say('我今天在公园遇到一只猫。', [])
  const question = '风铃上这颗蓝色的东西是哪来的？'
  const glass = ['inspect_keepsake']
  assert.match(await say(question, glass), /没/)
  assert.equal((await home.call('moment', { action: 'pick' })).status, 200)
  assert.match(await say(question, glass), /包/)
  assert.equal((await home.call('moment', { action: 'hang' })).status, 200)
  assert.match(await say(question, glass), /海边|捡/)
  assert.match(await say('这颗蓝色的东西哪来的？', glass, { place: 'deck', subject: 'chime' }), /海边|捡/)
  const both = await say('现在几点了，风铃上的海玻璃是哪儿来的？', ['inspect_keepsake', 'read_clock'])
  assert.match(both, /\d{1,2}[:：]\d{2}/)
  assert.match(both, /海边|捡/)

  const errors = []
  browser = await chromium.launch({
    channel: 'chrome',
    headless: true,
    args: [...home.args, '--autoplay-policy=no-user-gesture-required'],
  })
  const page = await browser.newPage({ viewport: { width: 1200, height: 730 } })
  page.on('pageerror', (e) => errors.push(e.message))
  page.setDefaultTimeout(45000)
  await page.addInitScript(() => {
    window.bells = 0
    const start = OscillatorNode.prototype.start
    OscillatorNode.prototype.start = function (...args) {
      if (Math.abs(this.frequency.value - 1318.51) < 0.1) window.bells++
      return start.apply(this, args)
    }
  })
  await page.goto(home.local)
  await page.waitForSelector('#hud:visible')
  const request = async (text) => {
    const response = page.waitForResponse((r) => r.url().endsWith('/api/talk'))
    await page.fill('#message', text)
    await page.press('#message', 'Enter')
    return read(await (await response).text())
  }
  const count = () => page.evaluate(() => window.bells)
  const receipt = page
    .waitForResponse(
      (r) => r.url().endsWith('/api/event') && r.request().postDataJSON()?.name === 'chime',
      { timeout: 45000 },
    )
    .catch(() => undefined)
  const yes = await request('帮我摇一下风铃吧。')
  assert.deepEqual(yes.agent.tools, [{ name: 'ring_chime', ok: true }])
  assert.equal(yes.lines.filter((l) => l.cue === 'ring_chime').length, 1)
  assert.equal((await receipt)?.status(), 200)
  await page.waitForSelector('#stop', { state: 'hidden' })
  assert.equal(await count(), 1)
  const no = await request('别摇风铃，我想安静一下。')
  assert.ok(!no.agent.tools.some((t) => t.name === 'ring_chime'))
  assert.ok(!no.lines.some((line) => line.cue))
  await page.waitForSelector('#stop', { state: 'hidden' })
  assert.equal(await count(), 1)
  assert.deepEqual(errors, [])
  console.log('Chrome timed a single chime, with receipt, and none on refusal.')
  // A correct voice route can still read the wrong language if the model
  // mirrors the player. Exercise the installed model with mixed history.
  const kana = /[\p{Script=Hiragana}\p{Script=Katakana}]/u
  const greeting = '我回家了，跟我打个招呼吧。'
  assert.match(await say(greeting, [], { language: 'ja', muted: true }), kana)
  assert.equal((await state()).recent.at(-1).user, greeting)
  assert.doesNotMatch(await say('おやすみ。', [], { language: 'zh', muted: true }), kana)
} finally {
  await browser?.close()
  await home.close()
}
