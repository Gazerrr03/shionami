import { addressed } from '../game/intent.ts'

// "Let me finish" is different from muting the microphone. Silence can be as
// long as needed. Only one assembled message reaches the conversation model.
type Callbacks = {
  mateName?: () => string
  hear: (pcm: ArrayBuffer, signal: AbortSignal) => Promise<string>
  preview: (text: string) => void
  notice: (text: string) => void
  discard: () => void
  quiet: () => void
  submit: (text: string, voice: boolean) => void
}

export class Monologue {
  private draft: string
  private spoken: boolean
  private serial = Promise.resolve()
  private controller = new AbortController()
  private callbacks: Callbacks
  constructor(callbacks: Callbacks, initial = '', voice = false) {
    this.callbacks = callbacks
    this.draft = initial
    this.spoken = voice && !!initial
  }
  cancel() {
    this.controller.abort()
    this.draft = ''
  }
  receive(input: string | ArrayBuffer) {
    const { signal } = this.controller
    // A slow recognizer cannot reorder two utterances. The microphone keeps
    // collecting packets while the previous utterance is on its way to Mac.
    this.serial = this.serial
      .then(async () => {
        if (signal.aborted) return
        const voice = typeof input !== 'string'
        const line = voice ? await this.callbacks.hear(input, signal) : input
        if (signal.aborted) return
        const plain = line.replace(/[\s,.，。!！?？~～]/g, '')
        if (!plain) {
          this.callbacks.notice('这句没听清，可以再说一遍。')
          return
        }
        // Handoff is a complete phrase. Never guess from a similar-sounding
        // transcript: even one missing syllable can change the meaning.
        if (
          /^(嗯)?(?:(我|我先)?(说完了|讲完了|就说到这里|说到这儿了)|换你说吧?|轮到你说?了|该你说了|你说吧|你可以说了|你?可以回答了)$/.test(
            plain,
          )
        ) {
          this.callbacks.submit(this.draft, this.spoken)
          return
        }
        if (
          /^(请|你|让我|我们|先)*(安静一下|安静一?会儿?|关闭麦克风|把麦克风关掉|关掉麦克风|不要再听了|关麦)(吧|好吗)?$/.test(
            addressed(line, voice, this.callbacks.mateName?.()),
          )
        ) {
          this.callbacks.quiet()
          return
        }
        if (/^(取消|算了不说了|这段不发|不要发了|这段别发|丢掉这段)$/.test(plain)) {
          this.callbacks.discard()
          return
        }
        const next = this.draft ? this.draft + '\n' + line : line
        if (next.length > 1200) {
          this.callbacks.notice('这一句超过了 1200 字的上限，没能加进去。可以先结束这一段。')
          return
        }
        this.spoken ||= voice
        this.draft = next
        this.callbacks.preview(line)
      })
      .catch(() => {
        if (!signal.aborted) this.callbacks.notice('这句识别失败了，前面的话还在。')
      })
    return this.serial
  }
}
