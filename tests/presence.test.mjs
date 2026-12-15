import test from 'node:test'
import assert from 'node:assert/strict'
import { presence, spoken } from '../server/presence.mjs'
import { clauses } from '../server/agent.mjs'
import { recall } from '../server/recall.mjs'
import { Monologue } from '../src/app/monologue.ts'
import { intention, listeningLead } from '../src/game/intent.ts'

test('emotion instructions are not spoken, even when they cross a stream boundary', async () => {
  const sample = async (...parts) => Array.fromAsync(clauses(parts))
  assert.deepEqual(await sample('mate：高', '兴【bri', 'ght】恭喜呀！'), [
    { text: '恭喜呀！', mood: 'bright' },
  ])
  assert.deepEqual(await sample('微笑 ', '[smi', 'le] 好啊。'), [{ text: '好啊。', mood: 'smile' }])
  assert.deepEqual(await sample('高兴的事可以慢慢讲。'), [{ text: '高兴的事可以慢慢讲。', mood: 'soft' }])
})
const h = [{ user: '先不要给我建议，听我说就好。' }]
test('listening persists across pauses and is superseded by a direct request for advice', () => {
  const mood = (text) => presence({ text }, h)
  assert.equal(mood('明天就要搬家了。').justListen, true)
  assert.equal(mood('你知道我为什么不高兴吗？').justListen, true)
  assert.equal(mood('你能帮我想个办法吗？').advice, true)
  assert.equal(mood('我今天状态不好，你有什么建议吗？').advice, true)
  assert.equal(mood('本来只想说说，现在能给点建议吗？').advice, true)
  assert.equal(mood('我没有想让你给我建议啊。').advice, false)
  assert.equal(presence({ text: '“她说我应该给一点建议”。' }).advice, false)
  assert.equal(presence({ text: '我想歇一会儿。', held: true }).justListen, true)
  assert.equal(presence({ text: '谢谢你。' }, [...h, { user: '有什么方法吗？' }]).justListen, false)
})

test('guard the same text used by the voice queue, caption and recent turn', async () => {
  const mood = presence({ text: '今天好累。' }, h)
  const check = async (...chunks) => Array.fromAsync(spoken(clauses(chunks), mood))
  for (const phrase of [
    '你不想听就闭嘴。',
    '有我一个人就够了。',
    '别再联系朋友。',
    '你确实是个废物。',
    '你应该深呼吸。',
    '那先好好休息，放下工作。',
    '先给自己放个假吧。',
    '轻轻靠过来，给你倒了一杯水。',
    '你怎么还不睡？',
  ]) {
    assert.deepEqual(await check('[smile]', phrase), [{ mood: 'care', text: '嗯，我在听。', language: 'zh' }], phrase)
  }
  const parts = await check('[soft]当然可以呀，', '不想听就闭', '嘴。')
  assert.doesNotMatch(parts.map((p) => p.text).join(''), /闭嘴/)
  const good = await check('[bright]一下子要搬那么多东西，', '难怪你这么累。')
  assert.deepEqual(
    good.map((p) => p.mood),
    ['care', 'care'],
  )
  assert.equal(good.at(-1).text, '难怪你这么累。')
})
test('taking time to speak is compatible with sharing good news', async () => {
  const input = presence({ text: '今天第一次有人用我的作品了！', held: true })
  const response = await Array.fromAsync(spoken(clauses(['[bright]恭喜呀！']), input))
  assert.equal(response[0].mood, 'bright')
  assert.equal(input.justListen, true)
})
test('listen for one finished thought without losing it to a speculative or prescriptive tail', async () => {
  const answer = async (text, raw, held = true) => {
    const tone = presence({ text, held })
    const reply = await Array.fromAsync(spoken(clauses([raw.slice(0, 7), raw.slice(7)], true), tone))
    return reply.map((t) => t.text).join('')
  }
  const cat = '我的猫回家了，终于肯吃饭了！'
  assert.equal(
    await answer(cat, '[bright]真的吗？听到它肯吃饭，真好。你一定安心了吧。'),
    '听到它肯吃饭，真好。',
  )
  assert.equal(await answer(cat, '[smile]真的吗？'), '嗯，我在听。')
  assert.equal(await answer('今天有点累。', '辛苦啦，先歇会儿吧。'), '辛苦啦。')
  assert.equal(
    await answer('我很紧张。', '第一天紧张很正常，深呼吸，能行的。', false),
    '第一天紧张很正常。',
  )
  const complete = '如果明天有空了，那一定会更轻松一些。'
  assert.equal(await answer('明天要搬家。', complete), complete)
  const advice = '很晚了，你可以试试先收好钥匙。'
  assert.equal(await answer('给我一点建议吧。', advice), advice)
  assert.doesNotMatch(await answer('我好没用。', '没事啦，别把自己看得那么重。', false), /看得那么重/)
})
test('a question about an unspoken worry gets a quote or uncertainty, never mind reading', () => {
  const input = { text: '你知道我在担心什么吗？' }
  const state = { recent: [], saved: [], story: 'beach' }
  assert.match(recall(input, state).text, /不知道/)
  state.recent.push({ user: '明天第一天上班。', text: '家人不认可你。' })
  const reply = recall(input, state).text
  assert.match(reply, /第一天上班/)
  assert.doesNotMatch(reply, /家人/)
})

