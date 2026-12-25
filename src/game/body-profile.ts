// Angles are offsets in degrees from the avatar's bind pose, positive in
// anatomical directions on *both* sides. Editing envelopes, not safety proofs.
export type Side = 'L' | 'R'
export const sides = ['L', 'R'] as const
export const digits = ['Thumb', 'Index', 'Middle', 'Ring', 'Pinky'] as const
export const digitNames = ['拇指', '食指', '中指', '无名指', '小指']
export type Channel = { id: string; label: string; min: number; max: number; unit: string }
const c = (id: string, label: string, min: number, max: number, unit = '°'): Channel => ({
  id,
  label,
  min,
  max,
  unit,
})
export const groups: Record<string, Channel[]> = {
  arm: [
    c('lift', '耸肩', -12, 23),
    c('reach', '肩膀前送', -16, 26),
    c('open', '向外抬臂', -44, 106),
    c('swing', '向前抬臂', -36, 115),
    c('spin', '转动上臂', -50, 60),
    c('bend', '屈肘', 0, 125),
    c('roll', '翻掌', -80, 80),
    c('wrist', '屈腕', -48, 52),
    c('deviate', '手腕侧偏', -22, 22),
  ],
  torso: [
    c('drop', '降低重心', 0, 28, 'cm'),
    c('shift', '向左移胯', -16, 16, 'cm'),
    c('advance', '向前移胯', -16, 16, 'cm'),
    c('hip', '转胯', -40, 40),
    c('lean', '前倾', -20, 40),
    c('turn', '转身', -55, 55),
    c('sway', '侧倾', -30, 30),
    c('chest', '挺胸', -15, 14),
  ],
  head: [c('look', '向左看', -70, 70), c('nod', '低头', -32, 43), c('tilt', '侧头', -32, 32)],
  leg: [
    c('stride', '向前抬腿', -28, 100),
    c('apart', '侧抬腿', -12, 50),
    c('thigh', '转动大腿', -28, 32),
    c('knee', '屈膝', 0, 98),
    c('ankle', '绷脚', -24, 37),
    c('bank', '脚踝侧倾', -18, 18),
    c('toe', '抬前掌', -8, 27),
  ],
  hand: [
    c('grip', '五指收拢', 0, 100, '%'),
    c('spread', '指间张开', -40, 100, '%'),
    c('cup', '掌心内收', 0, 100, '%'),
    c('oppose', '拇指对掌', 0, 100, '%'),
    c('roll', '翻掌', -80, 80),
    c('wrist', '屈腕', -48, 52),
    c('deviate', '手腕侧偏', -22, 22),
  ],
  tail: [
    c('tailYaw', '左右摆尾', -55, 55),
    c('tailLift', '向后扬尾', -18, 55),
    c('tailRoll', '尾干扭转', -40, 40),
    ...[1, 2, 3, 4].map((n) => c('segment' + n, '第 ' + n + ' 节弯曲', -13, 16)),
  ],
  fin: [
    c('fluke', '尾鳍抬起', -25, 18),
    c('fan', '尾鳍转动', -12, 12),
    c('fin', '耳鳍抬起', -22, 26),
    c('tip', '耳鳍末端', -28, 30),
    c('sweep', '耳鳍后收', -24, 26),
  ],
}
for (const [i, d] of digits.entries()) {
  const label = digitNames[i]
  groups[d] = [
    c(d + 'Curl', label + '弯曲', 0, 100, '%'),
    c(d + 'Fan', '侧向张开', -12, 15),
    ...(i ? [c(d + 'Palm', '掌骨内扣', -5, 15)] : [c('oppose', '拇指对掌', 0, 100, '%')]),
    c(d + '01', '第一节', -12, i ? 66 : 34),
    c(d + '02', '第二节', -6, i ? 75 : 42),
    c(d + '03', '末节', -6, i ? 56 : 38),
  ]
}
export const paired = (group: string) => !['torso', 'head', 'tail'].includes(group)
export const keyOf = (group: string, id: string, side: Side) => (paired(group) ? side + '.' + id : id)
export const ranges = new Map<string, Channel>()
for (const [group, channels] of Object.entries(groups))
  for (const side of sides) for (const a of channels) ranges.set(keyOf(group, a.id, side), a)
export type Edits = Record<string, number>
export type Point = [number, number, number]
export const effectors = ['HandL', 'HandR', 'FootL', 'FootR', 'Tail4'] as const
export type Effector = (typeof effectors)[number]
export type Goals = Partial<Record<Effector, Point>>
export interface BodyPose {
  values: Edits
  targets: Goals
  replace: boolean
  follow: boolean
  support: boolean
}
export const emptyPose = (): BodyPose => ({ values: {}, targets: {}, replace: false, follow: true, support: true })
export const isPoint = (p: unknown): p is Point =>
  Array.isArray(p) && p.length === 3 && p.every((x) => Number.isFinite(x) && Math.abs(x) < 50)
export function readPose(input: BodyPose) {
  const pose = emptyPose()
  if (!input || !input.values || !input.targets) throw Error('姿势不完整')
  pose.replace = input.replace === true
  pose.follow = input.follow !== false
  pose.support = input.support !== false
  for (const [key, n] of Object.entries(input.values)) {
    const r = ranges.get(key)
    if (!r || !Number.isFinite(n) || n < r.min || n > r.max) throw Error('未知或超出范围的关节 ' + key)
    pose.values[key] = n
  }
  for (const [key, xyz] of Object.entries(input.targets)) {
    if (!effectors.includes(key as Effector) || !isPoint(xyz)) throw Error('目标位置无效')
    pose.targets[key as Effector] = [...xyz]
  }
  return pose
}
