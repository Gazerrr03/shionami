// Read-only capability bridge exposing mate-console's runtime domains to studio/engine & local Agents.
// Runtime editing forms remain in mate-console/ so gameplay tweaks stay decoupled from the engine.
import { resolve } from 'node:path'
import { gameAddress, probeConsole, probeGame } from '../../server/launch-check.mjs'
import { CHARACTER_CLIPS } from '../../shared/character-rig.js'
import { readMateConfig, mateConfigPath, skillCatalog } from '../../server/mate-config.mjs'
import { readByokConfig, byokConfigPath, maskByok } from '../../server/byok.mjs'
import { readGlass } from '../../server/vr-glass.mjs'
import { readExpressions, readMotions } from '../../server/motions.mjs'
import { workspace } from '../../server/project.mjs'

function safe(fn, fallback) {
  try { return fn() }
  catch (e) { return { ...fallback, error: e.message } }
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
      rigContractClips: CHARACTER_CLIPS,
      config: config(),
      route: route(),
      glass: glass(),
      motions: motions(),
      expressions: expressions(),
    }
  }

  async function status() {
    // Checking status never starts a service or hits the lazy /console route.
    // gameUrl is the game's same-origin navigation entry; consoleOnline
    // requires a verified Mate console /api/health response on the actual
    // discovered port (which may be the game's ephemeral fallback port).
    let gameUrl = null
    try {
      const candidate = gameAddress()
      if (await probeGame(candidate, { configPath: cfgPath })) gameUrl = candidate
    } catch { /* Invalid PORT or a foreign listener means no owned game. */ }

    let consoleUrl = await probeConsole(undefined, cfgPath)
    if (!consoleUrl && gameUrl) {
      // Read the game's own read-only metadata endpoint. Unlike HEAD /console,
      // this route never calls openConsole() and therefore cannot spawn a new
      // listener after the standalone console has closed.
      try {
        const response = await fetch(gameUrl + 'api/console-status', {
          headers: { 'X-Mate': '1' },
          signal: AbortSignal.timeout(1000),
          redirect: 'error',
        })
        if (response.ok && response.headers.get('X-Mate-Workspace') === workspace(cfgPath)) {
          const info = await response.json()
          let port = ''
          try {
            if (typeof info.consoleUrl === 'string') port = new URL(info.consoleUrl).port
          } catch { /* Malformed metadata must not break status. */ }
          if (port) consoleUrl = await probeConsole(Number(port), cfgPath)
        }
      } catch { /* An older game or a closed endpoint reports no console. */ }
    }

    return {
      ...summary(),
      gameUrl,
      gameOnline: Boolean(gameUrl),
      // Navigation can exist while the separate console process is unhealthy.
      // This is only a URL for explicit user navigation, never auto-requested.
      consoleEntryUrl: gameUrl ? gameUrl + 'console' : null,
      consoleUrl,
      consoleOnline: Boolean(consoleUrl),
    }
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
