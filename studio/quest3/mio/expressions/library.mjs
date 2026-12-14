import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import catalog from '../../../../src/game/expressions.json' with { type: 'json' }
import { checkLibrary, revision } from '../../../../src/game/expression-library.mjs'

// Validate the entire proposed edit before returning it. An unsuccessful edit
// leaves the caller's copy, including all earlier decisions, untouched.
function append(library, field, value) {
  const next = structuredClone({ ...library, [field]: [...library[field], value] })
  checkLibrary(next)
  return next
}

export function addDraft(library, skill) {
  if (library.skills.some(s => s.id === skill.id && s.version >= skill.version))
    throw Error('Expected a new version of ' + skill.id)
  return append(library, 'skills', skill)
}

export function record(library, event) {
  return append(library, 'history', event)
}

export function reviewSheet(library = catalog) {
  return checkLibrary(library).map(({ id, version, status, speaker, intent, strength }, index) => {
    const events = library.history.filter(e => e.id === id && e.version === version)
    const ref = action => events.find(e => e.action === action)?.ref ?? null
    const [lo, hi] = strength
    return {
      id, version, intent, speaker, status, revision: revision(library.skills[index]),
      strength: [lo, (lo + hi) / 2, hi],
      art: ref('art'), context: ref('context'), withdrawn: ref('withdraw'),
    }
  })
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [action = 'list', input, file] = process.argv.slice(2)
  const read = name => JSON.parse(readFileSync(name, 'utf8'))
  if (action === 'list') {
    const sheet = reviewSheet(input ? read(input) : catalog)
    console.table(sheet.map(row => ({ ...row, strength: row.strength.map(x => +x.toFixed(4)) })))
  } else {
    if (!['draft', 'record'].includes(action) || !input)
      throw Error('library.mjs list [LIBRARY.json] | draft|record CHANGE.json [LIBRARY.json]')
    const edit = action === 'draft' ? addDraft : record
    console.log(JSON.stringify(edit(file ? read(file) : catalog, read(input)), null, 2))
  }
}
