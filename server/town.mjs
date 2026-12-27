// A snapshot of this turn, never coordinates, navigation instructions or a
// screenshot. Only the place label survives in a journal entry.
const skies = new Set(['早雾', '晴昼', '午后', '夕照', '暮色', '夜航'])
const label = s => typeof s === 'string' && /^[\p{L}\p{N} 　ー々・·.&＆「」『』（）()/\-]{1,60}$/u.test(s)
  ? s.trim() : ''

export function townSnapshot(value) {
  if (!label(value?.here) || !skies.has(value.sky)) return
  return {
    here: label(value.here), sky: value.sky, walking: value.walking === true,
    indoors: value.indoors === true, facing: label(value.facing),
    nearby: Array.isArray(value.nearby) ? value.nearby.slice(0, 3).map(label).filter(Boolean) : [],
    partner: label(value.partner), waiting: value.waiting === true,
  }
}

export function townObservation(input) {
  const t = townSnapshot(input.town)
  if (!t) return '你和对方正在風待町散步。具体地点未知。'
  return [
    '【風待町实时地图】',
    '对方在' + JSON.stringify(t.here) + (t.indoors ? '室内' : '') + (t.walking ? '，正在走。' : '，停下了。'),
    '城镇天色是' + t.sky + '，和现实钟点无关。',
    t.partner && t.partner !== t.here ? '你在' + JSON.stringify(t.partner) + '。' : '',
    t.waiting ? '你落在后面，正跟上来。' : '',
    t.facing ? '对方此刻正看着' + JSON.stringify(t.facing) + '。' : '没有辨认出对方正看着什么。',
    t.nearby.length ? '地图上附近有' + JSON.stringify(t.nearby) + '，不一定看得见。' : '',
    ['pat', 'wave', 'hand'].includes(input.event) ? '你们刚' + ({ pat: '有摸头互动', wave: '挥手打招呼', hand: '碰了碰手' })[input.event] + '。' : '',
    '别把附近当眼前。仅当话题涉及地点时，结合当前的' + JSON.stringify(t.here) + '自然回答。',
  ].join('')
}

export function townReply(input, plain) {
  const t = townSnapshot(input.town)
  if (!t || input.held || input.reference || input.language === 'ja') return
  if (/^(?:我们|咱们|我|这里|这儿|这边|现在|又|已经|走)*(?:在|到|走到|是|到了|走到了)(?:哪儿|哪里|哪|什么地方)(?:了|啦|呀|啊|呢|来着)*$/.test(plain)) {
    const place = t.here.replaceAll(' · ', '，')
    const where = place.includes('風待町') ? place : '風待町的' + place
    return { text: '我们在' + where + '。' + (t.waiting ? '等我跟上来呀。' : ''), mood: 'smile' }
  }
  if (/^(?:附近|这附近|周围|这周围|旁边|我们附近)有(?:什么|啥)(?:呢|呀|啊|店|好逛的)*$/.test(plain) && t.nearby.length)
    return { text: '这附近有' + t.nearby.slice(0, 2).join('，还有') + '。', mood: 'bright' }
  if (/^(?:这|那|这个|那个|眼前|面前|我看的|我指的)(?:是|是什么|是什么地方|是什么呀|是什么啊|是什么呢|是啥)$/.test(plain))
    return t.facing === '同行的你' ? { text: '你正看着我呀。', mood: 'smile' }
      : t.facing ? { text: '你看的是' + t.facing + '。', mood: 'smile' }
        : { text: '我没认出来。再往那边看一点？', mood: 'think' }
}
