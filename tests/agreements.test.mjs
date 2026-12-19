import test from 'node:test'
import assert from 'node:assert/strict'
import { createAgreements, agreementNote } from '../server/agreements.mjs'
import { prepareTurn } from '../server/mate-context.mjs'
import { defaultMateConfig } from '../server/mate-config.mjs'
import { negotiate } from '../src/game/agreement.mjs'

const challenge = '我们比谁先笑，嘴角动就算，好不好？'
const code = '我说到海鸥，你就点头。'
const publicHost = { residentId: 'resident-01', paired: false }

function dialogue(store = createAgreements(), host = publicHost, id = crypto.randomUUID()) {
  let turn = 0
  return (text, extra = {}) => {
    const input = { text, dialogue: { id, turn: ++turn }, ...extra }
    const round = store.begin(host, input, '小晴')
    return {
      get active() { return round.facts.active?.terms },
      get pending() { return round.facts.pending?.terms },
      round, input,
      reply: (text) => round.record({ text }, true),
      show: (receipt) => store.presented(host, input.dialogue, receipt),
    }
  }
}

test('only the other speaker can say yes, and only to the offered terms', () => {
  const player = (text, facts = {}) => negotiate(facts, 'player', text, 1)
  const invite = player('我们比谁先笑，好不好？')
  assert.deepEqual(invite.pending, { by: 'player', turn: 1, terms: { activity: '比谁先笑', rule: undefined } })
  assert.equal(invite.active, undefined)
  assert.equal(player('我同意。', invite), invite)
  assert.equal(player('咱们来玩一个憋笑挑战吧，嘴角动就算。').pending.terms.rule, '嘴角动就算')
  assert.equal(player('要不比比谁先眨眼？').pending.terms.activity, '比比谁先眨眼')
  assert.equal(player('我说到海鸥的时候，你就点头。').pending.terms.cue, '海鸥')
  for (const text of ['朋友昨天提议比谁先笑', '他说我们比谁先笑，好不好？', '「我们比谁先笑？」',
    '比如我说到海鸥，你就点头', '如果我们比谁先笑呢？', '我没说要比谁先笑', '我们比谁…',
    '我不想玩憋笑挑战', '她提议玩憋笑挑战', '我们比谁先笑，后来我拒绝了。', '我说海鸥你就点头了吗？']) {
    assert.deepEqual(player(text), {}, text)
  }
  for (const text of ['他说好呀', '如果我同意呢？', '好啊？', '我同意的话…', '好啊，但是我不想玩。',
    '等等，什么算笑？', '我还没同意', '我同意……', '我同意...', '好，', '“我同意”是台词。']) {
    assert.equal(negotiate(invite, 'mate', text, 1), invite, text)
  }
  const counter = negotiate(invite, 'mate', '好呀，嘴角动就算。', 1)
  assert.equal(counter.active, undefined)
  assert.equal(counter.pending.by, 'mate')
  assert.equal(counter.pending.terms.rule, '嘴角动就算')
  assert.equal(negotiate(counter, 'player', '好，嘴角动就算？', 2).active, undefined)
  assert.equal(negotiate(counter, 'player', '朋友提议露齿才算。', 2), counter)
  assert.equal(negotiate(counter, 'player', '好。', 3), counter, 'unrelated later yes')
  assert.equal(negotiate(counter, 'player', '我同意刚才的改法。', 3).active.acceptedTurn, 3)
  assert.equal(negotiate(counter, 'player', '我不同意。', 2).pending, undefined)
  assert.deepEqual(negotiate(counter, 'player', '好呀！', 2).active,
    { ...counter.pending, acceptedBy: 'player', acceptedTurn: 2 })
})

