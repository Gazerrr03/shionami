import { readFileSync } from 'node:fs'
import { projectFiles } from './server/project.mjs'
import { relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'

const projectRoot = fileURLToPath(new URL('.', import.meta.url))

export default defineConfig({
  plugins: [{
    name: 'mate-models',
    apply: 'build',
    buildStart() {
      // Export only the selected GLBs. Persona and voice sources stay server-side.
      for (const fileName of projectFiles) {
        if (fileName.startsWith('assets/mates/') && fileName.endsWith('.glb')) {
          this.emitFile({ type: 'asset', fileName, source: readFileSync(projectRoot + fileName) })
        }
      }
    },
  }, {
    name: 'exclude-experiments',
    enforce: 'pre',
    load(id) {
      if (id.startsWith('\0')) return
      const path = relative(projectRoot, id.split('?')[0])
      if (path.split(sep)[0] === 'experiments') this.error('Production cannot import ' + path)
    },
  }],
  resolve: { dedupe: ['three'] },
  // Cache the renderer separately. A script or costume change need not
  // invalidate the large, infrequently changing Three.js implementation.
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'three-core', test: /three\/build\/three\.core/ },
            { name: 'webgl', test: /three\/build\/three\.module/ },
            { name: 'loaders', test: /three\/examples\/jsm/ },
          ],
        },
      },
    },
  },
  optimizeDeps: {
    include: [
      'three',
      'three/addons/loaders/GLTFLoader.js',
      'three/addons/libs/meshopt_decoder.module.js',
      '@pixiv/three-vrm',
      '@pixiv/three-vrm-animation',
      'lucide',
    ],
  },
  server: {
    fs: { deny: ['**/server/*.wav', '**/assets/mates/**/persona/**', '**/.local/**', '**/.work/**', '**/.env*', '**/.git/**', '**/*.{pem,crt,key}'] },
  },
})
