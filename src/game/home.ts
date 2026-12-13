// Coordinates are in metres, +Z faces the sea. All devices use the same locations.
export type Place = 'room' | 'deck' | 'studio' | 'atelier' | 'laundry' | 'garden' | 'coast'
export type EventName =
  | 'pat'
  | 'tea'
  | 'music'
  | 'chime'
  | 'wave'
  | 'hand'
  | 'pick'
  | 'hang'
  | 'come'
  | 'keepsake'
  | 'five'
  | 'tide'
  | 'record'
  | 'postcard'
  | 'palm'
  | 'stargaze'
  | 'depart'
  | 'stroll'
export type Mood = 'soft' | 'think' | 'smile' | 'bright' | 'care'
export type Spot = [number, number, number]
export const locations: Record<Place, { label: string; feet: Spot; partner: Spot; line: string }> = {
  room: {
    label: '客厅',
    feet: [0.358, 2.94, 0.579],
    partner: [1.038, 2.94, 1.634],
    line: '回来啦。今天过得怎么样？',
  },
  deck: {
    label: '阳台',
    feet: [-1.895, 2.94, 4.245],
    partner: [-3.13, 2.94, 4.49],
    line: '听，风铃又响了。',
  },
  studio: {
    label: '卧室',
    feet: [3.156, 5.14, -0.797],
    partner: [2.478, 5.14, -2.081],
    line: '坐一会儿吧。这里安静些。',
  },
  atelier: { label: '工作室', feet: [3.062, 0, 0.927], partner: [2.23, 0, 2.171], line: '进来吧。' },
  laundry: {
    label: '家务间',
    feet: [3.132, 7.34, -1.207],
    partner: [3.056, 7.34, 0.177],
    line: '楼上很安静。',
  },
  garden: {
    label: '庭院',
    feet: [0.37, -0.458, 10.53],
    partner: [1.45, -0.33, 8.38],
    line: '从这里看，我们家好像一只小灯笼。',
  },
  coast: {
    label: '海边',
    feet: [2.83, -2.05, 15.08],
    partner: [1.824, -2.135, 16.12],
    line: '你看，浪快要碰到脚尖了。',
  },
}
export const reactions: Record<EventName, { text: string; mood: Mood }> = {
  depart: { text: '我在前面等你。不着急，慢慢走。', mood: 'smile' },
  stroll: { text: '刚才在楼上，海浪听起来还那么远。', mood: 'soft' },
  come: { text: '嗯，我过来啦。', mood: 'soft' },
  tide: { text: '跟我来。在这里，轻轻踩一下。', mood: 'bright' },
  pick: { text: '是海玻璃。先放在我的小包上，回家挂到风铃上吧。', mood: 'bright' },
  hang: { text: '好啦。以后风一吹，就能听到我们带回来的海了。', mood: 'smile' },
  keepsake: { text: '还记得吗？这颗蓝色的小玻璃，是我们在海边捡的。', mood: 'smile' },
  pat: { text: '嗯……头发都要被揉乱啦。', mood: 'smile' },
  hand: { text: '碰到了。', mood: 'bright' },
  palm: { text: '嗯，手给你。', mood: 'soft' },
  stargaze: { text: '看灯塔上面。我们等一会儿。', mood: 'soft' },
  five: { text: '来，击个掌！', mood: 'bright' },
  tea: { text: '给你留的那杯，刚好没那么烫了。', mood: 'soft' },
  postcard: { text: '我们上次说到这儿。后来呢？', mood: 'soft' },
  record: { text: '这首叫《风停以前》。一起听听吧。', mood: 'soft' },
  music: { text: '这几个音，有点像窗外的浪。', mood: 'smile' },
  chime: { text: '叮，像一滴水落下来了。', mood: 'bright' },
  wave: { text: '在这里。', mood: 'smile' },
}
// Spoken while walking, so a pause or change of pace can be heard immediately.
export const walkingReplies = {
  pause: '好，我在这儿等你。',
  resume: '嗯，接着走吧。',
  slow: '嗯，我走慢一点。',
  normal: '好，按刚才的步子走。',
  wait: '嗯，准备好了就说「接着走吧」。',
  leading: '我们正在去海边的路上呢。',
}
export const props: { name: EventName; pos: Spot; radius: number; label: string }[] = [
  { name: 'tea', pos: [-2.425, 3.45, 0.242], radius: 0.405, label: '一起喝茶' },
  { name: 'music', pos: [-3.39, 3.54, 1.64], radius: 0.441, label: '拨动吉他' },
  { name: 'record', pos: [-2.13, 3.66, -1.62], radius: 0.61, label: '听唱片' },
  { name: 'chime', pos: [-0.865, 5.08, 3.788], radius: 0.241, label: '轻碰风铃' },
]
