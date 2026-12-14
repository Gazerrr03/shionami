import { withoutAddress } from '../src/game/mate.mjs'

// These are the mate’s fictional anecdotes. Nothing about the caller is
// invented or stored here. Only the local script can ask for a look or bell.
function story(look, first, last, sound) {
  return {
    text: first + last,
    mood: 'smile',
    lines: [
      { text: first, mood: 'soft', look },
      { text: last, mood: 'smile', sound },
    ],
  }
}

const guitar = story(
  'music',
  '我给这段吉他留了个空。你听，最后一拍。',
  '听见了吗？风铃刚好接上了。',
  'duet',
)
const record = story(
  'record',
  '我喜欢听《风停以前》的最后几秒。',
  '等唱片停了，窗外的声音就会接着往下唱。',
)
const tea = story('mug', '我的杯子上，有一道金色的小浪。', '每次喝掉一口茶，我就想，啊，退潮啦。')
const windowSong = story(
  'music',
  '这首曲子的名字，是从晾衣服那天来的。',
  '我留了一条窗缝，等风把最后一页谱翻过去。',
)
const chime = story('chime', '我总想给风铃写个谱子。', '可它连第二遍都不肯照着第一遍唱。', 'chime')
const glass = story(
  'chime',
  '那颗海玻璃挂好以后，我多了个小习惯。',
  '风铃一响，就想低头看看，脚边有没有浪。',
  'chime',
)
const whale = story(
  'plush',
  '小鲸鱼的白肚皮像团米饭，我就叫它饭团。',
  '它是我的第一个听众。弹错了，我就把它翻个面，重新来。',
)
const bread = story(
  'bike',
  '去买面包的时候，我总把它放在车篮里。',
  '骑慢一点，面包的香味就能多陪我一会儿。',
)
const sea = story(
  undefined,
  '我试过和海浪比赛，看谁先踩到对方。',
  '它好会耍赖。退回去的时候也会偷碰我的脚。',
)
const portable = [
  story(undefined, '我想过用笔把海浪的声音记下来。', '写了满满一行沙沙沙。念出来，倒像在下雨。'),
  story(
    undefined,
    '我散步时，会跟遇见的第一只猫打个招呼。',
    '有一次三只挤在一起，我只好说，各位早上好。',
  ),
  story(undefined, '有个旋律怎么也想不起来，我就去洗杯子。', '洗到第二只的时候，自己又哼出来了。'),
]
const tales = [guitar, record, tea, windowSong, chime, glass, whale, bread, sea, ...portable]
export const storyLines = tales.flatMap((t) => t.lines)

export function herDay(input, { recent, story, mate }) {
  if (input.held || input.reference || input.invite || input.text.length > 64) return
  const text = withoutAddress(input.text, mate?.name, input.voice).replace(/[\s，,。！？!?.]/g, '')
  const ask =
    /^(?:那|我想听|今天我不太想说话|我今天不太想说话)?(?:你(?:今天|最近)过得怎么样|(?:今天|最近)?你?有(?:没有)?什么想(?:和我|跟我|对我)?(?:分享|说|讲|聊)的|(?:换你|听你|你来|你|能不能|能|给我|跟我|和我)*(?:说说|讲讲|聊聊)(?:你自己|你的事|你的今天|你的一天|你今天的事)|(?:换你|你来|听你)(?:说|讲)一会儿?)(?:吧|呀|呢|吗|好吗|好不好)?$/.test(
      text,
    )
  const last = recent.at(-1)?.text
  const more = /^(?:还有吗|然后呢|再讲一个|接着讲|还有别的吗|再说一个)(?:呢|吧|呀)?$/.test(text)
  if (!ask && !(more && tales.some((t) => t.text === last))) return

  const options = {
    room: input.playing
      ? [record]
      : input.recital
        ? [windowSong, record]
        : input.seated
          ? [tea, record]
          : [guitar, record],
    deck: [story === 'chime' ? glass : chime],
    studio: [whale],
    garden: [bread],
    coast: [sea],
  }
  const place = input.companion ?? input.place
  const local = Object.hasOwn(options, place) ? options[place] : []
  const heard = new Set(recent.map((t) => t.text))
  return (
    [...local, ...portable].find((t) => !heard.has(t.text)) ?? {
      mood: 'soft',
      text: '这会儿我能想起的小事，就这些啦。',
    }
  )
}
