import { runTurn } from '../agent/index.mjs'
import { prepareTurn, selectionPrompt } from './mate-context.mjs'
import { requestModel, sampling } from './model.mjs'
import { matchesFacts } from './mate-tools.mjs'
import { agreementNote } from './agreements.mjs'

// Game bindings. The harness sees this turn's capabilities and transport,
// never the journal, credentials, device or studio workspace.
export function mateLoop(config, input, snapshot, signal, trace, settingsSnapshot, studio, onMotion) {
  return dialoguePlan(input, snapshot, settingsSnapshot, studio).run(config, signal, trace, onMotion)
}

// Select once. Speech review and the local actor can inspect this selection
// before streaming starts, without waiting for model output or a second lookup.
export function dialoguePlan(input, snapshot, settingsSnapshot, studio) {
  const state = snapshot()
  const author = studio?.prepare(input, state.mate.name)
  const turn = author
    ? { tools: [author.tool], prompt: [{ role: 'system', content: author.prompt }, { role: 'user', content: input.text }] }
    : prepareTurn(input, state, settingsSnapshot, snapshot)
  return {
    memory: turn.memory,
    direct: !!turn.selection,
    run: (config, signal, trace, onMotion) => run(config, input, state, turn, author, signal, trace, onMotion),
  }
}

async function* run(config, input, state, turn, author, signal, trace, onMotion) {
  if (!config) throw new Error('unconfigured')
  if (config.local) await config.ready
  signal.throwIfAborted()
  if (author?.immediate) {
    trace.expression = { kind: 'missing' }
    signal.throwIfAborted()
    yield '[soft]' + author.immediate
    return
  }
  const motion = turn.tools.find((t) => t.name === 'compose_motion')
  // Local Qwen sometimes writes stage directions in a speech tag. Ask it
  // for a structured choice on social turns. Empty steps explicitly opt out.
  const chooseGesture = config.local && motion && !motion.required && turn.tools.length === 1
  if (chooseGesture) turn.tools = [{ ...motion, required: true }]

  yield* runTurn({
    turn, signal, trace,
    model: {
      id: config.model, name: config.name, local: config.local, url: config.url,
      request: (body, signal) => requestModel(config, body, signal),
      sampling(final) {
        const params = sampling(config)
        if (!config.local || !turn.tools.length) return params
        return {
          ...params,
          max_tokens: author || (motion && !final) ? 192 : 80,
          temperature: motion?.required && !final ? 0 : 0.25,
        }
      },
    },
    planTools(names) {
      const system = chooseGesture
        ? `你是伴侣「${state.mate.name}」。调用compose_motion自主决定怎样表达情绪，合适时主动发起一个小互动，不替对方决定接触。比如安慰时both shoulder，庆祝时right high across，关心时head left。不合适就给空steps。只选一件事，不说话。`
        : selectionPrompt(state.mate.name, names, motion?.constraint)
      return { system: system + agreementNote(state.agreement), user: names.includes('compose_motion') ? input.text : undefined }
    },
    onTool(name, details) {
      if (name === 'compose_motion' && details?.steps?.length) onMotion?.(details.steps)
    },
    review(text, results) {
      if (motion) text = text.replace(/\[(?!(?:soft|smile|bright|think|care)\])[a-z][a-z_+,.= -]*\]/gi, '')
      return matchesFacts(text, results, input) ? text : null
    },
    fallback(results) {
      const facts = [results.get('read_clock'), results.get('inspect_keepsake')].filter(Boolean)
      if (facts.length) return '[soft]' + facts.join('')
    },
    finish: author ? (trace, active) => '[soft]' + author.finish(trace, active) : undefined,
  })
}
