// Explicit content catalog + local workspace maps, drafts & HITL spatial comments.
import { createHash, randomUUID } from 'node:crypto'
import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, renameSync, unlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { resources } from './resources.mjs'
import { compileTerrain, defaultBlankTerrainSpec } from './terrain.mjs'
import { commentStore } from './comments.mjs'
import { createRuntimeBridge } from './runtime-bridge.mjs'

const work = '.work/engine'
const cityBase = '.work/kaze/engine/'
const detailedTown = '.work/kaze/town/'
const cityPath = 'worlds/kazemachi.json'
const cityAssets = new Set([
  'Kazemachi.mp4', 'atlas.json', 'umioto.json', 'umioto.wav', 'world.json', 'streets.json', 'navigation.json', 'surfaces.png', 'lettering.png', 'ripples.png', 'sora.png', 'yoizora.png',
  ...'bay birds craft distant garden groves joinery marine motion neighbours paths public residents retail rooms signs slopes street summit town west keepsakes homes eaves arcades foyer ocean matsuri seseragi civic'
    .split(' ').map(key => key + '.kz'),
])
const id = /^[a-z][a-z0-9-]{0,62}$/
const draft = /^(maps\/[a-z][a-z0-9-]{0,62}\.json|buildings\/[a-z][a-z0-9-]{0,62}\.json|drafts\/[a-z][a-z0-9-]{0,62}\.(md|json))$/
const ranges = { floors: [1, 12], bays: [1, 6], doorPct: [10, 90], servicePct: [10, 90] }
const passages = ['closed', 'walk', 'service', 'both']
const hash = text => createHash('sha256').update(text).digest('hex')
const object = v => v !== null && typeof v === 'object' && !Array.isArray(v)

export const tools = {
  assets: 'assets [map|model|texture|audio|blueprint] · 列出实际可体验的直观资产（隐藏底层配置噪音）。',
  comments: 'comments [open|pending-verify|resolved|all] · 读取本机工作区空间批注（含机位坐标、FOV、画线/框选高程坡度与截图路径）。comment <id> 读单条，resolve <id> [备注] 标记待验收，comment-delete <id> 删除。',
  terrain: 'terrain <x,z | x1,z1,x2,z2> · 查询当前沙盒地图 (maps/blank-terrain.json) 在某点或剖面线上的精确高程与坡度。',
  list: 'list [关键词] · 按路径、标题或正文查找底层登记文件。read <path> 取得正文与 revision。',
  preview: 'preview <JSON 或 - 从标准输入读取> · 生成修改预览凭据 ticket（支持 maps/<id>.json、buildings/<id>.json、drafts/<id>.md|json）。review <ticket> 复查。',
  apply: 'apply <ticket> · 按原预览原子写入工作区文件。undo <ticket> 还原。STALE_BASE 时先重新 read。',
  serve: 'serve [端口] · 启动 Unity 布局引擎工作台（127.0.0.1）。',
  walk: 'walk [public|audit] · 用第一人称碰撞规则检验空间路线。',
  at: 'at "<视点链接>" · 按当前现场复核位置、海拔、坡度、朝向和试走 1 米的落点。',
  trace: 'trace [open|disabled|blocked] · 离线重跑 Agent 空间巡检蓝图链路。',
  runtime: 'runtime [summary|config|route|glass|motions|expressions|rig] · 只读读取 mate-console 管理的运行时能力（人设/记忆/技能/欲望、已脱敏路由、VR 玻璃、动作库、表情库与共享骨骼契约）。',
  'motion-recall': 'motion-recall "<发言>" · 最小闭环实验：三级漏斗快环召回、4 槽位分配与慢环渐进披露 Schema/few-shots。',
  'motion-craft': 'motion-craft <JSON|-> · 最小闭环实验：慢环 articulation 草稿体检、邻接耦合压限、Soft-Clamp 与草稿沉淀 (.work/engine/motions/)。',
  scope: '仓库正式资产只读。本机工作区路径 (.work/engine/) 包括 maps/、comments/、buildings/、drafts/，随手改随手删，不污染 Git。',
  paths: {
    'maps/<id>.json': '可生长的地图空间定义（地形 landforms/grading + 路网 roads + 地块 parcels + 构件 solids）',
    'buildings/<id>.json': '建筑单体参数草稿',
    'drafts/<id>.md': '文本草稿',
    'drafts/<id>.json': 'JSON 草稿',
  },
  id: id.source,
  maxBytes: 65536,
  maxMapBytes: 524288,
  operations: [
    { op: 'update', path: 'maps/blank-terrain.json', base: '<revision>', patch: { name: '新海湾场地' } },
    { op: 'create', path: 'drafts/idea.md', value: '# 空间构想' },
    { op: 'create', path: 'buildings/quay.json', value: { name: '临水亭', ward: 'harbor', floors: 2, bays: 3, doorPct: 50, servicePct: 50, corridor: 'walk' } },
    { op: 'delete', path: 'drafts/idea.md', base: '<revision>' },
  ],
  building: {
    required: ['name', 'ward', 'floors', 'bays', 'doorPct', 'corridor'],
    optional: ['servicePct', 'note', 'brief'],
    ward: '街区 ID；工程挂载城市 survey.json 时须匹配其 wards[].id',
    brief: '可选关联档案 ID（须符合项目 ID 规范）',
    integers: ranges, corridor: passages,
    rule: '门位沿面宽从同一端量。可省略后门。直通廊开启时必须提供与 doorPct 相同的 servicePct。',
  },
}

