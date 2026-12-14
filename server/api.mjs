import { expressionStudio } from './expression-studio.mjs'
import { clauses, createJournal, messages } from './agent.mjs'
import { provider, startModel, streamText } from './model.mjs'
import { hasRecognizer, recognize, synthesize, warmup, warmJapanese, wav, pace, preset } from './speech.mjs'
import { hasChineseVoice, hasJapaneseVoice } from './voices.mjs'
import { japaneseReply, speechLanguage } from './language.mjs'
import { record, greetingName } from './recall.mjs'
import { presence, spoken } from './presence.mjs'
import { byokConfigPath, resolveProvider } from './byok.mjs'
import { gameSettings, mateConfigPath } from './mate-config.mjs'
import { mateLoop } from './loop.mjs'
import { scriptedReply } from './mate-context.mjs'
import { changes } from './changes.mjs'
import { serial } from './serial.mjs'
import { mkdirSync } from 'node:fs'

async function read(req, limit) {
  let size = 0
  const chunks = []
  for await (const chunk of req) {
    size += chunk.length
    if (size > limit) throw new Error('limit')
    chunks.push(chunk)
  }
  return Buffer.concat(chunks)
}

export function api({
  statePath = '.local/keepsakes.json',
  config = provider(),
  byokPath = statePath === '.local/keepsakes.json' ? byokConfigPath : null,
  settingsPath = statePath === '.local/keepsakes.json' ? mateConfigPath : null,
} = {}) {
  mkdirSync('.local', { mode: 0o700, recursive: true })
  const journal = createJournal(statePath)
  const studio = expressionStudio(statePath === '.local/keepsakes.json' ? '.local/expression-drafts.json' : undefined)
  const activeProvider = () => resolveProvider(config, byokPath)
  const readSettings = gameSettings(settingsPath)
  const startup = readSettings()
  const clock = changes()
  const current = () => ({ ...journal.snapshot(), ...clock.state(), hasDrafts: studio.hasDrafts })
  if (config?.local) {
    config.ready = startModel(config)
    // Cache the constant local system prompt while the 3D world loads.
    const wake = async () => {
      const prefix = messages({ text: '你好' }, [], [], 'beach', journal.snapshot().mate.name, startup.config)
      for await (const _ of streamText(config, prefix, AbortSignal.timeout(15000))) break
    }
    wake().catch(() => console.warn('本地模型预热未完成，可在开始对话时重试'))
  }
  if (config) warmup().catch(() => console.warn('本地语音预热未完成，使用时会重试'))
  const synth = serial()
  const listen = serial(2)
  let busy = false
  return async function route(req, res, path, paired = false) {
    res.setHeader('Content-Type', 'application/json; charset=utf-8')
    res.setHeader('Cache-Control', 'no-store')
    const send = (status, value) => {
      res.statusCode = status
      res.end(JSON.stringify(value))
    }
    const abort = new AbortController()
    res.on('close', () => abort.abort())
    try {
      if (req.method === 'GET' && path === '/api/state') {
        const state = current()
        const selected = activeProvider()
        return send(200, {
          paired,
          consolePath: !paired && settingsPath ? '/console' : null,
          motion: Boolean(selected) && readSettings().config.skills.compose_motion.enabled,
          model: selected?.name ?? null,
          externalProvider: Boolean(selected && !selected.local),
          speech: hasRecognizer,
          chineseVoice: hasChineseVoice,
          japaneseVoice: hasJapaneseVoice,
          greetingName: greetingName(state),
          ...state,
        })
      }
      if (req.method === 'GET' && path === '/api/changes') {
        await clock.wait(req.headers['x-mate-version'], abort.signal)
        if (!abort.signal.aborted) send(200, clock.state())
        return
      }
      if (req.method !== 'POST') return send(405, {})
      if (path === '/api/hear') {
        if (!hasRecognizer) return send(503, {})
        const raw = await read(req, 16000 * 2 * 35)
        if (raw.length < 3200 || raw.length % 2) return send(400, {})
        return await listen(async () => {
          const pcm = Float32Array.from(
            new Int16Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length)),
            (x) => x / 32768,
          )
          return send(200, { text: await recognize(pcm) })
        }, abort.signal)
      }
      const data = JSON.parse((await read(req, 8192)).toString())
      if (!data || typeof data !== 'object' || Array.isArray(data)) return send(400, {})
      if (path === '/api/mate') {
        if (busy) return send(409, {})
        if (!journal.rename(data.name)) return send(400, {})
        clock.publish()
        return send(200, current())
      }
      if (path === '/api/event') {
        return send(typeof data.name === 'string' && record(journal.moments, data.name) ? 200 : 400, {})
      }
      if (path === '/api/moment') {
        if (!journal.advance(data.action)) return send(409, current())
        clock.publish()
        return send(200, current())
      }
      if (path === '/api/star' && typeof data.id === 'string' && typeof data.value === 'boolean') {
        journal.star(data.id, data.value === true)
        clock.publish()
        return send(200, current())
      }
      // Keep the two destructive operations distinct. A stale or missing
      // turn identifier must never turn a single removal into a full reset.
      if (path === '/api/remove' || path === '/api/forget') {
        const single = path === '/api/remove'
        if (data.confirm !== true || (single ? typeof data.id !== 'string' || !data.id : 'id' in data))
          return send(400, {})
        if (busy) return send(409, {})
        if (!single) {
          studio.clear()
          journal.forget()
        } else if (!journal.remove(data.id)) return send(404, {})
        clock.publish(true)
        return send(200, current())
      }
      if (
        typeof data.text !== 'string' ||
        !data.text.trim() ||
        data.text.length > (path === '/api/talk' && data.held === true ? 1200 : 400)
      )
        return send(400, {})
      if (![undefined, 'ja', 'zh'].includes(data.language)) return send(400, {})
      if (path === '/api/say') {
        const language = speechLanguage(data.text, data.language)
        if (language === 'ja' ? !hasJapaneseVoice : !hasChineseVoice) return send(503, {})
        if (data.text.length > 128 || !/[\p{L}\d]/u.test(data.text)) return send(400, {})
        // A model reply is always synthesized live, even if its wording
        // happens to match a line from the game script.
        const cached = data.scripted === true ? preset(data) : null
        if (!cached && language === 'zh' && data.stream === true) {
          res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8')
          await synth(() => synthesize(data.text, pace(data.mood), language, {
            signal: abort.signal,
            onChunk(chunk) {
              if (!abort.signal.aborted) res.write(JSON.stringify(chunk) + '\n')
            },
          }), abort.signal)
          return res.end()
        }
        const audio = cached || await synth(async () =>
          wav(await synthesize(data.text, pace(data.mood), language, { signal: abort.signal })), abort.signal)
        if (abort.signal.aborted) return
        res.setHeader('Content-Type', 'audio/wav')
        return res.end(audio)
      }
      if (path !== '/api/talk') return send(404, {})
      if (
        ![undefined, 'rest', 'playing'].includes(data.recital) ||
        ![undefined, 'leading', 'waiting', 'paused'].includes(data.stroll) ||
        [data.section, data.companionSection].some(
          (s) => ![undefined, '楼梯', '走廊', '玄关', '厨房'].includes(s),
        ) ||
        [data.place, data.event, data.invite, data.companion, data.backdrop, data.subject].some(
          (v) => v !== undefined && typeof v !== 'string',
        )
      )
        return send(400, {})
      if (busy) return send(409, {})
      busy = true
      try {
        res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8')
        const emit = (payload) => res.write(JSON.stringify(payload) + '\n')
        const snapshot = journal.snapshot()
        if (data.reference !== undefined && !snapshot.saved.some((t) => t.id === data.reference)) {
          emit({ error: 'unstarred' })
          return
        }
        const rehearsal = studio.rehearse(data, snapshot.mate.name)
        if (rehearsal) {
          emit({ line: { ...rehearsal, language:'zh' }, scripted:true })
          emit({ turn: journal.add(data, rehearsal.text, rehearsal.mood), source:'rehearsal' })
          clock.publish()
          return
        }
        const settings = readSettings()
        const scripted = scriptedReply(data, snapshot, journal.moments, settings.config)
        if (scripted) {
          const { matched, source } = scripted
          for (const line of matched.lines ?? [matched])
            emit({ line: data.language ? { ...line, language: line.language ?? 'zh' } : line, scripted: true })
          emit({
            turn: journal.add(data, matched.text, matched.mood),
            offerSave: matched.offerSave,
            source,
          })
          clock.publish()
          return
        }
        const japanese = japaneseReply(data)
        // Overlap the first Japanese load with the model's reply.
        if (japanese && data.muted !== true)
          warmJapanese()?.catch(() => console.warn('日语音色预热失败，播放时会重试'))
        const { recent } = snapshot
        const agent = { runtime: 'pi', steps: 0, tools: [], configRevision: settings.revision }
        const stream = mateLoop(activeProvider(), data, journal.snapshot, abort.signal, agent, settings.config, studio,
          (steps) => {
            if (!abort.signal.aborted && readSettings().config.skills.compose_motion.enabled)
              emit({ motion: steps })
          })
        let text = '',
          mood = 'soft'
        const style = presence(data, recent)
        const reviewSentence = style.tender || style.justListen || style.denied.length > 0
        for await (const line of spoken(clauses(stream, reviewSentence, snapshot.mate.name), style, snapshot.mate.name)) {
          if (abort.signal.aborted) return
          if (!text && !agent.fallback && agent.tools.some((t) => t.name === 'ring_chime' && t.ok))
            line.cue = 'ring_chime'
          // A prewritten fallback already knows its language. Otherwise trust
          // the selected language, even for a short line with only shared Han.
          if (agent.expression) line.language = 'zh'
          else if (data.language) line.language ??= agent.fallback ? 'zh' : data.language
          else if (japanese && !line.language && !agent.fallback && /^[\p{Script=Han}々]{1,6}[。、！？!?…]*$/u.test(line.text)) line.language = 'ja'
          text += line.text
          mood = line.mood
          emit({ line })
        }
        if (!text) throw new Error('empty')
        if (!abort.signal.aborted) {
          if (!agent.expression && !agent.fallback && !reviewSentence) {
            const draft = studio.observe(data, text, mood)
            if (draft) agent.expression = draft
          }
          emit({ turn: journal.add(data, text, mood), source: 'model', agent })
          clock.publish()
        }
      } catch (err) {
        if (!abort.signal.aborted)
          res.write(
            JSON.stringify({
              error: ['credentials', 'unconfigured'].includes(err.message) ? err.message : 'unavailable',
            }) + '\n',
          )
      } finally {
        busy = false
        res.end()
      }
    } catch (err) {
      // Once PCM has begun a JSON error would be mistaken for another packet.
      if (res.headersSent && !res.writableEnded) return res.destroy()
      if (!res.headersSent && !abort.signal.aborted)
        send(
          err.message === 'busy'
            ? 503
            : err instanceof SyntaxError || err.message === 'limit'
              ? 400
              : 500,
          {},
        )
    }
  }
}
