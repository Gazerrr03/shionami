// Generate short touch responses once. Never cache a player's conversation.
import { mkdirSync, existsSync, writeFileSync, renameSync } from 'node:fs'
import items from '../src/game/curios.json' with { type: 'json' }
import { locations, reactions, walkingReplies } from '../src/game/home.ts'
import { situation } from '../server/agent.mjs'
import { episodes } from '../server/recall.mjs'
import { windowLines } from './film.mjs'
import { storyLines } from '../server/stories.mjs'
import { presetPath, synthesize, pace, wav } from '../server/speech.mjs'

import { hasChineseVoice } from '../server/voices.mjs'

if (!hasChineseVoice) throw Error('Check the Chinese model and .local/speech/voice-ref files first.')
mkdirSync('.local/lines', { recursive: true })
// Ask the same deterministic branches the game uses. The only inputs here
// are public screenplay cues. No model, save slot, or microphone is opened.
const invitations = [...Object.keys(locations), 'record', 'stroll', 'recital', 'tea', 'stars']
const lines = [
  ...invitations.map((invite) => situation({ invite, text: '' })),
  situation({ invite: 'recital', text: '累' }),
  situation({ invite: 'tea', text: '累' }),
  situation({ invite: 'tea', text: '孤单' }),
  situation({ invite: 'coast', text: '夜光浪' }),
  situation({ recital: 'playing', text: '这首曲子叫什么？' }),
  situation({ playing: true, text: '这首歌叫什么？' }),
  ...Object.values(walkingReplies).map((text) => ({ text, mood: 'soft' })),
  ...Object.values(episodes).map(([text]) => ({ text, mood: 'smile' })),
  ...storyLines,
  ...windowLines,
  ...Object.values(items).map(([, text]) => ({ text, mood: 'smile' })),
  ...Object.values(reactions),
  ...Object.values(locations).map(({ line }) => ({ text: line, mood: 'soft' })),
]
for (const line of lines) {
  const path = presetPath(line)
  if (existsSync(path)) continue
  const data = await synthesize(line.text, pace(line.mood))
  const temporary = path + '.' + process.pid + '.tmp'
  writeFileSync(temporary, wav(data))
  renameSync(temporary, path)
  console.log('Voiced', line.text)
}
