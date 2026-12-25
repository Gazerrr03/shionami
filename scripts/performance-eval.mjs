import { cpus, release, totalmem } from 'node:os'
import { pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'
import { performanceCases } from '../tests/fixtures/performance-contexts.mjs'
import { withQwen } from './performance-qwen.mjs'

// A held reaction can linger. This measures the instruction, not rendered frames.
export function assess({ input, expected }, decision) {
  const { action, name, intensity } = decision
  const last = input.lastPlayed
  const matches = (choice) => choice.action === action && choice.name === name
  const forbidden = expected.forbid.some(matches)
  const tooStrong = action === 'start' && intensity === 'normal' && expected.maxIntensity === 'subtle'
  const falseTrigger = tooStrong || forbidden
  // Keep action and intensity separate. A fitting but exaggerated response
  // breaches the intensity cap without missing the moment altogether.
  const review = action !== 'hold' && !forbidden && !expected.allow.some(matches)
  const repeat = action === 'start' && name === last?.name
  const interrupt = input.event === 'interrupt' && last?.state === 'active'
  return {
    falseTrigger,
    forbidden,
    tooStrong,
    important: !expected.allowHold,
    missed: !expected.allowHold && (action === 'hold' || forbidden),
    review,
    previous: !!last,
    repeat,
    interrupt,
    residual: interrupt && (action === 'hold' || action === 'continue' || repeat),
  }
}

function distribution(values) {
  if (!values.length) return null
  if (values.some((x) => !Number.isFinite(x) || x < 0)) throw Error('invalid latency')
  values.sort((a, b) => a - b)
  const n = values.length
  const rank = (p) => values[Math.ceil(p * n) - 1]
  return { n, min: values[0], p50: rank(0.5), p95: rank(0.95), max: values.at(-1) }
}

export function summarize(rows) {
  const byId = new Map(rows.map((row) => [row.id, row]))
  if (byId.size !== rows.length || rows.length !== performanceCases.length)
    throw Error('need exactly one result per case')
  const grades = performanceCases.map((sample) => {
    const row = byId.get(sample.id)
    if (!row) throw Error('missing ' + sample.id)
    if (row.firstAudioMs != null && sample.input.speaker !== 'mate')
      throw Error('first audio requires a spoken Mate line')
    return assess(sample, row.decision)
  })
  const count = (flag) => grades.filter((g) => g[flag]).length
  const times = (read) => distribution(rows.map(read).filter((value) => value != null))
  return {
    cases: rows.length,
    falseTriggers: count('falseTrigger'),
    forbidden: count('forbidden'),
    tooStrong: count('tooStrong'),
    important: count('important'),
    missed: count('missed'),
    review: count('review'),
    importantReview: grades.filter((g) => g.important && g.review).length,
    previous: count('previous'),
    repeats: count('repeat'),
    interruptions: count('interrupt'),
    residual: count('residual'),
    fallbacks: rows.filter((row) => row.failure).length,
    decisionMs: times((r) => r.decisionMs),
    includingFallbackMs: times((r) => r.decisionMs ?? r.fallbackMs),
    firstAudioMs: times((r) => r.firstAudioMs),
    blind: null,
  }
}

function normalize({ action, name, intensity }, input) {
  if (action === 'hold') return { action }
  if ((action === 'stop' || action === 'continue') && input.lastPlayed?.state === 'active')
    return { action }
  if (
    action === 'start' &&
    typeof name === 'string' &&
    name.trim() &&
    ['subtle', 'normal'].includes(intensity)
  )
    return { action, name, intensity }
  throw Error('invalid decision')
}

// Only the visible snapshot crosses the candidate boundary. Keep measurements and
// labels on this side. A failed performance must never discard the spoken line.
export async function replay(decide, { timeoutMs = 5000 } = {}) {
  const rows = []
  for (const { id, input } of performanceCases) {
    const controller = new AbortController()
    const snapshot = structuredClone(input)
    const start = performance.now()
    const deadline = start + timeoutMs
    let timer
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(() => {
        reject(Error('timeout'))
        controller.abort()
      }, timeoutMs)
    })
    const elapsed = () => +(performance.now() - start).toFixed(3)
    try {
      const result = await Promise.race([decide(snapshot, controller.signal), timeout])
      // A synchronous judge can starve the timer. A cancelled one may
      // resolve inside its abort handler. Neither reply is still valid.
      if (controller.signal.aborted || performance.now() >= deadline) {
        controller.abort()
        throw Error('timeout')
      }
      const decision = normalize(result, input)
      rows.push({ id, decision, decisionMs: elapsed() })
    } catch {
      const stop = input.event === 'interrupt' && input.lastPlayed?.state === 'active'
      rows.push({
        id,
        decision: { action: stop ? 'stop' : 'hold' },
        failure: controller.signal.aborted ? 'timeout' : 'unavailable-or-invalid',
        fallbackMs: elapsed(),
      })
    } finally {
      clearTimeout(timer)
    }
  }
  return rows
}

export function compare(extra = {}) {
  if (Object.hasOwn(extra, 'silence') || Object.hasOwn(extra, 'fiveTag'))
    throw Error('fixed controls cannot be replaced')
  const baseline = (key) =>
    performanceCases.map(({ id, baselines }) => ({ id, decision: { ...baselines[key] } }))
  const runs = { silence: baseline('silence'), fiveTag: baseline('fiveTag'), ...extra }
  const summary = {}
  const cases = performanceCases.map(({ id }) => ({ id, results: {} }))
  for (const [name, rows] of Object.entries(runs)) {
    summary[name] = summarize(rows)
    const byId = new Map(rows.map(({ id, ...result }) => [id, result]))
    for (const item of cases) item.results[name] = byId.get(item.id)
  }
  return { summary, cases }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values } = parseArgs({ options: { 'llama-dir': { type: 'string' } } })
  const device = {
    cpu: cpus()[0]?.model,
    ramGiB: Math.round(totalmem() / 2 ** 30),
    os: [process.platform, process.arch, release()].join(' '),
    node: process.version,
  }
  const metadata = { device, data: 'synthetic only', qwen: null, Jev: null, cloud: null }
  const extra = {}
  if (values['llama-dir']) {
    try {
      await withQwen(values['llama-dir'], async (judges, version) => {
        metadata.qwen = { ...version, transport: 'loopback', timeoutMs: 5000 }
        for (const [name, decide] of Object.entries(judges))
          extra[name] = await replay(decide, { timeoutMs: metadata.qwen.timeoutMs })
      })
    } catch {
      console.error('Local Qwen unavailable. Reporting the fixed controls only.')
      process.exitCode = 1
    }
  }
  const { summary, cases } = compare(extra)
  for (const record of [{ metadata }, { summary }, ...cases]) console.log(JSON.stringify(record))
}
