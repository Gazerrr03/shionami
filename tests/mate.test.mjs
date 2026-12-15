import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createJournal, messages, clauses, situation } from '../server/agent.mjs'
import { greetingName, recall } from '../server/recall.mjs'
import { herDay } from '../server/stories.mjs'
import { spoken } from '../server/presence.mjs'
import { intention, walkingPace } from '../src/game/intent.ts'
import { validMateName } from '../src/game/mate.mjs'

test('an existing save keeps the player, quotes and story when the mate is renamed', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'mate-'))
  t.after(() => rmSync(dir, { recursive: true }))
  const path = join(dir, 'save.json')
  const old = { id: 'old', user: 'deepseek，请记住，以后叫我小树。', text: '好的。', at: 1 }
  writeFileSync(path, JSON.stringify({ saved: [old], story: 'bag' }))
  const book = createJournal(path)
  assert.equal(book.snapshot().mate.name, 'mate')
  assert.equal(greetingName(book.snapshot()), '小树')
  assert.ok(book.rename('  海音  '))
  assert.equal(book.snapshot().mate.name, '海音')
  assert.equal(book.snapshot().story, 'bag')
  assert.equal(greetingName(book.snapshot()), '小树')
  assert.equal(book.rename(''), false)
  assert.ok(book.advance('hang'))
  const turn = book.add({ text: '海音，请记住，以后叫我小叶。' }, '要收藏吗？', 'soft')
  book.star(turn.id, true)
  assert.ok(book.rename('Luna'))
  const again = createJournal(path)
  const state = again.snapshot()
  assert.equal(state.mate.name, 'Luna')
  assert.equal(state.story, 'chime')
  assert.deepEqual(state.saved, [old, turn])
  assert.equal(greetingName(state), '小叶')
  assert.match(recall({ text: 'Luna，我叫什么？' }, state).text, /小叶/)
  again.forget()
  assert.deepEqual(createJournal(path).snapshot(), {
    mate: { name: 'Luna' },
    saved: [],
    recent: [],
    story: 'beach',
  })
  writeFileSync(path, JSON.stringify([old]))
  const legacy = createJournal(path)
  legacy.rename('青鸟')
  assert.deepEqual(createJournal(path).snapshot().saved, [old])
})

test('the profile is a name, not arbitrary prompt markup or an empty label', () => {
  for (const name of [null, {}, 9, ' ', 'x\nz', 'A「;」', 'a'.repeat(13), '<div>', '🐳', 'A\u202eB'])
    assert.equal(validMateName(name), undefined)
  assert.equal(validMateName('  海音·A  B  '), '海音·A B')
  assert.equal(validMateName('Élodie'), 'Élodie')
  assert.equal(validMateName('小deepseek'), '小deepseek')
})

test('one name controls personal replies, model instructions, cues, saves and spoken labels', async () => {
  const name = '小满'
  const state = { mate: { name }, recent: [], story: 'beach' }
  const ask = (text, extra) => situation({ text, ...extra }, state.story, name)
  assert.equal(situation({ text: '你叫什么名字？' }).text, '我叫mate。')
  assert.equal(ask('小满，你叫什么？').text, '我叫小满。')
  assert.match(ask('你是真人吗？').text, /我是小满.*AI/)
  assert.match(ask('小满，这是什么？', { subject: 'mug' }).text, /杯/)
  assert.ok(ask('小满，请记住，以后叫我小树。').offerSave)
  assert.ok(herDay({ text: '小满，你今天过得怎么样？' }, state))
  const input = { text: '小满，我今天很开心。', mate: { name: '伪造' } }
  const prompt = messages(input, [], [], state.story, name)
  assert.match(prompt[0].content, /小满/)
  assert.doesNotMatch(prompt[0].content, /deepseek|伪造/)
  assert.equal(prompt.at(-1).content, input.text)
  const lines = clauses(['小', '满：高', '兴【bright】真好！'], false, name)
  assert.deepEqual(await Array.fromAsync(lines), [{ mood: 'bright', text: '真好！' }])
  const narration = [{ text: '小满轻轻低下头。', mood: 'soft' }]
  assert.equal((await Array.fromAsync(spoken(narration, {}, name)))[0].text, '嗯，我在听。')
})

test('only the chosen address can start an action, never a consent shortcut', () => {
  assert.equal(intention('小满，听首歌。', false, false, '小满'), 'record')
  assert.equal(intention('小满先听我说完', false, true, '小满'), 'listen')
  assert.equal(intention('小满，保存吧', 'save', false, '小满'), undefined)
  assert.equal(intention('别过来', false, false, '别'), 'wait')
  assert.equal(intention('小满，我不想去海边', true, false, '小满'), undefined)
  assert.equal(intention('deepseek，过来', false, false, '小满'), undefined)
  assert.equal(intention('零，关麦', false, true, '小满'), undefined)
  assert.equal(intention('Mate，来击个掌', false), 'five')
  assert.equal(walkingPace('海 音，等等我', false, '海 音'), 'pause')
})

test('a previous self-introduction cannot override a new name in the model history', () => {
  const history = [
    {
      user: '介绍一下自己',
      text: '我是海音，一个爱和你聊天的 AI 伙伴。',
      mood: 'smile',
      mateName: '海音',
    },
    { user: '海音，我明天要出门。', text: '路上小心哦。', mood: 'soft', mateName: '海音' },
  ]
  const input = { text: '能用一句话介绍一下自己吗？' }
  const next = messages(input, history, [], 'beach', '晴子')
  assert.match(next[0].content, /晴子/)
  assert.doesNotMatch(JSON.stringify(next), /海音/)
  assert.equal(next[1].content, '我明天要出门。')
  assert.equal(history[1].user, '海音，我明天要出门。')
  assert.match(messages(input, history, [], 'beach', '海音')[2].content, /我是海音/)
})