function check(ok, message, code = 'INVALID_INPUT') {
  if (!ok) throw Object.assign(new Error(message), { code })
}

function validateMap(value) {
  check(object(value), '地图文件需要 JSON 对象')
  if ('sizeM' in value) {
    check(Array.isArray(value.sizeM) && value.sizeM.length === 2 &&
      value.sizeM.every(n => typeof n === 'number' && n >= 20 && n <= 4000), 'sizeM 需要 [宽, 深] 米制范围 20–4000')
  }
  if ('cellM' in value) {
    check(typeof value.cellM === 'number' && value.cellM >= 0.5 && value.cellM <= 50, 'cellM 需要 0.5–50 米')
  }
  for (const key of ['landforms', 'roads', 'parcels', 'homes', 'solids', 'views']) {
    if (key in value) check(Array.isArray(value[key]), key + ' 应为数组')
  }
}

function validateBuilding(value, files) {
  const { required, optional } = tools.building
  for (const k of Object.keys(value)) check(required.includes(k) || optional.includes(k), '未知建筑字段 ' + k)
  for (const k of required) check(Object.hasOwn(value, k), '缺少 ' + k)
  check(typeof value.name === 'string' && value.name.trim(), '建筑需要名称')
  check(value.note === undefined || typeof value.note === 'string', 'note 应为文本')
  check(typeof value.ward === 'string' && id.test(value.ward), 'ward 须使用项目 ID 规范', 'UNKNOWN_WARD')
  const cities = files.filter(f => f.kind === 'city' && !f.error)
  if (cities.length) {
    const wards = cities.flatMap(c => c.value.wards ?? [])
    check(wards.some(w => w.id === value.ward), '请读取城市 survey.json 并选择已有街区', 'UNKNOWN_WARD')
  }
  if ('brief' in value) {
    check(typeof value.brief === 'string' && id.test(value.brief), 'brief 须使用项目 ID 规范', 'UNKNOWN_BRIEF')
    const briefs = files.filter(f => f.kind === 'brief')
    if (briefs.length) {
      check(briefs.some(f => f.path.endsWith('/' + value.brief + '.md')), '找不到引用的建筑档案', 'UNKNOWN_BRIEF')
    }
  }
  for (const [k, [lo, hi]] of Object.entries(ranges)) {
    if (k in value) check(Number.isInteger(value[k]) && value[k] >= lo && value[k] <= hi, k + ' 需要整数 ' + lo + '–' + hi)
  }
  check(passages.includes(value.corridor), '未知的 corridor 取值')
  check(value.corridor === 'closed' || value.servicePct === value.doorPct,
    '直通廊需要前后门对齐。请同时调整 doorPct 和 servicePct，或关闭穿廊。', 'MISALIGNED_DOORS')
}

function validate(path, value, files) {
  if (path.endsWith('.md')) check(typeof value === 'string' && value.trim(), '需要非空文本')
  else check(object(value), '需要 JSON 对象')
  if (path.startsWith('buildings/')) validateBuilding(value, files)
  if (path.startsWith('maps/')) validateMap(value)
}

