import { motionAccess, stopMotion } from '../game/motion.mjs'
import { withoutAddress } from '../game/mate.mjs'
import { records } from './stream'
import { ListeningReaction } from './listening-reaction'
import { Acting } from './acting'
import { repertoire } from '../game/expression-library.mjs'
import { Sound } from './sound'
import { Utterance } from './listen'
import type { Body } from '../game/body'
import type { EventName, Mood, Place } from '../game/home'
import type { Item } from '../world/attention'
import { locations, reactions } from '../game/home'

export type DialogueLanguage = 'zh' | 'ja'
const languageKey = 'shionami.dialogueLanguage'
export type Line = { rehearsal?: unknown; language?: DialogueLanguage; text: string; mood: Mood; look?: Item; sound?: 'chime' | 'duet'; cue?: 'ring_chime' }
export type Turn = Line & { id: string; user: string; place: Place; at: number; night: boolean }
export type Story = 'beach' | 'bag' | 'chime'
export type Speaker = 'mate' | 'player' | ''
export type Info = {
  mate: { name: string }
  version: number
  cleared: number
  story: Story
  paired?: boolean
  consolePath?: '/console' | null
  greetingName?: string
  model: string | null
  externalProvider?: boolean
  speech: boolean
  chineseVoice?: boolean
  japaneseVoice?: boolean
  hasDrafts?: boolean
  motion?: boolean
  recent: Turn[]
  saved: Turn[]
}
export type Hooks = {
  context: (text: string, voice: boolean) => {
    subject?: string
    reference?: string
    place: Place
    night: boolean
    invite?: Place | 'record' | 'tea' | 'stars' | 'recital' | 'stroll'
    seated: boolean
    companion: Place
    backdrop?: Place
    body?: ReturnType<Body['motion']['snapshot']>
  }
  motion?: (text: string) => (steps: unknown) => boolean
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
type TalkEvent = {
  motion?: unknown
  line?: Line
  turn?: Turn
  error?: string
  offerSave?: boolean
  scripted?: boolean
}
export class Conversation {
  private active?: AbortController
  private voice?: AbortController
  private gate: Utterance
  private listener?: ListeningReaction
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
    this.acting = new Acting(body.performance, enabled ? library : () => [])
    // No extra recognition work without a reviewed listening repertoire.
    let pool: ReturnType<typeof repertoire> = []
    try { pool = enabled ? library().filter(s => s.speaker === 'listener') : [] }
    catch { pool = [] }
    if (pool.length) this.listener = new ListeningReaction(body.performance, pool)
    const listener = this.listener
    this.gate = new Utterance(listener ? event => {
      if (event.kind === 'revoke' || (this.live && !this.paused && !this.muted && !this.body.holding))
        listener.update(event)
    } : undefined)
  }
  get dialogueLanguage() {
    return this.language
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
        (this.live ? (this.paused ? '暂停聆听' : '正在听') : this.info.model ? '在线' : '未接入模型'),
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
  closeMic() {
    this.live = false
    this.capture?.abort()
    this.capture = undefined
    this.gate.reset()
    this.audio.close()
    this.body.listening = false
    this.status()
  }
  async mic() {
    if (this.capture) {
      this.closeMic()
      return
    }
    this.cancel()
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
            (this.active && !this.interruptible) ||
            performance.now() < this.echoUntil
          )
            return
          const { talking, pause, end } = this.gate.accept(
            frame,
            this.body.holding ? undefined : transcribe,
          )
          if (talking && this.active) this.cancel(true)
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
    const chunk = this.gate.finish()
    if (!chunk || this.hooks.collect(chunk.buffer)) {
      reading?.stop.abort()
      return
    }
    const task = this.begin()
    if (reading) task.signal.addEventListener('abort', () => reading.stop.abort(), { once: true })
    this.status('辨认语音中')
    try {
      const text = (await reading?.result) ?? (await transcribe(chunk.buffer, task.signal))
      if (task.signal.aborted) return
      if (!text) {
        this.hooks.toast('没听清，请再说一遍')
        return
      }
      await this.say(text, task, true, false, heard)
    } catch {
      if (!task.signal.aborted) this.hooks.toast('语音识别失败，请重试')
    } finally {
      this.end(task)
    }
  }
  pauseMic(paused: boolean) {
    this.paused = paused
    this.gate.reset()
    this.body.listening = false
    if (!this.active) this.status(paused && this.live ? '暂停聆听' : '')
  }
  cancel(preserveInput = false, stopMovement = true) {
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
    if (!preserveInput) this.gate.cancel()
    this.greeting = false
    this.echoUntil = preserveInput ? 0 : performance.now() + 181
    this.status()
  }
  private begin() {
    this.cancel(false, false)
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
    setTimeout(() => {
      if (!this.active) this.body.mood = 'soft'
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
    cue?: { user: string, place: Place, token: number },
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
    let finishCue: (() => void) | undefined
    const onset = (source: 'audio' | 'caption') => {
      // Keep the caption visible for the whole phrase, even on slow devices.
      this.hooks.caption('mate', line.text, 0)
      this.body.mood = line.mood
      if (accent && !this.body.motion?.active) this.body.gesture.start(line.mood)
      if (line.rehearsal) {
        if (this.actingEnabled && cue && !signal.aborted)
          this.body.performance.rehearse(line.rehearsal, cue.token)
        return
      }
      if (!cue || this.muted || signal.aborted || (source === 'caption' && this.hasVoice(line))) return
      finishCue = this.acting.present({
        speaker: 'mio', place: cue.place, text: line.text, mood: line.mood,
        history: [{ speaker: 'user', text: cue.user }],
      }, source, cue.token)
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
    if (!held && this.body.motion?.active) {
      if (stopMotion(requestText) || /^(?:请|你)?(?:别|不要|放开|先停|松开|我不想|我反悔)/.test(requestText)) {
        this.cancel()
        this.hooks.caption('', '')
        return
      }
      if (motionAccess(requestText).eligible) this.body.motion.stop()
    }
    const action = !held && this.hooks.action(text, voice)
    if (action) {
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
      const context = this.hooks.context(held ? '' : text, voice)
      const propose = !held && this.hooks.motion?.(requestText)
      let proposed = false
      const cue = { user: text, place: context.place, token: this.body.performance.token }
      const response = await request(
        'talk',
        {
          text,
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
      for await (const { line, turn, error, offerSave, scripted, motion } of records<TalkEvent>(response)) {
        if (error) throw Error(error)
        if (signal.aborted) return
        if (motion && propose && !proposed && this.info.motion) {
          proposed = true
          if (!propose(motion)) this.hooks.toast('现在无法完成这个动作。请留一点空间再试。')
        }
        if (line) {
          const spoken = { language, ...line }
          const clip = this.prepare(spoken, signal, scripted)
          const accent = first
          first = false
          const repeat = accent && heard?.(text, line.text)
          played = played.then(async () => {
            await this.read(spoken, clip, signal, accent, repeat ? undefined : cue)
            // A slow stream may leave a gap after the last audible sentence.
            // Never let a cancelled reader light up a newer turn.
            if (streaming && !signal.aborted) this.body.waiting = true
          })
        }
        if (turn) {
          if (!this.info.recent.some((t) => t.id === turn.id))
            this.info.recent = [...this.info.recent.slice(-11), turn]
          if (offerSave) this.hooks.suggestSave(turn.id)
          this.hooks.change()
        }
      }
      streaming = false
      await played
      if (!signal.aborted) this.hooks.replyFinished()
    } catch (error) {
      if (signal.aborted) return
      this.cancel()
      const code = (error as Error).message
      this.hooks.toast(
        code === 'credentials'
          ? '模型凭据无效，请检查 Mac 上的控制台或 .env'
          : code === 'unstarred'
            ? '这张明信片已取消收藏，刚才的话没有发给模型。'
            : code === 'unconfigured'
              ? '请在 Mac 上检查对话模型和控制台配置'
              : code === '409'
                ? '另一端正在说话，请稍后重试'
                : '暂时没有收到回复，请再试一下',
      )
    } finally {
      this.end(task)
    }
  }
  async script(line: Line) {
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
    this.audio.enable()
    this.body.react(name)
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
    // An absent greeting means the nickname may have been withdrawn.
    delete this.info.greetingName
    const previousName = this.mateName
    Object.assign(this.info, state)
    if (state.motion === false) this.body.motion?.stop()
    if (!this.info.japaneseVoice) this.language = 'zh'
    if (this.mateStatus && previousName !== this.mateName) this.status(this.mateStatus)
    if (cleared) {
      this.last = undefined
      this.cancel()
      this.closeMic()
      this.hooks.cleared()
    }
    this.hooks.change()
  }
  async refresh(signal?: AbortSignal) {
    this.apply(await (await request('state', undefined, signal)).json())
  }
  async sync(lost: () => void) {
    while (true) {
      try {
        const signal = AbortSignal.timeout(20000)
        const result = await request('changes', undefined, signal, {
          'X-Mate-Version': String(this.info.version),
        })
        const { version } = await result.json()
        if (version > this.info.version) await this.refresh(signal)
        else if (version < this.info.version) continue
      } catch {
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
