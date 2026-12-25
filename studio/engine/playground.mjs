// Production turn preparation and Pi loop with an in-memory, deterministic response stream.
// No external model request, environment, player memory, or game action.
import { obj } from '@earendil-works/pi-schema'
import { prepareTurn, runTurn } from '../../agent/index.mjs'
import { routeTo } from '../../src/game/walk.ts'
import { call, response } from '../../tests/fixtures/pi-stream.mjs'
import { checkRoute } from './walk.mjs'

function checkHomeScene(scene, blocked) {
  const origin = scene.locations.room
  if (!origin) throw Error('场景缺少起始位置 room')
  const visits = [{ name: origin.label, level: origin.feet[1] }]
  const reachable = []
  let stepsTotal = 0
  for (const [id, loc] of Object.entries(scene.locations)) {
    if (id === 'room') continue
    if (blocked && Math.abs(loc.feet[1] - origin.feet[1]) > 0.5) {
      throw Error('楼梯通路受阻，无法前往 ' + loc.label)
    }
    const route = routeTo(origin.feet, loc.feet)
    if (!route) throw Error('无法从 ' + origin.label + ' 走到 ' + loc.label)
    stepsTotal += route.length
    reachable.push(loc.label)
    visits.push({ name: loc.label, level: loc.feet[1] })
  }
  return { origin: origin.label, reachable, waypoints: stepsTotal, visits }
}

export async function simulate(target, mode = 'open') {
  if (!['open', 'disabled', 'blocked'].includes(mode)) throw Error('未知的试跑条件')
  const isWalk = target.kind === 'walk'
  const data = target.value
  const steps = []
  const report = (module, name, detail) => steps.push({ module, name, detail })
  const input = {
    text: isWalk ? '从起点出发，沿路线能走进哪些地点？' : '从客厅出发，能走到屋里和户外的哪些位置？',
    language: 'zh',
  }
  const profile = {
    systemPrompt: '你是空间巡检向导。',
    memory: { recentTurns: 0, savedLimit: 0, notes: [] },
    skills: { check_space: { enabled: mode !== 'disabled', instruction: '只报告实际走通的地点。' } },
  }
  const tool = {
    name: 'check_space',
    label: '查通行路线',
    description: isWalk ? '逐步检查步行几何路线' : '按场景步行网格检验各房间可达性',
    required: true,
    parameters: obj({}),
    async execute() {
      try {
        if (isWalk) {
          const candidate = structuredClone(data)
          if (mode === 'blocked') {
            const cut = candidate.solids.find(p => p.layer === 'roads' && p.floor) ?? candidate.solids[0]
            candidate.solids = candidate.solids.filter(p => p !== cut)
          }
          const result = checkRoute(candidate)
          report('studio/engine/walk.mjs', '路线检查', result)
          const homes = new Set((data.homes ?? []).map(h => h.label))
          const visited = new Set(result.visits.map(stop => stop.name).filter(name => !homes.size || homes.has(name)))
          return { content: [{ type: 'text', text: [...visited].join('、') }], details: { checked: true } }
        }
        const result = checkHomeScene(data, mode === 'blocked')
        report('src/game/walk.ts', '空间可达性检查', result)
        return { content: [{ type: 'text', text: result.reachable.join('、') }], details: { checked: true } }
      } catch (error) {
        report(isWalk ? 'studio/engine/walk.mjs' : 'src/game/walk.ts', '路线未走通', error.message)
        throw error
      }
    },
  }
  const turn = prepareTurn({
    input,
    state: { mate: { name: '小舟' }, recent: [], saved: [] },
    profile,
    sources: { describe: () => ({ observations: [isWalk ? '当前位于步行空间起点。' : '当前位置为神乐坂海边小屋客厅。'] }) },
    candidates: [tool],
  })
  report('agent/context/turn.mjs', '上下文与工具选择', {
    input: input.text,
    tools: turn.tools.map(t => t.name),
    disabled: turn.disabled,
    memory: turn.memory,
    selection: turn.selection,
  })
  const model = {
    id: 'offline', name: 'offline', url: 'https://example.invalid/chat/completions',
    sampling: () => ({ temperature: 0 }),
    async request(body) {
      const req = JSON.parse(body)
      const last = req.messages.at(-1)
      const plan = turn.tools.length > 0 && last.role !== 'tool'
      report('agent/adapters/pi.mjs', plan ? '模拟模型请求工具' : '模拟模型组织回复', {
        messages: req.messages.map(m => ({ role: m.role, content: m.content })),
        toolChoice: req.tool_choice,
      })
      if (plan) return call('check_space', 'space')
      return response([{ content: last.role === 'tool' ? '[soft]走通的有' + last.content + '。' : '[think]我现在查不了这条路。' }])
    },
  }
  const trace = { steps: 0, tools: [] }
  const reply = await Array.fromAsync(runTurn({
    turn, model, trace, signal: new AbortController().signal,
    fallback: () => '[think]路线未走通，我没法确认。',
  }))
  report('agent/runtime/turn.mjs', '本轮结果', { trace, reply })
  return { mode, target: target.path, simulatedModel: true, steps, trace, reply }
}
