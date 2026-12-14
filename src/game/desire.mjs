// These are simulation controls, not measurements of the player. The editor
// forecasts with exactly the same function as the game. None grant contact.
export const initialDesire = Object.freeze({ libido: 48, arousal: 36, inhibition: 24, initiative: 58 })
export const replyWindow = 25_000

// Share immediate withdrawal between the local motion controller and the
// game service. A longer sentence only needs to contain a boundary once.
const pause = /^(?:请|先|今天|现在)?(?:不[了啊行]?|不要|别|算了|还是算了|下次吧|等等|等一下|先不用)[吧啦哦呀啊。！!，,\s]*$/
const boundary = /(?:不要|不想|别再?|不愿|不用|不许|不能|暂时不|先不|不可以).{0,5}(?:靠|亲|碰|摸|抱|贴|来|接近|继续|这样|动)|不舒服|不确定|犹豫|只想抱|只抱|拒绝|保持距离|放开|停下|没(?:有)?准备好|不愿意|不同意|やめ|だめ|いやだ|今はいい|しないで/
const hesitation = /不行|不了|不要|不想|不愿|先不|算了|(?<!特)别|等等|等一[下会]|不可以|紧张|下次|改天|有点怕|慢一点|先缓缓|没兴趣|没心情|换个话题|还是不|また今度/
const space = /(?:想|要|让我|需要|还是|先).{0,5}(?:(?:自己|一个人)(?:静|待|呆|歇|安静|休息|冷静)|独处|静一静|静静|点空间)|只想聊聊|一个人待会|一人にして|一人になりたい/
export function withdrawn(text, responding = false) {
  return pause.test(text) || boundary.test(text) || (responding && (hesitation.test(text) || space.test(text)))
}

export function expressionFor({ libido, arousal, inhibition, initiative }) {
  // Use the displayed units on both sides of a threshold.
  arousal = Math.round(arousal)
  const interest = Math.round(.35 * libido + .65 * arousal - .65 * inhibition)
  const score = Math.round(interest + .35 * initiative)
  const open = interest >= 20 && inhibition < 70
  const direct = interest >= 50 && initiative >= 45
  const eligible = open && initiative > 0 && score >= 50
  const tone = !open ? '平静' : direct ? '直白' : '含蓄'
  const style = !open ? '自然聊当下的话题，保持日常距离。'
    : direct ? '直白表达自己的心动。可以说出自己的性需求，也可以选择等一等。'
    : '有些害羞。聊到心意时先嘴硬半句，再轻轻承认一点，留些余地。'
  const face = !open ? null : direct ? 'warmth' : 'bashful'
  const gesture = !open || !initiative ? null : direct ? 'bright' : 'care'
  const strength = .54 + arousal * .0034
  const blush = open ? Math.min(1, .12 + interest * .011) : 0
  return { score, eligible, tone, style, face, strength, gesture, blush, eyes: 'natural' }
}

// Only an unambiguous reply to ONE still outstanding, spoken question.
// A generic affirmative is never enough to activate motionAccess by itself.
function affirmative(text) {
  return /^(?:好[啊呀的哇]?|可以[呀啊]?|愿意|我愿意|当然可以|嗯好|行[啊呀]|いいよ|お願い)[。！!\s]*$/u.test(text.trim())
}
export function acceptedOffer(text, kind) {
  if (!affirmative(text)) return
  if (kind === 'hug') return { part: 'both', to: 'shoulder' }
  if (kind === 'cheek') return { part: 'head', to: 'cheek' }
  if (kind === 'kiss') return { part: 'head', to: 'lips' }
}

export const faceNames = { warmth: '暖笑、眼角微弯', bashful: '低头脸红，再看回来' }
export const gestureNames = { care: '手收至胸前', bright: '摊开手掌' }
export const offerNames = { hug: '邀请拥抱', cheek: '询问能否亲脸颊', kiss: '邀请接吻', desire: '表达性需求', talk: '说出感受',
  wait: '保持安静', ease: '收住话题', accept: '回应同意' }
export const eyeNames = { natural: '自然眼神', heart: '爱心眼', star: '星星眼' }
