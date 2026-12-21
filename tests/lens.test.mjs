import test from 'node:test'
import assert from 'node:assert/strict'
import { captionLines } from '../src/ui/caption.ts'

const measure = (text) => Array.from(text).reduce((n, ch) => n + (/[ -~]/.test(ch) ? .55 : 1), 0)
const wrap = (text) => captionLines(text, measure, 16.2)

test('spoken phrases keep their opening, punctuation, and a readable last line', () => {
  const corpus = [
    '我想把窗外的海风，和你今天讲的故事一起留在这里。',
    '一起去看看门外的那串风铃吧，听说挂在上面的海玻璃会发光。',
    '晴れた夜は、一緒に「明るい星」を見に行きましょう。',
    '下次带上 Quest 3，我们就能一起看星星了。',
    '我真的非常喜欢我们上次一起看过的那部《海上钢琴师》，等下次下雨时可以再一起看一遍吗？',
    '风'.repeat(44) + '。',
  ]
  for (const text of corpus) {
    const lines = wrap(text)
    assert.equal(lines.join('').replaceAll(' ', ''), text.replaceAll(' ', ''))
    assert.ok(lines.length <= 4 && lines.every(line => measure(line) <= 16.2))
    assert.ok(measure(lines.at(-1)) >= 4)
    assert.doesNotMatch(lines.join('\n'), /^[。！？、，》」』]|[《「『]$/mu)
  }
  assert.doesNotMatch(wrap(corpus[0]).join('\n'), /今\n天/)
  assert.deepEqual(wrap('在这里。'), ['在这里。'])
})

test('an overflowing regular caption keeps its opening and shows an explicit ellipsis', () => {
  const lines = wrap('刚刚听到' + '潮水'.repeat(160))
  assert.equal(lines.length, 4)
  assert.match(lines[0], /^刚刚听到/)
  assert.match(lines.at(-1), /…$/)
  assert.ok(lines.every(line => measure(line) <= 16.2))
})

test('the player lens follows the latest speech and replaces corrections within four lines', () => {
  const prefix = '起初' + '我本来想让闹钟提醒我早起'.repeat(10)
  for (const end of ['星期三', '更正一下星期五下午三点', '我决定了，去海边看鲸鱼🐳']) {
    const lines = captionLines(prefix + end, measure, 16.2, true)
    assert.equal(lines.length, 4)
    assert.ok(lines.every(line => measure(line) <= 16.2))
    assert.ok(lines[0].startsWith('…'))
    assert.ok(lines.join('').endsWith(end))
    assert.ok(!lines.join('').includes('起初'))
  }
  assert.deepEqual(captionLines('早上好', measure, 16.2, true), ['早上好'])
})

test('fast replies never flash the cloud and reduced motion holds it still', async () => {
  const { Group, Quaternion, Vector3 } = await import('three')
  const { thought } = await import('../src/world/thought.ts')
  const rig = new Group()
  const body = {
    waiting: true, speaking: false,
    position: (_, point) => point.set(0, 1.4, -1.2),
  }
  const view = { position: new Vector3(0, 1.6, 0), orientation: new Quaternion() }
  const cue = thought(rig, body)
  const cloud = rig.getObjectByName('ReplyBubbles')
  cue.update(view, 0, true, false)
  cue.update(view, .12, true, false)
  assert.equal(cloud.visible, false)
  body.waiting = false
  cue.update(view, .15, true, false)
  body.waiting = true
  cue.update(view, 1, true, false)
  cue.update(view, 1.4, true, false)
  assert.ok(cloud.visible)
  const position = cloud.position.clone(), phase = cloud.material.uniforms.phase.value
  cue.update(view, 2, true, false)
  assert.ok(position.equals(cloud.position))
  assert.equal(phase, cloud.material.uniforms.phase.value)
  body.speaking = true
  cue.update(view, 2.1, false, true)
  assert.equal(cloud.visible, false)
})
