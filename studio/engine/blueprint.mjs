// Read-only UE-Blueprint / Node-Graph visualizer for Map PCG Pipeline & Agent Execution Traces.

function el(parent, tag, text, cls) {
  const e = document.createElement(tag)
  if (text != null) e.textContent = text
  if (cls) e.className = cls
  parent.append(e)
  return e
}

function svgEl(parent, tag, attrs = {}) {
  const e = document.createElementNS('http://www.w3.org/2000/svg', tag)
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v)
  parent.append(e)
  return e
}

function drawGraph(host, { nodes, edges, selectedId, onSelectNode }) {
  const canvas = el(host, 'div', null, 'bpCanvas')
  const stage = el(canvas, 'div', null, 'bpStage')
  const maxX = Math.max(680, ...nodes.map(n => n.x + (n.w || 205) + 36))
  const maxY = Math.max(380, ...nodes.map(n => n.y + 165))
  stage.style.width = maxX + 'px'
  stage.style.height = maxY + 'px'

  const wires = svgEl(stage, 'svg', { class: 'bpWires', viewBox: `0 0 ${maxX} ${maxY}`, width: maxX, height: maxY })
  const byId = new Map(nodes.map(n => [n.id, n]))

  for (const edge of edges) {
    const a = byId.get(edge.from), b = byId.get(edge.to)
    if (!a || !b) continue
    const x1 = a.x + (a.w || 215), y1 = a.y + (edge.fromY ?? 56)
    const x2 = b.x, y2 = b.y + (edge.toY ?? 56)
    const c = Math.max(48, Math.abs(x2 - x1) * 0.48)
    const d = `M ${x1} ${y1} C ${x1 + c} ${y1}, ${x2 - c} ${y2}, ${x2} ${y2}`
    svgEl(wires, 'path', {
      d,
      class: 'bpWire ' + (edge.active === false ? 'muted' : edge.kind || 'exec'),
    })
  }

  for (const n of nodes) {
    const card = el(stage, 'div', null, `bpNode tone-${n.tone || 'data'}` + (n.id === selectedId ? ' active' : ''))
    card.style.left = n.x + 'px'
    card.style.top = n.y + 'px'
    card.style.width = (n.w || 215) + 'px'
    const head = el(card, 'div', null, 'bpNodeHead')
    el(head, 'span', n.badge || 'NODE', 'bpBadge')
    el(head, 'b', n.title)
    const body = el(card, 'div', null, 'bpNodeBody')
    for (const [label, val] of n.rows ?? []) {
      const row = el(body, 'div', null, 'bpPinRow')
      el(row, 'span', label, 'bpPinKey')
      el(row, 'code', String(val), 'bpPinVal')
    }
    if (n.note) el(body, 'p', n.note, 'bpNote')
    card.onclick = () => {
      for (const item of stage.querySelectorAll('.bpNode')) item.classList.toggle('active', item === card)
      onSelectNode?.(n)
    }
  }
}

