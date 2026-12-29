import { townSnapshot } from './town.mjs'
import { publishedAvatar } from './avatar.mjs'
import { localFiles, publicSelection } from './project.mjs'
import { dirname } from 'node:path'
import { clauses, createJournal, messages, roomFacts } from './agent.mjs'
import { provider, startModel, streamText } from './model.mjs'
import { dialoguePlan } from './loop.mjs'
import { observation, selectedMemory } from './decision-facts.mjs'
import { expressionStudio } from './expression-studio.mjs'
import { hasRecognizer, recognize, synthesize, warmup, warmJapanese, wav, pace, preset } from './speech.mjs'
import { hasChineseVoice, hasJapaneseVoice } from './voices.mjs'
import { japaneseReply, speechLanguage } from './language.mjs'
import { record, greetingName } from './recall.mjs'
import { presence, spoken } from './presence.mjs'
import { scriptedReply } from './mate-context.mjs'
import { adultProfile, gameSettings, mateConfigPath } from './mate-config.mjs'
import { byokConfigPath, resolveProvider } from './byok.mjs'
import { changes } from './changes.mjs'
import { previewQueue, hasPreview } from './listen-stream.mjs'
import { serial } from './serial.mjs'
import { mkdirSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { createDesire, ordinaryConfig, canStart } from './desire.mjs'
import { decideIntimacy } from './intimacy.mjs'
import { createAgreements, validDialogue } from './agreements.mjs'
import { judgeExpression } from './express.mjs'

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
  statePath = localFiles.journal,
  graphicsOnly = false,
  config = graphicsOnly ? null : provider(),
  settingsPath = statePath === localFiles.journal ? mateConfigPath : null,
  byokPath = statePath === localFiles.journal ? byokConfigPath : null,
  desire = createDesire(),
  decide = decideIntimacy,
  judge = judgeExpression,
} = {}) {
  mkdirSync(dirname(statePath), { mode: 0o700, recursive: true })
  const journal = createJournal(statePath)
  const agreements = createAgreements()
  const studio = expressionStudio(statePath === localFiles.journal ? localFiles.drafts : undefined)
  const readSettings = gameSettings(settingsPath)
  const activeProvider = () => resolveProvider(config, byokPath)
  const startup = readSettings()
  const clock = changes()
  let revoked = 0
  const current = () => {
    const state = journal.snapshot()
    return { ...state, greetingName: greetingName(state), ...clock.state(), revoked, hasDrafts: studio.hasDrafts }
  }
  if (config?.local) {
    config.ready = startModel(config)
    // Cache the constant local system prompt while the 3D world loads.
    const wake = async () => {
      const prefix = messages({ text: '你好' }, [], [], 'beach', journal.snapshot().mate.name, ordinaryConfig(startup.config))
      for await (const _ of streamText(config, prefix, AbortSignal.timeout(15000))) break
    }
    wake().catch(() => console.warn('本地模型预热未完成，可在开始对话时重试'))
  }
  if (config) warmup().catch(() => console.warn('本地语音预热未完成，使用时会重试'))
  const synth = serial()
  const listen = serial(2)
  const preview = previewQueue()
  let busy
  function cancelSuperseded() {
    if (busy?.round && !busy.round.current()) {
      busy.abort.abort()
      busy = undefined
    }
  }
  const enabled = () => !!activeProvider() && canStart(readSettings().config)
  async function consider(session, token, plan, settings, signal) {
    const guard = AbortSignal.any([signal, plan.controller.signal, AbortSignal.timeout(22_000)])
    let outcome
    try {
      outcome = await decide(activeProvider(), plan, settings.config, journal.snapshot().mate.name, guard)
    } catch {
      // A timeout or invalid response never starts a movement or canned line.
    }
    if (plan.controller.signal.aborted || desire.get(token) !== session) return {}
    if (guard.aborted || !enabled() || readSettings().revision !== settings.revision) outcome = undefined
    return desire.resolve(session,plan,outcome)
  }
  // Only the loopback editor can read a session summary. Speech is opt-in.
  route.inspectDesire = (update) => {
    if (!enabled()) desire.clear()
    return desire.inspect(update)
  }
  return route
  async function route(req, res, path, paired = false) {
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
        const { config: profile } = readSettings()
        return send(200, {
          paired,
          graphicsOnly,
          selection: publicSelection,
          avatarRevision: await publishedAvatar.revision(),
          consolePath: !paired && settingsPath ? '/console' : null,
          model: selected?.name ?? null,
          externalProvider: Boolean(selected && !selected.local),
          motion: !!selected && profile.skills.compose_motion.enabled,
          adultMotion: adultProfile(profile),
          speech: hasRecognizer,
          streamingSpeech: hasRecognizer && hasPreview,
          chineseVoice: hasChineseVoice,
          japaneseVoice: hasJapaneseVoice,
          ...state,
        })
      }
      if (req.method === 'GET' && path === '/api/changes') {
        await clock.wait(req.headers['x-mate-version'], abort.signal)
        const avatarRevision = await publishedAvatar.revision()
        if (!abort.signal.aborted) send(200, { ...clock.state(), avatarRevision })
        return
      }
      if (req.method !== 'POST') return send(405, {})
      if (path === '/api/hear-preview') {
        if (!hasRecognizer || !hasPreview) return send(503, {})
        const raw = await read(req, 32 * 640)
        const id = req.headers['x-stream']
        const offset = Number(req.headers['x-frame'])
        if (!Number.isInteger(offset) || offset < 0 || raw.length % 640 || offset + raw.length / 640 > 1499)
          return send(400, {})
        const result = await preview({ id, offset, raw }, abort.signal)
        return send(result || !raw.length ? 200 : 409, result ?? {})
      }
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
      const host = { residentId: publicSelection.residentId, paired }
      if (path === '/api/dialogue') {
        if (!validDialogue(data.dialogue)) return send(400, {})
        if (data.op === 'close') {
          const applied = agreements.close(host, data.dialogue)
          if (applied) cancelSuperseded()
          return send(200, { applied })
        }
        if (data.op !== 'presented' || typeof data.receipt !== 'string') return send(400, {})
        const applied = agreements.presented(host, data.dialogue, data.receipt)
        return send(200, { applied, active: applied ? agreements.active(host, data.dialogue) : undefined })
      }
      if (path === '/api/express') {
        if (data.private === true || data.adultSession !== undefined) return send(403, {})
        if (typeof data.text !== 'string' || !data.text.trim() || data.text.length > 240) return send(400, {})
        const selected = activeProvider()
        if (!selected) return send(200, { judgment: null, skipped: 'unconfigured' })
        // Never contend with the main single-slot local llama.cpp reply stream.
        if (selected.local && busy) return send(200, { judgment: null, skipped: 'local-busy' })
        const scoped = validDialogue(data.dialogue) ? agreements.active(host, data.dialogue) : null
        const activeRule = scoped ?? (data.agreement && typeof data.agreement === 'object' ? data.agreement : null)
        const observed = ['corners-raised', 'changed'].includes(data.observed) ? data.observed : 'unknown'
        const judgment = await judge(selected, {
          text: data.text,
          prior: typeof data.prior === 'string' ? data.prior.slice(0, 140) : '',
          speaker: data.speaker === 'mate' ? 'mate' : 'user',
          mateName: journal.snapshot().mate.name,
          agreement: activeRule,
          observed,
          phase: ['tentative', 'confirmed', 'presented'].includes(data.phase) ? data.phase : 'tentative',
        }, abort.signal)
        if (!abort.signal.aborted) send(200, { judgment })
        return
      }
      if (path === '/api/adult') {
        const { op, token } = data
        if (!enabled()) {
          desire.clear()
          return send(403, {})
        }
        if (op === 'open' && data.confirm === true) {
          const opened = desire.open(paired)
          return opened ? send(200, { token: opened }) : send(409, {})
        }
        const session = desire.get(token)
        if (!session || session.paired !== paired) return send(403, {})
        if (op === 'close') desire.close(token)
        else if (op === 'mirror') desire.mirror(session, data.enabled)
        else if (op === 'dismiss') {
          if (session.offer?.id === data.invitation) session.offer = null
        }
        else if (op === 'pause') desire.pause(session)
        else if (op === 'present') desire.presented(session, data)
        else if (op === 'tick') {
          const tick = desire.tick(session, { ...data, text:undefined, ready:!busy && data.ready === true })
          const result = tick.plan ? await consider(session,token,tick.plan,readSettings(),abort.signal) : tick
          return send(200, result)
        }
        else return send(400, {})
        return send(200, {})
      }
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
        const withdrawn = !data.value && journal.snapshot().saved.some(t => t.id === data.id)
        journal.star(data.id, data.value === true)
        if (withdrawn) {
          revoked = clock.state().version + 1
          if (busy?.usesSaved) busy.abort.abort()
        }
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
          journal.forget()
          studio.clear()
          desire.clear()
        } else if (!journal.remove(data.id)) return send(404, {})
        agreements.clear()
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
        (data.dialogue !== undefined && !validDialogue(data.dialogue)) ||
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
      if (data.place === 'kazemachi') {
        data.town = townSnapshot(data.town)
        if (!data.town || data.body?.adult) return send(400, {})
        data.companion = data.place
        data.night = ['暮色', '夜航'].includes(data.town.sky)
      } else delete data.town
      const settings = readSettings()
      const privateTurn = data.body?.adult === true
      const token = data.adultSession
      const session = privateTurn && desire.get(token)
      delete data.adultSession
      delete data.affect
      if (!privateTurn && (token !== undefined || data.replyTo !== undefined)) return send(403, {})
      if (privateTurn && (!session || session.paired !== paired || !enabled() || data.body.version !== 1))
        return send(403, {})
      const scoped = !session && data.dialogue !== undefined
      const observed = scoped ? observation(host, data) : undefined
      if (scoped && data.observation && !observed) return send(409, {})
      if (!observed) delete data.observation
      const round = scoped ? agreements.begin(host, data, journal.snapshot().mate.name, !!busy) : undefined
      if (scoped ? !round : busy) return send(409, {})
      cancelSuperseded()
      const valid = () => !abort.signal.aborted && (!round || round.current()) && (!session ||
        (enabled() && settings.revision === readSettings().revision && desire.get(token) === session))
      busy ??= { abort, round }
      try {
        res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8')
        const emit = (payload) => {
          if (valid()) res.write(JSON.stringify(payload) + '\n')
        }
        const state = () => session ? { ...journal.snapshot(), saved: [], recent: session.recent.slice() }
          : { ...agreements.context(journal.snapshot(), round), observed }
        const snapshot = state()
        const share = memory => {
          if (!observed) return
          emit({ facts: {
            residentId: host.residentId, dialogue: { id: data.dialogue.id, turn: data.dialogue.turn }, revoked,
            active: snapshot.agreement?.active ?? null, story: snapshot.story, room: roomFacts(data), memory,
          } })
        }
        const finish = (text, mood, meta) => {
          if (!valid()) return
          if (session) {
            const turn = { id: randomUUID(), user: data.text, text, mood, mateName: snapshot.mate.name, place: data.place, at: Date.now() }
            session.recent = [...session.recent.slice(-5), turn]
            emit({ turn, ...meta, private: true, offerSave: false })
          } else {
            const turn = journal.add(data, text, mood)
            const modelReply = meta.source === 'model' && !meta.agent.fallback && !meta.agent.expression && !meta.agent.incomplete
            const receipt = round?.record(turn, modelReply)
            emit({ turn, receipt, ...meta })
            clock.publish()
          }
        }
        if (round?.stopped && (!round.facts.pending || busy.abort !== abort)) {
          const text = data.language === 'ja' ? 'うん、ここでやめよう。' : '好，我们停下。我在听。'
          share({ route: 'scene' })
          emit({ line: { text, mood: 'soft', language: data.language }, scripted: true })
          finish(text, 'soft', { source: 'agreement' })
          return
        }
        if (data.reference !== undefined && !snapshot.saved.some((t) => t.id === data.reference)) {
          emit({ error: 'unstarred' })
          return
        }
        const { name } = snapshot.mate
        const rehearsal = !session && studio.rehearse(data, name)
        if (rehearsal) {
          // A one-shot review has no publication authority. The journal
          // receives only the spoken line, never the score or tool output.
          emit({ line: { ...rehearsal, language:'zh' }, scripted:true })
          emit({ turn:journal.add(data,rehearsal.text,rehearsal.mood), source:'rehearsal' })
          clock.publish()
          return
        }
        const response = session && desire.turn(session, data, name)
        if (response?.plan) {
          const decision = await consider(session,token,response.plan,settings,abort.signal)
          if (!valid()) return
          if (!decision.line) {
            emit(decision.unavailable && response.plan.phase !== 'decline' ? {error:'unavailable'} : {quiet:true})
            return
          }
          const { line, id, kind, step, accepted } = decision
          if (step) emit({motion:[step],accepted})
          emit({line, proposal:id ? {id,kind} : undefined})
          finish(line.text,line.mood,{source:'intimacy'})
          return
        }
        let profile = session ? settings.config : ordinaryConfig(settings.config)
        if (response?.effect) data.affect = response.effect
        if (session && (!response.effect || response.effect.tone === '平静'))
          profile = { ...profile, systemPrompt: ordinaryConfig(profile).systemPrompt }
        if (session) profile = { ...profile, memory: { ...profile.memory, notes: [] } }
        const scripted = scriptedReply(data, snapshot, session ? [] : journal.moments, profile)
        if (scripted) {
          share(selectedMemory(scripted, data, profile))
          const { matched, source } = scripted
          if (session && matched.offerSave) {
            const text = data.language === 'ja' ? '今の会話は保存しないよ。' : '本次是私密对话，不会加入收藏。'
            emit({ line: { text, mood: 'soft', language: data.language }, scripted: true })
            finish(text, 'soft', { source })
            return
          }
          for (const line of matched.lines ?? [matched])
            emit({ line: data.language ? { ...line, language: line.language ?? 'zh' } : line, scripted: true })
          finish(matched.text, matched.mood, { offerSave: matched.offerSave, source })
          return
        }
        const japanese = japaneseReply(data)
        // Overlap the first Japanese load with the model's reply.
        if (japanese && data.muted !== true)
          warmJapanese()?.catch(() => console.warn('日语音色预热失败，播放时会重试'))
        const plan = dialoguePlan(data, state, profile, session ? undefined : studio)
        const memory = selectedMemory(plan, data, profile)
        busy.usesSaved = !!memory.saved || memory.route === 'card'
        share(memory)
        const recent = plan.memory?.recentTurns ? snapshot.recent.slice(-plan.memory.recentTurns) : []
        const agent = { runtime: 'pi', steps: 0, tools: [], configRevision: settings.revision }
        const stream = plan.run(
          activeProvider(), abort.signal, agent,
          steps => {
            const current = readSettings().config
            if (abort.signal.aborted || !current.skills.compose_motion.enabled) return
            if (data.body?.adult && !adultProfile(current)) return
            emit({ motion: steps })
          },
        )
        let text = '',
          mood = 'soft'
        const style = presence(data, recent)
        const reviewSentence = style.tender || style.justListen || style.denied.length > 0
        for await (const line of spoken(clauses(stream, reviewSentence, name), style, name)) {
          if (!valid()) return
          if (!text && data.affect && !reviewSentence && !agent.fallback && !agent.tools.length) {
            line.affect = line.mood === 'care' || line.mood === 'think'
              ? { ...data.affect, face: null, gesture: null }
              : data.affect
          }
          if (!text && !agent.fallback && agent.tools.some((t) => t.name === 'ring_chime' && t.ok)) {
            line.cue = 'ring_chime'
          }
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
          if (!session && !agent.expression && !agent.fallback && !reviewSentence) {
            const draft = studio.observe(data, text, mood)
            if (draft) agent.expression = draft
          }
          finish(text, mood, { source: 'model', agent })
        }
      } catch (err) {
        if (valid())
          res.write(
            JSON.stringify({
              error: ['credentials', 'unconfigured'].includes(err.message) ? err.message : 'unavailable',
            }) + '\n',
          )
      } finally {
        if (busy?.abort === abort) busy = undefined
        res.end()
      }
    } catch (err) {
      // Once PCM has begun a JSON error would be mistaken for another packet.
      if (res.headersSent && !res.writableEnded) return res.destroy()
      if (!res.headersSent && !abort.signal.aborted) {
        res.setHeader('Content-Type', 'application/json; charset=utf-8')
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
}
