import catalog from './expressions.json' with { type: 'json' }
import { checkSkill } from './performance.mjs'

// Punctuation and spacing do not create a new meaning. For genuinely different
// wording, the first phrase of each alias group is the shared display name.
const normalize = name => name.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')

function namesFor({ skills, aliases = [] }) {
  if (!Array.isArray(aliases)) throw Error('Expected alias groups')
  const names = new Map(), owners = new Map(), labels = new Map()
  for (const group of aliases) {
    if (!Array.isArray(group) || group.length < 2) throw Error('Invalid alias group')
    for (const word of group) {
      const key = typeof word === 'string' && word.trim().length >= 2 && word.length <= 80 && normalize(word)
      if (!key || names.has(key)) throw Error('Invalid or ambiguous alias ' + word)
      names.set(key, group[0])
    }
  }
  for (const { id, intent, speaker } of skills) {
    const name = names.get(normalize(intent)) ?? intent
    const meaning = normalize(name)
    if (!meaning) throw Error('Empty intent for ' + id)
    const owner = owners.get(meaning)
    if (owner && owner.id !== id) throw Error('Duplicate intent. Use a new version of ' + owner.id)
    if (owner && owner.speaker !== speaker) throw Error('Changed speaker for ' + id)
    if (labels.has(id) && normalize(labels.get(id)) !== meaning) throw Error('Changed intent for ' + id)
    owners.set(meaning, { id, speaker })
    if (!labels.has(id)) labels.set(id, name)
  }
  return Object.fromEntries(labels)
}

export const expressionNames = Object.freeze(namesFor(catalog))

const aliases = new Map(catalog.aliases?.flatMap(group =>
  group.map(word => [normalize(word), normalize(group[0])])))
export function intentKey(name) {
  const key = normalize(name)
  return aliases.get(key) ?? key
}

const reviews = {
  art: ['low', 'medium', 'high', 'speech', 'blink', 'interrupt', 'front', 'left', 'right'],
  context: ['positive', 'counterexample', 'distinct', 'regression'],
}

// Synchronous in the browser and Node. This catches edits after review.
// Use the cited review to verify the decision and its author.
export function revision(skill) {
  let hash = 2166136261
  for (const c of JSON.stringify(skill)) hash = Math.imul(hash ^ c.codePointAt(0), 16777619)
  return (hash >>> 0).toString(16).padStart(8, '0')
}

function fields(value, keys, label) {
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
    Object.keys(value).length !== keys.length || !keys.every(k => Object.hasOwn(value, k)))
    throw Error('Invalid fields for ' + label)
}

function checkEvent(event, item, key, previous) {
  const { action, ref, at } = event
  if (typeof action !== 'string') throw Error('Invalid action for ' + key)
  const review = Object.hasOwn(reviews, action)
  const keys = ['action', 'id', 'version', 'at', 'ref']
  if (review) keys.push('approved', 'revision', 'checks')
  fields(event, keys, 'history event')
  if (typeof ref !== 'string' || ref.trim().length < 2) throw Error('Missing review or decision ref for ' + key)
  if (typeof at !== 'string' || !Number.isFinite(Date.parse(at)) ||
    new Date(at).toISOString() !== at || at < previous) throw Error('Invalid decision time for ' + key)
  if (!review) return

  if (item.skill.status !== 'draft' || item[action]) throw Error('Repeat review for ' + key)
  if (event.revision !== revision(item.skill)) throw Error('Stale review for ' + key)
  fields(event.checks, reviews[action], action + ' checks for ' + key)
  if (event.approved !== true || !reviews[action].every(k => event.checks[k] === true))
    throw Error('Incomplete ' + action + ' approval for ' + key)
}

// Replay the decisions from scratch. Neither a hand-edited status nor an
// approval of a different revision can put a take into the conversation.
export function checkLibrary(library = catalog) {
  const required = ['skills', 'history']
  if (library && Object.hasOwn(library, 'aliases')) required.push('aliases')
  fields(library, required, 'expression library')
  if (!Array.isArray(library.skills) || !Array.isArray(library.history))
    throw Error('Expected skills and history arrays')

  const versions = new Map(), live = new Map(), latest = new Map()
  for (const skill of structuredClone(library.skills)) {
    const { id, version, status, strength } = checkSkill(skill)
    const key = id + '@' + version
    if (versions.has(key)) throw Error('Duplicate version ' + key)
    if (status !== 'draft') throw Error('Expected draft source for ' + key)
    if (strength[0] === strength[1]) throw Error('Missing strength gradient for ' + key)
    versions.set(key, { skill, art: false, context: false, withdrawn: false })
  }

  namesFor(library)
  let previous = ''
  for (const event of library.history) {
    const { action, id, version, at } = event ?? {}
    const key = id + '@' + version
    const item = versions.get(key)
    if (!item || item.skill.id !== id || item.skill.version !== version) throw Error('Unknown version ' + key)
    checkEvent(event, item, key, previous)
    previous = at

    const { skill } = item
    if (Object.hasOwn(reviews, action)) {
      item[action] = true
      continue
    }

    const current = live.get(id)
    if (action === 'withdraw') {
      if (skill.status === 'draft' || item.withdrawn) throw Error('Cannot withdraw ' + key)
      item.withdrawn = true
      skill.status = 'retired'
      if (current === skill) live.delete(id)
      continue
    }
    if (action === 'publish') {
      if (!item.art || !item.context) throw Error('Missing approvals for ' + key)
      if (version <= (latest.get(id) ?? 0)) throw Error('Expected a new version for ' + key)
      latest.set(id, version)
    } else if (action === 'rollback') {
      if (skill.status !== 'retired' || item.withdrawn || version >= (current?.version ?? latest.get(id)))
        throw Error('Cannot roll back to ' + key)
    } else throw Error('Unknown library action')
    if (current) current.status = 'retired'
    skill.status = 'live'
    live.set(id, skill)
  }
  return [...versions.values()].map(item => item.skill)
}

export function repertoire(library = catalog, speaker) {
  return checkLibrary(library).filter(s => s.status === 'live' && (speaker === undefined || s.speaker === speaker))
}

// Archive lookup for exact scene replay. Never promote a retired score to live.
export function publishedVersion(id, version, library = catalog) {
  return checkLibrary(library).find(s => s.id === id && s.version === version && s.status !== 'draft')
}
