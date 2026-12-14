import { buildMessages, situation } from './agent.mjs'
import { defaultMateConfig, activatedSkills } from './mate-config.mjs'
import { mateTools } from './mate-tools.mjs'
import { recall } from './recall.mjs'
import { herDay } from './stories.mjs'

// Game and preview use the same routing. Constructing a tool never executes it.
export function scriptedReply(input, state, moments = []) {
  const scene = situation(input, state.story, state.mate.name) ?? herDay(input, state)
  if (scene) return { source: 'scene', matched: scene }
  const matched = recall(input, state, moments)
  return matched ? { source: 'recall', matched } : null
}

export function selectionPrompt(name, required) {
  return `你叫「${name}」。先调用${required.join('和')}工具查询或执行对方的请求，不要先说话。`
}

export function prepareTurn(input, state, config = defaultMateConfig, snapshot = () => state) {
  const { recent, saved, story, mate } = state
  const candidates = mateTools(input, mate.name, snapshot)
  const tools = candidates.filter((t) => config.skills[t.name]?.enabled)
  const disabled = candidates.filter((t) => !config.skills[t.name]?.enabled)
  const required = tools.filter((t) => t.required).map((t) => t.name)
  const direct = required.length > 0
  const inspect = tools.some((t) => t.name === 'inspect_keepsake')
  const custom = activatedSkills(config, input)
  // Explicit tool calls shouldn't be answered from yesterday's messages.
  const { prompt, memory } = buildMessages(
    input,
    direct ? [] : recent,
    direct ? [] : saved,
    inspect ? null : story,
    mate.name,
    config,
    direct,
  )
  let system = prompt[0].content
  for (const skill of custom) system += '\n' + skill.name + '：' + skill.instruction
  if (tools.length) {
    system +=
      '\n需要核实事实或执行动作时先调用对应工具，不要先说话。不需要工具就直接聊。只按最新结果回答，不说工具名和操作过程。'
    for (const tool of tools) system += config.skills[tool.name].instruction
    if (inspect && ['glass', 'chime'].includes(input.subject))
      system += input.subject === 'glass' ? '朋友刚指过海玻璃。' : '朋友刚指过风铃。'
  }
  if (disabled.length)
    system += '\n本轮不能' + disabled.map((t) => t.label).join('、') + '，不要猜测或声称已经执行。'
  prompt[0].content = system
  return {
    prompt,
    tools,
    memory,
    custom: custom.map((s) => s.name),
    disabled: disabled.map((t) => t.name),
    selection: direct ? selectionPrompt(mate.name, required) : null,
  }
}
