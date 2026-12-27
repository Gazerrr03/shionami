import { createReadStream, readFileSync, statSync } from 'node:fs'
import { createServer } from 'node:http'
import { fileURLToPath } from 'node:url'
import { tools, workspace } from './files.mjs'
import { audit, checkRoute } from './walk.mjs'
import { compileTerrain } from './terrain.mjs'

const print = result => console.log(JSON.stringify(result, null, 2))
const fail = (message, code = 'INVALID_INPUT') => { throw Object.assign(new Error(message), { code }) }

// Bundle the 3D WebGL viewer entry in memory via Vite.
async function viewport() {
  const { build } = await import('vite')
  const result = await build({
    configFile: false, envFile: false, publicDir: false, logLevel: 'error',
    build: { write: false, lib: { entry: fileURLToPath(new URL('viewport.mjs', import.meta.url)), formats: ['es'], fileName: 'viewport' } },
  })
  const [{ output }] = [result].flat()
  const chunks = output.filter(item => item.type === 'chunk')
  if (chunks.length !== 1) throw Error('预览入口需要独立打包')
  return chunks[0].code
}

function mapData(engine) {
  const data = engine.catalog().find(row => row.kind === 'walk' && row.value?.route?.length)
    ?? engine.catalog().find(row => row.kind === 'walk')
  if (!data || data.error) fail(data?.error ?? '当前工程尚未挂载可步行街区几何文件 (walk.json)', 'MISSING_MAP')
  return data.value
}

function activeTerrainMap(engine) {
  const row = engine.catalog().find(r => r.kind === 'walk' && !r.error && (Array.isArray(r.value?.landforms) || Array.isArray(r.value?.sizeM)))
    ?? engine.ensureBlankMap(false)
  return { path: row.path, revision: row.revision, terrain: compileTerrain(row.value) }
}

function traceTarget(engine) {
  const rows = engine.catalog()
  const target = rows.find(row => row.kind === 'walk' && !row.error && row.value?.route?.length)
    ?? rows.find(row => row.kind === 'scene' && row.value?.id === 'seaside-home' && !row.error)
  if (!target) fail('缺少可用于查路试跑的场景或街区文件', 'MISSING_MAP')
  return target
}

function readJsonBody(req, maxBytes = 12 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let total = 0
    req.on('data', chunk => {
      total += chunk.length
      if (total > maxBytes) {
        req.destroy()
        reject(Object.assign(new Error('请求体超过上限'), { code: 'PAYLOAD_TOO_LARGE' }))
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      try { resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {}) }
      catch { reject(Object.assign(new Error('无效的 JSON 请求体'), { code: 'INVALID_JSON' })) }
    })
    req.on('error', reject)
  })
}

const viewportSources = [
  'viewport.mjs', 'space.mjs', 'walk.mjs', 'viewpoint.mjs', 'atlas.mjs', 'terrain.mjs',
  '../../src/game/deepseek-face.ts', '../../src/game/deepseek-mouth.ts', '../../src/game/deepseek-eyes.ts',
  '../../src/game/body.ts', '../../src/game/gait.ts', '../../src/game/deepseek.ts', '../../shared/character-rig.js',
  '../../src/app/conversation.ts', '../../src/app/sound.ts', '../../src/app/listen.ts',
  'city-chat.mjs', 'city-awareness.mjs', 'city-companion.mjs', 'city-trail.mjs', 'city.mjs', 'city-walk.mjs', 'city-motion.mjs', 'city-ui.mjs', 'city-art.mjs', 'city-routes.mjs',
  'city-ride.mjs', 'city-wake.mjs', 'city-lens.mjs', 'city-beacon.mjs', 'city-mirrors.mjs', 'city-springs.mjs', 'city-hanabi.mjs', 'city-piano.mjs', 'city-visits.mjs', 'city-keepsakes.mjs', 'city-album.mjs', 'city-days.mjs', 'city-sound.mjs', 'city-lights.mjs', 'city-life.mjs', 'city-bus.mjs', 'city-elevator.mjs', 'city-cinema.mjs', 'city-path.mjs']
  .map(name => fileURLToPath(new URL(name, import.meta.url)))
const viewportStamp = () => viewportSources.map(p => {
  try { return statSync(p).mtimeMs } catch { return 0 }
}).join(':')

