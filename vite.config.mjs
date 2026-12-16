import { isAbsolute, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'

const experiments = fileURLToPath(new URL('./experiments/', import.meta.url))

export default defineConfig({
  plugins: [{
    name: 'exclude-experiments',
    enforce: 'pre',
    load(id) {
      if (id.startsWith('\0')) return
      const path = relative(experiments, id.split('?')[0])
      if (path !== '..' && !path.startsWith('..' + sep) && !isAbsolute(path))
        this.error('Production cannot import experiments/' + path)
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
