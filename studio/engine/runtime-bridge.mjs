// Read-only capability bridge exposing mate-console's runtime domains to studio/engine & local Agents.
// Runtime editing forms remain in mate-console/ so gameplay tweaks stay decoupled from the engine.
import { resolve } from 'node:path'
import { CHARACTER_CLIPS } from '../../shared/character-rig.js'
import { readMateConfig, mateConfigPath, skillCatalog } from '../../server/mate-config.mjs'
import { readByokConfig, byokConfigPath, maskByok } from '../../server/byok.mjs'
import { readGlass } from '../../server/vr-glass.mjs'
import { readExpressions, readMotions } from '../../server/motions.mjs'

function safe(fn, fallback) {
  try { return fn() }
  catch (e) { return { ...fallback, error: e.message } }
}

async function probeUrl(url) {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(450), redirect: 'error' })
    return res.ok || res.status === 401 || res.status === 403
  } catch {
    return false
  }
}

export function createRuntimeBridge(root) {
  const cfgPath = resolve(root, mateConfigPath)
  const byokPath = resolve(root, byokConfigPath)

  function config() {
    return safe(() => {
      const { config: cfg, revision } = readMateConfig(cfgPath)
      const enabledSkills = Object.entries(cfg.skills ?? {})
        .filter(([, s]) => s?.enabled !== false)
        .map(([id]) => id)
      return {
        source: mateConfigPath,
        revision,
        personaChars: (cfg.systemPrompt || '').length,
        personaPreview: (cfg.systemPrompt || '').slice(0, 180),
        memory: {
          recentTurns: cfg.memory?.recentTurns,
          savedLimit: cfg.memory?.savedLimit,
          noteCount: cfg.memory?.notes?.length ?? 0,
        },
        skills: {
          enabledCount: enabledSkills.length,
          totalCount: Object.keys(cfg.skills ?? {}).length || skillCatalog.length,
          enabled: enabledSkills,
          customCount: cfg.customSkills?.length ?? 0,
        },
        profile: cfg.profile ?? null,
      }
    }, { source: mateConfigPath })
  }

  function route() {
    return safe(() => {
      const masked = maskByok(readByokConfig(byokPath))
      const active = masked.profiles?.find(p => p.id === masked.activeId) ?? null
      return {
        source: byokConfigPath,
        activeId: masked.activeId,
        activeProfile: active ? { id: active.id, name: active.name, model: active.model, baseUrl: active.baseUrl, hasKey: active.hasKey } : null,
        profileCount: masked.profiles?.length ?? 0,
      }
    }, { source: byokConfigPath, activeId: 'default', activeProfile: null })
  }

  function glass() {
    return safe(() => readGlass(root), { source: 'public/vr-glass.json' })
  }

  function motions() {
    return safe(() => {
      const m = readMotions(root)
      return {
        revision: m.revision,
        model: m.library.model,
        motionCount: m.library.motions.length,
        clipCount: m.library.clips.length,
        clips: m.library.clips.map(c => ({ id: c.id, name: c.name, clip: c.clip, seconds: c.seconds })),
        zones: m.meta.zones,
      }
    }, { motionCount: 0, clipCount: 0, clips: [] })
  }

  function expressions() {
    return safe(() => {
      const e = readExpressions(root)
      const presetCount = Array.isArray(e.presets) ? e.presets.length : Object.keys(e.presets ?? {}).length
      const skillCount = Array.isArray(e.skills) ? e.skills.length : Object.keys(e.skills ?? {}).length
      return {
        presetCount,
        skillCount,
        count: presetCount + skillCount,
        presets: e.presets,
        skills: e.skills,
      }
    }, { presetCount: 0, skillCount: 0, count: 0 })
  }

  function summary() {
    return {
      consoleUrl: `http://127.0.0.1:${Number(process.env.MATE_CONSOLE_PORT || 5190)}/`,
      gameUrl: `http://127.0.0.1:${Number(process.env.PORT || 5173)}/`,
      rigContractClips: CHARACTER_CLIPS,
      config: config(),
      route: route(),
      glass: glass(),
      motions: motions(),
      expressions: expressions(),
    }
  }

  async function status() {
    const base = summary()
    const [consoleOnline, gameOnline] = await Promise.all([
      probeUrl(base.consoleUrl + 'api/state'),
      probeUrl(base.gameUrl),
    ])
    return { ...base, consoleOnline, gameOnline }
  }

  function inspect(section = 'summary') {
    switch (section) {
      case 'summary': return summary()
      case 'config': return config()
      case 'route': return route()
      case 'glass': return glass()
      case 'motions': return motions()
      case 'expressions': return expressions()
      case 'rig': return { clips: CHARACTER_CLIPS }
      default:
        throw Object.assign(new Error('支持 runtime [summary|config|route|glass|motions|expressions|rig]'), { code: 'INVALID_INPUT' })
    }
  }

  return { summary, status, inspect }
}
