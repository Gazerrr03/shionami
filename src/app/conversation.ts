import { withdrawn, replyWindow, type expressionFor } from '../game/desire.mjs'
import { motionAccess, stopMotion } from '../game/motion.mjs'
import { withoutAddress } from '../game/mate.mjs'
import { endsAgreement } from '../game/agreement.mjs'
import { records } from './stream'
import { ListeningReaction, type SemanticJudge } from './listening-reaction'
import { DecisionFacts, type Selection } from './decision-facts.ts'
import { Acting } from './acting'
import { repertoire } from '../game/expression-library.mjs'
import { createContextualRouter } from '../game/contextual-router.mjs'
import { composeOralShowTake, detectOralRequest } from '../game/expression-composer.mjs'
import { hasSmileAgreement, RestraintState } from '../game/expression-decision.mjs'
import { PerformanceHistory } from '../game/performance-observation.ts'
import { Sound } from './sound'
import { Utterance } from './listen'
import type { Body } from '../game/body'
import type { EventName, Mood, Place } from '../game/home'
import type { Item } from '../world/attention'
import { locations, reactions } from '../game/home'

export type DialogueLanguage = 'zh' | 'ja'
const languageKey = 'shionami.dialogueLanguage'
export type Line = {
  language?: DialogueLanguage
  text: string
  mood: Mood
  look?: Item
  sound?: 'chime' | 'duet'
  cue?: 'ring_chime'
  rehearsal?: unknown
  affect?: ReturnType<typeof expressionFor>
}
export type ConversationPlace = Place | 'kazemachi'
export type Turn = Line & { id: string; user: string; place: ConversationPlace; location?: string; at: number; night: boolean }
export type Story = 'beach' | 'bag' | 'chime'
export type Speaker = 'mate' | 'player' | ''
export type Info = {
  avatarRevision?: string
  selection?: { residentId: string; mateId: string; sceneId: string; avatar: { adapter: string; url: string } }
  mate: { name: string }
  version: number
  cleared: number
  revoked?: number
  story: Story
  paired?: boolean
  graphicsOnly?: boolean
  consolePath?: '/console' | null
  greetingName?: string
  model: string | null
  externalProvider?: boolean
  speech: boolean
  streamingSpeech?: boolean
  chineseVoice?: boolean
  japaneseVoice?: boolean
  hasDrafts?: boolean
  motion?: boolean
  adultMotion?: boolean
  recent: Turn[]
  saved: Turn[]
}
export type Hooks = {
  context: (text: string, voice: boolean) => {
    subject?: string
    reference?: string
    place: ConversationPlace
    town?: { here: string, sky: string, indoors: boolean, walking: boolean, facing: string, nearby: string[], partner: string, waiting: boolean }
    night: boolean
    invite?: Place | 'record' | 'tea' | 'stars' | 'recital' | 'stroll'
    seated: boolean
    companion: ConversationPlace
    backdrop?: Place
    body?: ReturnType<Body['motion']['snapshot']>
  }
  idle: () => { visible: boolean; ready: boolean; reduced: boolean; night:boolean; place: ConversationPlace; body: ReturnType<Body['motion']['snapshot']> }
  motion?: (text: string) => (steps: unknown, invitation?: string) => boolean
  action: (text: string, voice: boolean) => (() => void) | undefined
  glance: (item?: Item) => void
  nearChime: () => boolean
  ring: () => void
  suggestSave: (id: string) => void
  replyFinished: () => void
  collect: (pcm: ArrayBuffer) => boolean
  caption: (speaker: Speaker, text: string, ttl?: number) => void
  status: (label: string, busy: boolean, mic: boolean) => void
  toast: (text: string) => void
  cleared: () => void
  change: () => void
}
export async function request(
  path: string,
  body?: unknown,
  signal?: AbortSignal,
  extra?: Record<string, string>,
) {
  const res = await fetch('/api/' + path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { 'X-Mate': '1', ...extra },
    body: body instanceof ArrayBuffer ? body : JSON.stringify(body),
    signal,
  })
  if (!res.ok) throw Error(String(res.status))
  return res
}
export async function transcribe(pcm: ArrayBuffer, signal: AbortSignal): Promise<string> {
  return (await (await request('hear', pcm, signal)).json()).text
}
type TalkEvent = { facts?: Selection; motion?: unknown; accepted?: string; proposal?: {id:string;kind:string}; quiet?:boolean; line?: Line; turn?: Turn; receipt?: string; private?: boolean; error?: string; offerSave?: boolean; scripted?: boolean }
type Invitation = { id: string; kind: string; place: ConversationPlace; until: number; presented?: Promise<unknown> }
export class Conversation {
  private active?: AbortController
  private voice?: AbortController
  private readonly gate: Utterance
  private listener?: ListeningReaction
  private readonly listeningPool: ReturnType<typeof repertoire>
  private readonly restraint = new RestraintState()
  private previewingCaption = false
  private performances!: PerformanceHistory
  private echoUntil = 0
  private last?: { name: EventName; time: number }
  private capture?: AbortController
  private readLock: Promise<unknown> = Promise.resolve()
  private silenced = false
  readonly audio = new Sound()
  readonly acting: Acting
  live = false
  interruptible = false
  private readonly actingEnabled: boolean
  private language: DialogueLanguage = 'zh'
  paused = false
  private greeting = false
  private session?: Promise<string | undefined>
  private timer?: number
  private invitation?: Invitation
  private sequence = 0
  private dialogueId = crypto.randomUUID()
  private dialogueTurn = 0
  private facts!: DecisionFacts
  private presented?: Promise<void>
  private stopped = false
  private sharing = false
  private recordEnd = 0
  inMenu = false
  constructor(
    readonly info: Info,
    private body: Body,
    private hooks: Hooks,
    library: () => ReturnType<typeof repertoire> = repertoire,
  ) {
    try {
      if (info.japaneseVoice && localStorage.getItem(languageKey) === 'ja') this.language = 'ja'
    } catch {
      // Storage can be disabled on a headset.
    }
    const enabled = new URLSearchParams(globalThis.location?.search).get('acting') !== 'off'
    this.actingEnabled = enabled
    const decide = createContextualRouter({ state: this.restraint })
    this.acting = new Acting(body.performance, enabled ? library : () => [], decide as never)
    // The repertoire limits reactions. It must never decide whether the
    // player can see their own words.
    let pool: ReturnType<typeof repertoire> = []
    try { pool = enabled ? library().filter(s => s.speaker === 'listener') : [] }
    catch { pool = [] }
    this.listeningPool = pool
    // Keep the gate's discard-until-quiet protection when switching modes.
    // cancel/reset invalidates its pending transcripts before replacing the listener.
    const listening = () => this.live && !this.paused && !this.body.holding
    this.gate = new Utterance(event => {
      if (event.kind === 'revoke') {
        if (event.reason === 'empty' || event.reason === 'reset') this.clearPreview()
        else if (event.reason === 'finish') this.previewingCaption = false
        this.listener?.update(event)
        return
      }
      if (!listening()) return
      this.previewingCaption = true
      this.hooks.caption('player', event.text, 0)
      if (!this.listener || this.muted) return
      if (this.listeningPool.length || (!this.adult && hasSmileAgreement({
        facts: this.facts.listening(this.performances, this.info.story, this.hooks.idle?.().place),
      }))) this.listener.update(event)
    }, listening, info.streamingSpeech ? async (pcm, signal, offset, id) => {
      const headers = { 'X-Frame': String(offset), ...(id ? { 'X-Stream': id } : {}) }
      return (await request('hear-preview', pcm, signal, headers)).json()
    } : undefined)
    this.startSession()
  }
  private createSemanticJudge(): SemanticJudge | undefined {
    if (!this.actingEnabled || this.adult || !this.info.model) return undefined
    return async (payload, signal) => {
      try {
        const res = await request('express', {
          ...payload,
          dialogue: this.dialogueTurn ? { id: this.dialogueId, turn: this.dialogueTurn } : undefined,
        }, signal)
        const json = await res.json()
        return json?.judgment ?? null
      } catch {
        return null
      }
    }
  }
  startSession() {
    if (this.performances?.active) return
    this.restraint.reset()
    const residentId = this.adult ? undefined : this.info.selection?.residentId
    this.performances = new PerformanceHistory(residentId)
    this.body.fins?.bind(residentId)
    this.resetFacts()
    this.listener = this.actingEnabled && (this.listeningPool.length > 0 || !this.adult)
      ? new ListeningReaction(this.body.performance, this.listeningPool, this.performances,
          phase => phase === 'confirmed' ? this.facts.current(this.performances)
            : this.facts.listening(this.performances, this.info.story, this.hooks.idle?.().place),
          this.adult ? undefined : { state: this.restraint, judge: this.createSemanticJudge(), contextual: true })
      : undefined
  }
  private clearPerformances() {
    this.restraint.reset()
    this.acting.cancel(true)
    this.acting.trace.length = 0
    this.acting.diagnosis.clear()
    this.performances.close()
    this.body.fins?.close()
  }
  // Interrupting a reply preserves both histories. Only a session boundary
  // expires outstanding dialogue receipts and the listener's observations.
  endSession() {
    this.cancel()
    this.closeDialogue()
    this.closeMic()
    this.clearPerformances()
  }
  recentPerformances() {
    return this.performances.read(this.info.selection?.residentId)
  }
  recentFinObservation() {
    return this.body.fins?.read(this.info.selection?.residentId) ?? { status: 'unknown' as const, confirmedPulses: 0, records: [] }
  }
  get dialogueLanguage() {
    return this.language
  }
  get adult() {
    return !!this.body.motion?.adult
  }
  get shareLines() {
    return this.adult && this.sharing
  }
  setShareLines(enabled: boolean) {
    if (!this.adult) return
    this.sharing = enabled
    this.report('mirror', { enabled })
  }
  private resetFacts() {
    this.facts = new DecisionFacts(this.dialogueId, this.adult ? undefined : this.info.selection?.residentId, this.info.revoked)
  }
  private closeDialogue() {
    if (this.dialogueTurn) {
      const dialogue = { id: this.dialogueId, turn: this.dialogueTurn }
      void request('dialogue', { op: 'close', dialogue }, AbortSignal.timeout(3000)).catch(() => {})
    }
    this.dialogueId = crypto.randomUUID()
    this.dialogueTurn = 0
    this.restraint.reset()
    this.resetFacts()
    this.presented = undefined
  }
  private async confirmReply(dialogue: { id: string, turn: number }, receipt: string) {
    try {
      const result = await request('dialogue', { op: 'presented', dialogue, receipt }, AbortSignal.timeout(3000))
      const { applied, active } = await result.json()
      if (applied) {
        if (this.facts.confirm(dialogue, active)) this.acting.invalidate()
        return
      }
    } catch {
      // Switch or close wins over older receipt.
    }
    if (dialogue.id === this.dialogueId && dialogue.turn === this.dialogueTurn)
      this.hooks.toast('这次约定没能确认，请再说一次。')
  }
  setAdult(enabled: boolean) {
    if (enabled === this.adult || enabled && !(this.info.adultMotion && this.info.motion)) return
    this.cancel()
    this.closeDialogue()
    this.hooks.caption('', '')
    this.clearPerformances()
    this.body.gesture.reset()
    this.body.motion.adult = enabled
    this.startSession()
    this.stopped = false
    this.sharing = false
    if (!enabled) {
      clearInterval(this.timer)
      void this.session?.then(token => token ? fetch('/api/adult', {
        method: 'POST', headers: { 'X-Mate': '1' }, keepalive: true,
        body: JSON.stringify({ op: 'close', token }),
      }) : undefined).catch(() => {})
      this.session = undefined
      this.hooks.toast('已回到普通模式')
      return
    }
    this.recordEnd = this.audio.record.ended
    const pending = request('adult', { op: 'open', confirm: true }, AbortSignal.timeout(6000))
      .then(r => r.json()).then(({ token }) => typeof token === 'string' ? token : undefined)
      .catch(() => undefined)
    this.session = pending
    void pending.then(token => {
      if (this.session !== pending) return
      if (!token) return this.disconnected()
      this.hooks.toast('仅本次开启。空闲时也会调用当前模型。说“停”或按打断可停止主动邀请。')
      let checking = false
      const check = () => {
        if (checking) return
        checking = true
        void this.consider(token, pending).finally(() => { checking = false })
      }
      check()
      this.timer = window.setInterval(check, 1500)
    })
  }
  private disconnected() {
    this.setAdult(false)
    this.hooks.change()
    this.hooks.toast('成人互动已关闭。请检查游戏连接和 Mate 设置。')
  }
  private idle() {
    const scene = this.hooks.idle()
    const ready = scene.ready && scene.visible && scene.body.free && !this.paused && !this.inMenu &&
      !this.body.listening && !this.body.holding && !this.body.guitar && !this.body.costume &&
      !this.audio.record.playing && !this.stopped && this.body.senses.enabled
    return { ...scene, ready }
  }
  private async consider(token: string, session: Promise<string | undefined>) {
    const scene = this.idle()
    const seq = this.sequence
    const ended = this.audio.record.ended
    try {
      const res = await request('adult', {
        op: 'tick', token, visible: scene.visible, ready: scene.ready && !this.busy,
        place: scene.place, night:scene.night, body: scene.body, language: this.language,
        touchEnabled: this.body.senses.enabled,
        hand: this.body.palm.connected, songEnded: ended !== this.recordEnd,
      }, AbortSignal.timeout(26500))
      const { line, kind, id, preview, glance } = await res.json()
      if (this.session !== session) return
      this.recordEnd = ended
      const silent = preview ?? glance
      if (silent && !this.busy && seq === this.sequence && this.idle().ready && this.idle().place === scene.place) {
        if (this.idle().reduced) {
          if (preview) this.hooks.toast('试演已跳过，请先关闭「减少动态效果」')
        } else {
          this.body.performance.colorFace(silent.eyes,silent.blush)
          this.report('present', {silent:preview?'preview':'glance',eyes:silent.eyes,blush:silent.blush})
        }
        return
      }
      if (!line || !id || !kind) return
      if (this.busy || seq !== this.sequence || !this.idle().ready || this.idle().place !== scene.place) {
        this.report('dismiss', { invitation: id })
        return
      }
      const task = this.begin()
      try {
        const invite = { id, kind, place: scene.place, until: performance.now() + replyWindow }
        await this.read(line, this.prepare(line, task.signal), task.signal, true, undefined, invite)
      } finally {
        this.end(task)
      }
    } catch {
      if (this.session === session) this.disconnected()
    }
  }
  private report(op: 'pause' | 'present' | 'dismiss' | 'mirror', data = {}) {
    const session = this.session
    return session?.then(token => {
      if (token && this.session === session) return request('adult', { ...data, op, token }, AbortSignal.timeout(8000))
    }).catch(() => {
      if (session === this.session) this.disconnected()
    })
  }
  interrupt() {
    this.cancel()
    this.hooks.caption('', '')
    if (this.adult) {
      this.stopped = true
      this.report('pause')
    }
  }
  setDialogueLanguage(language: DialogueLanguage) {
    if (language === 'ja' && !this.info.japaneseVoice) return
    this.language = language
    try {
      localStorage.setItem(languageKey, language)
    } catch {
      // The selection still applies to this page.
    }
  }
  private mateStatus?: (name: string) => string
  private status(label: string | ((name: string) => string) = '') {
    this.mateStatus = typeof label === 'function' ? label : undefined
    this.hooks.status(
      (typeof label === 'function' ? label(this.mateName) : label) ||
        (this.live ? (this.paused ? '暂停聆听' : '正在听') : this.info.model ? '在线' : this.info.graphicsOnly ? '画面测试' : '未接入模型'),
      !!this.active,
      this.live,
    )
  }
  get mateName() {
    return this.info.mate.name
  }
  async rename(name: string) {
    const response = await request('mate', { name })
    this.apply(await response.json())
  }
  get busy() {
    return !!this.active
  }
  get muted() {
    return this.silenced
  }
  soundOff(value: boolean) {
    this.silenced = value
    this.audio.mute(value)
    if (value) {
      this.acting.cancel(true)
      this.stopVoice()
    }
  }
  private stopVoice() {
    // Muting should release a pending caption without cancelling the Pi turn.
    this.voice?.abort()
    this.voice = undefined
    this.audio.stop()
  }
  // Resume revokes the reaction but leaves the caption until a replacement.
  // A reset in that gap has no visible gate revision left to revoke.
  private clearPreview() {
    if (!this.previewingCaption) return
    this.previewingCaption = false
    this.hooks.caption?.('', '')
  }
  closeMic() {
    this.live = false
    this.capture?.abort()
    this.capture = undefined
    this.gate.reset()
    this.clearPreview()
    this.audio.close()
    this.body.listening = false
    this.status()
  }
  async mic() {
    if (this.capture) {
      this.closeMic()
      return
    }
    this.cancel(false, true, true)
    if (!this.info.speech) {
      this.hooks.toast('本机未安装语音包，可以先打字')
      return
    }
    // An older permission prompt can settle after a newer stream is live.
    // Its result, errors and delayed audio frames belong only to that prompt.
    const { signal } = (this.capture = new AbortController())
    this.status('正在打开麦克风')
    try {
      await this.audio.open(
        signal,
        (frame) => {
          if (
            signal.aborted ||
            !this.live ||
            this.paused ||
            (this.active && !this.interruptible && (!this.body.motion?.active || this.body.speaking)) ||
            performance.now() < this.echoUntil
          )
            return
          const { talking, pause, end } = this.gate.accept(
            frame,
            this.body.holding ? undefined : transcribe,
          )
          if (talking && this.active) this.cancel(true, true, true)
          if (this.body.listening !== talking) {
            this.body.listening = talking
            this.status(talking ? '听你说' : '')
          }
          if (pause) this.body.acknowledge()
          if (end) void this.sendVoice()
        },
        () => {
          if (!signal.aborted) this.closeMic()
        },
      )
      if (signal.aborted) return
      this.live = true
      this.status()
    } catch {
      if (signal.aborted) return
      this.closeMic()
      this.hooks.toast('麦克风未开启。请检查网站授权和 HTTPS，或先打字。')
    }
  }
  private async sendVoice() {
    const heard = this.listener?.handoff(this.gate.currentId)
    const reading = this.gate.takeReading()
    // Keep the last draft on screen through the final read, including
    // when speech resumed but the replacement preview hasn't arrived.
    const hadPreview = this.previewingCaption
    this.previewingCaption = false
    const chunk = this.gate.finish()
    if (!chunk || this.hooks.collect(chunk.buffer)) {
      reading?.stop.abort()
      if (hadPreview) this.hooks.caption('', '')
      return
    }
    const task = this.begin()
    if (reading) task.signal.addEventListener('abort', () => reading.stop.abort(), { once: true })
    this.status('辨认语音中')
    try {
      const text = (await reading?.result) ?? (await transcribe(chunk.buffer, task.signal))
      if (task.signal.aborted) return
      if (!text) {
        if (hadPreview) this.hooks.caption('', '')
        this.hooks.toast('没听清，请再说一遍')
        return
      }
      await this.say(text, task, true, false, heard)
    } catch {
      if (!task.signal.aborted) {
        if (hadPreview) this.hooks.caption('', '')
        this.hooks.toast('语音识别失败，请重试')
      }
    } finally {
      this.end(task)
    }
  }
  pauseMic(paused: boolean) {
    this.paused = paused
    this.gate.reset()
    this.clearPreview()
    this.body.listening = false
    if (!this.active) this.status(paused && this.live ? '暂停聆听' : '')
  }
  cancel(preserveInput = false, stopMovement = true, replying = false) {
    this.sequence++
    if (!replying) this.dismiss()
    if (stopMovement) {
      this.body.motion?.stop()
      this.body.touches?.reset()
    }
    this.hooks.glance()
    if (this.active) this.hooks.caption('', '')
    this.active?.abort()
    this.stopVoice()
    this.active = undefined
    this.body.speaking = this.body.waiting = this.body.listening = false
    this.body.mood = 'soft'
    this.acting.cancel()
    this.body.gesture.release()
    if (!preserveInput) {
      this.gate.cancel()
      this.clearPreview()
    }
    this.greeting = false
    this.echoUntil = preserveInput ? 0 : performance.now() + 181
    this.status()
  }
  private dismiss() {
    if (this.invitation) this.report('dismiss', { invitation: this.invitation.id })
    this.invitation = undefined
  }
  private begin() {
    // A new question can observe an ongoing interaction, e.g. “还牵着吗”.
    this.cancel(false, false, true)
    this.audio.enable()
    return (this.active = new AbortController())
  }
  private end(task: AbortController) {
    if (this.active !== task) return
    this.active = undefined
    this.voice = undefined
    this.greeting = false
    this.body.speaking = this.body.waiting = false
    this.echoUntil = performance.now() + 306
    this.status()
    // A short later reply may already be idle while its face is still releasing.
    const sequence = this.sequence
    setTimeout(() => {
      if (!this.active && this.sequence === sequence) this.body.mood = 'soft'
    }, 2700)
  }
  private hasVoice(line: Line) {
    return line.language === 'ja' ? this.info.japaneseVoice : this.info.chineseVoice ?? this.info.speech
  }
  // Queue synthesis separately. The next sentence can be rendered during playback.
  private async prepare(line: Line, signal: AbortSignal, scripted = false) {
    if (this.muted || signal.aborted) return
    if (!this.hasVoice(line)) return
    const voice = (this.voice ??= new AbortController()).signal
    const run = async () => {
      if (voice.aborted) return
      try {
        const { text, mood, language } = line
        return await request('say', { text, mood, language, stream: true, scripted }, voice)
      } catch {
        if (!voice.aborted) this.hooks.toast('声音暂时不可用，保留字幕')
      }
    }
    const clip = this.readLock.then(run)
    this.readLock = clip
    return clip
  }
  private async read(
    line: Line,
    clip: Promise<Response | undefined>,
    signal: AbortSignal,
    accent = false,
    cue?: { user: string, place: ConversationPlace, token: number, sample?: string },
    invitation?: Invitation,
    onPresented?: () => void,
  ) {
    if (signal.aborted) return
    // A tool only queues this cue. Recheck the room on the playback device.
    const chime = line.cue === 'ring_chime' && this.hooks.nearChime()
    if (chime) line = { ...line, look: 'chime', sound: 'chime' }
    if (line.look) {
      this.hooks.glance(line.look)
      signal.addEventListener('abort', () => this.body.stopLooking(), { once: true })
    }
    if (line.sound === 'duet' && !this.muted) {
      this.status('听，最后一拍')
      await this.audio.interlude(signal)
      if (signal.aborted) return
    }
    if (line.sound) {
      this.hooks.ring()
      const scheduled = this.audio.effect('chime')
      if (chime && scheduled) void request('event', { name: 'chime' }).catch(() => {})
      if (!this.muted) await new Promise((resolve) => setTimeout(resolve, 352))
      if (signal.aborted) return
    }
    if (!this.muted) {
      this.body.waiting = true
      this.status((name) => `${name}在回应`)
    }
    const audio = await clip
    if (signal.aborted) return
    if (invitation && (!this.idle().ready || this.idle().place !== invitation.place || performance.now() >= invitation.until)) {
      this.report('dismiss', { invitation: invitation.id })
      void audio?.body?.cancel().catch(() => {})
      return
    }
    let finishCue: (() => void) | undefined
    const onset = (source: 'audio' | 'caption') => {
      if (invitation) {
        invitation.until = performance.now() + replyWindow
        this.invitation = invitation
      }
      // Keep the caption visible for the whole phrase, even on slow devices.
      this.hooks.caption('mate', line.text, 0)
      onPresented?.()
      // Only mirror what was actually presented, starting with the first
      // clause of a new reply. Do not send the player's words to the editor.
      if (cue && this.shareLines && (accent || cue.sample !== undefined)) {
        cue.sample = ((cue.sample ?? '') + line.text).slice(0, 240)
        if (!accent) this.report('present', { continuation: true, sample: cue.sample, seq: this.sequence })
      }
      this.body.mood = line.mood
      const effect = this.adult && !this.stopped ? line.affect : undefined
      const free = !this.adult || (!this.hooks.idle().reduced && !this.body.costume && this.body.motion.free)
      const animate = this.actingEnabled && effect && free
      let face = null, gesture = null
      if (animate && effect.face && this.body.performance.express(effect.face, effect.strength))
        face = effect.face
      if (animate) this.body.performance.colorFace(effect.eyes, effect.blush)
      if (accent) {
        const move = animate ? (effect.gesture === 'care' || effect.gesture === 'bright' ? effect.gesture : null) : line.mood
        if (free && !this.body.motion?.active && move && this.body.gesture.start(move)) gesture = move
        if (this.adult) {
          const sent = this.report('present', { tone: effect?.tone ?? '日常', mood: line.mood, face,
            gesture, invitation: invitation?.id, sample: this.shareLines ? cue?.sample ?? line.text : undefined,
            eyes: animate ? effect.eyes : 'natural', blush: animate ? effect.blush : 0, seq: this.sequence })
          if (invitation) invitation.presented = sent
        }
      }
      if (this.adult) return
      if (line.rehearsal) {
        if (this.actingEnabled && cue && !signal.aborted)
          this.body.performance.rehearse(line.rehearsal, cue.token)
        return
      }
      if (!this.actingEnabled || !cue || this.muted || signal.aborted || (source === 'caption' && this.hasVoice(line))) return
      finishCue = this.acting.present({
        speaker: 'mate', place: cue.place, text: line.text, mood: line.mood,
        history: [{ speaker: 'user', text: cue.user }],
        facts: this.facts.current(this.performances),
      }, source, cue.token, this.performances)
    }
    let started = false
    if (audio && !this.muted) {
      try {
        await this.audio.play(audio, signal, () => {
          if (signal.aborted || this.muted || started) return
          started = true
          onset('audio')
          this.body.waiting = false
          this.body.speaking = true
          this.status((name) => `${name}在说话`)
        }, line.text)
      } catch {
        if (signal.aborted) return
        this.acting.cancel(true)
        if (!this.muted) this.hooks.toast('声音播放中断，保留字幕')
      }
      if (!signal.aborted) this.body.speaking = false
    } else if (audio) void audio.body?.cancel().catch(() => {})
    if (!started && !signal.aborted) {
      onset('caption')
      this.body.waiting = false
      this.status((name) => name)
      await new Promise((resolve) => setTimeout(resolve, Math.min(4100, line.text.length * 105 + 359)))
    }
    finishCue?.()
    if (!signal.aborted) this.hooks.caption('mate', line.text, 5500)
  }
  async say(text: string, task = this.begin(), voice = false, held = false, heard?: (final: string, reply: string) => boolean) {
    const requestText = withoutAddress(text, this.mateName, voice)
    const exit = !held && !this.body.holding && !this.adult && endsAgreement(requestText)
    const pending = this.invitation
    this.invitation = undefined
    if (!held && this.adult && stopMotion(requestText)) {
      this.interrupt()
      return
    }
    if (!held && this.body.motion?.active) {
      if (exit || stopMotion(requestText) || (this.adult && withdrawn(requestText, true)) || /^(?:请|你)?(?:别|不要|放开|先停|松开|我不想|我反悔)/.test(requestText)) {
        if (exit) this.closeDialogue()
        this.interrupt()
        return
      }
      if (motionAccess(requestText, this.adult).direct) this.body.motion.stop()
    }
    const action = !held && this.hooks.action(text, voice)
    if (action) {
      if (voice) this.hooks.caption('player', text, 5500)
      if (exit) this.closeDialogue()
      if (pending) this.report('dismiss', { invitation: pending.id })
      this.end(task)
      action()
      return
    }
    const { signal } = task
    if (!voice) this.body.acknowledge()
    this.body.waiting = true
    this.body.mood = 'think'
    this.status((name) => `${name}在想`)
    this.hooks.caption('player', text, 18000)
    const event = this.last && performance.now() - this.last.time < 55000 ? this.last.name : undefined
    try {
      // A language change applies to the next turn, never halfway through this one.
      const language = this.dialogueLanguage
      if (pending) await pending.presented
      if (exit) this.presented = undefined
      else if (this.presented) await this.presented
      const adultSession = this.session && await this.session
      if (signal.aborted || (this.adult && !adultSession)) return
      const context = this.hooks.context(held ? '' : text, voice)
      const reply = adultSession && !held && this.body.senses.enabled && pending?.place === context.place &&
        pending.until > performance.now() ? pending : undefined
      const propose = !held && this.hooks.motion?.(requestText)
      let proposed = false
      const cue = { user: text, place: context.place, token: this.body.performance.token }
      const dialogue = adultSession ? undefined : { id: this.dialogueId, turn: ++this.dialogueTurn }
      const response = await request(
        'talk',
        {
          text,
          dialogue,
          observation: dialogue && this.facts.begin(dialogue, this.performances, exit),
          adultSession,
          replyTo: reply?.id,
          touchEnabled: this.body.senses?.enabled,
          event,
          language,
          muted: this.muted,
          voice,
          held,
          holdingHand: this.body.palm.connected,
          playing: this.audio.record.playing,
          recital: this.body.guitar ? (this.audio.guitar.playing ? 'playing' : 'rest') : undefined,
          stroll: this.body.gait.stroll?.state,
          ...context,
        },
        signal,
      )
      let played = Promise.resolve(),
        first = true,
        streaming = true
      let unseen = 0, receipt: string | undefined, generated = false, spokenReply = ''
      const acknowledge = () => {
        if (!dialogue || !generated || unseen || signal.aborted) return
        this.facts.complete(dialogue)
        if (!receipt) return
        this.presented = this.confirmReply(dialogue, receipt)
        receipt = undefined
      }
      for await (const { facts, line, turn, receipt: ticket, error, offerSave, scripted, motion, quiet, accepted, proposal, private: transient } of records<TalkEvent>(response)) {
        if (error) throw Error(error)
        if (signal.aborted) return
        if (facts && dialogue && !this.facts.select(facts)) {
          this.cancel()
          return
        }
        if (quiet) this.hooks.caption('', '')
        if (motion && propose && !proposed && this.info.motion) {
          proposed = true
          if (accepted && (!reply || accepted !== reply.id || performance.now() >= reply.until)) continue
          if (!propose(motion, accepted ? reply?.kind : undefined)) this.hooks.toast('现在无法完成这个动作。请留一点空间再试。')
        }
        if (line) {
          unseen++
          spokenReply += line.text
          const spoken = { language, ...line }
          const clip = this.prepare(spoken, signal, scripted)
          const accent = first
          first = false
          const invite = proposal && adultSession
            ? { ...proposal, place: context.place, until: performance.now() + replyWindow } : undefined
          const repeat = !adultSession && accent && heard?.(text, line.text)
          played = played.then(async () => {
            await this.read(spoken, clip, signal, accent, repeat ? undefined : cue, invite, () => {
              if (dialogue) this.facts.show(dialogue)
              unseen--
              acknowledge()
            })
            // A slow stream may leave a gap after the last audible sentence.
            // Never let a cancelled reader light up a newer turn.
            if (streaming && !signal.aborted) this.body.waiting = true
          })
        }
        if (turn && !transient && !adultSession) {
          generated = true
          receipt = ticket
          acknowledge()
          if (!this.info.recent.some((t) => t.id === turn.id))
            this.info.recent = [...this.info.recent.slice(-11), turn]
          if (offerSave) this.hooks.suggestSave(turn.id)
          this.hooks.change()
        }
      }
      streaming = false
      await played
      if (!signal.aborted) {
        if (!adultSession && !held && this.actingEnabled) {
          const oral = detectOralRequest(requestText, spokenReply)
          const take = oral ? composeOralShowTake(oral) : null
          if (take) {
            this.body.performance.settle()
            const obs = this.performances.propose('caption', take.skill)
            this.body.performance.play(take, this.body.performance.token, 'correction', obs)
          }
        }
        this.hooks.replyFinished()
      }
    } catch (error) {
      if (signal.aborted) return
      this.cancel()
      const code = (error as Error).message
      if (code === '403' && this.adult) return this.disconnected()
      this.hooks.toast(
        code === 'credentials'
          ? '模型凭据无效，请检查电脑上的 Mate 控制台或 .env'
          : code === 'unstarred'
            ? '这张明信片已取消收藏，刚才的话没有发给模型。'
            : code === 'unconfigured'
              ? this.info.graphicsOnly
                ? '画面测试不启用自由对话，请在电脑上从「启动潮间」进入游戏或连接 Quest'
                : '未配置对话模型，请在电脑的 Mate 控制台检查「路由」'
              : code === '409'
                ? '另一端正在说话，请稍后重试'
                : '暂时没有收到回复，请再试一下',
      )
    } finally {
      this.end(task)
    }
  }
  async script(line: Line) {
    this.dismiss()
    const task = this.begin()
    this.status((name) => `${name}在回应`)
    try {
      await this.read(line, this.prepare(line, task.signal, true), task.signal)
    } finally {
      this.end(task)
    }
  }
  arrive(place: Place) {
    this.last = undefined
    void this.script({ text: locations[place].line, mood: 'soft' })
    this.greeting = true
  }
  async record(on = !this.audio.record.playing) {
    if (!on) {
      this.audio.record.stop()
      return
    }
    if (this.muted) {
      this.hooks.toast('声音已关闭。打开声音后就可以听唱片。')
      return
    }
    try {
      if (await this.audio.startMusic('record')) await this.interact('record')
    } catch {
      this.hooks.toast('唱片没能播放，请再试一次。')
    }
  }
  async recital() {
    if (!this.body.guitar || this.audio.guitar.playing) return
    if (this.muted) {
      this.hooks.toast(`打开声音后就能听${this.mateName}弹琴。`)
      return
    }
    try {
      if (await this.audio.startMusic('guitar')) {
        this.hooks.toast(`《给窗留一条缝》 · ${this.mateName}`)
      }
    } catch {
      this.hooks.toast(`琴声没能加载，可以请${this.mateName}再弹一遍。`)
    }
  }
  async interact(name: EventName) {
    // A rejected contact must leave audio, dialogue and memory untouched.
    if (this.body.react(name) === false) return
    this.audio.enable()
    if (this.last?.name === name && performance.now() - this.last.time < 4200) return
    if (this.last?.name === 'five' && name === 'hand' && this.active) this.cancel()
    this.audio.effect(name)
    this.last = { name, time: performance.now() }
    if (['wave', 'tea', 'music', 'chime', 'pat', 'hand', 'tide', 'record', 'stroll'].includes(name))
      void request('event', { name }).catch(() => {})
    if (this.greeting) this.cancel()
    if (this.active || this.body.listening) return
    await this.script(reactions[name])
  }
  async moment(action: 'pick' | 'hang') {
    try {
      const result = await request('moment', { action })
      this.apply(await result.json())
      await this.interact(action)
    } catch {
      await this.refresh().catch(() => {})
      this.hooks.toast('进度有变化，请再试一次')
    }
  }
  private apply(state: Info) {
    // A slower response must never restore a removed star or an erased chat.
    if (state.version < this.info.version) return
    const cleared = state.cleared > this.info.cleared
    const switched = state.selection && state.selection.residentId !== this.info.selection?.residentId
    // An absent greeting means the nickname may have been withdrawn.
    delete this.info.greetingName
    const previousName = this.mateName
    Object.assign(this.info, state)
    if (state.revoked && this.facts.revoke(state.revoked) && this.active) this.cancel()
    if (this.adult && (switched || !this.info.adultMotion || !this.info.motion)) this.setAdult(false)
    if (state.motion === false) this.body.motion?.stop()
    if (!this.info.japaneseVoice) this.language = 'zh'
    if (this.mateStatus && previousName !== this.mateName) this.status(this.mateStatus)
    if (cleared || switched) {
      this.last = undefined
      // A delayed state update must not revive a call after hangup.
      const active = this.performances.active
      this.endSession()
      if (active) this.startSession()
      this.hooks.cleared()
    }
    this.hooks.change()
  }
  async refresh(signal?: AbortSignal) {
    this.apply(await (await request('state', undefined, signal)).json())
  }
  async sync(lost: () => void, avatar?: (revision: string) => void, lifetime?: AbortSignal) {
    while (!lifetime?.aborted) {
      try {
        const timeout = AbortSignal.timeout(20000)
        const signal = lifetime ? AbortSignal.any([lifetime, timeout]) : timeout
        const result = await request('changes', undefined, signal, {
          'X-Mate-Version': String(this.info.version),
        })
        const { version, avatarRevision } = await result.json()
        if (typeof avatarRevision === 'string' && /^[a-f0-9]{16}$/.test(avatarRevision)) avatar?.(avatarRevision)
        if (version > this.info.version) await this.refresh(signal)
        else if (version < this.info.version) continue
      } catch {
        if (lifetime?.aborted) return
        this.closeMic()
        if (this.info.paired) {
          lost()
          return
        }
        this.hooks.toast('与本机服务的连接已中断，正在重连。')
        await new Promise((resolve) => setTimeout(resolve, 5000))
      }
    }
  }
  async memory(id: string, keep = !this.info.saved.some((t) => t.id === id)) {
    const r = await request('star', { id, value: keep })
    this.apply(await r.json())
    if (keep && !this.info.saved.some((t) => t.id === id)) throw Error('expired')
  }
  async erase(target: 'all' | { id: string }) {
    const r =
      target === 'all'
        ? await request('forget', { confirm: true })
        : await request('remove', { id: target.id, confirm: true })
    this.apply(await r.json())
  }
}
