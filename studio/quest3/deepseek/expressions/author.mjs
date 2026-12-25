import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { checkSkill } from '../../../../src/game/performance.mjs'
import catalog from '../../../../src/game/expressions.json' with { type: 'json' }
import { checkLibrary } from '../../../../src/game/expression-library.mjs'

// The first cue supplies the situation, the second the response. Only
// synthetic lines and known art controls can enter a new score.
const cues = [
  {
    id: 'happy', words: ['开心', '高兴', '喜悦'],
    pose: { eyes: .26, warm: .67, smile: .86, blush: .23 },
    user: '赢了', reply: '好开心', avoid: '没赢',
    question: '你赢了这场比赛！', answer: '太好啦，我好开心！',
  },
  {
    id: 'cool', words: ['装作不在意', '假装不在意', '装作无所谓', '故作镇定'],
    pose: { avert: .83, down: .22, eyes: -.31, smile: .05, blush: .47 },
    user: '不在意', reply: '也就那样', avoid: '真的无所谓',
    question: '你说你不在意名次，真的？', answer: '哼，也就那样吧。',
  },
  {
    id: 'surprised', words: ['惊讶', '惊喜', '吃惊'],
    pose: { eyes: .83, brow: .79 },
    user: '猜不到', reply: '真的吗', avoid: '早就知道',
    question: '你肯定猜不到盒子里有什么。', answer: '咦，真的吗？',
  },
  {
    id: 'shy', words: ['害羞', '不好意思', '羞涩'],
    pose: { eyes: -.47, brow: -.26, down: .58, blush: .82, smile: .36 },
    user: '夸你', reply: '不好意思', avoid: '取笑',
    question: '大家都在夸你呢。', answer: '有点不好意思呢。',
  },
  {
    id: 'relieved', words: ['松了口气', '放心', '放松'],
    pose: { eyes: -.56, warm: .46, smile: .49 },
    user: '没事了', reply: '那就好', avoid: '别大意',
    question: '雨停了，已经没事了。', answer: '呼，那就好。',
  },
]

function revise(original, edit, editions) {
  const base = structuredClone(original)
  const version = editions.reduce((v,s) => s.id === base.id ? Math.max(v,s.version) : v, base.version) + 1
  const source = base.id + '@' + base.version
  const reuse = reason => ({ kind: 'reuse', reason, skill: { ...base, status: 'draft' } })
  if (/^(原样|复用|沿用|保持不变)?$/.test(edit))
    return reuse('意图与 ' + source + ' 一致，没有要求改变演法、力度或时长。')
  const changes = {
    轻一点: ['strength', .8], 收敛一点: ['strength', .8], 强一点: ['strength', 1.15],
    慢一点: ['duration', 1.15], 快一点: ['duration', .85],
  }
  const key = edit.replace(/^(再|稍微)/, '')
  if (!Object.hasOwn(changes, key)) throw Error('请指定一种微调，例如轻一点或慢一点。')
  const [field, scale] = changes[key]
  const [lo, hi, label] = field === 'strength' ? [.2, 1, '力度'] : [1, 2.8, '时长']
  const range = base[field].map(v => Math.min(hi, Math.max(lo, Number((v * scale).toFixed(4)))))
  if (field === 'strength' && range[0] === range[1])
    return reuse(source + ' 已达力度边界，保留可对照的两档力度。')
  if (range.every((v, i) => v === base[field][i])) return reuse(source + ' 已达允许边界。')
  return {
    kind: 'variation', reason: source + ' ' + key + '，保留原有语境和每一拍，只调整' + label + '。',
    skill: checkSkill({ ...base, status: 'draft', version, source, [field]: range }),
  }
}

