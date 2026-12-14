// Shared Han characters alone cannot distinguish Japanese from Mandarin.
// A language hint belongs to a single line, never to the save or speaker.
const kana = /[\p{Script=Hiragana}\p{Script=Katakana}]/u

export function speechLanguage(text, language) {
  if (language === 'ja' || language === 'zh') return language
  return kana.test(text) ? 'ja' : 'zh'
}

export function japaneseReply({ text, language }) {
  if (language === 'ja') return true
  if (language === 'zh' || /用中文|说中文|用普通话|不要用日语|别用日语/.test(text)) return false
  return kana.test(text) || /(?:用|说|讲|换成|切到)日(?:语|文)/.test(text)
}

export function pronunciation(text, language = speechLanguage(text)) {
  const clean = text.replace(/[—–]+/g, language === 'ja' ? '、' : '，')
  if (language === 'ja') {
    return clean.normalize('NFKC')
      .replace(/[^\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}ー々・A-Za-z0-9、。.,!?:;\s]/gu, ' ')
      .trim()
  }
  return clean.replace(/[^\p{Script=Han}A-Za-z0-9，。？！.,!?：；…\s]/gu, ' ').trim()
}
