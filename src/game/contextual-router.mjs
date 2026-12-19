// #64 / #65 Contextual router bridging the approved expression library,
// the three-layer #64 decision engine, and local composable capabilities.

import { routePerformance } from './performance-router.mjs'
import { decideExpression, RestraintState } from './expression-decision.mjs'
import { composeExpressionTake } from './expression-composer.mjs'

export function createContextualRouter({ state = new RestraintState(), personality } = {}) {
  return function routeContextual(input, approved = [], semantic = null) {
    const listening = input.speaker === 'user'

    // Honor explicitly published/injected live library matches first when no
    // async semantic override is supplied, preserving catalog governance and
    // withdrawal semantics. When the live pool has no match (including when
    // repertoire() has only drafts), run the #64 contextual decision engine.
    if (!semantic && approved.length) {
      const legacy = routePerformance(input, approved)
      if (legacy.action === 'play' || legacy.action === 'hold' || legacy.action === 'release') {
        return legacy
      }
      if (['expired', 'withdrawn', 'ambiguous', 'quoted', 'uncertain', 'sensitive', 'boundary'].includes(legacy.reason)) {
        return legacy
      }
    }

    const decision = decideExpression(input, { state, semantic, personality })
    if (decision.action === 'settle') {
      return { action: 'release', reason: 'contextual-settle', decision }
    }
    if (decision.action === 'hold') {
      return { action: 'hold', reason: 'contextual-hold', decision }
    }
    if (decision.action === 'none') {
      return { action: 'none', reason: decision.needsModel ? 'needs-semantic' : 'contextual-none', decision, needsModel: decision.needsModel }
    }

    const take = composeExpressionTake(decision, { speaker: input.speaker, listening })
    if (!take) return { action: 'none', reason: 'no-composition', decision }
    return {
      action: 'play',
      reason: `contextual-${decision.action}`,
      confidence: decision.source === 'semantic' ? 0.92 : 0.85,
      decision,
      ...take,
    }
  }
}
