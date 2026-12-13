import test from 'node:test'
import assert from 'node:assert/strict'
import { Stars } from '../src/game/stars.ts'
import { intention } from '../src/game/intent.ts'
import { recall, record } from '../server/recall.mjs'
import { situation } from '../server/agent.mjs'

test('the user sees a proposal before a private stargazing trip', () => {
  for (const text of [
    '今晚你想去哪儿？',
    '一起去海边看流星吧。',
    '陪我等一颗流星',
    '你有什么想做的事吗',
  ]) {
    const offer = intention(text, false)
    assert.ok(offer?.stars, text)
    assert.equal(offer.place, 'coast')
    assert.match(situation({ text, invite: 'stars' }).text, /关掉麦克风/)
  }
  for (const text of [
    '我不想看流星',
    '昨天一起看了流星',
    '刚才那颗流星',
    '今天你听到什么了',
    '你想不想去看流星？',
  ]) {
    assert.equal(intention(text, true), undefined)
  }
  assert.match(situation({ text: '你知道我许了什么愿吗？' }).text, /不知道/)
})

test('no observation until the viewer looks up, and no repeat memories after the first streak', () => {
  for (const still of [false, true]) {
    const scene = new Stars()
    const moments = [],
      state = { saved: [], recent: [], story: 'beach' }
    const seen = () => recall({ text: '刚才你看见流星了吗？' }, state, moments).text
    scene.start()
    for (let f = 0; f < 2000; f++) assert.equal(scene.tick(1 / 72, false, still), false)
    assert.equal(scene.streak.w, 0)
    assert.match(seen(), /没看到/)
    let n = 0,
      m = 0
    const positions = new Set()
    for (let f = 0; f < 1000; f++) {
      if (scene.tick(1 / 72, true, still)) {
        n++
        record(moments, 'stars')
      }
      if (scene.streak.w > 0.1) positions.add(scene.streak.x)
      m = Math.max(m, scene.point)
    }
    assert.equal(n, 1)
    assert.equal(scene.active, false)
    assert.equal(scene.streak.w, 0)
    assert.match(seen(), /尾巴/)
    assert.equal(positions.size === 1, still)
    assert.equal(m, still ? 0 : 1)
  }
})
test('an offered palm is different from actual contact', () => {
  const state = { saved: [], recent: [], story: 'beach' }
  const query = { text: '还记得我们牵过手吗？', event: 'palm' }
  assert.match(recall(query, state).text, /记不清/)
  assert.match(recall(query, state, ['hold']).text, /手心/)
  assert.match(situation({ text: '我们还牵着手吗？', holdingHand: true }).text, /手心/)
  assert.match(situation({ text: '我们还牵着手吗？', holdingHand: false }).text, /没有/)
})
test('asking about the night sky does not get a story about the glass in the same place', () => {
  const state = { saved: [], recent: [], story: 'chime' }
  const q = { text: '还记得我们在海边一起等过的流星吗？' }
  assert.match(recall(q, state, ['stars']).text, /流星/)
  assert.match(recall(q, state, []).text, /记不清/)
  assert.match(recall({ text: '还记得我们在海边捡到的海玻璃吗？' }, state, ['stars']).text, /海玻璃/)
  assert.match(recall({ text: '还记得我们一起挂在风铃上的海玻璃吗？' }, state, ['chime']).text, /海玻璃/)
})
