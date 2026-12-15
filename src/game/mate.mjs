// "mate" identifies the speaker. The name is data shared by all devices in a save.
export const defaultMateName = 'mate'
export const mateNameHint = '请用 1–12 个字，以文字或数字开头，可含空格、间隔号、短横线、撇号和下划线。'

export function validMateName(value) {
  if (typeof value !== 'string' || /[\r\n]/.test(value)) return
  const name = value.normalize('NFC').trim().replace(/ +/g, ' ')
  if (/^[\p{L}\p{N}][\p{L}\p{M}\p{N} ·・'’_-]{0,11}$/u.test(name)) return name
}

// Only for recognising a request. Never edit the transcript or a saved quote.
// Accept the old recogniser's homophones only when that name is selected.
export function withoutAddress(text, name = defaultMateName, voice = false) {
  const line = text.trimStart()
  if (voice && name === 'deepseek') return line.replace(/^小?(?:deepseek|[零玲铃灵凌])[，,、\s]*/i, '')
  for (const prefix of [name, '小' + name]) {
    const start = line.slice(0, prefix.length)
    if (start.toLowerCase() !== prefix.toLowerCase()) continue
    const rest = line.slice(prefix.length)
    // Don't turn a negative or reported request into a command if a name
    // happens to be part of the sentence, e.g. a mate named 别.
    if (!/^[，,、\s]/.test(rest) && /^(?:我|你|您|她|他)$|不|别|没|说|让|叫|如果|假如|希望/.test(prefix))
      continue
    return rest.replace(/^[，,、\s]+/, '')
  }
  return line
}
