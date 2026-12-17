// Real Pi and OpenAI-compatible transport. Only the provider's SSE is simulated.
export function response(deltas, finish = 'stop') {
  const data =
    [...deltas, {}]
      .map(
        (delta, i) =>
          'data: ' +
          JSON.stringify({
            choices: [{ index: 0, delta, finish_reason: i === deltas.length ? finish : null }],
          }) +
          '\r\n\r\n',
      )
      .join('') + 'data: [DONE]\r\n\r\n'
  return new Response(
    new ReadableStream({
      start(controller) {
        const bytes = Buffer.from(data)
        for (let i = 0; i < bytes.length; i += 7) controller.enqueue(bytes.subarray(i, i + 7))
        controller.close()
      },
    }),
    { headers: { 'content-type': 'text/event-stream' } },
  )
}

export function call(name, id, args = '{}', finish = 'tool_calls') {
  return response(
    [
      { content: '中间的计划不能朗读。' },
      { tool_calls: [{ index: 0, id, type: 'function', function: { name, arguments: args.slice(0, 1) } }] },
      { tool_calls: [{ index: 0, function: { arguments: args.slice(1) } }] },
    ],
    finish,
  )
}
