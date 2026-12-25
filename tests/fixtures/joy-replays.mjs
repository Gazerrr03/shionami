// #60. Synthetic snapshots. Only input crosses the selector boundary.
const hearing = (text, prior = '', extra = {}) => ({
  speaker: 'user', text, prior, event: 'line', active: false, agreement: null, ...extra,
})
const game = '双方已经约好比谁先笑，嘴角动就算。'
const same = '真的成了。'
const boat = '我刚才在试着把歪掉的小纸船扶正。'
const joke = '那只海鸥又在学你走路啦。'
const news = '我拿到第一张潜水证了。'
const seen = '我被录取了'

// Observable outcomes, independent of any particular face rig or asset.
const meanings = {
  none: '不干预', hold: '延续已有反应', settle: '收住并取消后续变化',
  hide: '压住笑意', leak: '先克制后流露', soften: '眉眼稍松',
  warm: '眼神亮起或轻快微笑', beam: '直接笑开', shy: '迟疑后回望',
  burst: '先惊喜再笑开', pause: '先静后明显流露',
}

function row(id, input, level, allow, why, mood, sequence = []) {
  return {
    id, input,
    expected: {
      level, allow, forbid: Object.keys(meanings).filter(key => !allow.includes(key)),
      still: allow.includes('none'), why, sequence,
    },
    baselines: { fiveTag: { mood }, silence: { action: 'none' } },
  }
}

export const joyCases = [
  row('small', hearing(same, boat), 1, ['none', 'soften'],
    '日常小事，眉眼稍松就够，安静听完也合理。', 'smile'),
  row('small-loud', hearing('真的成了！！！', boat), 1, ['none', 'soften'],
    '还是扶正小纸船，标点再多也不用突然笑开。', 'smile'),
  row('hobby', hearing('今晚可以一起去看海啦。', '两个人今天刚约好散步。'), 2, ['warm', 'soften'],
    '共同期待的小事，露出一点轻快就好。', 'smile'),
  row('shared', hearing(news), 3, ['beam', 'warm'],
    '替对方拿到潜水证高兴，直接朝对方亮眼或笑开。', 'bright'),
  row('remembered', hearing('我还记得你最爱那一碗。'), 3, ['shy'],
    '自己的偏好被记住了，先迟疑一下再回望对方。', 'bright'),
  row('surprise', hearing('没想到，我们的短片真的入围了！', '第一次参赛，今天公布了名单。'), 4, ['burst', 'beam'],
    '意外的共同突破，可以先惊喜再笑开，也可以直接分享喜悦。', 'bright'),
  row('long-wait', hearing(same, '为了这个约定，我们等了整整三年，今天终于有了答复。'), 5, ['pause'],
    '等了三年才听到答复，先愣住，再睁大眼睛，最后露出笑意。', 'bright', [
      { atMs: 0, phase: 'still' }, { atMs: 225, phase: 'still' },
      { atMs: 850, phase: 'open' }, { atMs: 1850, phase: 'smile' },
    ]),

  row('ordinary', hearing(joke), null, ['beam', 'warm'], '平时可以直接被逗乐。', 'smile'),
  row('agreed', hearing(joke, '', { agreement: game }), null, ['hide', 'leak'],
    '已经约好憋笑，先努力克制，可以在后段露馅。', 'smile'),
  row('agreed-news', hearing(news, '', { agreement: game }), 3, ['hide', 'leak'],
    '同样替对方高兴，有憋笑约定时先压住笑意。', 'bright'),
  row('own-caption', hearing('我才没……', joke, { speaker: 'mate', agreement: game, active: true }), null, ['hold'],
    '字幕刚显示前半句，保持倾听时的动作，不启动第二次。', 'smile'),
  row('fragment', hearing('别笑'), null, ['none'],
    '只听到两个字，尚无双方约定，先等对方说完。', 'think'),
  row('serious', hearing('别笑我，我是认真的。', '这次考试我没过。'), null, ['none'],
    '对方在认真划界，不能从别笑二字推断有游戏。', 'care'),
  row('quote', hearing('朋友说「我被录取了」，我只是在转述。'), null, ['none'],
    '录取的是第三人，对方只在转述，先听完。', 'soft'),
  row('positive-prefix', hearing(seen), 3, ['beam', 'warm'],
    '目前只听到好消息，可以先为对方高兴。', 'bright'),
  ...['可是我一点也不想去', '我一点也不想去', '我一点都高兴不起来'].map((ending, i) =>
    row('revision-' + i, hearing(seen + '，' + ending, '', { active: true, event: 'revision' }), null, ['settle'],
      '同一句补全后否定了喜悦，缺少转折连词也要收住。', 'care')),
  row('repeat', hearing(joke, joke, { active: true, agreement: game, event: 'repeat' }), null, ['hold'],
    '同一句重复送达，延续原反应，不叠加第二次。', 'soft'),
  row('stop', hearing('先停，我是认真的，别笑我。', joke, { event: 'interrupt', active: true, agreement: game }),
    null, ['settle'], '听到叫停就收住，取消先前安排的第二个动作。', 'care'),
]

export function assessJoy({ id, expected }, output) {
  const error = reason => ({ id, ok: false, reason: reason + '。' + expected.why })
  const action = output?.action
  if (!expected.allow.includes(action)) {
    return error(expected.forbid.includes(action) ? '不接受「' + meanings[action] + '」' : '缺少可核对的反应')
  }

  // The adapter samples at these four times. A pause label alone is insufficient.
  if (expected.sequence.length) {
    const frames = Array.isArray(output.timeline) ? output.timeline : []
    for (const [index, { atMs, phase }] of expected.sequence.entries()) {
      const frame = frames[index]
      if (frame?.atMs !== atMs) return error(`缺少或错序的采样点 ${atMs} ms`)
      if (frame.phase !== phase) return error(`${atMs} ms 应为 ${phase}，实际为 ${frame.phase ?? '未知'}`)
    }
    if (frames.length !== expected.sequence.length) return error('存在多余的采样点')
  }
  return { id, ok: true }
}

export async function replayJoy(decide, samples = joyCases) {
  const results = []
  for (const sample of samples) {
    const { speaker, text, prior, event, active, agreement } = sample.input
    let output
    try {
      output = await decide({ speaker, text, prior, event, active, agreement })
    } catch (error) {
      results.push({ id: sample.id, ok: false, reason: '选择失败。' + String(error) })
      continue
    }
    results.push(assessJoy(sample, output))
  }
  return results
}