test('player proposal → delivered acceptance → rejected edit → agreed replacement → either side can end', () => {
  const say = dialogue()
  let turn = say(challenge)
  assert.equal(turn.pending.rule, '嘴角动就算')
  const yes = turn.reply('我同意。')
  assert.ok(yes)
  assert.equal(turn.active, undefined)
  assert.ok(turn.show(yes))
  assert.deepEqual(turn.round.facts.active, {
    terms: { activity: '比谁先笑', rule: '嘴角动就算' },
    by: 'player', turn: 1, acceptedBy: 'mate', acceptedTurn: 1,
  })
  assert.equal(turn.show(yes), false)
  turn = say('那我开始讲了。')
  assert.equal(turn.active.rule, '嘴角动就算')
  turn = say('要不改成「露齿才算」？')
  assert.equal(turn.pending.rule, '露齿才算')
  assert.equal(turn.active.rule, '嘴角动就算')
  assert.ok(turn.show(turn.reply('我不同意。')))
  assert.equal(turn.pending, undefined)
  assert.equal(turn.active.rule, '嘴角动就算')
  turn = say('把嘴角动就算改成露齿才算。')
  assert.equal(turn.pending.rule, '露齿才算')
  const change = turn.reply('好，就按这个来！')
  assert.equal(turn.active.rule, '嘴角动就算')
  assert.ok(turn.show(change))
  assert.equal(turn.pending, undefined)
  assert.deepEqual(turn.active, { activity: '比谁先笑', rule: '露齿才算' })
  assert.doesNotMatch(agreementNote(turn.round.facts), /嘴角/)
  turn = say('她说“不玩了”。')
  assert.ok(turn.active)
  assert.ok(turn.show(turn.reply('我不玩了。')))
  assert.equal(turn.active, undefined)
  assert.equal(say('那我开始讲了。').active, undefined)
})

test('an unpresented response, stale model completion, stale edit and repeated exit cannot start a game', () => {
  const say = dialogue()
  const first = say(challenge)
  const ticket = first.reply('好呀。')
  assert.ok(ticket)
  const second = say('那我开始讲了。')
  assert.equal(first.show(ticket), false)
  assert.equal(first.reply('我同意。'), undefined)
  assert.equal(second.active, undefined)
  assert.equal(second.reply('好。'), undefined)
  const repeat = say(challenge)
  assert.ok(repeat.show(repeat.reply('好呀。')))
  const edit = say('改成露齿才算。')
  const stale = edit.reply('同意！')
  assert.ok(stale)
  const stop = say('小晴，先停，我是认真的，别笑我。')
  assert.ok(stop.round.stopped)
  assert.deepEqual(stop.round.facts, {})
  assert.equal(edit.show(stale), false)
  assert.equal(stop.reply('我们再比谁先笑？'), undefined)
  assert.deepEqual(say('不玩了。').round.facts, {})
  const next = say(code)
  assert.equal(edit.show(stale), false)
  assert.equal(next.active, undefined)
  assert.equal(next.pending.cue, '海鸥')
})

test('Mate proposal requires presentation and player consent, with no cross-resident or cross-session receipts', () => {
  const store = createAgreements()
  const id = crypto.randomUUID()
  const say = dialogue(store, publicHost, id)
  const another = dialogue(store, { ...publicHost, residentId: 'second' }, id)
  const fresh = dialogue(store)
  const prompt = say('你想玩什么？')
  const proposal = prompt.reply('你说到海鸥，我就点头。')
  assert.equal(prompt.pending, undefined)
  assert.ok(proposal)
  for (const host of [{ ...publicHost, residentId: 'second' }, { ...publicHost, paired: true }])
    assert.equal(store.presented(host, prompt.input.dialogue, proposal), false)
  assert.equal(prompt.show('wrong'), false)
  assert.ok(prompt.show(proposal))
  assert.equal(prompt.pending.caller, 'player')
  const accepted = say('就这么定了！')
  assert.equal(accepted.active.cue, '海鸥')
  assert.equal(accepted.active.response, '点头')
  const snapshot = store.context({ recent: [] }, accepted.round)
  snapshot.agreement.active.terms.cue = '修改副本'
  assert.equal(accepted.active.cue, '海鸥')
  assert.equal(store.begin(publicHost, prompt.input, '小晴'), undefined)
  assert.equal(store.close(publicHost, prompt.input.dialogue), false)
  for (const other of [another, fresh]) assert.deepEqual(other('好。').round.facts, {})
  const edit = say('暗号换成灯塔。')
  assert.equal(edit.active.cue, '海鸥')
  assert.ok(edit.show(edit.reply('我同意。')))
  assert.equal(edit.active.cue, '灯塔')
  assert.doesNotMatch(agreementNote(edit.round.facts), /海鸥/)
  assert.deepEqual(say('取消暗号。').round.facts, {})
  const later = say(code)
  const receipt = later.reply('好啊。')
  store.clear()
  assert.equal(later.show(receipt), false)
  assert.deepEqual(say('好。').round.facts, {})
})