function limitFor(path) {
  return path.startsWith('maps/') ? tools.maxMapBytes : tools.maxBytes
}

function describe(path, raw, kind) {
  const row = { path, kind, revision: hash(raw), bytes: Buffer.byteLength(raw), writable: draft.test(path) }
  try {
    const value = path.endsWith('.json') ? JSON.parse(raw) : raw
    const title = path === 'project.json' ? '项目清单'
      : typeof value === 'string' ? value.match(/^# (.+)/m)?.[1] : value?.name || value?.id
    return { ...row, title: typeof title === 'string' ? title : path.split('/').pop(), value }
  } catch {
    return { ...row, title: path.split('/').pop(), value: raw, error: 'JSON 格式错误' }
  }
}

export function workspace(root, { autoSeedBlankMap = false } = {}) {
  // Only internally constructed or allowlisted paths reach this function.
  function locate(relative, mkdir = false) {
    let path = root
    const parts = relative.split('/')
    for (const [i, part] of parts.entries()) {
      path = join(path, part)
      if (mkdir && i < parts.length - 1) {
        try { mkdirSync(path) } catch (e) { if (e.code !== 'EEXIST') throw e }
      }
      const stat = lstatSync(path, { throwIfNoEntry: false })
      if (!stat) continue
      check(!stat.isSymbolicLink() && (stat.isDirectory() || (stat.isFile() && stat.nlink === 1)),
        '不读取链接或特殊文件', 'UNSAFE_PATH')
    }
    return path
  }

  function ensureBlankMap(force = false) {
    const dest = locate(work + '/maps/blank-terrain.json', true)
    if (force || !existsSync(dest)) {
      const spec = defaultBlankTerrainSpec()
      writeFileSync(dest, JSON.stringify(spec, null, 2) + '\n')
    }
    return describe('maps/blank-terrain.json', readFileSync(dest, 'utf8'), 'walk')
  }

  if (autoSeedBlankMap) ensureBlankMap(false)

  function names(folder) {
    const dir = locate(folder)
    return lstatSync(dir, { throwIfNoEntry: false }) ? readdirSync(dir).sort() : []
  }
  function read(relative) {
    const path = locate(relative)
    const stat = lstatSync(path, { throwIfNoEntry: false })
    if (!stat) return null
    check(stat.isFile() && stat.size <= 16 * 1024 * 1024, '文件类型或长度不符')
    return readFileSync(path, 'utf8')
  }
  const assets = resources(root, locate)
  const comments = commentStore(locate)
  const runtime = createRuntimeBridge(root)

  function sources() {
    const files = []
    function add(path, kind) {
      const raw = read(path)
      if (raw !== null) files.push(describe(path, raw, kind))
    }
    add('project.json', 'project')
    for (const key of names('assets/scenes').filter(k => id.test(k))) {
      add('assets/scenes/' + key + '/scene.json', 'scene')
      add('assets/scenes/' + key + '/walk.json', 'walk')
    }
    for (const key of names('assets/worlds').filter(k => id.test(k))) {
      add('assets/worlds/' + key + '/survey.json', 'city')
      add('assets/worlds/' + key + '/walk.json', 'walk')
      for (const file of names('assets/worlds/' + key + '/briefs')) {
        if (/^[a-z][a-z0-9-]*\.md$/.test(file)) add('assets/worlds/' + key + '/briefs/' + file, 'brief')
      }
    }
    for (const key of names('assets/mates').filter(k => id.test(k))) {
      add('assets/mates/' + key + '/mate.json', 'mate')
    }
    add('public/motions.json', 'motion')
    add('agent/runtime/turn.mjs', 'trace')
    for (const path of ['agent/context/turn.mjs', 'agent/adapters/pi.mjs', 'studio/engine/walk.mjs', 'src/game/walk.ts']) {
      add(path, 'module')
    }
    return files
  }

  function catalog() {
    const files = sources()
    files.push(...assets.register(files))
    for (const file of files) {
      if (file.kind === 'trace') file.title = '查路 · Playground'
      if (file.kind === 'module') file.title = file.path
      if (file.kind === 'motion') file.title = '动作与动画'
    }
    for (const dir of ['maps', 'buildings', 'drafts']) {
      for (const f of names(work + '/' + dir)) {
        const path = dir + '/' + f
        if (!draft.test(path)) continue
        const raw = read(work + '/' + path)
        if (raw === null) continue
        const kind = dir === 'maps' ? 'walk' : dir === 'buildings' ? 'building' : 'draft'
        const row = describe(path, raw, kind)
        if (!row.error) {
          try { validate(path, row.value, files) } catch (e) { row.error = e.message }
        }
        files.push(row)
      }
    }
    const city = read(currentTown() + 'map.json')
    if (city != null) files.push(describe(cityPath, city, 'walk'))
    return files
  }

  // The film can keep reading its sealed set while a new detail pack is built.
  // Only pair that pack with the exact base it was made from. The studio also
  // runs with a base alone, or a self-contained detailed town on a new machine.
  function currentTown() {
    const fine = read(detailedTown + 'map.json')
    if (fine == null) return cityBase
    const base = read(cityBase + 'map.json')
    return base == null || JSON.parse(fine).base === JSON.parse(base).revision ? detailedTown : cityBase
  }

  function cityFile(name) {
    check(cityAssets.has(name), '未登记的城镇资源', 'NOT_FOUND')
    const feature = name === 'Kazemachi.mp4'
    const atlas = name === 'atlas.json'
    let edition
    if (atlas) {
      const current = read(currentTown() + 'map.json')
      edition = current && JSON.parse(current).revision
      check(/^[a-f0-9]{64}$/.test(edition), '请先生成風待町', 'NOT_FOUND')
    }
    const prefix = feature ? 'output/showcase/' : atlas ? '.work/kaze/fieldbook/' + edition.slice(0,16) + '/' :
      name === 'umioto.json' || name === 'umioto.wav' ? 'studio/kazemachi/art/' : currentTown()
    const path = locate(prefix + name)
    const stat = lstatSync(path, { throwIfNoEntry: false })
    check(stat?.isFile() && stat.size > 0 && stat.size <= (feature ? 2048 : 128) * 1024 * 1024, '请先生成風待町', 'NOT_FOUND')
    const type = feature ? 'video/mp4' : name.endsWith('.json') ? 'application/json' : name.endsWith('.png') ? 'image/png'
      : name.endsWith('.wav') ? 'audio/wav' : 'application/octet-stream'
    return { path, size: stat.size, type }
  }

  // Experiential asset view: hides raw JSON/config plumbing and exposes only tangible gameplay content.
  function experientialAssets() {
    const rows = catalog()
    const items = []
    // 1. Maps & Playable 3D Spaces (workspace maps first so Blank Terrain Sandbox leads)
    const walkMaps = rows.filter(r => r.kind === 'walk' && !r.error)
    for (const m of walkMaps) {
      if (m.path === cityPath) {
        const project = rows.find(r => r.kind === 'project')?.value
        const resident = project?.residents?.[project.activeResident]?.mate
        const mate = rows.find(r => r.kind === 'mate' && r.value?.id === resident)
        const avatar = mate?.value?.avatar?.adapter === 'deepseek' &&
          rows.find(r => r.kind === 'model' && r.owner === mate.path && !r.error)
        items.push({ id: m.path, category: 'map', title: m.title, city: m.value.city,
          modelRevision: avatar?.revision,
          subtitle: m.value.subtitle, revision: m.revision, writable: false, layers: m.value.layers })
        continue
      }
      const hasTerrain = Array.isArray(m.value?.landforms) || Array.isArray(m.value?.sizeM)
      const terrainInfo = hasTerrain ? compileTerrain(m.value).summary : null
      items.push({
        id: m.path,
        category: 'map',
        title: m.title,
        subtitle: terrainInfo
          ? `${terrainInfo.sizeM[0]}×${terrainInfo.sizeM[1]} m · 海拔 ${terrainInfo.minElevM}～${terrainInfo.maxElevM} m`
          : `${(m.value?.solids ?? []).length} 个构件`,
        revision: m.revision,
        writable: m.writable,
        layers: {
          terrain: hasTerrain ? 1 : (m.value?.solids ?? []).filter(s => s.layer === 'terrain').length,
          roads: (m.value?.roads ?? []).length + (m.value?.solids ?? []).filter(s => s.layer === 'roads').length,
          parcels: (m.value?.parcels ?? m.value?.homes ?? []).length,
          buildings: (m.value?.solids ?? []).filter(s => !s.layer || s.layer === 'shell').length,
          interiors: (m.value?.solids ?? []).filter(s => s.layer === 'furniture').length,
        },
      })
    }
    for (const s of rows.filter(r => r.kind === 'scene' && !r.error)) {
      const model = rows.find(r => r.kind === 'model' && r.owner === s.path && !r.error)
      if (!model) continue
      items.push({
        id: s.path,
        category: 'map',
        title: s.value.id === 'seaside-home' ? '神乐坂 · 海边小屋' : s.title,
        subtitle: `${Object.keys(s.value.locations ?? {}).length} 个可去位置 · 成品 GLB 场景`,
        revision: s.revision,
        modelRevision: model.revision,
        writable: false,
      })
    }
    // 2. 3D Models
    const motion = rows.find(r => r.kind === 'motion' && !r.error)
    for (const m of rows.filter(r => r.kind === 'model' && !r.error)) {
      const v = m.value
      items.push({
        id: m.path,
        category: 'model',
        title: m.title,
        subtitle: `${v.meshes.length} 网格 · ${v.materials.length} 材质` +
          (v.bones ? ` · ${v.bones} 骨骼` : '') +
          (v.clips.length ? ` · ${v.clips.length} 动画` : ''),
        revision: m.revision,
        mediaUrl: '/media/' + m.revision,
        clips: v.clips,
        motionClips: motion?.value?.model === '/' + m.path ? motion.value.clips : [],
      })
    }
    // 3. Graphics & Textures (embedded GLB textures + standalone art)
    for (const m of rows.filter(r => r.kind === 'model' && !r.error)) {
      for (const [idx, pic] of (m.value.pictures ?? []).entries()) {
        items.push({
          id: `${m.path}#tex-${idx}`,
          category: 'texture',
          title: pic.name,
          subtitle: `${m.title} 内嵌贴图 · ${(pic.size / 1024).toFixed(0)} KB`,
          revision: m.revision,
          mediaUrl: `/media/${m.revision}/${idx}`,
        })
      }
    }
    for (const g of rows.filter(r => r.kind === 'graphic' && !r.error)) {
      items.push({
        id: g.path,
        category: 'texture',
        title: g.title,
        subtitle: `场景美术图像 · ${(g.bytes / 1024).toFixed(0)} KB`,
        revision: g.revision,
        mediaUrl: '/media/' + g.revision,
      })
    }
    // 4. Audio (verified voices + ambient/music)
    for (const a of rows.filter(r => ['voice', 'sound'].includes(r.kind) && !r.error)) {
      items.push({
        id: a.path,
        category: 'audio',
        title: a.title,
        subtitle: a.kind === 'voice'
          ? `角色音色 (${a.value.language}) · ${a.value.seconds.toFixed(1)} s · ${a.value.rate} Hz`
          : `游戏音频 · ${(a.bytes / 1024).toFixed(0)} KB`,
        revision: a.revision,
        mediaUrl: '/media/' + a.revision,
      })
    }
    // 5. Blueprints (Map PCG Pipeline & Agent Execution Trace)
    items.push(
      {
        id: 'blueprint:map-pcg',
        category: 'blueprint',
        title: '地图 PCG 生成管线',
        subtitle: '自然地形 → 水系岸线 → 路网竖向 → 地块划分 → 建筑毛坯 → 室内陈设',
        blueprintKind: 'pcg',
      },
      {
        id: 'blueprint:agent-trace',
        category: 'blueprint',
        title: 'Agent 空间巡检 Trace',
        subtitle: '感知输入 → 上下文与工具组装 → Pi 决策 → 空间可达性检验 → 动作回复',
        blueprintKind: 'trace',
      },
      {
        id: 'blueprint:runtime',
        category: 'blueprint',
        title: 'Mate 运行时能力总线',
        subtitle: '人设 / 记忆 / 技能 / 欲望 / BYOK / 动作表情 / VR 玻璃（独立于 Mate 控制台，只读映射）',
        blueprintKind: 'runtime',
      }
    )
    return items
  }

  function preview(req) {
    check(object(req) && typeof req.path === 'string' && draft.test(req.path), '只允许写地图沙盒、建筑或通用草稿', 'READ_ONLY')
    const { op, path, base } = req
    const maxLen = limitFor(path)
    check(['create', 'update', 'delete'].includes(op), '不支持的操作')
    const fields = ['op', 'path']
    if (op !== 'create') fields.push('base')
    if (op !== 'delete') fields.push(op === 'update' && 'patch' in req ? 'patch' : 'value')
    check(fields.length === Object.keys(req).length && fields.every(k => Object.hasOwn(req, k)), '本次操作需要 ' + fields.join(', '))
    const before = read(work + '/' + path)
    if (before !== null) check(Buffer.byteLength(before) <= maxLen, '已有文件超过草稿上限')
    if (op === 'create') check(before === null, '路径已存在', 'EXISTS')
    else check(before !== null && base === hash(before), '请重新读取文件和 revision', 'STALE_BASE')
    let after = null
    if (op !== 'delete') {
      let value = req.value
      if ('patch' in req) {
        const old = describe(path, before).value
        check(object(old) && object(req.patch), 'patch 只合并 JSON 对象的顶层字段')
        value = { ...old, ...req.patch }
      }
      validate(path, value, sources())
      after = typeof value === 'string' ? value : JSON.stringify(value, null, 2) + '\n'
      check(Buffer.byteLength(after) <= maxLen, '文件超过大小上限')
    }
    check(before !== after, '文件无变化', 'UNCHANGED')
    const data = JSON.stringify({ op, path, before, after })
    const ticket = hash(data)
    const dest = locate(work + '/history/' + ticket + '.json', true)
    try { writeFileSync(dest, data, { flag: 'wx' }) } catch (e) { if (e.code !== 'EEXIST') throw e }
    return review(ticket)
  }

  function review(ticket) {
    check(typeof ticket === 'string' && /^[a-f0-9]{64}$/.test(ticket), '无效的预览凭据')
    const data = read(work + '/history/' + ticket + '.json')
    check(data && hash(data) === ticket, '找不到预览或预览已损坏', 'BAD_TICKET')
    const change = JSON.parse(data)
    check(typeof change.path === 'string' && draft.test(change.path), '非草稿路径', 'READ_ONLY')
    const current = read(work + '/' + change.path)
    const state = current === change.before ? 'ready' : current === change.after ? 'applied' : 'stale'
    const result = { ticket, ...change, state }
    if (change.path.endsWith('.json') && change.op === 'update') {
      const old = describe(change.path, change.before).value
      const next = describe(change.path, change.after).value
      if (object(old) && object(next)) {
        result.fields = [...new Set([...Object.keys(old), ...Object.keys(next)])].filter(k =>
          JSON.stringify(old[k]) !== JSON.stringify(next[k]))
      }
    }
    return result
  }

  function apply(ticket, reverse = false) {
    const lock = locate(work + '/write.lock', true)
    try { writeFileSync(lock, String(process.pid), { flag: 'wx' }) }
    catch (e) { check(e.code !== 'EEXIST', '另一个写入正在进行，请稍后重试', 'BUSY'); throw e }
    try {
      const { path, before, after, state } = review(ticket)
      check(state === (reverse ? 'applied' : 'ready'), '文件已变化，请先读回最新内容', 'STALE_BASE')
      const value = reverse ? before : after
      const dest = locate(work + '/' + path, true)
      if (value === null) unlinkSync(dest)
      else {
        if (!reverse) validate(path, describe(path, value).value, sources())
        const tmp = dest + '.' + randomUUID()
        writeFileSync(tmp, value, { flag: 'wx' })
        try { renameSync(tmp, dest) } catch (e) { unlinkSync(tmp); throw e }
      }
      return { path, revision: value === null ? null : hash(value), ticket, action: reverse ? 'undo' : 'apply' }
    } finally { unlinkSync(lock) }
  }

  return {
    root,
    catalog,
    cityFile,
    cityData: name => JSON.parse(readFileSync(cityFile(name + '.json').path, 'utf8')),
    assets: experientialAssets,
    ensureBlankMap,
    comments,
    runtime,
    preview,
    review,
    apply,
    binary: (revision, index) => assets.binary(catalog(), revision, index),
  }
}
