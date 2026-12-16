// One source of truth for the pet's preferences.
//
// The Electron shell and the page both import this file: the shell normalises
// and persists, the page only asks for changes and re-reads what comes back.
// Keeping the list here means a new setting cannot drift between the two the
// way the old duplicated `defaults`/`OWNED` pair did.

export const DEFAULTS = {
  voice: true,
  voiceLanguage: 'auto',
  scale: 1,
  follow: true,
  alwaysOnTop: true,
  passThrough: false,
}

// The page owns preferences, never the window position. Keeping the two apart
// means a page setting cannot silently move the pet to a stale coordinate.
export const PREFERENCES = ['scale', 'follow', 'alwaysOnTop', 'passThrough', 'voice', 'voiceLanguage']

export const SCALES = { small: 0.85, medium: 1, large: 1.25 }

export function snapScale(scale) {
  return Math.min(1.4, Math.max(0.7, Number(scale) || 1))
}

export const LANGUAGES = ['auto', 'zh', 'ja']

// Keep only the keys the page is allowed to change, normalised the same way on
// both sides. Returns {} when nothing in the patch is a preference.
export function preferences(patch = {}) {
  const applied = {}
  for (const key of PREFERENCES) {
    if (!(key in patch)) continue
    if (key === 'scale') applied.scale = snapScale(patch.scale)
    else if (key === 'voiceLanguage') {
      applied.voiceLanguage = LANGUAGES.includes(patch.voiceLanguage) ? patch.voiceLanguage : 'auto'
    } else applied[key] = Boolean(patch[key])
  }
  return applied
}
