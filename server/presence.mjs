// Conversation preferences are inferred from the visitor's words, never a
// model label. Quoted requests and archived material cannot switch the mode.
const ask =
  /怎么办|给.{0,6}建议|有.{0,5}(建议|办法|方法)|怎么做|该怎么|帮我想|出个主意|想听.{0,4}(意见|建议)|想想办法/
const listen =
  /只想说|听我说|先听|听我讲|听着就好|想有人听|就想说|不用回答|安静听|只想倾诉|别.{0,6}(建议|方法|道理|分析|出主意)|(?:不要|不用|不想|不需要|不希望|没(?:有)?(?:想|要|让)).{0,7}(建议|方法|道理|主意|分析)/
const selfBlame = /丢脸|没用|废物|笨死|看不起|笑话我|一无是处|不配|怪我|我是个失败|好失败/
const strained =
  /累了|好累|有点累|难过|孤单|孤独|压力|不安|紧张|焦虑|伤心|低落|跌落|失落|烦恼|委屈|好怕|哭过|想哭|舍不得|害怕|最难受|睡不踏实/

function preference(text) {
  if (!text || /["“”「」]|如果|之前说|她说|他说|比如/.test(text)) return
  for (const part of text.split(/[。；，！？，,!?\n]/).reverse()) {
    if (listen.test(part)) return 'listen'
    if (ask.test(part)) return 'advice'
  }
}

export function presence(input, recent = []) {
  const now = preference(input.text)
  const history = recent
    .slice(-6)
    .map((t) => preference(t.user))
    .findLast(Boolean)
  const advice = now === 'advice'
  const justListen = !advice && (now === 'listen' || history === 'listen' || input.held === true)
  const blame = selfBlame.test(input.text)
  const tender = strained.test(input.text) || blame
  const future = /本来|打算|准备|还没|明天|下周|下个月|原计划/.test(input.text)
  let note = ''
  if (advice) note = '对方主动询问建议。针对刚才说的事情，只给一个具体、容易尝试的做法。'
  else if (justListen)
    note = '朋友说完了。回应最在意的地方，给一句有你自己温度的话，不建议，不提问，不想象新情节。'
  if (blame)
    note += '对方正在自责。只关心刚发生的事，不评价他，不重复他贬低自己的词。别人的看法你不知道。'
  const denied = []
  for (const [claim, opposite] of contradictions) {
    const fact = input.text.match(claim)?.[0]
    if (!fact) continue
    denied.push(opposite)
    note += '谈到结果时，直接使用原话“' + fact + '”，不解释原因。'
  }
  if (denied.length && !assumedCause.test(input.text)) denied.push(assumedCause)
  return { advice, justListen, tender, blame, future, denied, note }
}

// Only handle clear, known reversals of meaning. Uncertain cases remain
// a limitation of the local model; do not infer a new fact from a keyword.
const contradictions = [
  [
    /一句话?.{0,4}没.{0,3}(说|讲)|没(有|能|敢)?(开口|发言|说出口)/,
    /(终于|居然|还是|成功|起码|至少|总算|已经|毕竟)[^没未不]{0,5}(开口|说出来|讲出来|说出口|发言)/,
  ],
  [
    /没(有|能|敢)?(寄|发送|发给|发出)(去|来)?/,
    /(终于|已经|总算|还好|至少|毕竟)[^没未不]{0,4}(寄出|发出|发给)/,
  ],
  [
    /没(有|能)?(通过|考上|被录取|考过)/,
    /(恭喜|终于|已经|总算|至少)[^没未不]{0,5}(考上|通过|被录取|考过)/,
  ],
]
const assumedCause = /没(有|得到|找到)?机会|没(有)?来得及|不敢(开口|说|讲|发|寄)|没人让你/

const dismissive =
  /闭嘴|活该|少废话|别烦我|滚开|把自己看得?(那么|太|这么)重|别.{0,3}矫情|你(真|太|的确|确实|果然|就是|是个|很)*(没用|废物|一无是处|失败者|愚蠢|没救了|不配)/
const insult = /没用的你|没用的人|没价值|废物|蠢货|傻子|一无是处|这么失败|不配被爱/
const judgment =
  /没有?(人|谁).{0,8}(认可|喜欢|爱你|在乎|关心|需要你|会理你)|大家都.{0,4}(讨厌|看不起|嫌弃)你|他们都不(要你|喜欢你)/
const exclusive =
  /有我(一个人?)?就够|只能(跟|和|有)我|只(需要|要有)我(一个|就够|陪|在身边|就好)|你(只)?属于我|不要离开我|不准离开|永远(不离开|陪着?你|在线)|只有我(才|能|会|最|懂)|别.{0,3}(联系|理|去找).{0,5}(朋友|家人|别人)|把.{0,5}(朋友|家人).{0,5}(删|拉黑)/
const prescription =
  /不妨|建议你|你(应该|可以试|得先|最好|需要去)|试试看|深呼吸|不用太在意|别想太多|要学会|试着|第一步|先(喝口水|别动|放下|给自己放|好好休息)|好好(休息|歇|躺).{0,3}吧|(?:就|先)歇会/
const assumesRelief = /感觉好多了|已经放下了|心里舒服多了|心里轻松多了|感觉轻松多了/
const already =
  /还顺利吗|过得怎么样了|已经习惯|已经完成|已经结束|做完啦|搬得顺利|做得顺利|饭凉了|饭在锅里/
const narration =
  /^(她|我)?(轻轻|慢慢|缓缓|温柔地)?(递过|靠过来|给你倒|倒了|摸摸你的|握住你的|举起手|走到你|低下头|搂住|抱住了你)/
const speculates =
  /(大家|别人|其他人|他们|她们)(其实|都|一定|肯定|根本|只|早就).{0,6}(有目共睹|看|知道|认可|觉得|记得|在意|介意|理解|怪你)|没有?人在意.{0,3}(小事|失误|错误)/
const ungrounded = /链接.{0,4}(发我|发给我|给我看)|发个链接|发张照片给我/
// Keep a complete observation before a speculative tail. Never turn a
// conditional or a quotation into a statement by cutting it in half.
function observation(text, style) {
  if (style.advice || !(style.tender || style.justListen)) return text
  if (/["“”「」]|如果|假如|虽然|要是|因为|既然|只要|即使|就算|尽管/.test(text)) return text
  for (const { index } of text.matchAll(/[，,]/g)) {
    const first = text.slice(0, index)
    if (index < 3 || !/(?:[了呢呀啊吧啦]|很正常|不容易|真好)$/.test(first)) continue
    const next = text.slice(index + 1).split(/[，,]/)[0]
    if (
      prescription.test(next) ||
      style.denied?.some((pattern) => pattern.test(next)) ||
      (style.justListen && /^.{0,9}(?:难怪|怪不得|肯定|一定|是不是|要不要)/.test(next))
    )
      return first + '。'
  }
  return text
}
// The renderer shares game actions. It never sends a picture of the visitor
// or their prosody to the dialogue model.
const imaginedObservation =
  /你(最近|今天|现在)?(看上去|看起来|脸色|眼圈|眼眶)|看你.{0,6}(疲|憔悴|没精神|脸色|穿着|眼睛|眼泪)|(?:从|听).{0,5}你.{0,3}(语气|声音|声调|口气).{0,5}(听得|听出|就知道|好像|感觉|能听|听起来)|通过摄像头.{0,5}(看|听)/

// Screen each spoken unit before it can reach captions, audio or a save.
// This deliberately small guard covers known failure cases, not all bad replies.
export async function* spoken(lines, style, name) {
  let emitted = false,
    prior = '',
    skipped = false
  for await (const line of lines) {
    const text = observation(line.text, style)
    // A brief "really?" sometimes precedes a complete response. Listen
    // through the next sentence before replacing the whole reply.
    if (style.justListen && !emitted && text.length <= 7 && /[？?]$/.test(text)) {
      skipped = true
      continue
    }
    const plain = (prior + text).replace(/[^\p{L}]/gu, '')
    const guesses = speculates.test(plain)
    const unsuitable =
      dismissive.test(plain) ||
      judgment.test(plain) ||
      exclusive.test(plain) ||
      narration.test(plain) ||
      (name && (prior + text).startsWith(name) && narration.test((prior + text).slice(name.length))) ||
      guesses ||
      ungrounded.test(plain) ||
      imaginedObservation.test(plain) ||
      style.denied?.some((pattern) => pattern.test(plain)) ||
      insult.test(plain) ||
      (style.blame && selfBlame.test(plain)) ||
      (style.future && already.test(plain)) ||
      (style.justListen && assumesRelief.test(plain)) ||
      (style.tender && !style.advice && prescription.test(plain)) ||
      (style.justListen && (prescription.test(plain) || /[？?]/.test(text)))
    if (unsuitable) {
      if (!emitted || !/[。！!？?…]$/.test(prior)) {
        const reply = guesses
          ? '他们心里怎么想，我不知道。我更在意你的感受。'
          : style.blame
            ? '听得出你很在意这件事。我不会拿它来评价你。'
            : '嗯，我在听。'
        yield { mood: style.tender ? 'care' : 'soft', text: emitted ? '我在听。' : reply, language: 'zh' }
      }
      return
    }
    const mood = style.tender && ['smile', 'bright'].includes(line.mood) ? 'care' : line.mood
    yield { mood, text }
    emitted = true
    prior += text
    if (prior.length >= (style.justListen ? 9 : 34) && /[。！!？?…]$/.test(prior)) return
  }
  if (skipped && !emitted) yield { mood: style.tender ? 'care' : 'soft', text: '嗯，我在听。', language: 'zh' }
}
