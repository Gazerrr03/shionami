import { composeDeepSeekFace, type FacePose } from './deepseek-face.ts'
import type { HairCue } from './deepseek-hair.ts'
import { limit } from './deepseek-weight.ts'

// One instance per body. Never hold an expression, a vowel or a queued blink.
export class PartArbitration {
  private blinkRoom = { L: 1, R: 1 }
  private speechRelease = 0
  private finRoom = 1

  reset() {
    this.blinkRoom.L = this.blinkRoom.R = 1
    this.speechRelease = 0
    this.finRoom = 1
  }

  // When cancellation freezes a take for fade-out, only the visible fraction
  // may fade. Lifting the hand must not uncover a cancelled peak. Live takes
  // always use their current sample, even when the hand completely covers it.
  hair(cue: HairCue, pat: number, releasing: boolean): HairCue {
    const room = 1 - limit(pat)
    this.finRoom = releasing ? Math.min(this.finRoom, room) : room
    if (room <= this.finRoom) return cue
    // finRoll applies the current contact once, after local touch reactions.
    const scale = this.finRoom / room
    return { ...cue, fins: limit(cue.fins, -1) * scale, tilt: limit(cue.tilt, -1) * scale }
  }

  face(dt: number, pose: FacePose, automatic: number, speech?: { active: boolean, open: number, round: number }) {
    if (!Number.isFinite(dt) || dt < 0 || dt > .3) {
      this.reset()
      return composeDeepSeekFace(pose)
    }
    const input = { ...pose }
    const blink = limit(automatic)
    for (const side of ['L', 'R'] as const) {
      const key = `Blink.${side}` as const
      const closed = limit(pose[key])
      // A smile arch or squint owns this lid. Fade the automatic contribution
      // out over the first .3 of the shape. Once displaced, this pulse cannot
      // come back as the expression opens. A new pulse gets a fresh budget.
      const smile = limit(pose[`Lid.Happy.${side}`]) + limit(pose[`Lid.Squint.${side}`])
      if (!blink) this.blinkRoom[side] = 1
      else {
        this.blinkRoom[side] = Math.min(this.blinkRoom[side], limit(1 - smile / .3))
        if (closed >= .5 && closed >= blink * this.blinkRoom[side]) this.blinkRoom[side] = 0
      }
      input[key] = Math.max(closed, blink * this.blinkRoom[side])
    }

    // Use the already damped audio sample even during release. Crossfade to
    // the current aperture, including jaw, without taking over corners or brows.
    const valid = speech && Number.isFinite(speech.open) && Number.isFinite(speech.round)
    this.speechRelease = valid && speech.active ? 1 : Math.max(0, this.speechRelease - dt / .15)
    const weight = this.speechRelease ** 2 * (3 - 2 * this.speechRelease)
    if (!weight) return composeDeepSeekFace(input)
    input['Jaw.Open'] = limit(pose['Jaw.Open']) * (1 - weight)
    return composeDeepSeekFace(input, {
      open: valid ? speech.open : 0, round: valid ? speech.round : 0, weight,
    })
  }
}

// Per-side roll in radians, before locomotion and spring lag. Pat displaces
// both symmetric and asymmetric fin cues, never pausing their clock.
export function finRoll(sign: number, cue: HairCue, pat: number) {
  const contact = limit(pat)
  const intent = sign * .223 * limit(cue.fins, -1) + .097 * limit(cue.tilt, -1)
  return intent * (1 - contact) - sign * .32 * contact
}