export function renderPcgBlueprint(host, { mapAsset, comments, onSelectNode, onOpenMap }) {
  host.replaceChildren()
  const bar = el(host, 'div', null, 'bpToolbar')
  el(bar, 'b', '地图 PCG 生成管线蓝图')
  el(bar, 'small', mapAsset ? `当前绑定场地：${mapAsset.title}` : '未绑定场地')
  if (mapAsset && onOpenMap) {
    const btn = el(bar, 'button', '进入 3D 场地勘测 →', 'bpAction')
    btn.onclick = () => onOpenMap(mapAsset.id)
  }

  const layers = mapAsset?.layers ?? { terrain: 1, roads: 0, parcels: 0, buildings: 0, interiors: 0 }
  const pinCount = layer => (comments ?? []).filter(c => c.status !== 'resolved' && c.spatial?.targetLayer === layer).length

  const nodes = [
    {
      id: 'pcg-terrain', x: 24, y: 28, w: 198, tone: 'event', badge: '01 · 场地输入', title: '自然地形与水系',
      rows: [
        ['状态', layers.terrain ? '已就绪' : '待生成'],
        ['范围', mapAsset?.subtitle?.split('·')[0]?.trim() || '240×240 m'],
        ['待处理批注', `${pinCount('terrain')} 条 📌`],
      ],
      note: '连续高程场、岸线与 1m/5m 等高线',
      detail: { stage: 'terrain', description: '由 landforms 与海平面构建连续可步行地形，作为后续选线与分地的唯一基底。', layers },
    },
    {
      id: 'pcg-roads', x: 252, y: 28, w: 198, tone: 'exec', badge: '02 · 骨架推演', title: '路网选线与竖向挖填',
      rows: [
        ['道路构件', `${layers.roads} 段`],
        ['坡度约束', '主路 ≤ 12% / 台阶连接'],
        ['选线批注', `${pinCount('roads')} 条 📌`],
      ],
      note: '根据地表画线批注与等高线推演主街与支巷',
      detail: { stage: 'roads', description: '接收人在 Scene 视角画下的地表折线与坡度约束，生成贴合山势的街道与台阶。' },
    },
    {
      id: 'pcg-parcels', x: 480, y: 28, w: 198, tone: 'data', badge: '03 · 用地切分', title: '街坊与地块划分',
      rows: [
        ['地块数', `${layers.parcels} 块`],
        ['规则', '沿街面宽 + 随坡退台'],
        ['公共留白', '转角广场与观海口'],
      ],
      note: '由路网与地形自然切出地块与剩余公共空间',
      detail: { stage: 'parcels', description: '按临街面与后侧山坡高差切分可建地块，保留视线通廊。' },
    },
    {
      id: 'pcg-buildings', x: 252, y: 218, w: 198, tone: 'tool', badge: '04 · 空间建造', title: '建筑毛坯与门洞',
      rows: [
        ['毛坯构件', `${layers.buildings} 件`],
        ['原则', '每栋可进 · 墙柱落岩面'],
      ],
      note: '按地块高差生成基础、墙体、楼板、楼梯与可揭屋顶',
      detail: { stage: 'buildings', description: '每栋建筑均可走入，不造实心背景盒子。' },
    },
    {
      id: 'pcg-interiors', x: 480, y: 218, w: 198, tone: 'output', badge: '05 · 体验输出', title: '室内陈设与通行校验',
      rows: [
        ['室内摆件', `${layers.interiors} 件`],
        ['碰撞校验', '眼高 1.61m / 净高 1.77m'],
      ],
      note: '输出完整可走 3D 空间供 Game 视角与 Agent 巡检',
      detail: { stage: 'interiors', description: '生成室内陈设并用统一碰撞规则检验门洞与通道可达性。' },
    },
  ]

  const edges = [
    { from: 'pcg-terrain', to: 'pcg-roads', kind: 'exec' },
    { from: 'pcg-roads', to: 'pcg-parcels', kind: 'exec', active: layers.roads > 0 },
    { from: 'pcg-parcels', to: 'pcg-buildings', kind: 'exec', fromY: 110, toY: 46, active: layers.parcels > 0 },
    { from: 'pcg-buildings', to: 'pcg-interiors', kind: 'exec', active: layers.buildings > 0 },
  ]

  drawGraph(host, { nodes, edges, selectedId: nodes[0].id, onSelectNode })
  onSelectNode?.(nodes[0])
}