test('only a final direct exit stops the current agreement, including when the client handles it locally', () => {
  const store = createAgreements()
  const say = dialogue(store)
  const initial = say(challenge)
  assert.ok(initial.show(initial.reply('我同意。')))
  for (const text of ['她让我说不玩了', '如果我说不玩了，会怎么样？', '你不玩了？', '「不玩了」是暗号。'])
    assert.ok(say(text).active, text)
  const change = say('露齿才算。')
  const receipt = change.reply('好呀。')
  assert.ok(store.close(publicHost, change.input.dialogue))
  assert.equal(change.show(receipt), false)
  assert.equal(change.round.facts, undefined)
})

test('held speech, memory cards and scene invitations do not negotiate or confirm games', () => {
  for (const extra of [{ held: true }, { reference: 'card' }, { invite: 'tea' }]) {
    const say = dialogue()
    const turn = say(challenge, extra)
    assert.deepEqual(turn.round.facts, {})
    assert.equal(turn.reply('我同意。'), undefined)
    const active = say(code)
    assert.ok(active.show(active.reply('好啊。')))
    assert.equal(say('不玩了。', extra).active.cue, '海鸥')
  }
})

test('a rule granting an action never authorizes it, even with no recent memory or on a required lookup', () => {
  const turn = dialogue()('我说到海鸥，你就摇风铃。')
  assert.ok(turn.show(turn.reply('好啊。')))
  const state = { recent: [], saved: [], story: 'beach', mate: { name: '小晴' } }
  const profile = structuredClone(defaultMateConfig)
  profile.memory.recentTurns = 0
  profile.skills.ring_chime.enabled = false
  for (const text of ['海鸥', '现在几点了？', '帮我摇一下风铃吧。']) {
    const input = { text, place: 'room', body: { version: 1, free: true } }
    const base = prepareTurn(input, state, profile)
    const plan = prepareTurn(input, { ...state, agreement: turn.round.facts }, profile)
    assert.deepEqual(plan.memory, base.memory)
    assert.deepEqual(plan.disabled, base.disabled)
    assert.deepEqual(plan.tools.map(t => t.name), base.tools.map(t => t.name))
    assert.ok(!plan.tools.some(t => t.name === 'ring_chime'))
    assert.match(plan.prompt[0].content, /双方已说定.*海鸥.*摇风铃/)
    if (base.selection) assert.match(plan.selection, /双方已说定.*海鸥/)
    assert.doesNotMatch(base.prompt[0].content, /本次互动约定/)
  }
})

test('changing games requires the other speaker and delivery, never creates a game named "换个游戏"', () => {
  const store = createAgreements()
  const id = crypto.randomUUID()
  const say = dialogue(store, publicHost, id)
  const first = say(challenge)
  assert.ok(first.show(first.reply('我同意。')))
  const old = first.active
  for (const text of ['朋友说，换个玩法吧。', '如果咱们换个游戏呢？', '你说过“换个玩法吧”。', '行，那咱们换个玩法吧，']) {
    const report = say(text)
    assert.equal(report.active, old)
    assert.equal(report.pending, undefined, text)
    assert.equal(report.reply('我同意。'), undefined)
  }
  const offer = say('行，那咱们换个玩法吧')
  assert.equal(offer.active, old)
  assert.deepEqual(offer.pending, { switch: true })
  assert.match(agreementNote(offer.round.facts), /嘴角动就算.*换玩法.*尚未生效/)
  const unused = offer.reply('好啊，咱们换个玩法！')
  assert.ok(unused)
  assert.equal(offer.active, old)
  const chat = say('海风真大。')
  assert.equal(offer.show(unused), false)
  assert.equal(chat.active, old)
  assert.equal(chat.reply('好。'), undefined)
  for (const answer of ['我不同意。', '我不想换，还是接着玩吧。', '好啊，不过我不换。']) {
    const turn = say('换个游戏吧。')
    assert.ok(turn.show(turn.reply(answer)), answer)
    assert.equal(turn.active, old)
    assert.equal(turn.pending, undefined)
  }
  for (const answer of ['朋友说我同意。', '好啊？', '我还没同意。', '如果我同意换玩法呢？', '我同意……']) {
    const turn = say('那换个玩法呢？')
    assert.equal(turn.reply(answer), undefined, answer)
    assert.equal(turn.active, old)
  }
  const revision = say('露齿才算。')
  const stale = revision.reply('我同意。')
  assert.ok(stale)
  const change = say('行，那咱们换个玩法吧')
  const ticket = change.reply('好呀，换个玩法吧！想玩什么？')
  assert.ok(ticket)
  assert.equal(change.active, old)
  assert.ok(change.show(ticket))
  assert.deepEqual(change.round.facts, {})
  assert.equal(change.show(ticket), false)
  assert.equal(revision.show(stale), false)
  for (let i = 0; i < 13; i++) assert.deepEqual(say('海风真大。').round.facts, {})
  assert.deepEqual(dialogue(store, { ...publicHost, residentId: 'second' }, id)('好呀。').round.facts, {})
  assert.equal(first.show(ticket), false)
})

