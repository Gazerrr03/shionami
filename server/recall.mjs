import { withoutAddress } from '../src/game/mate.mjs'

// Explicit recall is grounded in what the visitor said or actually did.
// Model-written words are never promoted to facts about a person.
export const episodes = {
  stroll: ['我们从客厅走下楼，穿过小院，一起走到了海边。', /散步|走到海边|一起走过/],
  stars: ['灯塔上方有一道亮亮的尾巴。我们在海边一起等过流星。', /流星|星星/],
  tide: ['你叫我去海边踩过水。', /踩.*水|踩.*浪/],
  tea: ['我们在客厅喝过茶。', /喝茶|茶杯|杯子/],
  record: ['我们一起在客厅听过《风停以前》。', /唱片|放过的歌|风停以前/],
  recital: ['我在沙发上给你弹过《给窗留一条缝》。', /给窗留一条缝|弹过|弹的|弹了|弹琴/],
  music: ['我们一起听过一小段吉他。', /吉他|音乐/],
  chime: ['我们听过阳台的风铃。', /风铃/],
  hand: ['我们碰了碰手。', /碰手|击掌|碰了碰手/],
  hold: ['你把手放在我手心里，我们牵了一会儿手。', /牵.{0,4}手|握.{0,4}手/],
  pat: ['你轻轻摸过我的头。', /摸头|摸过.*头|头发/],
  wave: ['我们打过招呼。', /打招呼|挥手/],
}
const words = (value) => value.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')
const saveRequest =
  /^(?:请你?|我想让你|能不能|可以|你能|帮我|替我|希望你|麻烦你|要)*(?:记住|记一下|记下来|记下|别忘了)[，,。:： ]*/
export function wantsStar(text) {
  const clean = text.trim()
  if (/记住了什么|记住什么|记住多久|记住了[吗没]|不要记|不用记|别记|如果|比如|\?|？/.test(clean))
    return false
  const rest = clean.replace(saveRequest, '')
  return rest !== clean && words(rest).length >= 2
}

// Only take a name from an explicit introduction. A generated reply, a guess
// or a question can never create a lasting fact. The star remains the source.
export function introduction(text) {
  if (!text || /[?？]|叫我什么|我叫你|我叫他|我叫她|叫我过来|叫我去/.test(text)) return
  const line = text
    .trim()
    .replace(saveRequest, '')
    .replace(/[，,！!。\s]/g, '')
  const match = line.match(
    /^(?:你好|嗨)?(我叫|我的名字是|我名字叫|我的名字叫|以后叫我|你可以叫我|请叫我|叫我)([\p{Script=Han}]{1,5}?|[a-zA-Z0-9_-]{2,15}?)(?:就好|就行|吧|呀|哦)?$/u,
  )
  return match?.[2]
}
const stopName = /别再?叫我|不要再?叫我|别再?这么叫我|我不叫/
// Old turns were recorded before names could change. Read their address
// as it was at the time, even if the player has since renamed the mate.
function playerName(turn) {
  return turn && introduction(withoutAddress(turn.user, turn.mateName ?? 'deepseek'))
}
function lastName({ saved, recent }) {
  return [...saved, ...recent].reduce((latest, turn) => {
    if (!playerName(turn) && !stopName.test(turn.user)) return latest
    return !latest || !turn.at || turn.at >= latest.at ? turn : latest
  }, undefined)
}
// Only use an explicitly requested and approved form of address as a greeting.
// A casual mention, an unstarred edit or a later correction takes precedence.
export function greetingName(state) {
  const turn = lastName(state)
  if (
    !turn ||
    !state.saved.some((item) => item.id === turn.id) ||
    !/(以后叫我|可以叫我|请叫我)/.test(turn.user)
  )
    return
  return playerName(turn)
}
const nameQuery =
  /^(?:那|所以|你|知道|还|记得|记不记得|能说出|能告诉我)*(?:我叫什么(?:名字)?|我的名字(?:是什么)?|我的昵称(?:是什么)?|怎么称呼我|让你怎么称呼我|你应该叫我什么)(?:吗|呢|啊|嘛|呀|来着|么)*$/
const recalled =
  /还记得|记不记得|记得我|记住了什么|刚才.*我.*(喜欢|讨厌).*(哪|什么)|我(刚才|之前)说.*(哪|什么)|之前说过什么|刚才说了什么|还有印象|我们(上次|以前).*(什么|吗|哪)|我们.*一起做过什么|你知道我.*(叫什么|生日|喜欢什么)/
const facts = /我最?喜欢|我爱|我想要|我叫|我的|讨厌|我怕|我不吃|别叫我|我习惯/
const topics = [
  /颜色|色彩|[红蓝黄白橙青绿黑粉紫灰褐]色/,
  /名字|我叫|怎么称呼|叫什么|昵称/,
  /害怕|我怕|恐惧/,
  /工作|项目|上班|公司/,
  /生日|出生/,
  /唱片|音乐|弹琴|吉他|歌|乐队|听什么/,
  /吃|口味|味道|食物|菜|水果|甜品|面条|冰淇淋|冰激凌|巧克力/,
  /饮料|咖啡|茶|果汁|喝/,
  /家乡|城市|住在|哪里人|哪儿人/,
  /宠物|小狗|小猫|猫咪|养的/,
]

