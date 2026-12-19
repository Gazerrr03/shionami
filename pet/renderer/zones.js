// Hot zones, in one table.
//
// The ring, the label, the tap and the hold all read from here, so a zone can
// never advertise itself with a gesture that does not exist. `color` is an RGB
// triple used for the ring, the contact ripple and the hearts; keeping it here
// (instead of in a pile of CSS rules) is what makes the feedback follow the
// zone rather than a hand-maintained list that drifts.
//
// Release selects `hold` after 0.62 s and `tap` otherwise.
// Zones marked `repeat: true` restart the same gesture on a long press.
export const ZONES = {
  head: { label: '摸摸头', tap: 'pat', hold: 'headpatLong', color: '77, 107, 254' },
  face: { label: '戳脸', tap: 'face', hold: 'squish', color: '126, 200, 255' },
  cheek: { label: '捏脸', tap: 'cheek', hold: 'squish', color: '255, 127, 158' },
  curl: { label: '呆毛', tap: 'curl', hold: 'curl', color: '255, 154, 92', repeat: true },
  fin: { label: '耳鳍', tap: 'fin', hold: 'fin', color: '255, 127, 158', repeat: true },
  hand: { label: '击掌', tap: 'hand', hold: 'hands', color: '94, 200, 160' },
  body: { label: '怕痒', tap: 'body', hold: 'hug', color: '160, 176, 200' },
  skirt: { label: '裙摆', tap: 'skirt', hold: 'skirtHold', color: '196, 150, 255' },
  leg: { label: '小腿', tap: 'leg', hold: 'legHold', color: '255, 190, 110' },
  tailTurn: { label: '转过身来', tap: 'tailTurn', hold: 'tailTurn', color: '255, 214, 130', repeat: true },
  tail: { label: '鲸尾', tap: 'tail', hold: 'tail', color: '90, 190, 220', repeat: true },
}

export const ZONE_LIST = Object.entries(ZONES).map(([zone, info]) => ({ zone, ...info }))
