import { Monologue } from '../app/monologue'
import { transcribe, type Conversation } from '../app/conversation'
import type { Hud } from '../app/interface'
import type { Player } from '../world/player'
import { intention, listeningLead, recital, walkToSea, walkingPace, type Trip } from './intent'
import { locations, walkingReplies, type EventName, type Place } from './home'
type Choice = Trip | 'pick' | 'hang' | { save: string }

const activities = ['stroll', 'tea', 'recital', 'record', 'stars'] as const
const activityLabel = {
  stroll: '从客厅走到海边',
  tea: '坐下来喝杯茶',
  record: '回客厅听唱片',
  stars: '关麦等流星',
}
function invitation(trip: Trip) {
  return activities.find((key) => trip[key])
}
function labelFor(choice: Choice, name: string) {
  if (choice === 'pick') return '捡起海玻璃'
  if (choice === 'hang') return '挂到风铃上'
  if ('save' in choice) return '收藏这轮对话'
  const activity = invitation(choice)
  if (activity === 'recital') return `坐下听${name}弹琴`
  return activity ? activityLabel[activity] : '一起去' + locations[choice.place].label
}
const followLabel = (name: string) => ({
  track: `跟着${name}走`,
  cut: `跟上${name}`,
  stop: '停下脚步',
  resume: '继续散步',
})

