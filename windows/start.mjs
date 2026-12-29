// Compatibility entry for scripts that still call node windows/start.mjs.
import { pathToFileURL } from 'node:url'
import { main } from '../server/launch.mjs'

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main()
