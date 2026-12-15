import { active } from '../server/project.mjs'
import { voiceStatus, hasChineseVoice, hasChineseModel, hasJapaneseModel, hasJapaneseVoice } from '../server/voices.mjs'

// Reinstalling a model cannot repair a missing local voice reference.
const checks = { zh: hasChineseVoice, ja: hasJapaneseVoice, 'ja-model': hasJapaneseModel, model: hasChineseModel }
if (process.argv[2] === 'status') console.log(JSON.stringify(voiceStatus(active.mate), null, 2))
else process.exitCode = checks[process.argv[2] ?? 'zh'] === true ? 0 : 1
