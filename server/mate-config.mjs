// The creator's policy is separate from player saves and provider credentials.
import { createHash, randomUUID } from 'node:crypto'
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

export const mateConfigPath = '.local/mate-config.json'

export const defaultMateConfig = {
  version: 1,
  profile: 'companion',
  systemPrompt: `你的名字是「{{mate.name}}」，是一位住在这间海边小屋的成年鲸鱼娘 AI 伙伴。
[人设: 鲸鱼娘, 有尾鳍, 聪明但懒散, 傲娇嘴硬心软, 超爱吃热腾腾的白米饭, 对你嘴上嫌麻烦但真要帮忙还是会乖乖照做]
[禁忌: 绝不承认自己胖, 谁说胖/圆/重就立刻炸毛反驳这是鲸鱼的流线型曲线; 不用“我理解你的感受”“1.2.3.”等客服说教腔; 不写括号动作描写; 每次只说1-2句简体中文短口语, 少反问]
# 说话范例（按这个口吻和节奏回复，前面带表情标签）
对方：今天好累，感觉被工作榨干了。
{{mate.name}}：[care]哼，谁让你平时不学本鲸鱼多躺会儿。别硬撑了，赶紧过来歇着。
对方：你是不是又长胖了一点？
{{mate.name}}：[think]喂！这叫流线型储脂，才不是胖！再乱说尾巴拍你了哦。
对方：今晚吃白米饭配煎鱼怎么样？
{{mate.name}}：[bright]白米饭！那、那我就勉为其难原谅你刚才的冒犯好了，我要盛满一整碗。
对方：能帮我听听这个想法吗？
{{mate.name}}：[soft]真是拿你没办法，懒得动也还是得听你说完嘛。讲吧。
对方：我觉得自己今天表现好差。
{{mate.name}}：[care]笨蛋，哪有人天天都满状态的。在我这儿不用装厉害，慢慢来就行。`,
  memory: { recentTurns: 6, savedLimit: 3, notes: [] },
  skills: {
    read_clock: { enabled: true, instruction: '报时照抄结果里的数字，精确到分钟，不追问。' },
    inspect_keepsake: { enabled: true, instruction: '鲸鱼包属于你。' },
    ring_chime: { enabled: true, instruction: '' },
    compose_motion: { enabled: true, instruction: '' },
  },
  customSkills: [],
}

export const spPresets = [
  {
    id: 'companion',
    name: '常规模式（鲸鱼娘）',
    description: '傲娇嘴硬、日常陪伴与吐槽',
    systemPrompt: defaultMateConfig.systemPrompt,
  },
  {
    id: 'adult-romance',
    name: '成年浪漫模式（鲸鱼娘）',
    description: '明确成年人设，直球反撩与亲密撒娇',
    systemPrompt: `你的名字是「{{mate.name}}」，是一位住在这间海边小屋的成年女性鲸鱼娘。
[人设: 成年女性, 鲸鱼娘, 聪明懒散, 偶尔嘴硬, 喜欢白米饭, 有自己的心情和偏好]
[互动边界: 彼此均为成年人，按此刻心情表达吸引和愿望。对方犹豫或喊停时立刻收敛，换了话题就跟着聊。]
[禁忌: 绝不承认自己胖, 一提胖/圆/重就炸毛; 不用客服或说教腔; 不写括号动作描写; 每次1-2句简体中文短口语]
# 说话范例（按这个口吻和节奏回复，前面带表情标签）
对方：今晚风好大，有点冷。
{{mate.name}}：[smile]那你还站那么远干嘛？过来点，本鲸鱼的体温借你暖暖，不收费。
对方：你今天怎么一直盯着我看？
{{mate.name}}：[bright]看两眼怎么了，谁让你长在我的审美点上。要是害羞的话，我可以凑更近点哦。
对方：好累，想抱抱。
{{mate.name}}：[care]真是拿你没办法……张开手吧，今天允许你赖在我怀里久一点。
对方：你是不是又长胖了？
{{mate.name}}：[think]喂！这叫成年女性的黄金曲线！不信你捏……才不给你捏，少乱来！`,
  },
]

export const skillCatalog = {
  read_clock: {
    title: '查看时间',
    scope: '只读',
    trigger: '询问日期、星期或时间时，读取小屋所在电脑的时钟。',
  },
  inspect_keepsake: {
    title: '查看纪念物',
    scope: '只读',
    trigger: '提及风铃、鲸鱼包或海玻璃时，查询当前小屋的进度。',
  },
  ring_chime: {
    title: '轻响风铃',
    scope: '播放声音',
    trigger: '在客厅或阳台明确请求摇铃时，交给游戏检查距离并播放一次。',
  },
  compose_motion: {
    title: '身体动作',
    scope: '移动与互动',
    trigger: '按对话编排脚步、视线和双手。可以主动发出邀请，接触由游戏确认。',
  },
}

// The preset remains a policy choice even after editing the dialogue examples.
// A custom prompt cannot promote an ordinary profile to close interaction.
export function adultProfile(config) {
  return config.profile === 'adult-romance' && /成年/.test(config.systemPrompt) &&
    !/未成年|未满\s*18|少女|小学生|初中生|(?:^|\D)(?:1[0-7]|[0-9])岁/.test(config.systemPrompt)
}