export function relevant(query, items) {
  const key = words(query).replace(/你|我|还记得|记不记得|之前|上次|什么|刚才|说过|知道|的|是|吗/g, '')
  const tokens = new Set(
    Array.from({ length: Math.max(0, key.length - 1) }, (_, i) => key.slice(i, i + 2)),
  )
  const focus = topics.filter((t) => t.test(query))
  const matches = items.map((turn, i) => {
    const text = words(turn.user)
    let score = 0
    if (recalled.test(text) || /[?？]$/.test(turn.user)) return { turn, score, i }
    const common = focus.filter((t) => t.test(text)).length
    if (focus.length && !common) return { turn, score, i }
    score += common * 3
    for (const term of tokens) if (text.includes(term)) score += 2
    if (/喜欢|偏爱|最爱/.test(query) && /喜欢|偏爱|最爱/.test(text)) score += 2
    return { turn, score, i }
  })
  return matches
    .filter((m) => m.score >= 2)
    .sort((a, b) => b.score - a.score || b.i - a.i)
    .map((m) => m.turn)
}

export function recall(input, { saved, recent, story, mate }, moments = [], selected = () => {}) {
  const source = turn => selected(recent.includes(turn) ? 'recent' : 'saved')
  const text = words(withoutAddress(input.text, mate?.name, input.voice))
  const answer = (text, mood = 'soft') => ({ text, mood })
  if (/记忆怎么|怎么记住|记忆能保存|记忆多久|会保存.{0,6}对话/.test(text)) {
    return answer('我能看到最近十二轮对话。点过星星的话和海玻璃的进度，会留在家里的电脑上。')
  }
  if (/^(?:你|还记得|记不记得|我们|咱们)*(?:刚才|上次|上一站|之前)(?:聊|聊天时|咱们|我们|还|是|在|去|到|经过|走到|过|了)*(?:哪里|哪儿|哪|什么地方)(?:了|吗|来着|呢)*$/.test(text)) {
    const last = [...saved, ...recent].filter(t => t.place === 'kazemachi' &&
      typeof t.location === 'string' && t.location !== input.town?.here).sort((a,b) => b.at-a.at)[0]
    if (last) {
      source(last)
      return answer('我记得我们在' + last.location.replaceAll(' · ', '，') + '聊过天。', 'smile')
    }
  }
  const missing = () => answer('这件事我记不清了。你愿意再说给我听吗？', 'think')
  if (
    /^(你|那你|所以你)?(知道|明白|猜到|看得出)我(到底|现在|刚才)?(在)?(想|担心|害怕|烦|纠结)什么(吗|嘛|么|呀)?$/.test(
      text,
    )
  ) {
    const prior = recent.findLast(
      (t) => !/[?？]$/.test(t.user) && !/你知道|你觉得|你说|请记住|我是不是|没用|废物/.test(t.user),
    )
    if (!prior) return answer('你心里具体在想什么，我还不知道。', 'think')
    source(prior)
    const quote = Array.from(prior.user).slice(0, 34).join('')
    return answer(
      '你刚才说「' +
        quote +
        (prior.user.length > quote.length ? '…' : '') +
        '」我不确定你最在意的是哪一点。',
      'soft',
    )
  }
  if (nameQuery.test(text)) {
    const intro = lastName({ saved, recent })
    const name = playerName(intro)
    if (name) source(intro)
    return name ? answer('你说过，可以叫你' + name + '。', 'smile') : missing()
  }
  if (
    /^(刚才|你|刚刚|也|刚才的)*(看到|看见|注意到)(了)?(那颗|刚才的|刚刚的)?流星(了)?(吗|没|没有|了吗)?$/.test(
      text,
    )
  ) {
    if (moments.includes('stars')) selected('episode')
    return moments.includes('stars')
      ? answer(episodes.stars[0], 'smile')
      : answer('我还没看到。我们可以一起等一会儿。')
  }
  if (!recalled.test(text)) return null
  if (
    /我们|海玻璃|一起|风铃|做过|牵.{0,4}手|握.{0,4}手|流星|给我弹|给窗留一条缝|散步|走到海边/.test(
      text,
    ) &&
    !/我最?喜欢|我的|我叫/.test(text)
  ) {
    const last = [...moments, input.event].filter((name) => Object.hasOwn(episodes, name))
    const specific = Object.keys(episodes).find((name) => episodes[name][1].test(text))
    const glass = /海玻璃|海边|捡|风铃|沙滩/.test(text)
    const general = /一起做过|我们(以前|上次)(都|还)?做|我们(一起)?经历|我们.{0,4}发生过/.test(text)
    if (/海玻璃|捡到/.test(text) || (!specific && (glass || general))) {
      if (story === 'chime' || story === 'bag') selected('home')
      if (story === 'chime')
        return answer('记得。一起捡到的那颗蓝色海玻璃，还挂在阳台的风铃上。', 'smile')
      if (story === 'bag') return answer('在海边捡到的那颗蓝色玻璃，还在我的鲸鱼包上。', 'smile')
    }
    const key = specific || (general ? last.at(-1) : undefined)
    if (key && last.includes(key)) {
      selected('episode')
      return answer(episodes[key][0], 'smile')
    }
    if (general) return answer('我还没有记下那段经历。你愿意提醒我一下吗？')
    return missing()
  }
  let hit = relevant(text, [...saved, ...recent])[0]
  if (!hit && /刚才说|上一句|上次说/.test(text)) hit = recent.at(-1)
  if (!hit && /记住了什么|之前说过什么/.test(text)) hit = saved.at(-1)
  if (!hit && /还记得我[吗嘛]?$/.test(text)) hit = saved.findLast((t) => facts.test(t.user))
  if (!hit) return missing()
  source(hit)
  const quote = Array.from(hit.user.replace(/\s+/g, ' ')).slice(0, 43).join('')
  return answer('我记得你说过，「' + quote + (hit.user.length > quote.length ? '…' : '') + '」', 'smile')
}

export function record(moments, name) {
  if (!Object.hasOwn(episodes, name)) return false
  if (moments.at(-1) !== name) moments.push(name)
  if (moments.length > 8) moments.shift()
  return true
}
