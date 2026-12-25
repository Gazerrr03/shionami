import { randomInt } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { performanceCases } from '../tests/fixtures/performance-contexts.mjs'

function shuffle(items) {
  const values = [...items]
  for (let i = values.length - 1; i > 0; i--) {
    const j = randomInt(i + 1)
    ;[values[i], values[j]] = [values[j], values[i]]
  }
  return values
}

const moods = { soft: '平静', smile: '微笑', bright: '高兴', think: '思考', care: '关心' }
const actions = { hold: '不干预', stop: '收住原反应', continue: '延续原反应' }
const events = { line: '说完', pause: '话还没说完', interrupt: '打断' }
const line = ({ speaker, text }) => (speaker === 'mate' ? 'Mate' : '对方') + '说「' + text + '」'

export function describe({ action, name, intensity, mood }) {
  if (action === 'mood') return moods[mood]
  if (action === 'start') return '开始' + name + (intensity === 'subtle' ? '（轻微）' : '（普通）')
  return actions[action]
}

export function ballot(cases) {
  const byId = new Map(cases.map(({ id, results }) => [id, results]))
  if (cases.length !== performanceCases.length || byId.size !== cases.length)
    throw Error('need exactly one result per case')
  const key = []
  const sheet = [
    '# Mate此刻怎么反应最自然？',
    '',
    '各题互相独立。请勾选所有自然的反应，可多选，也可写「都不合适」或「说不准」。',
    '',
    '不干预会让当前状态自然发展。新反应会替换原反应。只评价文字描述，不猜实际声音或画面。',
  ]
  for (const { id, input } of shuffle(performanceCases)) {
    const options = new Map()
    if (!byId.has(id)) throw Error('missing ' + id)
    for (const [method, { decision }] of Object.entries(byId.get(id))) {
      const label = describe(decision)
      if (!label) throw Error('unknown reaction')
      if (!options.has(label)) options.set(label, [])
      options.get(label).push(method)
    }
    const last = input.lastPlayed
    const state = last
      ? '「' + last.name + '」' + (last.state === 'active' ? '进行中' : '已结束')
      : '此前无表演记录'
    const place = input.place === 'coast' ? '海边' : '客厅'
    sheet.push(
      '',
      '## ' + (key.length + 1) + '　' + place + ' · ' + state,
      '',
      input.history.map(line).join('　'),
      '',
      '**此刻**　' + line(input) + '（' + events[input.event] + '）',
      '',
    )
    const choices = {}
    for (const [i, [label, methods]] of shuffle(options).entries()) {
      const letter = String.fromCharCode(65 + i)
      choices[letter] = methods
      sheet.push('- [ ] ' + letter + '　' + label)
    }
    key.push({ id, choices })
  }
  return { sheet: sheet.join('\n') + '\n', key }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [report, dir] = process.argv.slice(2)
  const records = readFileSync(report, 'utf8').trim().split('\n').map(JSON.parse)
  const { sheet, key } = ballot(records.filter((record) => record.results))
  mkdirSync(dir)
  writeFileSync(join(dir, 'blind.md'), sheet)
  writeFileSync(join(dir, 'key.jsonl'), key.map((row) => JSON.stringify(row)).join('\n') + '\n')
}