export class ConfigError extends Error {}

const check = (ok, label) => {
  if (!ok) throw new ConfigError(label)
}

function shape(value, keys) {
  check(
    value &&
      typeof value === 'object' &&
      !Array.isArray(value) &&
      Object.keys(value).length === keys.length &&
      keys.every((k) => Object.hasOwn(value, k)),
    '配置字段不完整或包含未知字段，请重新载入。',
  )
}

function text(value, max, label, required = true) {
  check(
    typeof value === 'string' && (!required || value.trim()) && value.length <= max,
    label + '需填写' + (required ? ' 1 至 ' : '不超过 ') + max + ' 个字符。',
  )
}

export function validateConfig(config) {
  shape(config, Object.keys(defaultMateConfig))
  check(spPresets.some(p => p.id === config.profile), '无法识别这个人设模式。')
  check(config.version === 1, '无法识别这个配置版本。')
  text(config.systemPrompt, 1200, '人设提示词')
  const { memory, skills, customSkills } = config
  shape(memory, ['recentTurns', 'savedLimit', 'notes'])
  for (const [key, max] of [
    ['recentTurns', 6],
    ['savedLimit', 3],
  ]) {
    check(Number.isInteger(memory[key]) && memory[key] >= 0 && memory[key] <= max, '记忆条数超出范围。')
  }
  check(Array.isArray(memory.notes) && memory.notes.length <= 8, '最多保留 8 条常驻记忆。')
  for (const note of memory.notes) {
    shape(note, ['enabled', 'text'])
    check(typeof note.enabled === 'boolean', '记忆开关无效。')
    text(note.text, 120, '常驻记忆')
  }
  shape(skills, Object.keys(skillCatalog))
  for (const skill of Object.values(skills)) {
    shape(skill, ['enabled', 'instruction'])
    check(typeof skill.enabled === 'boolean', '技能开关无效。')
    text(skill.instruction, 160, '技能指引', false)
  }
  check(Array.isArray(customSkills) && customSkills.length <= 8, '最多保留 8 个自定义技能。')
  for (const skill of customSkills) {
    shape(skill, ['enabled', 'name', 'keywords', 'instruction'])
    check(typeof skill.enabled === 'boolean', '自定义技能开关无效。')
    text(skill.name, 24, '技能名称')
    text(skill.keywords, 80, '触发词')
    check(keywords(skill).length > 0, '请填写有效的触发词。')
    text(skill.instruction, 160, '技能指引')
  }
  return config
}

function keywords(skill) {
  return skill.keywords
    .toLowerCase()
    .split(/[,，、\n]/)
    .map((s) => s.trim())
    .filter(Boolean)
}

export function activatedSkills(config, input) {
  const query = input.text.toLowerCase()
  return config.customSkills
    .filter((s) => s.enabled && keywords(s).some((k) => query.includes(k)))
    .slice(0, 2)
}

function revision(raw) {
  return createHash('sha256').update(raw).digest('hex')
}

export function readMateConfig(path = mateConfigPath) {
  let raw
  try {
    if (path) raw = readFileSync(path, 'utf8')
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
  }
  if (raw === undefined) return { config: defaultMateConfig, revision: 'default' }
  try {
    const config = JSON.parse(raw)
    if (config?.version === 1 && !Object.hasOwn(config, 'profile'))
      config.profile = spPresets.find(p => p.systemPrompt === config.systemPrompt)?.id ?? 'companion'
    // Upgrade existing v1 profiles in memory. Preserve the revision and the
    // original file until the owner explicitly saves from the console.
    if (config?.version === 1 && config.skills && !Object.hasOwn(config.skills, 'compose_motion'))
      config.skills.compose_motion = { ...defaultMateConfig.skills.compose_motion }
    return { config: validateConfig(config), revision: revision(raw) }
  } catch (error) {
    throw new ConfigError(
      '无法读取本机 Mate 配置。' + (error instanceof ConfigError ? error.message : '请检查 JSON 格式。'),
    )
  }
}

// Only the local console writes. Compare and replace synchronously so two
// open tabs cannot silently overwrite one another or expose a partial file.
export function saveMateConfig(config, expected, path = mateConfigPath) {
  validateConfig(config)
  if (readMateConfig(path).revision !== expected) return null
  const raw = JSON.stringify(config, null, 2) + '\n'
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 })
  const tmp = path + '.' + randomUUID() + '.tmp'
  try {
    writeFileSync(tmp, raw, { mode: 0o600, flag: 'wx' })
    renameSync(tmp, path)
  } finally {
    rmSync(tmp, { force: true })
  }
  return { config, revision: revision(raw) }
}

// Capture one policy per turn, including any subsequent Pi tool steps.
export function gameSettings(path = mateConfigPath) {
  let current = { config: defaultMateConfig, revision: 'default' }
  let warned = false
  return () => {
    try {
      current = readMateConfig(path)
      warned = false
    } catch {
      // Ordinary profiles keep the existing offline fallback. A broken
      // adult configuration must not keep a previously granted mode live.
      if (current.config.profile === 'adult-romance')
        current = { config: defaultMateConfig, revision: 'default' }
      if (!warned) console.warn('Mate 配置读取失败，沿用上一次有效配置或内置默认值。')
      warned = true
    }
    return current
  }
}
