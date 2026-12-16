import { active } from '../server/project.mjs'
import { voiceStatus, hasChineseVoice, hasChineseModel, hasJapaneseModel, hasJapaneseVoice } from '../server/voices.mjs'

// Reinstalling a model cannot repair a missing local voice reference.
const checks = { zh: hasChineseVoice, ja: hasJapaneseVoice, 'ja-model': hasJapaneseModel, model: hasChineseModel }
if (process.argv[2] === 'status') console.log(JSON.stringify(voiceStatus(active.mate), null, 2))
else if (process.argv[2] === 'verify') {
  const language = process.argv[3] ?? 'zh'
  const sample = { zh: '欢迎回来。', ja: 'おかえりなさい。' }
  if (!Object.hasOwn(sample, language)) throw Error('Expected zh or ja')
  const status = voiceStatus(active.mate).find(entry => entry.language === language)
  if (!status?.ready) throw Error('音色或模型未就绪，请检查 npm run voice:status')
  const { synthesize } = await import('../server/speech.mjs')
  const { sampleRate, samples } = await synthesize(sample[language], 1, language)
  if (!samples.every(Number.isFinite) || !samples.some(x => Math.abs(x) > 0.001))
    throw Error('语音合成结果无效或全程静音')
  console.log(JSON.stringify({ ...status, sampleRate, samples: samples.length }))
} else process.exitCode = checks[process.argv[2] ?? 'zh'] === true ? 0 : 1