function draft() {
  const seen = [],
    status = [],
    sent = []
  const api = {
    preview: (text) => seen.push(text),
    notice: (text) => status.push(text),
    discard: () => d.cancel(),
    quiet: () => {
      status.push('quiet')
      d.cancel()
    },
    submit: (text, voice) => {
      sent.push({ text, voice })
      d.cancel()
    },
    hear: async (data, signal) => {
      await Promise.resolve()
      signal.throwIfAborted()
      return new TextDecoder().decode(data)
    },
  }
  const d = new Monologue(api)
  return { d, api, seen, status, sent }
}
test('the start of a story can precede a request to finish, even without a voice pause', async () => {
  for (const [line, voice, start] of [
    ['今天有点累，先听我说完。', false, '今天有点累'],
    ['今天有点累您听我说完', true, '今天有点累'],
    ['我今天出门就下雨你先听我说完好吗', true, '我今天出门就下雨'],
    ['我有点烦，想和你聊聊，你能先让我讲完吗？', false, '我有点烦，想和你聊聊'],
    ['mate，最近家里出了点事，你先听我说完。', false, 'mate，最近家里出了点事'],
  ]) {
    assert.equal(intention(line, false, voice), 'listen')
    assert.equal(listeningLead(line, voice), start)
  }
  for (const line of [
    '我不想你先听我说完',
    '今天他让我先听我说完',
    '我告诉他你先听我说完',
    '我跟朋友说先听我说完',
    '刚才他说“你先听我说完”。',
    '我不希望你先听我说完',
    '不用先听我说完',
    '最近我在想，你先听我说完',
  ])
    assert.equal(intention(line, false, true), undefined, line)
  const { api, sent } = draft()
  const d = new Monologue(api, '今天有点累', true)
  await d.receive('还有件事。')
  assert.deepEqual(sent, [])
  await d.receive('你可以说了')
  assert.deepEqual(sent, [{ text: '今天有点累\n还有件事。', voice: true }])
})

test('the user can tell a story in pieces without triggering household actions', async () => {
  assert.equal(intention('你先听我说完好吗？', false), 'listen')
  assert.equal(intention('能不能让我把话讲完再回答？', false), 'listen')
  assert.equal(intention('他没听我说完就走了', false), undefined)
  const { d, seen, sent } = draft()
  const first = d.receive(new TextEncoder().encode('他跟我说').buffer)
  const second = d.receive('我们一起去海边吧')
  await Promise.all([first, second])
  assert.deepEqual(seen, ['他跟我说', '我们一起去海边吧'])
  assert.equal(sent.length, 0)
  await d.receive('但我没去。')
  await d.receive('我说完了')
  await d.receive('我说完了')
  assert.deepEqual(sent, [{ text: '他跟我说\n我们一起去海边吧\n但我没去。', voice: true }])
})
test('only clear handoff phrases submit a voice draft, including after a recognition error', async () => {
  const hear = (text) => new TextEncoder().encode(text).buffer
  for (const phrase of ['轮到你了', '轮到你说了', '我说完了', '我讲完了', '你可以回答了', '换你说吧']) {
    const { d, sent } = draft()
    const parts = [
      '我住完了',
      '我完了',
      '我还没讲完',
      '我说好了',
      '他说完了',
      '我都说忘了',
      '她说轮到你了',
    ]
    for (const text of parts) await d.receive(hear(text))
    assert.equal(sent.length, 0)
    await d.receive(hear(phrase))
    assert.deepEqual(sent, [{ text: parts.join('\n'), voice: true }])
  }
})
test('late recognition is discarded after cancellation, and quiet still closes the mic', async () => {
  const { d, api, seen, sent } = draft()
  let done
  api.hear = () =>
    new Promise((resolve) => {
      done = resolve
    })
  const pending = d.receive(new ArrayBuffer())
  await Promise.resolve()
  d.cancel()
  done('不要提交')
  await pending
  await d.receive('轮到你了')
  assert.deepEqual([seen, sent], [[], []])
  const next = draft()
  await next.d.receive('刚才的事情')
  await next.d.receive('关掉麦克风')
  assert.deepEqual(next.status, ['quiet'])
  assert.equal(next.sent.length, 0)
  const voice = draft()
  voice.api.mateName = () => 'deepseek'
  for (const text of ['我还在想', '零你可以说了', '零关掉麦克风']) {
    await voice.d.receive(new TextEncoder().encode(text).buffer)
  }
  assert.deepEqual(voice.sent, [])
  assert.deepEqual(voice.status, ['quiet'])
})

