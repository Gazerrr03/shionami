// Static server for the desk pet renderer.
//
// Electron and the browser preview share this so the pet behaves identically
// in both. Three.js and the character are served from the repository rather
// than copied in, and the game's own modules come straight from src/ with their
// types stripped, so the pet runs the same code as the room.
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createStaticServer } from '../server/static.mjs'
import { createChatProxy } from './chat.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const repo = resolve(here, '..')

export function createPetServer({ port = 0, host = '127.0.0.1', voiceDir = null, roomUrl } = {}) {
  return createStaticServer({
    host,
    port,
    index: join(here, 'renderer', 'index.html'),
    routes: {
      // Same-origin for the page, loopback for the room. In the browser preview
      // this works too, as long as the room is running.
      '/api/chat': createChatProxy({ roomUrl }),
    },
    mounts: [
      { prefix: '/renderer/', root: join(here, 'renderer') },
      { prefix: '/shared/', root: join(repo, 'shared') },
      // The character lives with the game's other Quest 3 assets. Serving it
      // from there keeps one copy of the 16 MB GLB in the repository.
      { prefix: '/model/', root: join(repo, 'public', 'models', 'quest3') },
      { prefix: '/vendor/three/', root: join(repo, 'node_modules', 'three') },
      { prefix: '/game/', root: join(repo, 'src', 'game'), typescript: true },
      // The voice cache lives in the app's user data dir, not in the repo.
      ...(voiceDir ? [{ prefix: '/voice/', root: voiceDir }] : []),
    ],
  })
}

export const petRoot = here
