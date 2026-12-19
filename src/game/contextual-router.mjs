// #64 / #65 Contextual router bridging the approved expression library,
// the three-layer #64 decision engine, and local composable capabilities.

import { routePerformance } from './performance-router.mjs'
import { decideExpression, hasSmileAgreement, RestraintState } from './expression-decision.mjs'
import { composeExpressionTake } from './expression-composer.mjs'

export function createContextualRouter({ state = new RestraintState(), personality } = {}) {
  return function routeContextual(input, approved = [], semantic = null) {
    const listening = input.speaker === 'user'
    const agreement = hasSmileAgreement(input)

    // Honor published live library matches first when no async semantic override
    // is supplied, EXCEPT static `stifled-laugh` during an active smile-restraint
    // agreement (where #64's 3-layer RestraintState dynamically decides hide/leak).
    if (!semantic && approved.length) {
      const legacy = routePerformance(input, approved)
      if (legacy.action === 'play') {
        if (!(agreement && legacy.skill?.id === 'stifled-laugh')) return legacy
      } else if (legacy.action === 'hold' || legacy.action === 'release') {
        return legacy
      } else if (['expired', 'withdrawn', 'ambiguous', 'quoted', 'uncertain', 'sensitive', 'boundary'].includes(legacy.reason)) {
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