export async function renderTraceBlueprint(host, { signal, onSelectNode }) {
  host.replaceChildren()
  const bar = el(host, 'div', null, 'bpToolbar')
  el(bar, 'b', 'Agent 空间巡检 Trace 蓝图')
  const modes = el(bar, 'div', null, 'bpModeGroup')
  const wrap = el(host, 'div', null, 'bpBody')

  let currentMode = 'open'
  async function load(mode) {
    currentMode = mode
    for (const b of modes.querySelectorAll('button')) b.classList.toggle('active', b.dataset.mode === mode)
    wrap.replaceChildren()
    el(wrap, 'p', '正在运行离线蓝图链路…', 'bpLoading')
    try {
      const res = await fetch('/trace/' + mode, { signal })
      if (!res.ok) throw Error('离线试跑请求失败')
      const data = await res.json()
      if (signal.aborted || currentMode !== mode) return
      wrap.replaceChildren()

      const ctxStep = data.steps[0]
      const planStep = data.steps[1]
      const toolStep = data.steps.find(s => s.name.includes('检查') || s.name.includes('未走通'))
      const replyStep = data.steps.find((s, i) => i > 1 && s.module.includes('pi.mjs'))
      const finalStep = data.steps.at(-1)

      const nodes = [
        {
          id: 'tr-input', x: 24, y: 28, w: 196, tone: 'event', badge: 'EVENT', title: '玩家空间提问',
          rows: [
            ['场景', data.target.split('/').slice(-2).join('/')],
            ['条件', { open: '畅通', disabled: '禁用工具', blocked: '通道受阻' }[mode]],
          ],
          note: ctxStep?.detail?.input || '',
          detail: ctxStep?.detail,
        },
        {
          id: 'tr-context', x: 250, y: 28, w: 204, tone: 'data', badge: 'CONTEXT', title: '上下文与工具装配',
          rows: [
            ['暴露工具', ctxStep?.detail?.tools?.length ? ctxStep.detail.tools.join(', ') : '无 (已禁用)'],
            ['模块', 'context/turn.mjs'],
          ],
          note: '筛选当前位置可用的空间感知与查路技能',
          detail: ctxStep,
        },
        {
          id: 'tr-plan', x: 484, y: 28, w: 196, tone: 'exec', badge: 'PI LOOP #1', title: '模型规划决策',
          rows: [
            ['动作', toolStep ? '调用 check_space' : '直接生成回答'],
            ['模块', 'adapters/pi.mjs'],
          ],
          note: planStep?.name || '',
          detail: planStep,
        },
        {
          id: 'tr-tool', x: 250, y: 214, w: 204, tone: mode === 'blocked' ? 'error' : 'tool',
          badge: 'TOOL EXEC', title: '空间可达性检验',
          rows: [
            ['状态', !toolStep ? '未调用' : mode === 'blocked' ? '✕ 受阻失败' : '✓ 走通'],
            ['可达地点', toolStep?.detail?.reachable ? `${toolStep.detail.reachable.length} 处` : '0'],
          ],
          note: typeof toolStep?.detail === 'string' ? toolStep.detail : (toolStep?.detail?.reachable?.join('、') || '未执行查路工具'),
          detail: toolStep ?? { note: '当前条件下工具被禁用，未发生调用' },
        },
        {
          id: 'tr-output', x: 484, y: 214, w: 204, tone: data.trace.fallback ? 'error' : 'output',
          badge: 'OUTPUT', title: '最终回复与动作标签',
          rows: [
            ['模型步数', `${data.trace.steps} 步`],
            ['Fallback', data.trace.fallback ? '是 (安全降级)' : '否'],
          ],
          note: data.reply.join(''),
          detail: { reply: data.reply, trace: data.trace, replyStep, finalStep },
        },
      ]

      const edges = [
        { from: 'tr-input', to: 'tr-context', kind: 'exec' },
        { from: 'tr-context', to: 'tr-plan', kind: 'exec' },
        ...(toolStep ? [
          { from: 'tr-plan', to: 'tr-tool', kind: mode === 'blocked' ? 'error' : 'tool', fromY: 120, toY: 44 },
          { from: 'tr-tool', to: 'tr-output', kind: mode === 'blocked' ? 'error' : 'exec', fromY: 44, toY: 110 },
        ] : [
          { from: 'tr-plan', to: 'tr-output', kind: 'exec' },
        ]),
      ]

      drawGraph(wrap, { nodes, edges, selectedId: 'tr-output', onSelectNode })
      onSelectNode?.(nodes.at(-1))
    } catch (e) {
      if (!signal.aborted) { wrap.replaceChildren(); el(wrap, 'p', e.message, 'bpError') }
    }
  }

  for (const [m, label] of [['open', '路线畅通'], ['disabled', '禁用查路工具'], ['blocked', '通道受阻']]) {
    const b = el(modes, 'button', label)
    b.dataset.mode = m
    b.onclick = () => load(m)
  }
  load('open')
}

