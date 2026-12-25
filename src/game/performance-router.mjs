import { checkSkill, performanceTake } from './performance.mjs'
import { intentKey, repertoire } from './expression-library.mjs'

// Local evidence only. The acting library supplies all positive cues.
// These shared exclusions are conservative, never positive triggers.
const stop = /安静|别说|别演|别动|别笑|不要笑|不要动|不要表情|先让我说完|等一下|别提了/
const quotation = /[“”「」『』"]|(?:他|她|别人|朋友|同事)(?:们)?(?:对我)?说|原话|转述|举个例子|假如|反话|讽刺|才怪/
const sensitive = /难过|难受|崩溃|伤心|去世|离世|受伤|分手|委屈|失业|失去|生病|痛苦|哭了/
const correction = /说错|记错|没记住|并非|搞错|记不清|才不是|(?:没|未|并不|不是|不再|不太|不).{0,4}(?:开心|可爱|好看|漂亮|喜欢|记得|成功|通过|录取|考上|做到了|好消息|拿到|搞定|落选)/
const uncertain = /如果|或许|也许|好像|可能|不确定|不知道|难道|吗[？?。！!]*$|[?？]/
// Check the entire utterance before taking its final clause. A later
// “结果” cannot lift an instruction to stay quiet or end a quotation.
export function skipListening(text) {
  return stop.test(text) || quotation.test(text) || sensitive.test(text) || uncertain.test(text)
}

const normalize = s => s.normalize('NFKC').replace(/[\p{P}\s]/gu, '').toLowerCase()
const skip = (action, reason) => ({ action, reason })

function match(cues, example, text) {
  let best = 0
  for (const phrase of [...cues, example]) {
    const clue = normalize(phrase)
    if (clue.length < 2) continue
    if (text.includes(clue)) return 1
    if (clue.length < 5) continue
    const pairs = new Set()
    for (let i = 1; i < clue.length; i++) pairs.add(clue.slice(i - 1, i + 1))
    let hits = 0
    for (const p of pairs) if (text.includes(p)) hits++
    if (hits >= 3) best = Math.max(best, hits / pairs.size)
  }
  return best
}

// Same speaker/history format as the synthetic playback set. Use the final
// presented clause. Never pass an LLM's proposed mood as a decision.
export function routePerformance(input, approved = repertoire()) {
  const { speaker, history = [], text, place, lastPlayed, event, mood, ageMs = 0 } = input
  if (event === 'interrupt' || event === 'quiet') return skip('release', 'interrupted')
  if (lastPlayed?.state === 'active' && lastPlayed.id &&
      !approved.some(s => s?.status === 'live' && s.id === lastPlayed.id && s.version === lastPlayed.version))
    return skip('release', 'withdrawn')
  if (event === 'pause') return skip('hold', 'pause')
  if (!Number.isFinite(ageMs) || ageMs < 0 || ageMs > 240) return skip('none', 'expired')
  const listening = speaker === 'user'
  if ((!listening && speaker !== 'mate') || !text || !text.trim()) return skip('none', 'missing-context')
  const previous = history.at(-1)
  const user = listening ? text : previous?.speaker === 'user' ? previous.text : ''
  const reply = listening ? '' : text
  if (!user) return skip('none', 'missing-context')
  const both = user + '。' + reply
  const denied = correction.test(both)
  if (stop.test(both) || (denied && !listening)) return skip('release', 'boundary')
  if (quotation.test(both) || (listening && quotation.test(previous?.text ?? '')))
    return skip('none', 'quoted')
  if (listening && uncertain.test(user))
    return skip('none', 'uncertain')
  if (mood === 'care' || sensitive.test(both)) return skip('release', 'sensitive')

  const options = []
  let refusal = 'no-match'
  const question = normalize(user), line = normalize(reply)
  for (const skill of approved) {
    if (skill?.status !== 'live' || skill.speaker !== (listening ? 'listener' : 'mate')) continue
    try { checkSkill(skill) } catch { refusal = 'invalid-score'; continue }
    // A negative phrase can only select an explicit negative example.
    // Never treat a substring in “没被录取了” as evidence for “录取了”.
    if (denied && !skill.user.some(c => correction.test(c) && question.includes(normalize(c)))) continue
    if (skill.avoid.some(cue => normalize(both).includes(normalize(cue)))) {
      refusal = 'counterexample'
      continue
    }
    const directed = match(skill.user, skill.example[0], question)
    const spoken = listening ? 1 : match(skill.reply, skill.example[1], line)
    const confidence = Math.min(directed, spoken)
    if (confidence >= .75) options.push({ skill, confidence })
    else if (confidence > 0) refusal = 'low-confidence'
  }
  options.sort((a,b) => b.confidence - a.confidence)
  if (!options.length) return denied ? skip('release','boundary') : skip('none', refusal)
  const { skill, confidence } = options[0]
  if (options[1]?.confidence === confidence) return skip('none', 'ambiguous')
  if (lastPlayed?.state === 'active') return skip('hold', 'already-playing')
  if (lastPlayed && (lastPlayed.id === skill.id ||
      (lastPlayed.name && intentKey(lastPlayed.name) === intentKey(skill.intent))) &&
      (lastPlayed.ageMs ?? 0) < 6000) return skip('hold', 'recent-repeat')

  const energy = listening ? .15 : .28 + (/[！!]/.test(both) ? .23 : 0) +
    (mood === 'bright' ? .21 : 0) + (place === 'coast' || place === 'deck' ? .09 : 0)
  const between = ([a,b], u) => a + (b-a) * u
  const take = performanceTake(skill, between(skill.strength,energy),
    between(skill.duration,Math.min(1, .21 + text.length / 26)))
  return { action: 'play', reason: listening ? 'listener-cue' : 'both-speakers', confidence, ...take }
}
