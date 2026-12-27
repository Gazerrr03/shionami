import { prepareTurn as prepareContext, selectionPrompt as genericSelection } from '../agent/index.mjs'
import { contextSources, situation } from './agent.mjs'
import { defaultMateConfig, activatedSkills } from './mate-config.mjs'
import { mateTools } from './mate-tools.mjs'
import { motionTurn, toolInventory } from './motion-tool.mjs'
import { recall } from './recall.mjs'
import { herDay } from './stories.mjs'
import { agreementNote } from './agreements.mjs'

// Game and preview use the same routing. Constructing a tool never executes it.
export function scriptedReply(input, state, moments = [], config = defaultMateConfig) {
  if (!input.held && !input.reference && !input.invite &&
      /什么工具|哪些工具|能调用.{0,5}工具|工具.{0,6}(?:有哪些|有什么|能用)|どんなツール|使えるツール/.test(input.text)) {
    const matched = { mood: 'smile', text: toolInventory(input, config), language: input.language }
    return { source: 'scene', matched }
  }
  const scene = situation(input, state.story, state.mate.name) ?? (input.place !== 'kazemachi' && herDay(input, state))
  if (scene) return { source: 'scene', matched: scene }
  if (state.agreement && !input.reference && !input.held && /怎么比|什么规则|规则是什么|什么暗号|暗号是什么/.test(input.text))
    return null
  if (input.reference) return null
  let selected
  const matched = recall(input, state, moments, source => { selected = source })
  return matched ? { source: 'recall', matched, selected } : null
}

export function selectionPrompt(name, required, constraint = '') {
  if (required.includes('compose_motion'))
    return `你叫「${name}」。按玩家本轮要求调用${required.join('和')}。只控制自己的身体。用最少步骤，单手优先选right。不要先说话。${constraint}`
  return genericSelection(name, required)
}

export function prepareTurn(input, state, config = defaultMateConfig, snapshot = () => state) {
  const { mate } = state
  const pending = state.agreement?.pending
  const offeredNow = pending?.by === 'player' && pending.turn === input.dialogue?.turn
  // An action inside a proposed condition is not a request to perform it.
  const candidates = offeredNow ? [] : mateTools(input, mate.name, snapshot)
  const motion = offeredNow ? {} : motionTurn(input, mate.name, config)
  if (motion.tool) candidates.push(motion.tool)
  const agreement = agreementNote(state.agreement, offeredNow)
  const turn = prepareContext({
    input, state, profile: config, sources: contextSources, candidates,
    skills: activatedSkills(config, input),
    instructions: [
      agreement,
      state.observed === 'corners-raised'
        ? '本次对话近30秒内，系统实际采样到你的嘴角上扬。这不能证明你想笑、玩家看到了或谁赢了。'
        : state.observed === 'changed' && '本次对话近30秒内，系统采样到你的表情变化，是否笑过未知。',
      state.declinedAgreement && '玩家刚拒绝了你提出的玩法或改法。尊重这个决定，不要再劝。',
      motion.context,
      motion.tool && '动作由游戏执行，回复只写表情和台词，不输出动作、参数或代号。',
    ],
    select: (required) => selectionPrompt(mate.name, required, motion.tool?.constraint) + agreement,
  })
  if (motion.adult && input.affect && !turn.tools.some((t) => t.required)) {
    turn.prompt[0].content += '\n当前相处方式：' + input.affect.style +
      '先回答对方实际聊的内容，用自己的话说一句。不代替对方决定，不宣称发生接触，本轮不提出新动作。'
    // Keep the cue next to the current utterance, as with the language cue
    // in buildMessages. Never store these directions in the conversation.
    if (input.language === 'zh' && input.affect.tone !== '平静')
      turn.prompt.at(-1).content += input.affect.tone === '含蓄'
        ? '这次含蓄一点，心里的喜欢只透露一点。'
        : '直接说出自己的心意，别嘴硬或岔开话题。'
  }
  return turn
}
