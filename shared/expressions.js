// Face model for the deepseek娘 GLB.
//
// The head mesh ships 59 morph targets. The mixing rules (lid budget behind a
// blink, brow normalization, one aperture budget, the pressed-lip release) live
// in src/game and are served to both clients by the same static server, so this
// module only keeps what is genuinely the pet's own: its emotional vocabulary
// and the overlay signature the rig calls.
//
// This used to be a hand copy of src/game/deepseek-face.ts. The copy had already
// drifted (corner release 0.7 against the game's 1.8485/2.6108, and a different
// speaking mouth), which means the same face could animate differently in the
// room and on the desktop.
import { composeDeepSeekFace, faceTargets } from '/game/deepseek-face.js'

export const TARGETS = Object.keys(faceTargets)

// Rest face: every target zero, exactly what
// composing an empty pose returns.
export const zeroFace = () => composeDeepSeekFace()

// Presets are the pet's emotional vocabulary. Values use the same 0..1 domain
// the game does, so they can be handed to composeDeepSeekFace unchanged.
export const PRESETS = {
  neutral: {},
  smile: {
    'Lip.Smile.L': 0.85, 'Lip.Smile.R': 0.85,
    'Brow.Warm.L': 0.7, 'Brow.Warm.R': 0.7,
    'Lid.Soft.L': 0.3, 'Lid.Soft.R': 0.3,
    'Iris.Soft': 0.2,
  },
  happy: {
    'Lip.Smile.L': 1, 'Lip.Smile.R': 1,
    'Lip.Open.Laugh': 0.28, 'Lip.Width': .24, 'Teeth.Show': .22, 'Lid.Soft.L': 0.55, 'Lid.Soft.R': 0.55,
    'Brow.Warm.L': 0.85, 'Brow.Warm.R': 0.85,
    'Blush': 0.3, 'Iris.Soft': 0.25,
  },
  shy: {
    'Blush': 0.95, 'Lid.Soft.L': 0.85, 'Lid.Soft.R': 0.85,
    'Brow.Inner.L': 0.75, 'Brow.Inner.R': 0.75,
    'Lip.Smile.L': 0.35, 'Lip.Smile.R': 0.35, 'Lip.Tense': 0.45,
    'LookDown': 0.35, 'Iris.Soft': 0.3,
  },
  surprise: {
    'Lid.Wide.L': 1, 'Lid.Wide.R': 1,
    'Brow.Lift.L': 1, 'Brow.Lift.R': 1,
    'Lip.Open.Tall': 0.5, 'Lip.Round': 0.4, 'Blush': 0.12,
  },
  sad: {
    'Brow.Inner.L': 1, 'Brow.Inner.R': 1,
    'Lid.Soft.L': 0.45, 'Lid.Soft.R': 0.45,
    'Lip.Tense': 0.7, 'LookDown': 0.4,
  },
  sleepy: {
    'Lid.Soft.L': 0.75, 'Lid.Soft.R': 0.75,
    'LookDown': 0.3, 'Brow.Inner.L': 0.2, 'Brow.Inner.R': 0.2,
    'Lip.Tense': 0.25,
  },
  pout: {
    'Brow.Inner.L': 0.8, 'Brow.Inner.R': 0.8,
    'Lip.Tense': 1, 'Lip.Smile.L': 0.2, 'Lip.Smile.R': 0.2,
    'LookSide': -0.25,
  },
  attention: {
    'Lid.Wide.L': 0.25, 'Lid.Wide.R': 0.25,
    'Brow.Lift.L': 0.3, 'Brow.Lift.R': 0.3,
  },
}

const clamp01 = (value) => (Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0)

// Blend a base face with transient overlays: a blink, cursor gaze and a
// speaking mouth. The overlays are folded into the pose and the game's own
// composer does the region maths.
export function composeFace(base, { blink, look, speech } = {}) {
  const pose = { ...base }
  if (Number.isFinite(blink)) {
    pose['Blink.L'] = clamp01(blink)
    pose['Blink.R'] = clamp01(blink)
  }
  if (look) {
    const side = Number.isFinite(pose.LookSide) ? pose.LookSide : 0
    const down = Number.isFinite(pose.LookDown) ? pose.LookDown : 0
    // composeDeepSeekFace clamps to each target's range, LookSide included.
    pose.LookSide = side + (look.x || 0)
    pose.LookDown = down + (look.y || 0)
  }
  const talking = speech?.active
    ? { open: clamp01(speech.open), round: clamp01(speech.round ?? 0), weight: 1 }
    : undefined
  return composeDeepSeekFace(pose, talking)
}
