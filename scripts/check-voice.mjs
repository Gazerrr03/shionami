import { hasChineseVoice, hasChineseModel, hasJapaneseModel, hasJapaneseVoice } from '../server/voices.mjs'

// Reinstalling a model cannot repair a missing local voice reference.
const checks = { zh: hasChineseVoice, ja: hasJapaneseVoice, 'ja-model': hasJapaneseModel, model: hasChineseModel }
process.exitCode = checks[process.argv[2] ?? 'zh'] === true ? 0 : 1
