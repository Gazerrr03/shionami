import { agentLoop } from '@earendil-works/pi-agent-core'
import { stream } from '@earendil-works/pi-ai/api/openai-completions'

function piModel(config) {
  return {
    api: 'openai-completions',
    provider: config.local ? 'llama.cpp' : 'deepseek',
    id: config.id,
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

// Use a temporary selection prompt only while tools are outstanding.
// The final speaking pass sees the original prompt, including language cues.
function planningHistory(history, plan) {
  if (!plan?.system) return history
  const latest = plan.user === undefined ? -1 : history.findLastIndex((m) => m.role === 'user')
  return history.map((message, i) => {
    if (i === 0) return { ...message, content: plan.system }
    if (i === latest) return { ...message, content: plan.user }
    return message
  })
}

export async function* runPi({ prompt, tools }, provider, signal, control) {
  const model = piModel(provider)
  const history = transcript(prompt, model)
  const user = history.pop()
  let failure
  const settings = {
    model,
    transformContext: (messages) => planningHistory(messages, control.plan()),
    convertToLlm: (messages) => messages,
    toolExecution: 'sequential',
    beforeToolCall({ toolCall }) {
      if (!control.allow(toolCall.name))
        return { block: true, reason: '本轮不能重复执行。仅根据已有结果回答。' }
    },
    finishTurn({ toolResults }) {
      if (control.done() || toolResults.some((r) => r.isError)) return { action: 'end' }
    },
  }
  function respond(model, context, { signal }) {
    const { required, final } = control.nextStep()
    let toolChoice
    if (tools.length && final) toolChoice = 'none'
    else if (required.length === 1 && tools.length > 1)
      toolChoice = { type: 'function', function: { name: required[0] } }
    else if (required.length) toolChoice = 'required'
    return stream(model, context, {
      signal,
      // The host transport owns credentials and the endpoint. The SDK
      // needs a non-empty key but its generated headers are never sent.
      apiKey: 'host-managed',
      maxRetries: 0,
      toolChoice,
      onPayload: (body) => ({
        ...body,
        ...provider.sampling(final),
        ...(provider.local && { stop: ['</think>'], chat_template_kwargs: { enable_thinking: false } }),
      }),
      async fetch(_url, options) {
        try {
          return await provider.request(options.body, signal)
        } catch (error) {
          failure = error
          throw error
        }
      },
    })
  }
  const run = agentLoop([user], { messages: history, tools }, settings, signal, respond)
  for await (const event of run) {
    signal.throwIfAborted()
    if (event.type === 'tool_execution_end') {
      yield {
        type: 'tool', name: event.toolName, ok: !event.isError,
        text: event.result?.content?.[0]?.text, details: event.result?.details,
      }
    }
    if (!tools.length && event.type === 'message_update' && event.assistantMessageEvent.type === 'text_delta')
      yield { type: 'delta', text: event.assistantMessageEvent.delta }
    if (event.type !== 'message_end' || event.message.role !== 'assistant') continue
    const { stopReason, content } = event.message
    if (stopReason === 'error' || stopReason === 'aborted') throw failure ?? new Error('unavailable')
    if (content.some((block) => block.type === 'toolCall')) continue
    yield {
      type: 'reply', complete: stopReason === 'stop',
      text: content.filter((b) => b.type === 'text').map((b) => b.text).join(''),
    }
  }
}
