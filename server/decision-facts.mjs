// Only the host knows which route actually read memory. Never project a
// journal row, prompt, quote, search string, tool instruction or record ID.
export function selectedMemory(plan, input, profile) {
  if (plan.direct) return { route: 'direct' }
  if (plan.source === 'recall') return { route: 'explicit', selected: plan.selected ?? 'none' }
  if (!plan.memory) return { route: 'scene' }
  if (input.reference) return { route: 'card' } // validated against this resident's saved list
  const { recentTurns, saved, notes } = plan.memory
  return {
    route: 'ordinary', recentTurns, saved, notes,
    selection: saved ? 'matched' : profile.memory.savedLimit ? 'no-match' : 'disabled',
  }
}

// Device evidence is advisory. It never enters tool selection, agreement
// negotiation or storage. In particular, reject arbitrary text and skill IDs.
export function observation(host, input) {
  const sample = input.observation
  if (!input.dialogue || !sample || sample.residentId !== host.residentId) return
  return ['corners-raised', 'changed'].includes(sample.observed) ? sample.observed : 'unknown'
}