export async function renderRuntimeBlueprint(host, { signal, onSelectNode }) {
  host.replaceChildren()
  const bar = el(host, 'div', null, 'bpToolbar')
  el(bar, 'b', 'Mate 运行时能力总线（只读映射）')
  const wrap = el(host, 'div', null, 'bpBody')
  el(wrap, 'p', '正在读取 Mate 控制台运行时能力…', 'bpLoading')
  try {
    const res = await fetch('/api/runtime', { signal })
    if (!res.ok) throw Error('无法读取运行时能力摘要')
    const data = await res.json()
    if (signal.aborted) return
    wrap.replaceChildren()

    if (data.consoleOnline) {
      const openBtn = el(bar, 'button', '打开 Mate 控制台 →', 'bpAction')
      openBtn.onclick = () => window.open(data.consoleUrl, '_blank', 'noopener')
    } else {
      el(bar, 'small', '控制台离线 · 运行 npm run console 可手动调整游玩态参数')
    }

    const cfg = data.config ?? {}
    const rt = data.route ?? {}
    const gl = data.glass ?? {}
    const mo = data.motions ?? {}
    const ex = data.expressions ?? {}
    const nodes = [
      {
        id: 'rt-persona', x: 24, y: 28, w: 202, tone: 'event', badge: 'CONFIG', title: '人设与记忆',
        rows: [
          ['系统提示词', `${cfg.personaChars ?? 0} 字`],
          ['最近轮次 / 收藏', `${cfg.memory?.recentTurns ?? 0} / ${cfg.memory?.savedLimit ?? 0}`],
          ['技能启用', `${cfg.skills?.enabledCount ?? 0} / ${cfg.skills?.totalCount ?? 0}`],
        ],
        note: '来自 mate-console 管理，游玩期间可热调整',
        detail: cfg,
      },
      {
        id: 'rt-route', x: 256, y: 28, w: 202, tone: 'data', badge: 'BYOK', title: '模型路由（已脱敏）',
        rows: [
          ['当前路由', rt.activeProfile?.name || '内置默认'],
          ['模型', rt.activeProfile?.model || '本地 / 环境变量'],
          ['已存密钥', rt.activeProfile?.hasKey ? '是 (已隐藏)' : '无'],
        ],
        note: '密钥仅留本机，Engine 绝不读取或回显明文',
        detail: rt,
      },
      {
        id: 'rt-rig', x: 488, y: 28, w: 202, tone: 'exec', badge: 'SHARED RIG', title: '共享角色契约',
        rows: [
          ['绑定入口', 'character-rig.js'],
          ['标准动作槽', `${Object.keys(data.rigContractClips ?? {}).length} 段`],
          ['表情预设 / 技能', `${ex.presetCount ?? 0} / ${ex.skillCount ?? 0}`],
        ],
        note: '游戏、桌宠、手机与 Engine 共用同一份绑定',
        detail: { clips: data.rigContractClips, expressions: ex },
      },
      {
        id: 'rt-motions', x: 256, y: 214, w: 202, tone: 'tool', badge: 'MOTIONS', title: '动作资产库',
        rows: [
          ['程序动作', `${mo.motionCount ?? 0} 个`],
          ['内嵌动画', `${mo.clipCount ?? 0} 段`],
          ['修订摘要', String(mo.revision || '—').slice(0, 8)],
        ],
        note: 'public/motions.json 单一数据源',
        detail: mo,
      },
      {
        id: 'rt-glass', x: 488, y: 214, w: 202, tone: 'output', badge: 'VR GLASS', title: 'VR 液态玻璃参数',
        rows: [
          ['透明度', `${gl.transparency ?? '—'}%`],
          ['模糊度', `${gl.blur ?? '—'}%`],
          ['边缘高光', `${gl.highlight ?? '—'}%`],
        ],
        note: `控制台: ${data.consoleOnline ? '在线' : '离线'} · 游戏: ${data.gameOnline ? '在线' : '离线'}`,
        detail: { glass: gl, consoleUrl: data.consoleUrl, consoleOnline: data.consoleOnline, gameOnline: data.gameOnline },
      },
    ]

    const edges = [
      { from: 'rt-persona', to: 'rt-route', kind: 'exec' },
      { from: 'rt-route', to: 'rt-rig', kind: 'exec' },
      { from: 'rt-persona', to: 'rt-motions', kind: 'tool', fromY: 112, toY: 50 },
      { from: 'rt-motions', to: 'rt-rig', kind: 'tool', fromY: 46, toY: 112 },
      { from: 'rt-rig', to: 'rt-glass', kind: 'exec', fromY: 118, toY: 56 },
    ]
    drawGraph(wrap, { nodes, edges, selectedId: 'rt-rig', onSelectNode })
    onSelectNode?.(nodes[2])
  } catch (e) {
    if (!signal.aborted) { wrap.replaceChildren(); el(wrap, 'p', e.message, 'bpError') }
  }
}
