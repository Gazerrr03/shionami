// Studio-only offline replay. No approvals or runtime data are written.
import { compare, replay } from './performance-eval.mjs'
import { checkLibrary, expressionNames } from '../src/game/expression-library.mjs'
import { routePerformance } from '../src/game/performance-router.mjs'

const editions = new Map()
for (const skill of checkLibrary()) {
  if (skill.status !== 'retired' && (!editions.has(skill.id) || editions.get(skill.id).version < skill.version))
    editions.set(skill.id, { ...skill, status: 'live' })
}
const pool = [...editions.values()]
const rules = await replay(input => {
  const choice = routePerformance(input, pool)
  if (choice.action === 'play') return {
    action: 'start', name: expressionNames[choice.skill.id],
    intensity: choice.strength > .6 ? 'normal' : 'subtle',
  }
  if (input.lastPlayed?.state === 'active') {
    if (choice.action === 'release') return { action: 'stop' }
    if (choice.action === 'hold') return { action: 'continue' }
  }
  return { action: 'hold' }
})
const { summary, cases } = compare({ rules })
console.log(JSON.stringify({ scope: 'synthetic rehearsal only', editions: pool.map(s => s.id + '@' + s.version) }))
console.log(JSON.stringify({ summary }))
for (const row of cases) console.log(JSON.stringify(row))
