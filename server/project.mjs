// Only this module resolves authored paths. The browser receives public model
// metadata, never the prompt, private files, tool policy or local credentials.
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, realpathSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { basename, dirname, join, resolve } from 'node:path'
import { scene } from '../src/game/scene.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const slug = value => typeof value === 'string' && /^[a-z][a-z0-9-]{0,62}$/.test(value)
const knownTools = ['read_clock', 'inspect_keepsake', 'ring_chime', 'compose_motion']

export function loadProject(directory = root) {
  const base = realpathSync(directory)
  const files = new Set()
  const read = path => {
    const resolved = join(base, path)
    if (realpathSync(resolved) !== resolved) throw Error('Redirected project file ' + path)
    files.add(path)
    return readFileSync(resolved, 'utf8')
  }
  const json = path => JSON.parse(read(path))
  const project = json('project.json')
  const residentId = project.activeResident
  if (project.version !== 1 || project.scene !== scene.id || !slug(residentId) ||
      !project.residents || !Object.hasOwn(project.residents, residentId))
    throw Error('Invalid project, scene or active resident')
  const residents = Object.entries(project.residents).map(([id, slot]) => {
    const mateId = slot?.mate
    if (!slug(id) || !slug(mateId) || (id === 'resident-01' && mateId !== 'whale-01'))
      throw Error('Invalid resident binding ' + id)
    const folder = 'assets/mates/' + mateId
    const mate = json(folder + '/mate.json')
    if (mate.id !== mateId || mate.version !== 1 || mate.avatar?.adapter !== 'deepseek' ||
        !/^\/assets\/mates\/[a-z][a-z0-9-]{0,62}\/models\/[a-z][a-z0-9-]*\.glb$/.test(mate.avatar.url) ||
        !/^persona\/[a-z0-9-]+\.md$/.test(mate.persona) || !slug(mate.agentProfile))
      throw Error('Invalid mate or unsupported avatar ' + mateId)
    files.add(mate.avatar.url.slice(1))
    const persona = read(folder + '/' + mate.persona).trim()
    if (!persona.includes('{{mate.name}}') || persona.length > 1200) throw Error('Invalid persona ' + mateId)
    const policy = json('config/agent-runtime/' + mate.agentProfile + '.json')
    if (policy.id !== mate.agentProfile || policy.version !== 1 || !Array.isArray(policy.allowedTools) ||
        !policy.allowedTools.every(name => knownTools.includes(name)) ||
        new Set(policy.allowedTools).size !== policy.allowedTools.length) throw Error('Invalid Agent policy ' + mateId)
    for (const [key, max] of [['recentTurns', 6], ['savedLimit', 3]]) {
      const count = policy.memory?.[key]
      if (!Number.isInteger(count) || count < 0 || count > max) throw Error('Invalid memory policy ' + key)
    }
    const engines = { zh: 'qwen3-tts', ja: 'gpt-sovits-v2' }
    if (!mate.voices?.zh) throw Error('Missing Chinese voice binding ' + mateId)
    if (mate.voices.zh.id === mate.voices.ja?.id) throw Error('Duplicate voice binding ' + mateId)
    for (const [lang, binding] of Object.entries(mate.voices)) {
      if (!Object.hasOwn(engines, lang) || !slug(binding?.id) || binding.engine !== engines[lang] ||
          (binding.bundled !== undefined && typeof binding.bundled !== 'boolean'))
        throw Error('Invalid voice binding ' + mateId + '/' + lang)
    }
    return { residentId: id, mateId, mate, persona, policy }
  })
  const active = residents.find(entry => entry.residentId === residentId)
  files.add('assets/scenes/' + scene.id + '/scene.json')
  for (const url of [scene.model, scene.art.covers, scene.art.day, scene.art.night]) files.add('public' + url)
  return { residents, active, projectFiles: [...files] }
}

export const { residents, active, projectFiles } = loadProject()

export function residentPaths({ residentId, mateId }) {
  const legacy = residentId === 'resident-01' && mateId === 'whale-01'
  const folder = legacy ? '.local' : '.local/residents/' + residentId + '/' + mateId
  return {
    journal: folder + '/keepsakes.json',
    config: folder + '/mate-config.json',
    drafts: folder + '/expression-drafts.json',
  }
}

// The config file may not exist until the first save. Resolve the directory
// so aliases such as /var and /private/var point to the same household.
export function workspace(path = localFiles.config) {
  const folder = dirname(resolve(path))
  const canonical = existsSync(folder) ? realpathSync(folder) : folder
  return createHash('sha256')
    .update(resolve(canonical, basename(path)))
    .digest('hex')
}

export const localFiles = residentPaths(active)
export const publicSelection = {
  sceneId: scene.id, residentId: active.residentId, mateId: active.mateId,
  avatar: { adapter: active.mate.avatar.adapter, url: active.mate.avatar.url },
}
