import test from 'node:test'
import assert from 'node:assert/strict'
import { Group } from 'three'
import { Stroll, Trail, departure, promenade } from '../src/game/stroll.ts'
import { intention, walkingPace } from '../src/game/intent.ts'
import { Gait } from '../src/game/gait.ts'
import { clearLine, ground, passage } from '../src/game/walk.ts'
import { footstep, surfaceAt } from '../src/game/steps.ts'
import { messages, situation } from '../server/agent.mjs'
import { record, recall } from '../server/recall.mjs'

test('explicit route, quick trip, pause and pacing have distinct meanings', () => {
  for (const line of ['可以陪我散散步吗', '一起走到海边吧', '我想和你一起散步', '从客厅走到海边']) {
    assert.equal(intention(line, false)?.stroll, true, line)
  }
  assert.equal(intention('我们去海边走走吧', false)?.place, 'coast')
  assert.equal(intention('停在这里吧', false), 'wait')
  for (const phrase of ['能给我带一段吉他吗', '你能带首曲子给我听吗']) {
    assert.equal(intention(phrase, false, true)?.recital, true)
    assert.equal(intention(phrase, false), undefined)
  }
  assert.equal(intention('停之演奏吧', false, true), 'stopGuitar')
  assert.equal(intention('我们想谈吉他', false, true), undefined)
  assert.equal(intention('能给我带一小段吗', false, true), undefined)
  for (const line of [
    '下次陪我散步吧',
    '我没有说要走到海边',
    '今天上班没空散步',
    '他想和你一起散散步',
    '她说我们一起走到海边吧',
    '千万别带我去散步',
  ])
    assert.equal(intention(line, false), undefined, line)
  assert.equal(walkingPace('小deepseek，你能走慢一点吗？', false, 'deepseek'), 0.66)
  assert.equal(walkingPace('能别走得那么快吗？', false), 0.66)
  assert.equal(walkingPace('铃，正常走吧', true, 'deepseek'), 1)
  assert.equal(walkingPace('能等等我吗？', false), 'pause')
  assert.equal(walkingPace('铃，等我一下', true, 'deepseek'), 'pause')
  assert.equal(walkingPace('我们继续散步吧。', false), 'resume')
  for (const line of [
    '我走得慢一点就好了',
    '我妈说你走慢点',
    '请别走那么慢',
    '慢一点也没关系',
    '不用等我了',
    '我跟他说等我一下',
    '明天继续散步吧',
    '别继续走了',
  ])
    assert.equal(walkingPace(line, false), undefined)
})

test('all ten waiting places fit the room, including a view along the stairwell', () => {
  let current = departure.partner
  for (const { stop, view, via } of promenade) {
    for (const to of [...(via ?? []), stop]) {
      assert.ok(clearLine(current, to), current + ' to ' + to)
      current = to
    }
    assert.ok(clearLine(view, stop))
    assert.ok(Math.abs(view[1] - ground(view[0], view[2], view[1])) < 0.003)
    assert.ok(Math.hypot(stop[0] - view[0], stop[2] - view[2]) >= 1)
  }
  assert.equal(passage(...promenade[1].view), '楼梯')
  assert.equal(passage(...promenade[2].view), '走廊')
  assert.equal(passage(...promenade[4].view), '玄关')
})

function walkFilm(hz, pace = 1, continuous = true) {
  const actor = new Group()
  actor.position.fromArray(departure.partner)
  const g = new Gait(actor),
    s = (g.stroll = new Stroll())
  s.pace = pace
  let feet = departure.feet,
    cuts = 0,
    steps = 0
  for (let k = 0; k < hz * 125; k++) {
    if (s.trail) {
      const next = s.trail.advance(actor.position.toArray())
      assert.ok(Math.hypot(next[0] - feet[0], next[2] - feet[2]) < 1.34 / hz)
      assert.ok(ground(next[0], next[2], next[1]) !== null)
      feet = next
    }
    g.step(1 / hz, feet)
    if (g.landed) steps++
    if (s.waiting) {
      feet = s.waiting
      if (continuous) s.trail = new Trail(feet, actor.position.toArray())
      cuts++
    }
    if (s.finished) {
      assert.ok(actor.position.z > 16)
      assert.ok(feet[2] > 14.1)
      return { cuts, duration: k / hz, steps }
    }
  }
  assert.fail('The walk never reached the sea')
}