export function browse(engine, services = {}) {
  let bundle, bundleStamp = ''
  const pages = new Map([
    ['/', ['index.html', 'text/html']],
    ['/view.mjs', ['view.mjs', 'text/javascript']],
    ['/playground-view.mjs', ['playground-view.mjs', 'text/javascript']],
    ['/view.css', ['view.css', 'text/css']],
    ['/city.css', ['city.css', 'text/css']],
    ['/engine/city-days.mjs', ['city-days.mjs', 'text/javascript']],
    ['/engine/city-routes.mjs', ['city-routes.mjs', 'text/javascript']],
    ['/kazemachi/atlas.html', ['../kazemachi/atlas.html', 'text/html']],
    ['/kazemachi/atlas.css', ['../kazemachi/atlas.css', 'text/css']],
    ['/kazemachi/atlas-view.mjs', ['../kazemachi/atlas-view.mjs', 'text/javascript']],
    ['/icons.mjs', ['icons.mjs', 'text/javascript']],
    ['/layout.mjs', ['layout.mjs', 'text/javascript']],
    ['/blueprint.mjs', ['blueprint.mjs', 'text/javascript']],
    ['/sections.mjs', ['sections.mjs', 'text/javascript']],
  ])
  return createServer(async (req, res) => {
    // Pipelined requests may arrive before Node attaches a socket to the response.
    const port = req.socket?.localPort
    if (req.destroyed || !port) return res.destroy()
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
    res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; media-src 'self' blob:; connect-src 'self' blob:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'")
    const send = (status, data, type = 'application/json') => {
      res.writeHead(status, { 'Content-Type': type + (/^(audio|image|model)\//.test(type) ? '' : '; charset=utf-8') })
      res.end(type === 'application/json' ? JSON.stringify(data) : data)
    }
    const host = '127.0.0.1:' + port
    if (req.headers.host !== host || (req.headers.origin && req.headers.origin !== 'http://' + host)) return send(403, {})
    try {
      const parsed = new URL(req.url, 'http://' + host)
      const pathname = parsed.pathname
      if (services.room) {
        if (parsed.origin !== 'http://' + host || !req.url.startsWith('/')) return send(400, {})
        res.setHeader('Permissions-Policy', 'camera=(),microphone=(self)')
        if (pathname === '/assets') res.setHeader('X-Shionami-Town', '1')
        if (pathname === '/pcm.js' && req.method === 'GET')
          return send(200, readFileSync(new URL('../../public/pcm.js', import.meta.url)), 'text/javascript')
        if (services.room(req, res, pathname)) return
      }
      // Local workspace HITL spatial comments API (writes strictly to .work/engine/comments/)
      if (pathname === '/api/comments') {
        if (req.method === 'GET') {
          return send(200, engine.comments.list({
            assetId: parsed.searchParams.get('assetId') || undefined,
            status: parsed.searchParams.get('status') || undefined,
          }))
        }
        if (req.method === 'POST') {
          const body = await readJsonBody(req)
          return send(201, engine.comments.create(body))
        }
        if (req.method === 'DELETE') {
          return send(200, engine.comments.clear({
            assetId: parsed.searchParams.get('assetId') || undefined,
            status: parsed.searchParams.get('status') || undefined,
          }))
        }
        return send(405, {})
      }
      const commentRoute = pathname.match(/^\/api\/comments\/(c-\d{3,6})$/)
      if (commentRoute) {
        const cid = commentRoute[1]
        if (req.method === 'GET') return send(200, engine.comments.get(cid))
        if (req.method === 'PATCH') {
          const body = await readJsonBody(req)
          return send(200, engine.comments.update(cid, body))
        }
        if (req.method === 'DELETE') return send(200, engine.comments.remove(cid))
        return send(405, {})
      }
      if (pathname === '/api/maps/reset') {
        if (req.method !== 'POST') return send(405, {})
        const fresh = engine.ensureBlankMap(true)
        return send(200, { path: fresh.path, revision: fresh.revision })
      }
      if (pathname === '/api/runtime') {
        if (req.method !== 'GET') return send(405, {})
        return send(200, await engine.runtime.status())
      }

      // Offline Playground APIs (curated core library, recall with motion/expression toggles, craft, compare, drafts)
      if (pathname === '/api/playground/library') {
        if (req.method !== 'GET') return send(405, {})
        const { readFileSync: rf, existsSync: ex } = await import('node:fs')
        const { join: jn } = await import('node:path')
        const { listDraftMotions } = await import('./motion-loop.mjs')
        const { CORE_PROCEDURAL_MOTIONS, loadExpressionLibrary, PLAYGROUND_PROMPTS } = await import('./expression-loop.mjs')
        const motionPath = jn(engine.root, 'public/motions.json')
        const motionLib = ex(motionPath) ? JSON.parse(rf(motionPath, 'utf8')) : { clips: [] }
        const { presets, skills, shelved } = loadExpressionLibrary(engine.root)
        return send(200, {
          clips: (motionLib.clips ?? []).map(c => ({ ...c, loop: true })),
          motions: CORE_PROCEDURAL_MOTIONS,
          drafts: listDraftMotions(engine.root),
          expressionPresets: presets,
          expressionSkills: skills,
          shelved,
          suggestions: PLAYGROUND_PROMPTS,
        })
      }
      if (pathname === '/api/playground/samples') {
        if (req.method !== 'GET') return send(405, {})
        const { CHANNELS, COUPLING, PLAYGROUND_SAMPLES, SLOTS } = await import('./motion-loop.mjs')
        return send(200, { ...PLAYGROUND_SAMPLES, slots: SLOTS, coupling: COUPLING, channels: CHANNELS })
      }
      if (pathname === '/api/playground/recall') {
        if (req.method !== 'POST') return send(405, {})
        const body = await readJsonBody(req)
        const text = body.text ?? ''
        const enableMotion = body.enableMotion !== false
        const enableExpression = body.enableExpression !== false
        const { recallMotion } = await import('./motion-loop.mjs')
        const { recallCoreMotion, recallExpression } = await import('./expression-loop.mjs')
        const legacy = body.useLegacy === true
        const motion = enableMotion
          ? (legacy ? recallMotion(engine.root, text, body.context ?? {}) : recallCoreMotion(text))
          : null
        const expression = enableExpression ? recallExpression(engine.root, text) : null
        const trace = [
          {
            step: 'input',
            title: '接收 Prompt',
            status: 'ok',
            detail: { text, enableMotion, enableExpression },
          },
        ]
        if (motion) {
          trace.push({
            step: 'motion-recall',
            title: `动作召回 · ${motion.mode || motion.action}`,
            status: Object.keys(motion.selected ?? {}).length ? 'ok' : 'muted',
            detail: {
              selected: motion.selected,
              candidates: motion.candidates ?? motion.slots,
            },
          })
        } else {
          trace.push({ step: 'motion-recall', title: '动作召回（已关闭）', status: 'muted', detail: { skipped: true } })
        }
        if (expression) {
          trace.push({
            step: 'expression-recall',
            title: `表情召回 · ${expression.presetLabel} (${expression.preset})`,
            status: expression.preset === 'neutral' ? 'muted' : 'ok',
            detail: expression,
          })
        } else {
          trace.push({ step: 'expression-recall', title: '表情召回（已关闭）', status: 'muted', detail: { skipped: true } })
        }
        trace.push({
          step: 'compose',
          title: '合成表演指令',
          status: 'ok',
          detail: {
            motion: motion ? (Object.keys(motion.selected ?? {}).length ? motion.selected : 'idle') : 'disabled',
            expression: expression ? `preset:${expression.preset}` : 'disabled',
          },
        })
        return send(200, {
          ...(motion ?? {}),
          query: text,
          enableMotion,
          enableExpression,
          motion,
          expression,
          trace,
        })
      }
      if (pathname === '/api/playground/craft') {
        if (req.method !== 'POST') return send(405, {})
        const body = await readJsonBody(req)
        const { craftMotion } = await import('./motion-loop.mjs')
        return send(200, craftMotion(engine.root, body.draft, {
          save: body.save === true,
          retryCount: Number(body.retryCount ?? 0),
        }))
      }
      if (pathname === '/api/playground/compare') {
        if (req.method !== 'POST') return send(405, {})
        const body = await readJsonBody(req)
        const { compareMotions } = await import('./motion-loop.mjs')
        return send(200, compareMotions(engine.root, body.draftA, body.draftB, {
          retryCount: Number(body.retryCount ?? 0),
        }))
      }
      if (pathname === '/api/playground/motions') {
        if (req.method !== 'GET') return send(405, {})
        const { listDraftMotions } = await import('./motion-loop.mjs')
        return send(200, listDraftMotions(engine.root))
      }
      const draftMotionRoute = pathname.match(/^\/api\/playground\/motions\/([a-z][a-z0-9_-]{0,62})$/)
      if (draftMotionRoute) {
        if (req.method !== 'DELETE') return send(405, {})
        const { deleteDraftMotion } = await import('./motion-loop.mjs')
        return send(200, deleteDraftMotion(engine.root, draftMotionRoute[1]))
      }

      // All repository & catalog endpoints remain strictly GET-only
      if (req.method !== 'GET') return send(405, {})
      if (pathname === '/kazemachi/now.json') {
        // The feature is an optional, separately produced local deliverable.
        let showing = false
        try { showing = !!engine.cityFile('Kazemachi.mp4') }
        catch (e) { if (e.code !== 'NOT_FOUND') throw e }
        const info = { showing }
        try { if (engine.cityFile('atlas.json')) info.atlas = true }
        catch (e) { if (e.code !== 'NOT_FOUND') throw e }
        return send(200, info)
      }
      if (pathname.startsWith('/kazemachi/') && !pages.has(pathname)) {
        const { path, size, type } = engine.cityFile(pathname.slice('/kazemachi/'.length))
        let start = 0, end = size - 1, code = 200
        if (type === 'video/mp4') {
          res.setHeader('Accept-Ranges', 'bytes')
          const range = req.headers.range
          if (range != null) {
            const match = /^bytes=(\d*)-(\d*)$/.exec(range)
            start = match?.[1] ? Number(match[1]) : Math.max(0, size - Number(match?.[2]))
            if (match?.[1] && match[2]) end = Math.min(end, Number(match[2]))
            if (!(Number.isSafeInteger(start) && start <= end)) {
              res.setHeader('Content-Range', 'bytes */' + size)
              return send(416, {})
            }
            res.setHeader('Content-Range', 'bytes ' + start + '-' + end + '/' + size)
            code = 206
          }
        }
        const file = createReadStream(path, { start, end })
        file.on('error', () => res.destroy())
        res.once('close', () => file.destroy())
        res.writeHead(code, { 'Content-Type': type, 'Content-Length': end - start + 1 })
        file.pipe(res)
        return
      }
      if (pathname === '/catalog') return send(200, engine.catalog())
      if (pathname === '/assets') return send(200, engine.assets())
      if (pathname === '/viewport.mjs') {
        const stamp = viewportStamp()
        if (!bundle || stamp !== bundleStamp) {
          bundleStamp = stamp
          bundle = viewport().catch(e => { bundle = null; bundleStamp = ''; console.error(e); throw e })
        }
        return send(200, await bundle, 'text/javascript')
      }
      const commentImg = pathname.match(/^\/comment-media\/(c-\d{3,6})\/(before|annotated|after)$/)
      if (commentImg) {
        const img = engine.comments.image(commentImg[1], commentImg[2])
        if (!img) return send(404, {})
        res.setHeader('Content-Length', img.bytes.length)
        return send(200, img.bytes, img.type)
      }
      const media = pathname.match(/^\/media\/([0-9a-f]{64})(?:\/(\d+))?$/)
      if (media) {
        const asset = engine.binary(media[1], media[2])
        if (!asset) return send(404, {})
        const { bytes, type } = asset
        if (type.startsWith('audio/')) {
          res.setHeader('Accept-Ranges', 'bytes')
          if (req.headers.range) {
            const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range)
            const size = bytes.length
            const from = range?.[1] ? Number(range[1]) : Math.max(0, size - Number(range?.[2]))
            const end = range?.[1] && range[2] ? Math.min(size - 1, Number(range[2])) : size - 1
            if (!(from <= end)) {
              res.setHeader('Content-Range', 'bytes */' + size)
              return send(416, {})
            }
            res.setHeader('Content-Range', `bytes ${from}-${end}/${size}`)
            res.setHeader('Content-Length', end - from + 1)
            return send(206, bytes.subarray(from, end + 1), type)
          }
        }
        res.setHeader('Content-Length', bytes.length)
        return send(200, bytes, type)
      }
      if (/^\/trace\/(open|disabled|blocked)$/.test(pathname)) return send(200, await run(engine, ['trace', pathname.slice(7)]))
      if (pathname.startsWith('/review/')) return send(200, engine.review(pathname.slice(8)))
      if (!pages.has(pathname)) return send(404, {})
      const [file, type] = pages.get(pathname)
      send(200, readFileSync(new URL(file, import.meta.url)), type)
    } catch (e) {
      const status = e.code === 'NOT_FOUND' ? 404 : e.code === 'PAYLOAD_TOO_LARGE' ? 413 : 400
      send(status, { error: e.code || 'READ_FAILED', message: e.message })
    }
  })
}

export function run(engine, [cmd = 'tools', arg, ...rest]) {
  if (cmd === 'resolve' && rest.length <= 1) {
    if (!arg) fail('请提供批注 ID，例如 c-001')
    return engine.comments.update(arg, { status: 'pending-verify', ...(rest[0] ? { resolutionNote: rest[0] } : {}) })
  }
  if (rest.length) fail('只接受一个参数，JSON 请作为整体传入')
  switch (cmd) {
    case 'tools': return tools
    case 'assets': return engine.assets().filter(a => !arg || a.category === arg)
    case 'comments': return engine.comments.list({ status: arg || 'all' })
    case 'comment': return engine.comments.get(arg)
    case 'comment-delete': return engine.comments.remove(arg)
    case 'terrain': {
      const { path, revision, terrain } = activeTerrainMap(engine)
      if (!arg) return { path, revision, ...terrain.summary }
      const nums = arg.split(',').map(Number)
      if (nums.some(n => !Number.isFinite(n))) fail('坐标格式为 x,z 或 x1,z1,x2,z2')
      if (nums.length === 2) {
        const [x, z] = nums
        return {
          path, x, z,
          elevation: terrain.heightAt(x, z),
          slopePct: terrain.slopePctAt(x, z),
          zone: terrain.zoneName(x, z),
        }
      }
      if (nums.length === 4) {
        const [x1, z1, x2, z2] = nums
        const steps = 16
        const pts = Array.from({ length: steps + 1 }, (_, i) => [
          x1 + (x2 - x1) * i / steps, 0, z1 + (z2 - z1) * i / steps,
        ])
        return { path, ...terrain.samplePolyline(pts) }
      }
      fail('坐标格式为 x,z 或 x1,z1,x2,z2')
    }
    case 'at': return import('./viewpoint.mjs').then(({ at }) => at(engine, arg))
    case 'walk':
      if (arg === 'audit') return audit(mapData(engine))
      if (arg && arg !== 'public') fail('支持 walk、walk public 或 walk audit')
      return checkRoute(mapData(engine), { closed: arg === 'public' })
    case 'trace': return import('./playground.mjs').then(({ simulate }) => simulate(traceTarget(engine), arg))
    case 'runtime': return engine.runtime.inspect(arg || 'summary')
    case 'motion-recall': {
      if (!arg) fail('请提供玩家发言文本，例如 motion-recall "一边跳查尔斯顿一边打节拍甩尾巴"')
      const root = fileURLToPath(new URL('../../', import.meta.url))
      return import('./motion-loop.mjs').then(({ recallMotion }) => recallMotion(root, arg))
    }
    case 'motion-craft': {
      if (!arg) fail('请提供 articulation 草稿 JSON 或 "-" 从标准输入读取')
      const root = fileURLToPath(new URL('../../', import.meta.url))
      const raw = JSON.parse(arg === '-' ? readFileSync(0, 'utf8') : arg)
      return import('./motion-loop.mjs').then(({ craftMotion }) => craftMotion(root, raw))
    }
    case 'list': return engine.catalog()
      .filter(f => !arg || JSON.stringify([f.path, f.title, f.value]).toLowerCase().includes(arg.toLowerCase()))
      .map(({ value, ...meta }) => meta)
    case 'read': return engine.catalog().find(f => f.path === arg) ?? fail('请先用 list 查找已登记的路径', 'NOT_FOUND')
    case 'preview': return engine.preview(JSON.parse(arg === '-' ? readFileSync(0, 'utf8') : arg))
    case 'review': return engine.review(arg)
    case 'apply': case 'undo': return engine.apply(arg, cmd === 'undo')
    default: fail('请用 tools 查看可用命令')
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const engine = workspace(fileURLToPath(new URL('../../', import.meta.url)), { autoSeedBlankMap: true })
  const args = process.argv.slice(2)
  try {
    if (args[0] === 'serve') {
      const port = Number(args[1] ?? 0)
      if (args.length > 2 || !Number.isInteger(port) || port < 0 || port > 65535) fail('端口无效')
      const server = browse(engine)
      server.on('error', e => { print({ error: e.code }); process.exitCode = 1 })
      server.listen(port, '127.0.0.1', () => print({ url: 'http://127.0.0.1:' + server.address().port + '/', workspace: '.work/engine/' }))
    } else print(await run(engine, args))
  } catch (e) {
    print({ error: e.code ?? 'INVALID_INPUT', message: e.message })
    process.exitCode = 1
  }
}
