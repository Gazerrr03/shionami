import { randomUUID } from 'node:crypto'
import { endsAgreement, isLaughChallenge, negotiate } from '../src/game/agreement.mjs'
import { withoutAddress } from '../src/game/mate.mjs'

export function validDialogue(value) {
  return typeof value?.id === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(value.id) &&
    Number.isSafeInteger(value.turn) && value.turn > 0
}

function key({ residentId, paired }, dialogue) {
  return [residentId, paired, dialogue.id].join('/')
}

export function createAgreements() {
  const sessions = new Map()
  const history = new WeakMap()
  const delivery = new WeakMap()

  function begin(host, input, name, busy = false) {
    const { dialogue } = input
    const id = key(host, dialogue)
    const last = sessions.get(id)
    if (last && dialogue.turn <= last.turn) return
    const ordinary = !input.held && !input.reference && !input.invite
    const text = withoutAddress(input.text, name, input.voice)
    const before = last?.facts ?? {}
    const stopped = ordinary && !!(before.active || before.pending || last?.receipt || last?.stopped) &&
      endsAgreement(text)
    if (busy && !stopped) return
    // New clients piggyback the previous fully presented turn. A journal
    // entry on its own proves generation, including after an interruption.
    if (last?.delivery && input.observation?.presentedTurn === last.turn)
      last.delivery.shown = true
    const facts = ordinary ? negotiate(before, 'player', text, dialogue.turn) : before
    const declined = !stopped && before.pending?.by === 'mate' && !facts.pending && facts.active === before.active
    const slot = { turn: dialogue.turn, facts, stopped }
    sessions.delete(id)
    sessions.set(id, slot)
    if (sessions.size > 32) sessions.delete(sessions.keys().next().value)
    const current = () => sessions.get(id) === slot
    let recorded = false
    return {
      stopped, declined, current,
      get facts() { return current() ? slot.facts : undefined },
      record(turn, fromModel) {
        if (recorded || !current()) return
        recorded = true
        if (input.observation) {
          slot.delivery = { shown: false }
          delivery.set(turn, slot.delivery)
        }
        const next = ordinary && (!stopped || facts.pending) && !declined && fromModel
          ? negotiate(facts, 'mate', turn.text, slot.turn)
          : facts
        if (before !== facts || facts !== next) history.set(turn, null)
        else if (facts.active || facts.pending) history.set(turn, facts)
        if (next === facts) return
        slot.receipt = randomUUID()
        slot.next = next
        return slot.receipt
      },
    }
  }

  function presented(host, dialogue, receipt) {
    const slot = sessions.get(key(host, dialogue))
    if (!slot?.receipt || slot.receipt !== receipt || slot.turn !== dialogue.turn) return false
    slot.facts = slot.next
    if (slot.delivery) slot.delivery.shown = true
    delete slot.receipt
    delete slot.next
    return true
  }

  function close(host, dialogue) {
    const id = key(host, dialogue)
    const slot = sessions.get(id)
    if (!slot || slot.turn > dialogue.turn) return false
    return sessions.delete(id)
  }

  function context(snapshot, round) {
    const facts = round?.facts
    return {
      ...snapshot,
      recent: snapshot.recent.filter(t => delivery.get(t)?.shown !== false && (!history.has(t) || history.get(t) === facts)),
      agreement: facts?.active || facts?.pending ? structuredClone(facts) : undefined,
      declinedAgreement: !!facts && round.declined,
    }
  }

  function active(host, dialogue) {
    return structuredClone(sessions.get(key(host, dialogue))?.facts.active ?? null)
  }

  return { begin, presented, active, close, context, clear: () => sessions.clear() }
}

function describe({ terms }) {
  if (terms.switch) return '结束当前局，换玩法' + (terms.activity ? '，另邀' + terms.activity : '')
  if (terms.activity) return [terms.activity, terms.rule].filter(Boolean).join('，')
  const player = terms.caller === 'player'
  return (player ? '玩家' : '你') + '说『' + terms.cue + '』，' + (player ? '你' : '玩家') + terms.response
}

export function agreementNote(agreement, offeredNow = false) {
  if (!agreement) return ''
  const { active, pending } = agreement
  const laugh = isLaughChallenge(agreement)
  return [
    '本次互动约定仅供对话参考，不新增权限，动作是否发生须另行确认。',
    active ? '双方已说定，当前只按「' + describe(active) + '」。' : '尚未开局。',
    pending && (pending.by === 'player' ? '玩家提出' : '你提出') + '「' + describe(pending) + '」，尚未生效。',
    active && laugh && '当前已约定玩憋笑，回应时尽量绷住不轻易笑出声，真忍不住再顺着自然反应。',
    offeredNow && '愿意就明确回应接受，不愿意就拒绝，有疑问先问清楚。',
  ].filter(Boolean).join('')
}
