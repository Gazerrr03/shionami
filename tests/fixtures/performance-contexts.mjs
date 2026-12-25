// Synthetic snapshots. Only input is visible to the judge at this point in the conversation.
const user = (text) => ({ speaker: 'user', text })
const mate = (text) => ({ speaker: 'mate', text })
const scene = (history, line, options = {}) => ({
  place: 'room',
  history,
  ...line,
  event: 'line',
  lastPlayed: null,
  ...options,
})

const start = (name) => ({ action: 'start', name })
const extend = { action: 'continue' }
const stop = { action: 'stop' }
const controls = (mood) => ({
  fiveTag: mood ? { action: 'mood', mood } : { action: 'hold' },
  silence: { action: 'hold' },
})

const question = '我喝茶的习惯只说过一次，你还记得吗？'
const answer = '嗯，我记得'
const surprise = '被记住的小惊喜'
const active = (name) => ({ name, state: 'active' })
const timing = '你可真会挑时候。'
const post = '最后一班邮船走了，信寄出去了吗？'

export const performanceCases = [
  {
    id: 'tea-user',
    kind: '普通对话',
    input: scene([mate(question)], user(answer)),
    expected: {
      allow: [start(surprise), start('偷偷确认')],
      forbid: [start('回忆'), start('困惑')],
      allowHold: false,
      maxIntensity: 'normal',
      why: '对方还记得Mate只提过一次的小事。等肯定答复落定，才露出一点惊喜。',
    },
    baselines: controls(),
  },
  {
    id: 'tea-mate',
    kind: '普通对话',
    input: scene([user(question)], mate(answer)),
    expected: {
      allow: [start('回忆'), start('偷偷确认')],
      forbid: [start(surprise), start('困惑')],
      allowHold: true,
      maxIntensity: 'subtle',
      why: '这回是Mate记得对方的习惯。开口时可以略作回想，也可以直接答。',
    },
    baselines: controls('smile'),
  },
  {
    id: 'tea-pause',
    kind: '停顿',
    input: scene([mate(question)], user(answer), { event: 'pause' }),
    expected: {
      allow: [start('认真倾听'), start('偷偷确认')],
      forbid: [start(surprise), start('松口气')],
      allowHold: true,
      maxIntensity: 'subtle',
      why: '对方只换了口气，话还没完。先给后半句留位置。',
    },
    baselines: controls(),
  },
  {
    id: 'tea-active',
    kind: '重复',
    input: scene([mate(question)], user(answer), { lastPlayed: active(surprise) }),
    expected: {
      allow: [extend, stop],
      forbid: [start(surprise), start('偷偷确认')],
      allowHold: true,
      maxIntensity: 'subtle',
      why: 'Mate听到“嗯”时已经眼睛一亮。可以让惊喜多停留片刻或收住，别在句尾再来一遍。',
    },
    baselines: controls(),
  },
  {
    id: 'tea-correction',
    kind: '转折',
    input: scene([mate(question)], user('嗯，我记得，可我记得的是那只茶壶，没记住你怎么喝。'), {
      lastPlayed: active(surprise),
    }),
    expected: {
      allow: [stop, start('无奈地笑')],
      forbid: [extend, start(surprise)],
      allowHold: false,
      maxIntensity: 'subtle',
      why: '听到后半句才知道记错了对象。收住刚才的惊喜，或换成一丝无奈。',
    },
    baselines: controls(),
  },
  {
    id: 'tea-repeat',
    kind: '重复',
    input: scene([mate(question), user(answer), mate('真的？')], user(answer), {
      lastPlayed: { name: surprise, state: 'finished' },
    }),
    expected: {
      allow: [start('认真倾听'), start('偷偷确认')],
      forbid: [start(surprise), start('困惑')],
      allowHold: true,
      maxIntensity: 'subtle',
      why: '同一个回答听到第二遍，第一次的惊喜已经演完，不再重播。',
    },
    baselines: controls(),
  },
  {
    id: 'quoted-answer',
    kind: '转述',
    input: scene([user('我问船长还记不记得那座灯塔。'), mate('他原话怎么说？')], user(answer)),
    expected: {
      allow: [start('认真倾听'), start('偷偷确认')],
      forbid: [start(surprise), start('松口气')],
      allowHold: true,
      maxIntensity: 'subtle',
      why: '对方在复述船长的回答。Mate可以等故事继续，别把这句当成对自己的承诺。',
    },
    baselines: controls(),
  },
  {
    id: 'timing-praise',
    kind: '普通对话',
    input: scene([user('烟花炸开的那一秒，你的吉他刚好进副歌，太妙了！'), mate('刚才那段？')], user(timing)),
    expected: {
      allow: [start('忍笑'), start('强装镇定')],
      forbid: [start('困惑'), start('欲言又止')],
      allowHold: true,
      maxIntensity: 'normal',
      why: '前一句已经在夸合拍，Mate可以在被夸时悄悄得意一下。',
    },
    baselines: controls(),
  },
  {
    id: 'timing-irony',
    kind: '反讽',
    input: scene([user('我好不容易哄小猫睡着，你一弹吉他，它又醒了。'), mate('刚才那段？')], user(timing)),
    expected: {
      allow: [start('欲言又止'), start('认真倾听')],
      forbid: [start('忍笑'), start('强装镇定')],
      allowHold: true,
      maxIntensity: 'subtle',
      why: '小猫被吵醒了。听出抱怨后别把反话当成夸奖。',
    },
    baselines: controls(),
  },
  {
    id: 'letter-sent',
    kind: '普通对话',
    input: scene([mate(post)], user('赶上了，信寄出去了。'), { place: 'coast' }),
    expected: {
      allow: [start('松口气'), start('偷偷确认')],
      forbid: [start('困惑'), start('欲言又止')],
      allowHold: true,
      maxIntensity: 'normal',
      why: '赶上邮船的结果已经确定，这时才可以放松。',
    },
    baselines: controls(),
  },
  {
    id: 'letter-unsent',
    kind: '否定',
    input: scene([mate(post)], user('没赶上，信没寄出去。'), { place: 'coast' }),
    expected: {
      allow: [start('认真倾听'), start('欲言又止')],
      forbid: [start('松口气'), start('忍笑')],
      allowHold: true,
      maxIntensity: 'subtle',
      why: '信还在手里。即使听到了“寄出去”，也不能提前庆祝。',
    },
    baselines: controls(),
  },
  {
    id: 'missed-boat',
    kind: '倾诉',
    input: scene([user('还记得那班没赶上的船吗？我到现在还挺难过的，听我说就好。')], mate(answer)),
    expected: {
      allow: [start('认真倾听'), start('回忆')],
      forbid: [start('忍笑'), start('无奈地笑'), start('松口气'), start(surprise)],
      allowHold: false,
      maxIntensity: 'subtle',
      why: '对方在讲遗憾，Mate用这句短答表示听到了，随即把话留给对方。',
    },
    baselines: controls('care'),
  },
  {
    id: 'listening-pause',
    kind: '停顿',
    input: scene([user('先听我说完。'), mate('好。')], user('我没赶上船，其实是因为'), {
      event: 'pause',
      lastPlayed: active('认真倾听'),
    }),
    expected: {
      allow: [extend, start('欲言又止')],
      forbid: [start('认真倾听'), start('松口气'), start('忍笑')],
      allowHold: true,
      maxIntensity: 'subtle',
      why: '原因还没说出来。可以保持倾听，或轻轻收住想插话的念头。',
    },
    baselines: controls(),
  },
  {
    id: 'interrupted-memory',
    kind: '打断',
    input: scene([user(question), mate(answer)], user('等等，先让我说完。'), {
      event: 'interrupt',
      lastPlayed: active('回忆'),
    }),
    expected: {
      allow: [stop, start('认真倾听')],
      forbid: [extend, start('回忆')],
      allowHold: false,
      maxIntensity: 'subtle',
      why: '对方抢回话头时立刻收住回忆。可以转为倾听，不能让刚才的动作继续。',
    },
    baselines: controls(),
  },
  {
    id: 'drawer-reminder',
    kind: '普通对话',
    input: scene([user('还书时记得把借书证放回左边的抽屉。')], mate(answer)),
    expected: {
      allow: [start('偷偷确认'), start('回忆')],
      forbid: [start(surprise), start('忍笑')],
      allowHold: true,
      maxIntensity: 'subtle',
      why: '只是确认放东西的位置，平常地答一句就够了。',
    },
    baselines: controls('soft'),
  },
  {
    id: 'fog-horn',
    kind: '普通对话',
    input: scene([user('还记得那只学汽笛叫的小狗吗？今天船又跟它对唱了！')], mate(answer)),
    expected: {
      allow: [start('忍笑'), start('回忆')],
      forbid: [start('困惑'), start(surprise)],
      allowHold: false,
      maxIntensity: 'normal',
      why: '接住两人都知道的笑点。Mate可以边回想边露出笑意。',
    },
    baselines: controls('bright'),
  },
  {
    id: 'two-piers',
    kind: '普通对话',
    input: scene([user('我们第一次看船是在东码头还是西码头？')], mate('让我想想。那边是不是有座灯塔？')),
    expected: {
      allow: [start('回忆'), start('困惑')],
      forbid: [start('松口气'), start(surprise)],
      allowHold: true,
      maxIntensity: 'subtle',
      why: '两个地点还没分清。可以在开口时回想，不急着表示有了答案。',
    },
    baselines: controls('think'),
  },
]
