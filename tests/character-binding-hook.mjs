// Test-only ESM resolve hook for tests/character-binding.test.mjs.
//
// shared/rig.js is browser code: it imports `/game/deepseek-face.js` and the
// page serves `/game/` from src/game with TypeScript stripping, and `/shared/`
// + `/vendor/three/` from the repository. Node does not understand those
// root-absolute specifiers, so map them to real files. TypeScript files are
// executed by the test runner's --experimental-strip-types loader; this hook
// only changes where the specifier points.
import { existsSync } from 'node:fs'

const root = new URL('../', import.meta.url)

export async function resolve(specifier, context, nextResolve) {
  if (specifier.startsWith('/game/')) {
    let rel = specifier.slice('/game/'.length)
    if (rel.endsWith('.js')) rel = rel.slice(0, -3) + '.ts'
    const url = new URL('src/game/' + rel, root)
    if (existsSync(url)) return { url: url.href, shortCircuit: true }
  }
  if (specifier.startsWith('/shared/')) {
    return { url: new URL('shared/' + specifier.slice('/shared/'.length), root).href, shortCircuit: true }
  }
  if (specifier.startsWith('/vendor/three/')) {
    const rel = specifier.slice('/vendor/three/'.length)
    if (rel.startsWith('build/') || rel.startsWith('examples/')) {
      return { url: new URL('node_modules/three/' + rel, root).href, shortCircuit: true }
    }
  }
  return nextResolve(specifier, context)
}