// Invitations expire without changing the view. The desktop, phone and XR
// surfaces point at the same accept/decline functions.
export class Director {
  private choice?: Choice
  private draft?: Monologue
  private reference?: string
  private follow?: keyof ReturnType<typeof followLabel>
  private expire = 0
  private cardLabel = ''
  get label() {
    const name = this.chat.mateName
    if (this.draft) return `轮到${name}说`
    if (this.follow) return followLabel(name)[this.follow]
    if (this.choice) return labelFor(this.choice, name)
    return this.cardLabel
  }
  constructor(
    private ui: Hud,
    private player: Player,
    private chat: Conversation,
    private travel: (p: Place, options?: Trip) => void,
    private night: () => void,
    private ring: () => void,
    private cut: (move: () => void) => void,
  ) {}
  get inviting() {
    const trip = this.choice
    if (typeof trip === 'object' && 'place' in trip) return invitation(trip) ?? trip.place
  }
  resume = (id?: string) => {
    if (this.draft) {
      this.ui.toast('可以等这段话讲完后再翻明信片。')
      return
    }
    const saved = this.chat.info.saved
    const index = id ? saved.findIndex((t) => t.id === id) : saved.length - 1
    const turn = saved[index]
    if (!turn) {
      this.ui.toast('先把一轮对话点上星，桌上就会出现明信片。')
      return
    }
    const first = !this.reference
    this.dismiss()
    this.reference = turn.id
    this.cardLabel = saved.length > 1 ? '换一张' : '放回明信片'
    const next = () =>
      saved.length > 1 ? this.resume(saved[(index + saved.length - 1) % saved.length].id) : this.decline()
    this.ui.offer(this.label, next, this.decline, turn.user)
    this.acceptCard = next
    if (first) {
      this.chat.cancel()
      void this.chat.interact('postcard')
    } else this.ui.caption('mate', '那后来呢？')
  }
  private acceptCard?: () => void
  consumeReference() {
    const id = this.reference
    if (id) this.dismiss()
    return id
  }
  changed() {
    if (this.reference && !this.chat.info.saved.some((t) => t.id === this.reference)) this.dismiss()
  }
  suggestSave(id: string) {
    this.offer({ save: id })
  }
  collect(pcm: ArrayBuffer) {
    if (!this.draft) return false
    void this.draft.receive(pcm)
    return true
  }
  tell = () => {
    if (this.draft) return
    this.dismiss()
    void this.chat.say('换你说一会儿')
  }
  listen = () => this.beginListening()
  private beginListening(lead = '', voice = false) {
    if (this.draft) return
    this.dismiss()
    this.chat.cancel()
    // Finishing a thought takes priority over the next step or note. Leave
    // resuming up to the visitor, even if they discard the draft.
    this.chat.audio.stopMusic()
    const walk = this.player.body.gait.stroll
    if (walk) walk.paused = true
    if (this.player.body.sky) this.player.together(false)
    this.player.body.holding = true
    this.draft = new Monologue(
      {
        mateName: () => this.chat.mateName,
        hear: transcribe,
        notice: (text) => this.ui.toast(text),
        preview: (text) => this.ui.caption('player', text, 12800),
        discard: this.decline,
        quiet: () => this.actionQuiet(),
        submit: (text, voice) => {
          this.dismiss()
          if (text) void this.chat.say(text, undefined, voice, true)
          else this.ui.caption('mate', '嗯。', 2400)
        },
      },
      lead,
      voice,
    )
    this.ui.offer(this.label, this.accept, this.decline)
    this.ui.caption(
      'mate',
      (lead ? '嗯，你接着说。' : '嗯，你慢慢说。') + '说「你可以说了」，我再开口。',
      11800,
    )
  }
  dismiss = () => {
    this.follow = undefined
    this.reference = undefined
    this.acceptCard = undefined
    this.draft?.cancel()
    this.draft = undefined
    this.player.body.holding = false
    clearTimeout(this.expire)
    this.choice = undefined
    this.cardLabel = ''
    this.ui.offer('', this.accept, this.decline)
  }
  decline = () => {
    if (this.follow) this.player.body.gait.stop()
    if (this.draft) this.ui.caption('mate', '好，这段话不发出去。', 2600)
    if (typeof this.choice === 'object' && 'save' in this.choice) {
      this.chat.cancel()
      this.ui.caption('mate', '好，这轮不收藏。', 2800)
    }
    this.dismiss()
  }
  accept = () => {
    if (this.follow) {
      const path = this.player.body.gait.stroll
      if (this.follow === 'stop' || this.follow === 'resume') {
        if (path) path.paused = this.follow === 'stop'
        this.dismiss()
        return
      }
      const next = path?.waiting
      const continuous = this.follow === 'track'
      if (next) this.cut(() => this.player.follow(next, continuous))
      return
    }
    if (this.acceptCard) {
      this.acceptCard()
      return
    }
    if (this.draft) {
      void this.draft.receive('我说完了')
      return
    }
    const offer = this.choice
    this.dismiss()
    if (!offer) return
    if (typeof offer === 'string') this.fire(offer)
    else if ('save' in offer) {
      this.chat.cancel()
      void this.chat
        .memory(offer.save, true)
        .then(() => {
          if (!this.chat.busy) void this.chat.script({ text: '好，这一段留在收藏里了。', mood: 'smile' })
        })
        .catch(() => this.ui.caption('mate', '没存下来。可以在聊天记录里再试试。'))
    } else {
      if (offer.night) this.night()
      this.travel(offer.place, offer)
    }
  }
  private offer(choice: Choice) {
    this.dismiss()
    this.choice = choice
    const quote =
      typeof choice === 'object' && 'save' in choice
        ? this.chat.info.recent.find((t) => t.id === choice.save)?.user
        : undefined
    this.ui.offer(this.label, this.accept, this.decline, quote)
    // A cold voice engine can take longer than the invitation. Keep a
    // backstop for stalled requests, then allow a full turn after playback.
    this.expire = window.setTimeout(this.dismiss, this.inviting ? 60000 : 24000)
  }
  replyFinished() {
    if (!this.inviting) return
    clearTimeout(this.expire)
    this.expire = window.setTimeout(this.dismiss, 24000)
  }
  here() {
    if (this.draft || this.player.body.gait.stroll) return
    this.dismiss()
    const { story } = this.chat.info
    if (this.player.current === 'coast' && story === 'beach') this.offer('pick')
    if (this.home && story === 'bag') this.offer('hang')
  }
  stroll = () => {
    const gait = this.player.body.gait
    if (gait.stroll) {
      gait.stop()
      if (this.follow) this.dismiss()
    } else this.travel('room', walkToSea)
  }
  updateWalk(reduced: boolean) {
    const path = this.player.body.gait.stroll
    if (path?.finished) {
      this.player.finishStroll()
      if (!this.label || this.follow) this.here()
      if (!this.draft) void this.chat.interact('stroll')
      return
    }
    // A private draft, a save decision or a different invitation has priority.
    if (this.label && !this.follow) return
    if (reduced && path?.trail) this.player.takeOver()
    const next = path?.paused
      ? 'resume'
      : path?.trail
        ? 'stop'
        : path?.waiting
          ? this.player.xr || reduced
            ? 'cut'
            : 'track'
          : undefined
    if (next === this.follow) return
    if (!next) return this.dismiss()
    this.follow = next
    this.ui.offer(this.label, this.accept, this.decline, '', '结束散步')
  }
  private get home() {
    return ['room', 'deck'].includes(this.player.current)
  }
  watch = (on = true) => {
    this.player.body.palm.stop()
    if (!on || this.player.current === 'coast' || this.player.current === 'deck') {
      this.player.together(on)
      this.ui.caption('', '')
      this.chat.audio.enable()
    } else this.offer({ place: 'deck', night: false, watch: true })
  }
  recital = () => {
    this.dismiss()
    if (this.chat.audio.guitar.playing) this.chat.audio.guitar.stop()
    else if (this.player.body.costume) this.ui.toast(`换回${this.chat.mateName}的形象后就能请她弹琴。`)
    else if (this.player.body.guitar) void this.chat.recital()
    else this.travel('room', recital)
  }
  fire = (name: EventName) => {
    if (this.draft) {
      if (['hand', 'pat', 'wave'].includes(name)) this.player.body.react(name)
      return
    }
    const { story } = this.chat.info
    if (name === 'postcard') {
      this.resume()
      return
    }
    if (this.player.body.sky && ['five', 'hand', 'pat', 'wave', 'pick'].includes(name))
      this.player.together(false)
    if (this.player.body.guitar) {
      if (name === 'music') return this.recital()
      if (name === 'palm' || name === 'five' || name === 'hand') {
        this.offer({ place: 'room', night: false })
        this.ui.toast(`${this.chat.mateName}还抱着吉他。回到窗边就能伸手了。`)
        return
      }
      if (name === 'tea') {
        this.offer({ place: 'room', night: false, tea: true })
        return
      }
    }
    if (name === 'palm') {
      const { body, eyes } = this.player
      if (body.palm.offered) {
        body.palm.stop()
        return
      }
      if (
        body.gait.moving ||
        Math.hypot(eyes.x - body.root.position.x, eyes.z - body.root.position.z) > 2.13
      ) {
        this.ui.toast(`离得有点远。可以叫${this.chat.mateName}过来，等她站稳再伸手。`)
        return
      }
      this.dismiss()
      if (body.view) this.watch(false)
      if (!this.player.xr) this.ui.handHint(true)
    }
    if (name === 'record') {
      void this.chat.record()
      return
    }
    if (name === 'tide') {
      if (this.player.current !== 'coast' || !this.player.wade()) {
        this.offer({ place: 'coast', night: true, tide: true })
        return
      }
      this.dismiss()
    }
    if (name === 'come' && this.player.body.seated) {
      this.offer({ place: 'room', night: false })
      this.ui.toast('要一起回到窗边吗？')
      return
    }
    if (name === 'come') {
      if (!this.player.invite()) {
        this.ui.toast('这里有点窄。请往空地走几步。')
        return
      }
      if (!this.player.body.gait.moving) name = 'wave'
    }
    if (name === 'chime') {
      if (story === 'bag' && this.home) this.offer('hang')
      if (story === 'chime') name = 'keepsake'
    }
    if (name === 'hang' || name === 'chime' || name === 'keepsake') this.ring()
    if (name === 'pick' || name === 'hang') {
      if (name === 'pick' && (this.player.current !== 'coast' || story !== 'beach')) return
      if (name === 'hang' && (!this.home || story !== 'bag')) return
      this.dismiss()
      this.chat.cancel()
      this.chat.audio.enable()
      void this.chat.moment(name)
      return
    }
    void this.chat.interact(name)
  }
  private actionQuiet = () => {
    this.dismiss()
    this.chat.closeMic()
    this.chat.audio.stopMusic()
    this.player.body.gait.stop()
    if (['coast', 'deck'].includes(this.player.current)) this.watch()
    this.ui.caption('mate', '嗯。', 2400)
    this.ui.toast('麦克风已关闭，想说话时再打开。')
  }
  action(text: string, voice: boolean) {
    if (this.draft)
      return () => {
        void this.draft?.receive(text)
      }
    const current =
      typeof this.choice === 'string'
        ? this.choice
        : this.choice && 'save' in this.choice
          ? 'save'
          : !!this.choice
    const kind = intention(text, current, voice, this.chat.mateName)
    const stroll = this.player.body.gait.stroll
    if (stroll && !this.reference && !this.choice) {
      const pace = walkingPace(text, voice, this.chat.mateName)
      if (pace === 'pause' || pace === 'resume')
        return () => {
          stroll.paused = pace === 'pause'
          void this.chat.script({
            text: walkingReplies[pace],
            mood: 'soft',
          })
        }
      if (pace)
        return () => {
          stroll.pace = pace
          void this.chat.script({
            text: pace < 1 ? walkingReplies.slow : walkingReplies.normal,
            mood: 'soft',
          })
        }
      // Repeating an invitation mid-route must not send the player back
      // upstairs. Only an explicit "continue" can restart a paused walk.
      if (typeof kind === 'object' && kind.stroll)
        return () =>
          void this.chat.script({
            text: stroll.paused ? walkingReplies.wait : walkingReplies.leading,
            mood: 'soft',
          })
    }
    if (kind === 'postcard') return () => this.resume()
    if (this.reference) {
      if (/^(换一张|下一张|上一张)[。！]?$/.test(text)) return this.accept
      if (/^(放回去|放回明信片|算了|先不聊了|不聊这个了)[吧。！]?$/.test(text)) return this.decline
      if (kind) this.dismiss()
    }
    if (kind === 'listen')
      return () => this.beginListening(listeningLead(text, voice, this.chat.mateName), voice)
    if (kind === 'accept') return this.accept
    if (kind === 'decline') return this.decline
    if (current === 'save') this.dismiss()
    if (
      kind === 'stopGuitar' ||
      (this.chat.audio.guitar.playing && /^(?:先)?停(?:一下|下来|下|一停)?[吧。！]?$/.test(text))
    )
      return () => {
        this.dismiss()
        this.chat.audio.guitar.stop()
      }
    if (kind === 'stopRecord')
      return () => {
        this.dismiss()
        this.chat.audio.stopMusic()
      }
    if (kind === 'record')
      return () => {
        this.dismiss()
        if (this.player.current === 'room') void this.chat.record(true)
        else this.offer({ place: 'room', night: false, record: true })
      }
    // Connected speech and typing share Pi. Keep the local controls for
    // the offline demo, wrist buttons and immediate release.
    if (this.chat.info.model && this.chat.info.motion !== undefined && !this.player.body.seated && !this.player.body.sky &&
        !stroll && !current && ['come', 'five', 'palm', 'turn'].includes(String(kind)))
      return
    if (kind === 'come') return () => this.fire('come')
    if (kind === 'five') return () => this.fire('five')
    if (kind === 'palm')
      return () => {
        if (!this.player.body.palm.offered) this.fire('palm')
      }
    if (kind === 'release' && this.player.body.palm.offered) return () => this.player.body.palm.stop()
    if (kind === 'watch') return () => this.watch()
    if (kind === 'turn') return () => this.watch(false)
    if (kind === 'wait')
      return () => {
        this.player.body.gait.stop()
        this.ui.caption('mate', '好。')
      }
    if (kind === 'quiet') return this.actionQuiet
    if (kind === 'pick' && this.player.current === 'coast' && this.chat.info.story === 'beach')
      return () => this.fire('pick')
    if (kind === 'hang' && this.home && this.chat.info.story === 'bag') return () => this.fire('hang')
    if (typeof kind === 'object' && kind.recital) {
      if (this.player.body.costume) return this.recital
      if (this.player.body.guitar)
        return () => {
          this.dismiss()
          if (this.chat.audio.guitar.playing) this.chat.audio.guitar.stop()
          void this.chat.recital()
        }
    }
    if (typeof kind === 'object' && kind.tea) {
      if (this.player.body.tea || this.player.body.costume) return () => this.fire('tea')
    }
    if (typeof kind === 'object' && kind.tide) return () => this.fire('tide')
    if (typeof kind === 'object') this.offer(kind)
    else if (this.choice) this.dismiss()
  }
}
