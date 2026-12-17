import { buildMessages } from './messages.mjs'

export function selectionPrompt(name, required) {
  return `你叫「${name}」。先调用${required.join('和')}工具查询或执行对方的请求，不要先说话。`
}

// Hosts supply a policy-limited profile, read-only sources and candidates.
// Preview and live turns share selection. Only execution may invoke a tool.
export function prepareTurn({
  input, state, profile, sources, candidates = [], skills = [], instructions = [],
  select = (names) => selectionPrompt(state.mate.name, names),
}) {
  const tools = []
  const disabled = []
  for (const tool of candidates) {
    if (profile.skills[tool.name]?.enabled) tools.push(tool)
    else disabled.push(tool)
  }
  const required = tools.filter((t) => t.required).map((t) => t.name)
  const direct = required.length > 0
  const { prompt, memory, toolHint } = buildMessages({ input, state, profile, sources, direct, tools })
  let system = prompt[0].content
  for (const instruction of instructions) if (instruction) system += '\n' + instruction
  for (const skill of skills) system += '\n' + skill.name + '：' + skill.instruction
  if (tools.length) {
    system += '\n需要核实事实或执行动作时先调用对应工具，不要先说话。不需要工具就直接聊。只按最新结果回答，不说工具名和操作过程。'
    for (const tool of tools) system += profile.skills[tool.name].instruction
    if (toolHint) system += toolHint
  }
  if (disabled.length)
    system += '\n本轮不能' + disabled.map((t) => t.label).join('、') + '，不要猜测或声称已经执行。'
  prompt[0].content = system
  return {
    prompt,
    tools,
    memory,
    custom: skills.map((s) => s.name),
    disabled: disabled.map((t) => t.name),
    selection: direct ? select(required) : null,
  }
}
