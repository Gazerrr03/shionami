import { obj } from '@earendil-works/pi-schema'
import { withoutAddress } from '../src/game/mate.mjs'

function tool(name, label, description, read, required) {
  return {
    name,
    label,
    required,
    description,
    parameters: obj({}),
    async execute(_id, _args, signal) {
      signal?.throwIfAborted()
      return { content: [{ type: 'text', text: read() }] }
    },
  }
}

const glass = {
  beach: '风铃上还没有海玻璃，我们还没捡到呢。',
  bag: '我们在海边捡的蓝色海玻璃还挂在鲸鱼包上，没挂到风铃上。',
  chime: '风铃下的蓝色海玻璃，是我们一起在海边捡的。',
}

function clock(text) {
  const date = /日期|几月|几号|星期几|周几|礼拜几/.test(text)
  const format = new Intl.DateTimeFormat('zh-CN', {
    ...(date && { dateStyle: 'full' }),
    timeStyle: 'short',
    hour12: false,
  })
  return '小屋这边是' + format.format(new Date()) + '。'
}

// An effect is only eligible on a direct request in the room or on the deck.
// A quote, a negation, a previous conversation or a model reply cannot arm it.
export function wantsChime(input, name) {
  if (input.held || input.reference || input.invite || !['room', 'deck'].includes(input.place)) return false
  const text = withoutAddress(input.text, name, input.voice).replace(/[\s，,。！？!?]/g, '')
  return /^(?:请|你|可以|能不能|能|帮我|给我|再|轻轻|轻轻地)*(?:(?:碰|敲|摇|拨|晃|摇响|敲响)(?:一?下|一声|一摇)?(?:那只|那个|一下)?风铃|让风铃响(?:一声|一下)|(?:我想|让我)?听听风铃(?:的声音)?)(?:吧|好吗|好不好|呀|吗)?$/.test(
    text,
  )
}

// Offer capabilities for this interaction only. All arguments come from
// validated local state. No tool can write a journal entry or move the player.
export function mateTools(input, name, snapshot) {
  if (input.held || input.reference || input.invite) return []
  const tools = []
  const ring = wantsChime(input, name)
  if (ring) {
    tools.push(
      tool(
        'ring_chime',
        '轻响风铃',
        '应朋友的直接请求，让屋里的风铃响一次。',
        () => '待播放。可以说「一起听听吧」。',
        true,
      ),
    )
  }
  const pointed = ['glass', 'chime'].includes(input.subject) && /这|那|它|我指|刚才的/.test(input.text)
  if (!ring && (input.place !== 'kazemachi' || /家里|小屋|海玻璃|鲸鱼包|蓝色玻璃/.test(input.text)) &&
      (/风铃|海玻璃|鲸鱼包|蓝色玻璃/.test(input.text) || pointed)) {
    tools.push(
      tool(
        'inspect_keepsake',
        '查看纪念物',
        '查看风铃上有什么、海玻璃从哪来、现在放在哪里。',
        () => glass[snapshot().story],
        /哪|来历|怎么|捡|放在|挂上|还有|有没有|在不在|现在|找找/.test(input.text),
      ),
    )
  }
  if (/几点|几分了|报时|时间|日期|几月|几号|星期几|周几|礼拜几|钟表|时钟/.test(input.text)) {
    tools.push(
      tool(
        'read_clock',
        '看时间',
        '查询小屋电脑此刻的现实日期、星期和时间。',
        () => clock(input.text),
        /现在几点|几点了|报时|今天.{0,3}(星期几|周几|几号|几月)|现在.{0,4}时间/.test(input.text),
      ),
    )
  }
  return tools
}

// For exact questions, keep a verified short answer available. A small model
// can drop the minutes or copy a location from an earlier conversation.
export function matchesFacts(text, results, input) {
  const time = results.get('read_clock')?.match(/\d{1,2}:\d{2}/)?.[0]
  if (time && /几点|几分了|报时|现在.{0,4}时间/.test(input.text) && !text.replace('：', ':').includes(time))
    return false
  const fact = results.get('inspect_keepsake')
  if (
    fact &&
    (text.length > 48 || /当时|你还说|记错|你说过|你记得|你忘了|笑着|你那天|第一次|上次你/.test(text))
  )
    return false
  if (fact === glass.beach)
    return /海玻璃/.test(text) && /还没|没有|没捡|没挂/.test(text) && !/已经捡/.test(text)
  if (fact === glass.bag) return /包/.test(text) && !/你.{0,3}包|已经挂在风铃/.test(text)
  if (fact === glass.chime) {
    const origin = /哪.*来|来历/.test(input.text)
    return (origin ? /海边|捡/ : /海边|捡|风铃/).test(text) && !/包上|没捡|还没|没有/.test(text)
  }
  return true
}
