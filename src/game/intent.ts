import { defaultMateName, withoutAddress } from './mate.mjs'
import type { Place } from './home'

export type Trip = {
  place: Place
  night: boolean
  watch?: boolean
  tea?: boolean
  tide?: boolean
  record?: boolean
  recital?: boolean
  stroll?: boolean
  stars?: boolean
}
export const stargazing: Trip = { place: 'coast', night: true, stars: true }
export const recital: Trip = { place: 'room', night: false, recital: true }
export const walkToSea: Trip = { place: 'room', night: false, stroll: true }
export type Intent =
  | Trip
  | 'quiet'
  | 'come'
  | 'accept'
  | 'decline'
  | 'pick'
  | 'hang'
  | 'wait'
  | 'watch'
  | 'turn'
  | 'five'
  | 'palm'
  | 'release'
  | 'record'
  | 'stopRecord'
  | 'stopGuitar'
  | 'listen'
  | 'postcard'

// Only match a command after checking for explicit consent. Transcripts,
// messages and quoted memories always keep the caller's original spelling.
export function addressed(text: string, voice: boolean, name = defaultMateName) {
  return withoutAddress(text, name, voice)
    .replace(/[\s。，！？,.!?~～…]/g, '')
    .replace(/^您/, '你')
}

// Often the first sentence is already part of the story. Keep the original
// words, including internal pauses. Only a direct request can start a draft.
export function listeningLead(text: string, voice: boolean, name = defaultMateName) {
  if (text.length > 100 || /["“”「」]|如果|假如|上次|比如|说过|他[说让]|她[说让]|告诉|要求/.test(text))
    return
  const end = text.match(
    /(?:(?:你|您|请|可以|能不能|能){1,2}先?|先)(?:听我|让我)(?:把话)?(?:讲完|说完)(?:好吗|好不好|吗|吧|呀|可以吗)?[，。！？,.!?\s]*$/,
  )
  if (!end?.index) return
  const lead = text
    .slice(0, end.index)
    .replace(/[，,、\s]+$/, '')
    .trim()
  const plain = addressed(lead, voice, name)
  // No punctuation is guaranteed in a transcript. Limit this to self-reports,
  // not an arbitrary quote, a request to mute or a description of someone else.
  if (!/^(?:我|今天|刚才|刚刚|这两天|最近|现在|有点|心里)/.test(plain)) return
  if (
    /(?:说|问|让|叫|喊|希望|如果|要是|想|不|要|用|别|没|需要|愿意|觉得|喜欢|不是|可以|建议|应该|关麦|麦克风)$/.test(
      plain,
    )
  )
    return
  return lead
}

// Meaningful only while the mate is actually leading a walk.
export function walkingPace(text: string, voice: boolean, name = defaultMateName) {
  const line = addressed(text, voice, name)
  if (line.length > 30) return
  if (
    /^(你|我们|能不能|能|可不可以|可以|请|先){0,4}(等我一?下|等等我|等我一会儿?|停一下|停下脚步|停一停|歇一?会儿?)(吧|好吗|可以吗|吗|呀)?$/.test(
      line,
    )
  )
    return 'pause'
  if (
    /^(我们|咱们|可以|请|一起){0,3}(继续走|接着走|继续散步|继续往前走|接着往前走)(吧|好吗|了|吗|啦|了吧)?$/.test(
      line,
    )
  )
    return 'resume'
  if (
    /^(你|先|我们|麻烦你|请|能|能不能|可不可以|可以){0,4}(?:(走得?|再走)?慢(一点点?|点|些|一点儿|点儿)(走)?|(?:别|不要)走(?:得)?(?:那么|这么|太)快)(吗|好吗|可以吗|吧|儿|呀)?$/.test(
      line,
    )
  )
    return 0.66
  if (/^(我们|你|请|可以){0,3}(正常走|走快一点|恢复原速|按原来的速度走)(了|吧|吗)?$/.test(line)) return 1
}

// Only a small dictionary can affect the world. Quoted/model-generated text is
// never interpreted as a control. Navigation always needs a second confirmation.
export function intention(
  text: string,
  offered: boolean | 'pick' | 'hang' | 'save',
  voice = false,
  name = defaultMateName,
): Intent | undefined {
  if (
    /["“”「」]|刚才说|如果|比如|刚刚说|之前说|她说|他说|假如|还记得|明天|改天|下次|以后|将来|本来|曾经|你说|记住|记一下|记下|别忘了/.test(
      text,
    )
  )
    return
  let plain = text.replace(/[\s。，！？,.!?~～…]/g, '')
  if (plain.length > 42) return
  // Speech recognition normally drops quotation marks. A reported
  // invitation can otherwise end with exactly the words of a request.
  if (
    /(?:说|问|告诉我|提议|喊|约我|建议)(?:过|了)?(?:我们|咱们|一起|陪我|要不要|能不能|去|到|回|让我|想去|请)/.test(
      plain,
    )
  )
    return
  if (offered) {
    if (offered === 'save') {
      if (/^(好[呀啊吧的]?|可以[呀啊]?|收藏(吧|这轮对话)?|保存吧|存下来吧?|确认收藏)$/.test(plain))
        return 'accept'
    } else if (/^(好[呀啊吧的]?|可以[呀啊]?|嗯+|走[啊吧]?|出发|去吧|那就去吧|就这么办)$/.test(plain))
      return 'accept'
    if (/^(算了|不了|先?不去了?|不用了|不要了?|等一下|等等)$/.test(plain)) return 'decline'
  }
  plain = addressed(text, voice, name)
  // The offline recognizer sometimes hears tán as dài. Only correct an
  // explicit music request, keep stories, names and ambiguous fragments intact.
  if (voice)
    plain = plain
      .replace(/^停之演奏/, '停止演奏')
      .replace(/(?:带|谈)(?=一?(?:小?段|首)(?:吉他|曲子))/, '弹')
  if (
    /^(你今晚|今晚你|你今天|今天你|你)(有什么想做的|想去哪儿|想去哪里|想和我做什么)(事|事情)?(吗|呢|呀|啊)?$/.test(
      plain,
    )
  )
    return stargazing
  if (
    /^(我们|想|我想|请|一起|再)*(翻翻明信片|看明信片|接着上次聊|接着上次的话聊|继续上次的话题)(吧|吗|好吗)?$/.test(
      plain,
    )
  )
    return 'postcard'
  if (plain.includes('上次')) return
  if (
    listeningLead(text, voice, name) ||
    /^(?:请|你|先|就)*(?:只听|听着就好|只需要听|只要听)(?:我说|我讲)?(?:就好|就行|好吗|吧)?$/.test(plain) ||
    /^(请|你|我想|能不能|能|可以|让|先|好好|安静地|完整地)*(听我|让我)(把话|把这件事|把事情|把今天的事)?(说完|讲完)(再说|再回答|再聊|再开口)?(好吗|好不好|吧|吗|呀|可以吗)?$/.test(
      plain,
    )
  )
    return 'listen'
  if (
    /^(请|我想|想|可以|让我们|我们|让我|那我|能不能|陪我|先|你|帮我|自己|一个人)*(安静|静静|别说话|不要说话|关闭麦克风|把麦克风关掉|关掉麦克风|关麦|安静地待|静一静)(一?会儿?|一下|就好|待会儿|陪着我|陪我|好不好|可以吗|吗|吧|啦)*$/.test(
      plain,
    )
  )
    return 'quiet'
  if (
    /^(你|请|先)*(别过来|停在那[儿里]?|先别动|不用过来|别走了|停在这里|不散步了|先停下脚步)(了|吧|好吗)?$/.test(
      plain,
    )
  )
    return 'wait'
  if (/^(请|你|先)*(松开?手|放开我的手|不牵了|别牵了|松开吧)(吧|好吗|了)?$/.test(plain)) return 'release'
  if (
    /^(请|你|先|可以)*(?:别弹|不用弹|别再弹|不要弹|不弹|停下弹|停止弹|停下演奏|停止演奏|停一下吉他|吉他停一下)(?:吉他|琴|奏)?(?:了|吧|好吗|可以吗|了吧)?$/.test(
      plain,
    )
  )
    return 'stopGuitar'
  if (
    /^(请|先|可以|帮我|你|把)*(关掉|停下|停止|关了|暂停|不听|收起|关|停)?(这首|这个|这张|那张)?(音乐|歌|唱片|曲子)(停掉|停一下|关掉|收起来|关了|停了|暂停)?(吧|好吗|了|吗)?$/.test(
      plain,
    ) &&
    /关|停|不听|收起/.test(plain)
  )
    return 'stopRecord'
  if (
    /不要|别去|不(?:太|怎么|大)?想|不去|没(?:打算|有想|想)|不希望|不能去|不方便|不可以|不愿意|想不想|千万别|不需要|不让|不是要|不用|不打算|没让|不再|别陪|别叫|先别|问我|叫我一起|刚才是不是|的时候|昨天|以前|说的是|想起/.test(
      plain.replace(/要不要|可不可以/g, ''),
    )
  )
    return
  if (
    /^(我们|可以|一起|请|你|能不能|能|想|我想|陪我|来|给我|帮我|先|坐下来)*(放|听|来|播放|放点|听点|听听|听一?会儿?)(一?[首张段]|个)?(音乐|歌|唱片|曲子|风停以前)(吧|吗|好不好|好吗|听听)?$/.test(
      plain,
    )
  )
    return 'record'
  // “去海边走走” still means meet on the shore. Only the explicit walk
  // starts the longer route at the top of the stairs.
  if (
    /^(?:我们|咱们|能|可以|能不能|要不要|你|我想|想|和你|陪我|带我|一起|出门|出去|下楼|去海边|到海边|从家里?|从客厅|去){0,7}(?:散散步|散个步|散步|走到海边|走路去海边|步行去海边|散步去海边)(?:吧|呀|吗|好吗|好不好|可以吗)?$/.test(
      plain,
    )
  )
    return walkToSea
  const music = plain.replace(/^(?:我)?(?:今天|这会儿)?(?:有点|好|很|太)?累(?:了|啊|呀)?/, '')
  if (
    /^(?:请|能不能|能|可以|想|我想|你|再|坐下来|给我|为我|帮我|听听|听|来){0,6}弹(?:弹吉他|吉他|首曲子|一首曲子|琴|一?小?[段首](?:吉他|曲子|歌)?|一遍|给窗留一条缝)(?:给我听|听听|给我)?(?:吧|呀|吗|好吗|好不好|可以吗)?$/.test(
      music,
    ) ||
    /^(?:我想听|想听|听听|来)(?:一?[首段]|你(?:的)?)?(?:吉他|给窗留一条缝)(?:吧|可以吗)?$/.test(music)
  )
    return recital
  if (
    /^(能不能|能|可以|今晚|我们|你|要不要|想和你|我想|一起|陪我|带我|去|去海边)*(看看?|等一?等?|等一颗|等一场)(流星雨?|星星)(吧|呀|吗|好不好|好吗|可以吗)?$/.test(
      plain,
    )
  )
    return stargazing
  // Only accept homophones from short, spoken requests. A story choice
  // additionally requires the matching object to be on offer right now.
  if (
    offered === 'pick' &&
    /^(那就|我们|把它|先)*(带回家|捡起来|捡起它|拿起来|捡一下|收好它|收下吧)(吧|呀|好啦)?$/.test(plain)
  )
    return 'pick'
  if (voice) {
    if (/^(来|我们|一起|给我|跟我)*(击|积|鸡|机)[个各][长涨掌](吧|好吗)?$/.test(plain)) return 'five'
    // Normalize only inside a short action phrase. Never rewrite a transcript,
    // particularly when it will be sent to the model or explicitly saved.
    plain = plain
      .replace(/[采踩彩]{1,2}(?=水|海水|浪花)/g, '踩')
      .replace(/(?:做|坐)[一衣]会(?=儿|吗|吧|$)/, '坐一会')
      .replace(/[夜叶][光波]浪/, '夜光浪')
      .replace('去看开夜光浪', '去看看夜光浪')
    if (offered === 'hang') plain = plain.replace(/(?:风|枫)林/, '风铃')
    if (offered === 'pick' && /^[盐演间剪捡拣减][气起齐取器]海[玻波][璃里]吧?$/.test(plain)) return 'pick'
  }
  if (
    /^(我们|陪我|咱们|你|一起|来|去|我想|想|到|海边|可以|试试)*(踩踩?|踩一下|踩一踩)(海水|水|浪花|浪)(吗|好吗|吧|呀|好不好|试试)*$/.test(
      plain,
    )
  )
    return { place: 'coast', night: true, tide: true }
  if (
    /^(来|我们|一起|和我|跟我|给我|要不要)*(击个?掌|击一下掌|击掌一下|highfive)(吧|好吗|一下|好不好)?$/i.test(
      plain,
    )
  )
    return 'five'
  if (/^(我们|你|咱们)?(还|正在|现在)?(牵着手|牵着我的手|握着我的手)(吗|么|嘛)$/.test(plain)) return
  if (
    /^(你|我们|请|能不能|可以|能|跟我|和我|我想|让我)*(牵(一?下|牵|一会儿?|着)?(你|我)?的?手|把手借我|手借我|握(握|住|一下)?(我|你)的手)(一?下|一?会儿?)?(吧|吗|好吗|好不好|可以吗)?$/.test(
      plain,
    )
  )
    return 'palm'
  if (
    /^(我们|一起|请|让我们|先|陪我|想|就|安静|静静|地)*(看|看看|看会|看会儿|看一会|看一会儿)(海|海浪|晚霞|日落)(吧|好吗|可以吗|好不好)?$/.test(
      plain,
    )
  )
    return 'watch'
  if (/^(你|请)*(转过来|转回来|看着我|看看我|看向我)(吧|好吗|一下)?$/.test(plain)) return 'turn'
  if (
    /^(你|可以|请|能不能|能|来|再|靠|往|到|走|跟我|朝我)*(过来|我这边|我身边|我旁边|近一点)(一点|来|坐坐|陪我|陪陪我|好吗|好不好|一下|可以吗|吗|吧|呀)*$/.test(
      plain,
    )
  )
    return 'come'
  if (
    /^(我们|把|它|这颗|那颗|玻璃|海玻璃|一起|就)*(捡起|带回|收下|捡下|捡个|捡一)(来|吧|它|这颗|那颗|玻璃|海玻璃|家|颗)*$/.test(
      plain,
    )
  )
    return 'pick'
  if (/^(我们|把|它|这颗|那颗|玻璃|海玻璃|一起|就)*挂(到|在|上|去|风铃|那|吧|面|它|起来)*$/.test(plain))
    return 'hang'
  const sit =
    /(坐会儿?|坐一会儿?|坐坐|坐下来|喝([杯点口]|一杯)?茶|喝茶聊聊天)(吧|吗|嘛|好吗|呀|好不好|可以吗)?$/.exec(
      plain,
    )
  if (
    sit &&
    /^(累了|你|一起|我们|能不能|能|可以|想|我想|请|陪我|来|去|在沙发上|坐下)*$|(?:陪我|一起|想有人|和我|跟我)(?:在这儿|在沙发上|坐下|坐下来)?$/.test(
      plain.slice(0, sit.index),
    )
  )
    return { place: 'room', night: false, tea: true }
  // People also tell stories about going home. Require a request plus
  // a destination, with only an activity or question after the destination.
  const where: [RegExp, Place][] = [
    [/(?:到|去)阳台/, 'deck'],
    [/(?:去|到)(?:海边|沙滩|看看?海|吹海风|海岸|看看?夜光浪|听海)/, 'coast'],
    [/去卧室|回卧室/, 'studio'],
    [/去家务间|去洗衣房/, 'laundry'],
    [/去工作室|下楼/, 'atelier'],
    [/回家|回屋|去客厅|回客厅|上楼/, 'room'],
    [/去院子|去庭院|到院子|去门口/, 'garden'],
  ]
  for (const [pattern, place] of where) {
    const match = pattern.exec(plain)
    if (!match) continue
    const lead = plain.slice(0, match.index)
    const tail = plain.slice(match.index + match[0].length)
    if (
      lead &&
      !/^(来|咱们|我们|你|能|能不能|要不要|可以|可不可以|和我|我想|想和你|请|现在|晚上|一起|陪我|带我|带你)*$|(?:能不能|一起|陪我|带我|我想|咱们|我们)$/.test(
        lead,
      )
    )
      continue
    if (
      !/^(一起|看|一看|一会儿?|夜光浪|海|夜景|星星|日落|晚霞|风景|浪|走走|散步|散散步|坐坐|吹吹风|吹风|吹海风|去|聊聊|听听|风铃|玩一会儿?|吧|呀|啦|好吗|可以吗|好不好|吗|呢)*$/.test(
        tail,
      )
    )
      continue
    const destination: Trip = { place, night: /星|夜|晚上|发光/.test(plain) }
    if (place === 'deck' && /看.*(海|日落|晚霞)/.test(plain)) destination.watch = true
    return destination
  }
}
