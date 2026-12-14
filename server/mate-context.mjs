import { buildMessages, situation } from './agent.mjs'
import { defaultMateConfig, activatedSkills } from './mate-config.mjs'
import { mateTools } from './mate-tools.mjs'
import { motionTurn, toolInventory } from './motion-tool.mjs'
import { recall } from './recall.mjs'
import { herDay } from './stories.mjs'

// Game and preview use the same routing. Constructing a tool never executes it.
export function scriptedReply(input, state, moments = [], config = defaultMateConfig) {
  if (!input.held && !input.reference && !input.invite &&
      /什么工具|哪些工具|能调用.{0,5}工具|工具.{0,6}(?:有哪些|有什么|能用)|どんなツール|使えるツール/.test(input.text)) {
    const matched = { mood: 'smile', text: toolInventory(input, config), language: input.language }
    return { source: 'scene', matched }
  }
  const scene = situation(input, state.story, state.mate.name) ?? herDay(input, state)
  if (scene) return { source: 'scene', matched: scene }
  const matched = recall(input, state, moments)
  return matched ? { source: 'recall', matched } : null
}

export function selectionPrompt(name, required, constraint = '') {
  if (required.includes('compose_motion'))
    return `你叫「${name}」。按玩家本轮要求调用${required.join('和')}。只控制自己的身体。用最少步骤，单手优先选right。不要先说话。${constraint}`
  return `你叫「${name}」。先调用${required.join('和')}工具查询或执行对方的请求，不要先说话。`
}

export function prepareTurn(input, state, config = defaultMateConfig, snapshot = () => state) {
  const { recent, saved, story, mate } = state
  const candidates = mateTools(input, mate.name, snapshot)
  const motion = motionTurn(input, mate.name, config)
  if (motion.tool) candidates.push(motion.tool)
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
  if (motion.context) system += '\n' + motion.context
  if (motion.tool) system += '\n动作由游戏执行，回复只写表情和台词，不输出动作、参数或代号。'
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
  if (motion.adult && input.affect && !direct) {
    system += '\n当前相处方式：' + input.affect.style +
      '先回答对方实际聊的内容，用自己的话说一句。不代替对方决定，不宣称发生接触，本轮不提出新动作。'
    // Keep the cue next to the current utterance, as with the language cue
    // in buildMessages. Never store these directions in the conversation.
    if (input.language === 'zh' && input.affect.tone !== '平静')
      prompt.at(-1).content += input.affect.tone === '含蓄'
        ? '这次含蓄一点，心里的喜欢只透露一点。'
        : '直接说出自己的心意，别嘴硬或岔开话题。'
  }
  prompt[0].content = system
  return {
    prompt,
    tools,
    memory,
    custom: custom.map((s) => s.name),
    disabled: disabled.map((t) => t.name),
    selection: direct ? selectionPrompt(mate.name, required, motion.tool?.constraint) : null,
  }
}
