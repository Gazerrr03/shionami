import { withoutAddress } from './mate.mjs'
import items from './curios.json' with { type: 'json' }

// A conversation can reference a known prop, never a live camera image.
// Recompute its description from the current story each time.
export function identify(id, story) {
  if (typeof id !== 'string' || !Object.hasOwn(items, id)) return
  const [name, line] = items[id]
  if (id === 'glass' && story === 'bag') return { name, text: '我们刚捡的海玻璃，暂时放在鲸鱼包上。' }
  if ((id === 'chime' || id === 'glass') && story === 'chime')
    return { name, text: '风铃下面那颗海玻璃，是我们一起在海边捡的。' }
  return { name, text: line }
}

export function pointingQuestion(text, name, voice = false) {
  const plain = withoutAddress(text, name, voice).replace(/[\s，,。！？!?、]/g, '')
  return /^(?:你|请问|你看|看看|快看|看一下|能告诉我|知道|猜猜)*(?:[这那](?:个|颗|只|件|把|支|辆|里|个东西)?|我指的(?:这个|那个)?|你刚看(?:的|到的))(?:是啥|是什么(?:东西)?|叫(?:做)?什么(?:名字)?|有什么故事|有没有故事|你认识|有名字|是干什么的|是做什么用的|是干嘛的)(?:啊|呢|吗|嘛|呀|来着)?$/.test(
    plain,
  )
}
