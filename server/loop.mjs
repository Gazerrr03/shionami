import { agentLoop } from '@earendil-works/pi-agent-core'
import { stream } from '@earendil-works/pi-ai/api/openai-completions'
import { prepareTurn, selectionPrompt } from './mate-context.mjs'
import { requestModel, sampling } from './model.mjs'
import { matchesFacts } from './mate-tools.mjs'

function piModel(config) {
  return {
    api: 'openai-completions',
    provider: config.local ? 'llama.cpp' : 'deepseek',
    id: config.model,
    name: config.name,
    baseUrl: config.url.replace(/\/chat\/completions$/, ''),
    reasoning: false,
    input: ['text'],
    cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
    contextWindow: 4096,
    maxTokens: 160,
    compat: { maxTokensField: 'max_tokens', supportsStore: false, supportsUsageInStreaming: false },
  }
}

function transcript(prompt, model) {
  return prompt.map(({ role, content }) =>
    role === 'assistant'
      ? {
          role,
          content: [{ type: 'text', text: content }],
          provider: model.provider,
          api: model.api,
          model: model.id,
          stopReason: 'stop',
          timestamp: 0,
        }
      : { role, content, timestamp: Date.now() },
  )
}

// One run belongs to one /talk request. Only the final words are fed to the
// normal speech pipeline. The Pi transcript disappears when the run ends.
export async function* mateLoop(config, input, snapshot, signal, trace, settingsSnapshot, studio, onMotion) {
  if (!config) throw new Error('unconfigured')
  if (config.local) await config.ready
  const state = snapshot()
  const author = studio?.prepare(input, state.mate.name)
  if (author?.immediate) {
    trace.expression = {kind:'missing'}
    signal.throwIfAborted()
    yield '[soft]' + author.immediate
    return
  }
  const { tools, prompt } = author
    ? { tools: [author.tool], prompt: [{ role:'system', content:author.prompt }, { role:'user', content:input.text }] }
    : prepareTurn(input, state, settingsSnapshot, snapshot)
  const model = piModel(config)
  const history = transcript(prompt, model)
  const user = history.pop()
  const used = new Set()
  const motion = tools.find(t => t.name === 'compose_motion')
  // Local Qwen sometimes writes stage directions in a speech tag. Ask it
  // for a structured choice on social turns. Empty steps explicitly opt out.
  const chooseGesture = config.local && motion && !motion.required && tools.length === 1
  const results = new Map()
  const outstanding = () => tools.filter((t) => (t.required || chooseGesture && t === motion) && !used.has(t.name))
  const stop = new AbortController()
  const active = AbortSignal.any([signal, stop.signal, AbortSignal.timeout(30000)])
  let failure
  const settings = {
    model,
    // Selecting a required tool and speaking are different tasks. In particular
    // the little local model may start acting out a reply if given mood tags
    // before it has made a mandatory query. Keep the original SP for delivery.
    transformContext(history) {
      if (author) return history
      const names = outstanding().map((t) => t.name)
      if (!names.length) return history
      const content = chooseGesture
        ? `你是伴侣「${state.mate.name}」。调用compose_motion自主决定怎样表达情绪，合适时主动发起一个小互动，不替对方决定接触。比如安慰时both shoulder，庆祝时right high across，关心时head left。不合适就给空steps。只选一件事，不说话。`
        : selectionPrompt(state.mate.name, names, motion?.constraint)
      if (names.includes('compose_motion')) {
        // Keep the reply-language cue out of planning. The original history
        // (including speech language) is restored for the final answer.
        const latest = history.findLastIndex(m => m.role === 'user')
        return history.map((m, index) => index === 0 ? { ...m, content } :
          index === latest ? { ...m, content: input.text } : m)
      }
      return [{ ...history[0], content }, ...history.slice(1)]
    },
    convertToLlm: (messages) => messages,
    toolExecution: 'sequential',
    beforeToolCall({ toolCall }) {
      if (active.aborted || trace.steps > 2 || used.size >= 2 || used.has(toolCall.name))
        return { block: true, reason: '本轮不能重复执行。仅根据已有结果回答。' }
      used.add(toolCall.name)
    },
    finishTurn({ toolResults }) {
      if (author) return { action: 'end' }
      if (active.aborted || trace.steps >= 3 || !tools.length || toolResults.some((r) => r.isError))
        return { action: 'end' }
    },
  }
  function respond(model, context, { signal }) {
    trace.steps++
    const needed = outstanding()
    const final = trace.steps >= 3 || used.size === tools.length
    let toolChoice
    if (tools.length && final) toolChoice = 'none'
    else if (needed.length === 1 && tools.length > 1)
      toolChoice = { type: 'function', function: { name: needed[0].name } }
    else if (needed.length) toolChoice = 'required'
    return stream(model, context, {
      signal,
      apiKey: config.key,
      maxRetries: 0,
      toolChoice,
      onPayload: (body) => ({
        ...body,
        ...sampling(config),
        ...(config.local && { stop: ['</think>'], chat_template_kwargs: { enable_thinking: false } }),
        ...(config.local && tools.length && { max_tokens: author || (motion && !final) ? 192 : 80,
          temperature: motion?.required && !final ? 0 : 0.25 }),
      }),
      async fetch(_url, options) {
        try {
          return await requestModel(config, options.body, signal)
        } catch (error) {
          failure = error
          throw error
        }
      },
    })
  }
  try {
    active.throwIfAborted()
    const run = agentLoop([user], { messages: history, tools }, settings, active, respond)
    for await (const event of run) {
      active.throwIfAborted()
      if (event.type === 'tool_execution_end') {
        const known = tools.find((t) => t.name === event.toolName)
        const skipped = event.result?.details?.skipped
        trace.tools.push({ name: known?.name ?? 'unknown', ok: !event.isError, ...(skipped && { skipped: true }) })
        if (known && !event.isError) results.set(known.name, event.result.content[0].text)
        // Body execution overlaps the second Pi pass and speech. This is
        // a proposal, never a claim that the client has made contact.
        if (known?.name === 'compose_motion' && !event.isError && event.result.details?.steps?.length)
          onMotion?.(event.result.details.steps)
      }
      if (event.type === 'message_update' && !tools.length) {
        const chunk = event.assistantMessageEvent
        if (chunk.type === 'text_delta') yield chunk.delta
      }
      if (event.type !== 'message_end' || event.message.role !== 'assistant') continue
      const { stopReason, content } = event.message
      if (stopReason === 'error' || stopReason === 'aborted') throw failure ?? new Error('unavailable')
      if (content.some((block) => block.type === 'toolCall')) continue
      if (author) break
      if (tools.length) {
        let text = content
          .filter((b) => b.type === 'text')
          .map((b) => b.text)
          .join('')
        if (motion) text = text.replace(/\[(?!(?:soft|smile|bright|think|care)\])[a-z][a-z_+,.= -]*\]/gi, '')
        if (
          outstanding().length ||
          stopReason !== 'stop' ||
          !text ||
          /<\/?(?:think|tool_call|function)\b/i.test(text)
        )
          break
        if (!matchesFacts(text, results, input)) break
        yield text
      }
      return
    }
    if (author) {
      yield '[soft]' + author.finish(trace, active)
      return
    }
    // Neither tool protocol nor a partial plan belongs in the captions.
    trace.fallback = true
    const facts = [results.get('read_clock'), results.get('inspect_keepsake')].filter(Boolean)
    yield facts.length ? '[soft]' + facts.join('') : '[think]这次没能确认。'
  } finally {
    // clauses()/spoken() can return early once the player has enough to hear.
    stop.abort()
  }
}