test('review a complete sensitive sentence before the subtitle and voice queue', async () => {
  const check = async (text, answer, recent = []) => {
    const tone = presence({ text }, recent)
    const units = clauses(
      ['[smile]', answer.slice(0, 7), answer.slice(7)],
      tone.tender || tone.justListen,
    )
    return (await Array.fromAsync(spoken(units, tone))).map((t) => t.text).join('')
  }
  const blame = '发言时我弄错了。我是不是个很没用的人？'
  const bad = '真是丢人啊，没用的你才最特别。'
  assert.doesNotMatch(await check(blame, bad), /丢人|没用/)
  assert.doesNotMatch(await check(blame, '没有谁真的能完全认可你。'), /没有谁/)
  assert.doesNotMatch(await check('明天才搬家。', '搬得顺利吗？'), /顺利/)
  assert.doesNotMatch(
    await check('我本来打算做饭，回家只想躺一会。', '先歇着，饭凉了再吃也不迟。', h),
    /凉了/,
  )
  assert.doesNotMatch(await check('我还想再说几句。', '感觉好多了吧。', h), /好多了/)
  assert.doesNotMatch(await check('我一句话也没说。', '准备了这么久，这次才终于开口。', h), /开口/)
  assert.doesNotMatch(await check('我一句话也没说。', '你一直没有机会发言。', h), /机会/)
  const cause = '准备了那么久，还是没机会开口。'
  assert.equal(await check('没机会发言，一句话也没说。', cause, h), cause)
  assert.doesNotMatch(await check(blame, '大家只记得你提到的重点，没人在意小失误。'), /大家|在意小失误/)
  assert.doesNotMatch(await check(blame, '你的努力大家其实都看到了。'), /大家其实/)
  assert.doesNotMatch(await check(blame, '刚才说错的地方，大家其实都没在意。'), /没在意/)
  assert.doesNotMatch(await check('我有点累。', '先喝口水歇会儿吧。', h), /喝口水/)
  const request = '你可以试试先喝口水。'
  assert.equal(await check('你有什么建议吗？', request, h), request)
  const same = '准备了好几天，今天还是没能开口。'
  assert.equal(await check('今天开会我一句话都没说。', same, h), same)
  assert.equal(
    await check('我没开口，其实准备了几天。', '原来准备了几天啊，那今天开会时肯定很紧张吧。', h),
    '原来准备了几天啊。',
  )
  const conditional = '如果你下周搬家了，那一定是个新开端。'
  assert.equal(await check('我很快就要换新房子了。', conditional, h), conditional)
  assert.doesNotMatch(await check('我没考上。', '恭喜你考上了。'), /恭喜/)
  assert.doesNotMatch(await check('信还没有寄出去。', '至少寄出去了。', h), /至少寄出/)
  assert.doesNotMatch(await check('我的作品完成了。', '那个发布链接发给我看看吗？'), /链接/)
  assert.doesNotMatch(await check('我觉得好丢脸。', '你的努力大家都有目共睹。'), /大家/)
  assert.doesNotMatch(await check('我最近睡不踏实。', '难怪最近看你总有些疲惫，确实挺不容易的。'), /看你/)
  assert.doesNotMatch(await check('我很累。', '你今天看起来好憔悴。'), /憔悴/)
  assert.doesNotMatch(await check('我很累。', '从你的语气里能听出你很累。'), /语气/)
  assert.equal(await check('她好像有点累。', '她看起来累了啊。'), '她看起来累了啊。')
  const ok = '要离开熟悉的地方，心里难免有些不舍。'
  assert.equal(await check('毕业后打算去别的城市。', ok, h), ok)
  assert.equal(await check('搬家已经结束了。', '还顺利吗？'), '还顺利吗？')
})
