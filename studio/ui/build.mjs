// The unified Mate Console and the offline copy share the same components and photos.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import { build } from 'vite'

const out = 'output/quest3/vr-ui'
const photos = ['day', 'night'].map((time) => out + '/room-' + time + '.jpg')
const data = (path, mime) => 'data:image/' + mime + ';base64,' + readFileSync(path).toString('base64')

export async function previewAssets() {
  if (!photos.every((path) => existsSync(path)))
    execFileSync(process.execPath, ['tests/browser/vr-ui.mjs', '--dev'], { stdio: 'inherit' })
  const bundle = await build({
    configFile: false,
    logLevel: 'warn',
    build: {
      write: false,
      lib: {
        entry: fileURLToPath(new URL('preview.mjs', import.meta.url)),
        formats: ['iife'],
        name: 'ShionamiVrPreview',
      },
    },
  })
  const rooms = photos.map((file) => data(file, 'jpeg'))
  const script =
    'globalThis.__SHIONAMI_VR_ROOMS__=' + JSON.stringify(rooms) + ';\n' + bundle[0].output[0].code
  const html = readFileSync(new URL('index.html', import.meta.url), 'utf8').replaceAll(
    '@mark',
    data('public/mark.svg', 'svg+xml'),
  )
  return { html, script }
}

if (resolve(process.argv[1] || '') === fileURLToPath(import.meta.url)) {
  const { html, script } = await previewAssets()
  const offline = html.replace(
    '<script src="/preview.js"></script>',
    () => '<script>' + script.replaceAll('</script', '<\\/script') + '</script>',
  )
  writeFileSync(out + '/components.html', offline)
  console.log(out + '/components.html')
}