export function composeDraft(direction, base, scores = catalog) {
  const clean = s => s.replace(/[\s，,。！!]/g, '')
  const request = clean(direction)
  const text = request.replace(/^(复用|沿用|把|让)(?=.)/, '')
  const shape = text.match(/鼓(?:起)?(?:两边)?(?:腮|脸)|嘟嘴|吐舌|伸舌|咬唇|露齿|露出牙齿|流泪|翻白眼|皱鼻/)
  if (shape) return { kind: 'missing', reason: 'Head V3 缺少「' + shape[0] + '」的独立造型。' }
  const reserved = text.match(/眨[左右单]?眼|张嘴|挥手|转身/)
  if (reserved) return { kind: 'missing', reason: '「' + reserved[0] + '」由其他系统控制，表演草稿无法指定。' }
  const editions = checkLibrary(scores)
  const library = editions.filter(s => s.status !== 'retired').sort((a,b) => b.version - a.version)
  if (base !== undefined) library.unshift(checkSkill(base))
  for (const skill of library) {
    const group = scores.aliases?.find(names => names.some(n => clean(n) === clean(skill.intent))) ?? []
    for (const name of [skill.id, clean(skill.intent), ...group.map(clean)]) {
      if (!text.startsWith(name)) continue
      const edit = text.slice(name.length)
      if (!/^(却|然后|再(?!轻|慢|快|强|收)|转为|→|->)/.test(edit)) return revise(skill, edit, editions)
    }
  }

  const pair = text.replace(/^(明明|先|本来)/, '').split(/却|然后|再|转为|→|->/)
  const [start, turn] = pair.map(word => cues.find(c => c.words.includes(word)))
  if (pair.length !== 2 || !start || !turn || start === turn) {
    if (base && text) return revise(base, text, editions)
    throw Error('请给出两种不同的神态，用「却」或「再」连接，或指定已有表演。可选 ' + cues.map(c => c.words[0]).join('、'))
  }
  const id = start.id + '-to-' + turn.id
  const known = library.find(s => s.id === id)
  if (known) return revise(known, '', editions)
  if (/^(复用|沿用)/.test(request)) throw Error('找不到对应演法，请用 --base 指定旧稿。')

  // Let a trace of the initial feeling return after the deliberate turn.
  const settle = {}
  for (const key of Object.keys({ ...start.pose, ...turn.pose })) {
    settle[key] = .35 * (start.pose[key] ?? 0) + .5 * (turn.pose[key] ?? 0)
  }
  const first = start.words[0], next = turn.words[0]
  const intent = turn.id === 'cool' ? '明明' + first + '却' + next : '先' + first + '再' + next
  const skill = checkSkill({
    id, version: 1 + Math.max(0, ...editions.filter(s => s.id === id).map(s => s.version)), status: 'draft', speaker: 'mate',
    intent, source: 'Mate · ' + first + ' → ' + next,
    user: [start.user], reply: [turn.reply], avoid: [start.avoid, turn.avoid],
    example: [start.question, turn.answer],
    strength: [.46, .95], duration: [1.35, 1.9], release: .18,
    beats: [[.2, { ...start.pose }], [.48, { ...turn.pose }], [.74, settle]],
  })
  const reason = '已有表演未覆盖「' + intent + '」。先显露' + first + '，再' + next + '，收尾时漏出一点最初的情绪。'
  return { kind: 'new', reason, skill }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { positionals, values: { base, model, out, library } } = parseArgs({
    allowPositionals: true, options: { library: { type:'string' }, base: { type: 'string' }, model: { type: 'string' }, out: { type: 'string' } },
  })
  if (positionals.length !== 1 || !out)
    throw Error('author.mjs "明明开心却装作不在意" --out NEW_DIR [--base SCORE.json] [--model MODEL.blend|MODEL.glb]')
  const prior = base === undefined ? undefined : JSON.parse(readFileSync(base, 'utf8'))
  const { skill, ...decision } = composeDraft(positionals[0], prior,
    library ? JSON.parse(readFileSync(library,'utf8')) : catalog)
  mkdirSync(dirname(out), { recursive: true })
  mkdirSync(out)
  const save = (name, data) => writeFileSync(join(out, name), JSON.stringify(data, null, 2) + '\n')
  save('decision.json', decision)
  console.log(decision.kind, decision.reason)
  if (skill) {
    save('draft.json', skill)
    if (model) {
      const { preview } = await import('./preview.mjs')
      await preview(skill, model, join(out, 'preview'))
    }
  }
}
