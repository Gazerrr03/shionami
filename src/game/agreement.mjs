// Recognize direct agreements and exits for interactive challenges without
// guessing from reported quotes or joke content.
const ending = /[。.!！~～\s]+$/
const reported = /转述|比如|例如|假如|如果|要是|据说|听说|昨天|上次|之前|明天|下次|曾经|(?:朋友|别人|[他她])(?:说|提议|建议|觉得)|说过|开玩笑|不是说|并非|其实不|没说/
const exit = /^(?:那|我们|咱们|我|请|你|先|现在){0,4}(?:停(?:下|一下|一停|下来|止)?|不玩了|不想(?:继续)?玩了?|别玩了|不比了|退出(?:这局|游戏)?|结束(?:这局|游戏|挑战)|这局结束|到此为止|别笑我)(?:了|吧|啦|啊)?$/
const revoke = /^(?:(?:取消|撤销)(?:这个|这次|我们的)?(?:约定|暗号|游戏|挑战)|(?:这个)?(?:暗号|约定)(?:取消|作废|撤销|不用了))(?:了|吧)?$/

const preface = /^(?:好[吧的啦啊呀]?|行[啊吧]?|那好|对不起|抱歉|算了|嗯)[，,。！!]?\s*/
const finishGame = /^(?:那|我们|咱们|我|现在|就|先){0,4}(?:这[把局轮]|这场比赛|这[个次]挑战|憋笑(?:挑战|游戏)?|比谁先笑)?(?:就|先|咱们|我们){0,3}(?:到这[里儿]?|到此为止|结束|收工|打住|不玩了|不比了|不(?:玩|再)?憋笑了|不比谁先笑了|别再比了)(?:了|吧|啦|啊){0,2}$/
const split = /[，,。！!；;]\s*/
export function endsAgreement(text) {
  const line = text.trim().replace(ending, '').replace(preface, '')
  const [first] = line.split(split)
  return exit.test(first) || finishGame.test(first) || revoke.test(first) || /^(?:先)?停(?:一下)?我是认真的/.test(line)
}