test('a confirmed switch can leave a separate offer, and the player can accept a delivered Mate switch', () => {
  const say = dialogue()
  let turn = say(challenge)
  assert.ok(turn.show(turn.reply('好呀。')))
  turn = say('要不要换个玩法？')
  assert.ok(turn.show(turn.reply('好啊，换个玩法。我们去散步吧？')))
  assert.equal(turn.active, undefined)
  assert.equal(turn.pending.activity, '散步')
  assert.equal(turn.round.facts.pending.by, 'mate')
  assert.equal(say('好呀。').active.activity, '散步')
  turn = say('你有什么想法？')
  assert.ok(turn.show(turn.reply('咱们换个玩法吧？')))
  assert.equal(turn.active.activity, '散步')
  assert.deepEqual(say('行。').round.facts, {})
})

test('stopping and inviting in one sentence ends the old rules even if the walk is declined or not delivered', () => {
  for (const text of ['这把就到这儿吧，陪我去海边散散步好吗？', '憋笑挑战不玩了，咱们出去走走吧。', '我退出这局，想不想一起散个步？']) {
    for (const answer of ['好，就到这儿。', '我不想去散步。', '好呀，一起去散步吧！']) {
      const say = dialogue()
      const first = say(challenge)
      assert.ok(first.show(first.reply('好。')))
      const change = say(text)
      assert.equal(change.active, undefined, text)
      assert.equal(change.pending?.activity, '散步', text)
      const receipt = change.reply(answer)
      assert.equal(change.active, undefined)
      if (answer.startsWith('好，就')) {
        assert.equal(receipt, undefined)
        assert.ok(change.pending)
      } else {
        assert.ok(change.show(receipt), answer)
        assert.equal(change.pending, undefined)
        assert.equal(change.active?.activity, answer.startsWith('好呀') ? '散步' : undefined)
      }
      assert.doesNotMatch(agreementNote(change.round.facts), /憋笑|嘴角/)
    }
  }
})

test('a combined switch and walk can be accepted separately or together', () => {
  for (const [answer, expected] of [
    ['好，换个玩法吧。', 'pending'],
    ['行，换玩法，但我不想散步。', 'neither'],
    ['好呀，我们一起去散步吧。', 'active'],
    ['好，这局结束，咱们出去走走吧。', 'active'],
  ]) {
    const say = dialogue()
    const first = say(challenge)
    assert.ok(first.show(first.reply('我同意。')))
    const turn = say('要不换个玩法，陪我出去走走？')
    assert.equal(turn.active.rule, '嘴角动就算')
    assert.deepEqual(turn.pending, { switch: true, activity: '散步' })
    const receipt = turn.reply(answer)
    assert.equal(turn.active.rule, '嘴角动就算')
    assert.ok(turn.show(receipt), answer)
    assert.equal(turn.active?.activity, expected === 'active' ? '散步' : undefined, answer)
    assert.equal(turn.pending?.activity, expected === 'pending' ? '散步' : undefined, answer)
    assert.ok(!turn.active?.switch && !turn.pending?.switch)
  }
})
