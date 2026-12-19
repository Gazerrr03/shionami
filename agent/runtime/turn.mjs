import { runPi } from '../adapters/pi.mjs'

const maxSteps = 3
const maxTools = 2

// One run owns its budget, pending calls, results and lifetime. Only the
// reply stream leaves here. A tool result is not a delivered action.
export async function* runTurn({
  turn, model, signal, trace = { steps: 0, tools: [] },
  planTools = () => ({ system: turn.selection }), onTool, review, fallback, finish,
}) {
  const { tools } = turn
  let steps = 0
  let complete = false
  const used = new Set()
  const results = new Map()
  const outstanding = () => tools.filter((t) => t.required && !used.has(t.name)).map((t) => t.name)
  const stop = new AbortController()
  const active = AbortSignal.any([signal, stop.signal, AbortSignal.timeout(30000)])

  const control = {
    plan() {
      const required = outstanding()
      if (!finish && required.length) return planTools(required)
    },
    nextStep() {
      trace.steps = ++steps
      return { required: outstanding(), final: steps >= maxSteps || used.size === tools.length }
    },
    allow(name) {
      if (active.aborted || steps >= maxSteps || used.size >= maxTools || used.has(name)) return false
      used.add(name)
      return true
    },
    done() {
      return !!finish || active.aborted || steps >= maxSteps || !tools.length
    },
  }

  try {
    active.throwIfAborted()
    for await (const event of runPi(turn, model, active, control)) {
      active.throwIfAborted()
      if (event.type === 'tool') {
        const known = tools.some((t) => t.name === event.name)
        const skipped = event.details?.skipped
        trace.tools.push({ name: known ? event.name : 'unknown', ok: event.ok, ...(skipped && { skipped: true }) })
        if (known && event.ok) {
          results.set(event.name, event.text)
          onTool?.(event.name, event.details)
        }
      }
      // A plan may contain text before the first tool call. Buffer tool
      // rounds until we have a final reply that passes the host's checks.
      if (event.type === 'delta' && !tools.length) yield event.text
      if (event.type !== 'reply') continue
      complete = event.complete
      if (finish) break
      if (tools.length) {
        if (outstanding().length || !event.complete) break
        const text = review ? review(event.text, results) : event.text
        if (!text || /<\/?(?:think|tool_call|function)\b/i.test(text)) break
        yield text
      }
      return
    }
    active.throwIfAborted()
    if (finish) {
      yield finish(trace, active)
      return
    }
    trace.fallback = true
    yield fallback?.(results) ?? '[think]这次没能确认。'
  } finally {
    // The consumer can stop early, e.g. after a speech length limit.
    if (!complete) trace.incomplete = true
    stop.abort()
  }
}