const yes = /^(?:嗯嗯?)?(?:好[的啊呀吧哇啦]?|行[啊呀吧]?|可以[啊呀的]?|没问题|当然可以|我?也?同意|我答应你?|我愿意|成交|说定了|就这么定了?|就按(?:这个|你说的|新规则|这个规则)(?:来|办|玩|算)?|来吧|开始吧)$/
const ready = /^(?:那|我们|你|我|先){0,3}(?:开始吧?|准备好了|来吧?|讲吧?|说吧?)$/
const no = /^(?:我|那|还是|先){0,3}(?:不(?:好|行|要|同意|愿意|想玩|想比|想改|改了?|接受|玩|比)|拒绝|算了|不了|别改了?|按原来的|照旧)(?:了|吧|啦|哦|啊)?$/
const mateAccept = /陪(?:陪)?(?:你)?玩|奉陪|玩(?:一局|一下|一次|个.*挑战)|试试看|接招|(?:赶紧)?开始吧?|来吧|我?同意|我?答应(?:你|一次|了|啦|吧|好了)?|好[吧的呀]好[吧的呀]|就这么定|来比比|没问题/
const mateDecline = /不同意|不答应|我拒绝|不想玩|不想比|不陪你|别玩了|不玩这个/
const uncertain = /还没|没答应|没同意|未必|不一定|不代表|的话|才答应|才同意|[「“"」”]/
const decision = /^我?(不?)同意(?:你提的|刚才的|这个)(?:规则|提议|改法|玩法|约定)$/
const ask = /[，,]?(?:好不好|要不要|行不行|可以吗|怎么样|好吗|行吗|好么|吧|呢|呀|啊)?[?？]?$/
const lead = /^(?:那|不如|要不要|要不|我们|咱们|一起){0,4}/
const switchGame = /^(?:就|再)?(?:换(?:一?个|种|一种)?(?:新?玩法|游戏|挑战|花样)|换着玩|玩点别的|换一个)$/
const refuseChange = /不同意|不答应|拒绝|不(?:想|愿意|要)?换|别换|继续(?:玩|比)|接着(?:玩|比)|照旧/
const stroll = /^(?:那|不如|要不|要不要|想不想|能不能|可以|我们|咱们|一起|陪我|我陪你|去|到|出去|出门|海边|下楼|改去|换成|沿着海边|陪你){0,8}(?:散散?步|散个步|走走|走一走|溜达一圈)(?:吧|吗|好吗|好不好|怎么样|可以吗|呀|啊)?[？?]?$/
const challenge = /^(?:来|玩|试试)?(比(?:一比|比)?(?:看)?谁[\p{L}\d]{2,18}|谁先?[\p{L}\d]{1,14}算?[输赢]|谁先[\p{L}\d]{1,12}谁[输赢])$/u
const named = /^(?:来玩|玩|来|试试)?(?:一?个|一局|一下)?([\p{L}\d]{1,12}(?:挑战|比赛|游戏))$/u
const laughRule = /^(?:我给你讲笑话|无论我说什么|接下来(?:我说话)?)[，,]?(?:你|你都)?(?:不许笑|不能笑|忍住别笑|忍住不笑|憋住不笑)$/
const signal = /^(?:约定|说好了|暗号是|约个暗号)?[：:，,]?([我你])(?:说到|说出|喊到|喊|说)[「“"]?([\p{L}\d]{1,12}?)[」”"]?(?:的?时候)?[，,]?([你我])就([\p{L}\d]{1,18})$/u
const revision = /^(?:把[「“"]?([\p{L}\d]{1,24}算(?:输|赢)?)[」”"]?|把?规则|这次|现在)?(?:改成|改为|换成|换为|改一下[，,]|就)?[「“"]?([\p{L}\d]{1,22}(?:就|才)算(?:输|赢)?)[」”"]?$/u
const newCue = /^(?:把|这次)?(?:暗号|口令)(?:改成|改为|换成|换为)[「“"]?([\p{L}\d]{1,12})[」”"]?$/u

function termsFor(line, speaker, pending, active) {
  const offer = line.replace(lead, '').replace(ask, '')
  if (/不想|不要|不玩|不同意|不愿|不改|不比|拒绝|提议过|建议过|没同意|还是|吗$|了没$/.test(offer)) return
  const pair = offer.match(signal)
  if (pair && pair[1] !== pair[3]) {
    const caller = pair[1] === '我' ? speaker : speaker === 'mate' ? 'player' : 'mate'
    return { caller, cue: pair[2], response: pair[4] }
  }
  if (laughRule.test(offer)) {
    return { activity: '憋笑挑战', rule: '你笑出来就算输' }
  }
  const [title, rule, ...extra] = offer.split(/[，,。]/)
  const name = title.replace(/吧$/, '')
  const game = name.match(challenge) ?? name.match(named)
  if (game && !extra.length && (!rule || /^(?:你|我|谁)?[\p{L}\d]{2,24}算(?:输|赢)?$/u.test(rule)))
    return { activity: game[1], rule }
  const prior = pending?.terms.switch ? active?.terms : pending?.terms ?? active?.terms
  if (prior?.activity) {
    const edit = offer.match(revision)
    if (!edit || /改成|换成|才算.+算|就算.+算/.test(edit[2])) return
    const base = edit[1] && edit[1] !== prior.rule ? active?.terms : prior
    if (base && (!edit[1] || edit[1] === base.rule)) return { activity: base.activity, rule: edit[2] }
  }
  if (prior?.cue) {
    const cue = offer.match(newCue)?.[1]
    if (cue) return { ...prior, cue }
  }
}

function repeats(terms, prior) {
  if (terms?.activity) return terms.activity === prior.activity && (!terms.rule || terms.rule === prior.rule)
  return terms && terms.caller === prior.caller && terms.cue === prior.cue && terms.response === prior.response
}

export function isLaughChallenge(agreement) {
  const text = [agreement?.active?.terms?.activity, agreement?.active?.terms?.rule].filter(Boolean).join(' ')
  return /憋笑|不许笑|不能笑|先笑|别笑|逗.*笑/.test(text)
}

// A question echo or a later hypothetical should not erase a separate,
// unambiguous acceptance. Never extract consent from a conditional or quote.
function acceptsOffer(line) {
  if (uncertain.test(line) || mateDecline.test(line)) return false
  for (const sentence of line.split(/(?<=[。！？!?])/)) {
    if (reported.test(sentence)) return false
    if (/[？?]$/.test(sentence)) continue
    if (mateAccept.test(sentence) || sentence.split(/[，,。！!…]/).some(part => yes.test(part.trim()))) return true
  }
  return false
}

const refuseWalk = /不(?:想|愿意|去|走|散步)|拒绝/
function acceptWalk(pending, speaker, turn) {
  return { active: { ...pending, terms: { activity: '散步' }, acceptedBy: speaker, acceptedTurn: turn } }
}

function resolveSwitch(current, speaker, turn, { line, explicit, reply, change, parts, walk }) {
  const { active, pending } = current
  if (reported.test(line) || uncertain.test(line)) return current
  const first = line.split(split)[0]
  if (explicit?.[1] || (reply && (refuseChange.test(line) || no.test(first)))) return { active }
  const confirmation = yes.test(first) || /^我?同意换/.test(line) ||
    (change && !/要不|不如/.test(first))
  if (!explicit && !(reply && confirmation && !/[?？]/.test(first))) return current

  // A switch retires the current game. A second invitation still needs
  // an answer from the other person, even if it arrived in the same turn.
  if (pending.terms.activity) {
    if (refuseWalk.test(line)) return {}
    if (walk && !/[?？]/.test(line)) return acceptWalk(pending, speaker, turn)
    return { pending: { ...pending, terms: { activity: pending.terms.activity } } }
  }
  const next = walk ? { activity: '散步' } : termsFor(parts.slice(change ? 1 : 0).join('，'), speaker)
  return next ? { pending: { terms: next, by: speaker, turn } } : {}
}

export function negotiate(current, speaker, text, turn) {
  const { active, pending } = current
  const line = text.trim().replace(ending, '')
  const incomplete = /(?:[,，、…]|\.{2,})\s*$/.test(text)
  const parts = line.replace(preface, '').split(split)
  const walk = parts.some(part => stroll.test(part))
  const other = pending && pending.by !== speaker
  const reply = other && pending.turn === (speaker === 'mate' ? turn : turn - 1)
  const walkReply = reply && pending.terms.activity === '散步'
  if (endsAgreement(text)) {
    if (!active && !pending) return current
    // Exiting is unilateral. A second invitation in the same breath is not.
    if (walkReply && !incomplete && !reported.test(line) && !uncertain.test(line)) {
      if (refuseWalk.test(line)) return {}
      if (walk && !/[?？]/.test(line)) return acceptWalk(pending, speaker, turn)
      if (!active && yes.test(line.split(split)[0])) return current
    }
    return walk && !incomplete && !reported.test(line)
      ? { pending: { terms: { activity: '散步' }, by: speaker, turn } } : {}
  }
  if (incomplete) return current
  if (!line || line.length > 200) return current
  const mateAgrees = reply && speaker === 'mate' && acceptsOffer(line)
  if (reported.test(line) && !mateAgrees) return current
  const explicit = other && line.match(decision)
  const clauses = line.split(split)
  const first = clauses[0]
  const rest = clauses.slice(1)
  const asksBack = /[?？]\s*$/.test(line) || (speaker !== 'mate' && /[?？]/.test(line))
  const direct = reply && !asksBack
  const change = switchGame.test(parts[0].replace(lead, '').replace(ask, ''))
  if (pending?.terms.switch && other)
    return resolveSwitch(current, speaker, turn, { line, explicit, reply, change, parts, walk })
  if (change) {
    if (!active || reported.test(line) || uncertain.test(line)) return current
    return { active, pending: { terms: walk ? { switch: true, activity: '散步' } : { switch: true }, by: speaker, turn } }
  }
  if (walkReply) {
    if (reported.test(line) || uncertain.test(line)) return current
    if (refuseWalk.test(line)) return { active }
    if (walk && direct) return acceptWalk(pending, speaker, turn)
    if (rest.length || asksBack) return current
  }
  if (reply && speaker === 'mate' && yes.test(first) && mateDecline.test(line)) return current
  if (explicit?.[1] || (direct && (no.test(first) || (speaker === 'mate' && mateDecline.test(line))))) return { active }
  const agrees = mateAgrees || (direct && speaker !== 'mate' && yes.test(first))
  const tail = rest.join('，')
  const proposal = agrees && tail ? tail : line
  const terms = termsFor(proposal, speaker, pending, active)
  if (agrees && terms && !repeats(terms, pending.terms))
    return { active, pending: { terms, by: speaker, turn } }
  if (explicit || (agrees && (!rest.length || speaker === 'mate' || yes.test(tail) || ready.test(tail) || repeats(terms, pending.terms))))
    return { active: { ...pending, acceptedBy: speaker, acceptedTurn: turn } }
  if (terms) return { active, pending: { terms, by: speaker, turn } }
  return current
}