test('the same walk at 30–90 Hz, including a slower request and individual cuts', () => {
  const a = walkFilm(30),
    b = walkFilm(72),
    c = walkFilm(90),
    slow = walkFilm(72, 0.66)
  for (const path of [a, b, c, slow]) {
    assert.equal(path.cuts, 1)
    // The new curved path is 26.6 m including the porch, shorter than
    // the previous switchback. Check stride and cadence across frame rates.
    const metersPerContact=26.6/path.steps
    assert.ok(metersPerContact>.36&&metersPerContact<.46)
    assert.ok(Math.abs(path.steps-b.steps)<=2)
  }
  assert.ok(slow.duration > b.duration * 1.27)
  assert.ok(Math.abs(c.duration - a.duration) < 1.5)
  assert.equal(walkFilm(72, 1, false).cuts, promenade.length)
})

test('DeepSeek will wait indefinitely behind a corner. Stopping releases the path.', () => {
  const actor = new Group()
  actor.position.fromArray(departure.partner)
  const g = new Gait(actor),
    s = (g.stroll = new Stroll())
  for (let frame = 0; frame < 2400; frame++) g.step(1 / 60, departure.feet)
  assert.deepEqual(s.waiting, promenade[0].view)
  assert.ok(actor.position.distanceToSquared(new Group().position.fromArray(promenade[0].stop)) < 0.001)
  g.stop()
  const stop = actor.position.clone()
  for (let frame = 0; frame < 200; frame++) g.step(1 / 60, promenade[0].view)
  assert.equal(g.stroll, undefined)
  assert.ok(actor.position.equals(stop))
})

test('a pause on a stair plants the other shoe and preserves the remaining route', () => {
  const actor = new Group()
  actor.position.fromArray(departure.partner)
  const gait = new Gait(actor),
    route = (gait.stroll = new Stroll())
  for (let i = 0; i < 1300 && !route.waiting; i++) gait.step(1 / 72, departure.feet)
  const at = route.waiting
  assert.ok(at)
  for (let i = 0; i < 900 && actor.position.y>1.58; i++) gait.step(1 / 72, at)
  assert.ok(gait.onSteps && gait.moving)
  route.paused = true
  const pos = actor.position.clone()
  for (let i = 0; i < 300; i++) gait.step(1 / 72, at)
  assert.equal(route.state, 'paused')
  assert.equal(gait.moving, false)
  assert.ok(pos.equals(actor.position))
  assert.deepEqual(gait.leg(1), gait.leg(-1))
  route.paused = false
  for (let i = 0; i < 1200 && !route.waiting; i++) gait.step(1 / 72, at)
  assert.equal(route.waiting, promenade[1].view)
  assert.ok(actor.position.y < 0.01)
  assert.match(situation({ stroll: 'paused', text: '我们现在在做什么？' }).text, /继续散步/)
})

test('only the completed walk is recalled, and the hall has its own description', () => {
  const state = { recent: [], saved: [], story: 'beach' },
    moments = []
  const line = { text: '还记得我们一起散步吗？' }
  assert.ok(!record(moments, 'depart'))
  assert.match(recall(line, state, moments).text, /记不清/)
  assert.ok(record(moments, 'stroll'))
  assert.match(recall(line, state, moments).text, /小院/)
  assert.match(situation({ stroll: 'waiting', text: '我们要去哪儿？' }).text, /等你/)
  const description = JSON.stringify(
    messages(
      {
        text: '我们在哪儿？',
        place: 'studio',
        section: '玄关',
        companion: 'studio',
        companionSection: '走廊',
        stroll: 'leading',
      },
      [],
      [],
    ),
  )
  assert.match(description, /两双拖鞋/)
  assert.match(description, /推拉门/)
  assert.doesNotMatch(description, /床边/)
})

test('foot contacts trigger quiet, distinct samples on three surfaces', () => {
  const types = [2, 9, 14].map(surfaceAt)
  assert.deepEqual(types, ['timber', 'paving', 'sand'])
  for (const surface of types) {
    const pcm = footstep(surface)
    assert.equal(pcm.length, 8640)
    assert.ok(Math.max(...pcm) < 0.31)
    assert.ok(Math.min(...pcm) > -0.31)
    assert.notDeepEqual(pcm, footstep(surface, true))
    assert.ok(Math.abs(pcm.at(-1)) < 0.001)
  }
})
