// #64 / #65 Independent async expressive judgment module.
// Runs separately from the main Pi dialogue agent, outputting ONLY structured
// Layer 1 (feeling) + Layer 2 (intent) JSON in a single lightweight call.
// Never reads private journals or raw saved memory quotes, and degrades
// silently to null on abort, timeout, or invalid output.

import { requestModel } from './model.mjs'
import { sanitizeSemanticJudgment } from '../src/game/expression-decision.mjs'

const SKIP_TEXT = /^(?:嗯|啊|哦|好|行|对|是|我昨天|那个|就是)[。！!？?…\s]*$/
const HARD_SKIP = /安静|别说|别演|别动|不要表情|先让我说完|先停|别闹了|不玩了/

export function shouldJudgeExpression(input) {
  if (!input || typeof input.text !== 'string') return false
  const text = input.text.trim()
  if (text.length < 4 || text.length > 240) return false
  if (SKIP_TEXT.test(text) || HARD_SKIP.test(text)) return false
  return true
}

export function buildExpressionPrompt({ text, prior = '', speaker = 'user', mateName = 'Mate', agreement = null, observed = 'unknown', phase = 'tentative' }) {
  const ruleText = agreement?.terms
    ? [agreement.terms.activity, agreement.terms.rule].filter(Boolean).join('；')
    : typeof agreement === 'string'
      ? agreement
      : '无'
  const system = [
    `你是伴侣「${mateName}」的即时神态判断模块。你只判断此刻内心真实感受(feeling)与表达意图(intent)，不生成台词。`,
    '输出严格JSON：{"feeling":{"kind":"amused|shared-joy|remembered|surprise|long-wait|neutral|serious|negative","level":0-5,"cause":"简短缘由","novelty":0-1},"intent":{"stance":"natural|restrain|yield|release|hold|settle|none","effort":0-1}}',
    '规则：',
    '1) L1日常小事忽略感叹号；L5多年心愿先愣住(long-wait)；被对方记住用remembered；替对方高兴用shared-joy；被逗乐或猜到笑点用amused。',
    '2) 若当前存在生效中的憋笑约定且感到好笑/开心，stance优先设为restrain（effort 0.75-0.95），不要直接natural大笑；若明显心软想让对方赢可设yield；若嘴角已露出且放弃抵抗设release。',
    '3) 对方在转述、假设、认真/难过、或后半句否定喜悦时，kind用neutral/serious/negative，stance用none或settle。',
    '4) 只输出JSON，不要解释。',
  ].join('\n')

  const userLines = [
    `阶段：${phase === 'presented' ? '伴侣正在说' : phase === 'confirmed' ? '玩家已说完' : '玩家正在说(临时)'}`,
    `说话者：${speaker === 'mate' ? mateName : '玩家'}`,
    `生效约定：${ruleText}`,
    `近期嘴角采样：${observed}`,
    prior ? `前情：${String(prior).slice(0, 140)}` : '',
    `当前话语：${text.slice(0, 200)}`,
  ].filter(Boolean).join('\n')

  return [
    { role: 'system', content: system },
    { role: 'user', content: userLines },
  ]
}

export function extractJudgmentJson(content) {
  if (typeof content !== 'string' || !content.trim()) return null
  const trimmed = content.trim()
  const match = trimmed.match(/\{[\s\S]*\}/)
  if (!match) return null
  try {
    return sanitizeSemanticJudgment(JSON.parse(match[0]))
  } catch {
    return null
  }
}

export async function judgeExpression(config, input, signal, { timeoutMs = 1800, transport = requestModel } = {}) {
  if (!config || !shouldJudgeExpression(input)) return null
  const guard = signal
    ? AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)])
    : AbortSignal.timeout(timeoutMs)

  const thinking = config.sampling?.thinking ??
    (String(config.name || '').includes('DeepSeek') || String(config.url || '').includes('api.deepseek.com')
      ? { type: 'disabled' }
      : undefined)

  const body = JSON.stringify({
    model: config.model,
    messages: buildExpressionPrompt(input),
    stream: false,
    max_tokens: 160,
    temperature: 0.1,
    ...(thinking ? { thinking } : {}),
  })

  try {
    const response = await transport(config, body, guard)
    const payload = await response.json()
    const content = payload?.choices?.[0]?.message?.content ?? ''
    return extractJudgmentJson(content)
  } catch {
    return null
  }
}
