// End-to-end checks for the desk pet renderer.
//
//   node pet/test/run.mjs
//
// Runs the real page in headless Chrome, with the same pointer, drag and menu
// paths a user takes. Screenshots for the individual states are written next to
// the report so a human can spot-check style without rerunning the harness.
import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { chromium } from 'playwright-core'
import sharp from 'sharp'
import { composeDeepSeekFace, faceTargets } from '../../src/game/deepseek-face.ts'
import { createPetServer } from '../server.mjs'
import { createRoomStub } from './room-stub.mjs'

const out = '.work/pet-test'
await mkdir(out, { recursive: true })

// A stub room keeps the chat path real (page -> pet server -> room envelope)
// without needing a model, a journal or the house server for a UI check.
const room = await createRoomStub()
const server = await createPetServer({ roomUrl: room.url })
const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--enable-webgl', '--ignore-gpu-blocklist', '--use-angle=metal'],
})
const context = await browser.newContext({ viewport: { width: 420, height: 620 }, deviceScaleFactor: 2 })
const page = await context.newPage()
const errors = []
page.on('pageerror', (error) => errors.push('pageerror: ' + error.message))
page.on('console', (message) => {
  if (message.type() === 'error') errors.push('console: ' + message.text().slice(0, 300))
})

const wait = (ms) => page.waitForTimeout(ms)
const state = () => page.evaluate(() => window.pet.state())
const shot = (name) => page.screenshot({ path: `${out}/${name}.png`, omitBackground: true })
const hideUi = () =>
  page.evaluate(() => {
    for (const id of ['bubble', 'hint', 'loading', 'menu']) {
      const node = document.getElementById(id)
      if (node) node.style.display = 'none'
    }
  })
const showUi = () =>
  page.evaluate(() => {
    for (const id of ['bubble', 'hint', 'loading', 'menu']) {
      const node = document.getElementById(id)
      if (node) node.style.display = ''
    }
  })
// Real pixels per zone: the anchor is tried first, then a local spiral. A
// screen-sized scan would cost seconds because each probe re-skins the mesh.
const centreOf = async (zone) => page.evaluate((z) => window.pet.zoneProbe(z), zone)
const waitForIdlePose = (timeout = 9000) =>
  page.waitForFunction(
    () => {
      const rig = window.pet.rig
      return !rig.gesture && rig.baseAction && rig.baseAction.getEffectiveWeight() > 0.9
    },
    null,
    { timeout },
  )
const clickZone = async (zone, options = {}) => {
  const point = await centreOf(zone)
  assert(point, `no screen point for zone ${zone}`)
  await page.mouse.click(point.x, point.y, options)
  return point
}

async function bbox(buffer) {
  const { data, info } = await sharp(buffer).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  let minX = Infinity
  let minY = Infinity
  let maxX = -1
  let maxY = -1
  let count = 0
  for (let y = 0; y < info.height; y++) {
    for (let x = 0; x < info.width; x++) {
      const alpha = data[(y * info.width + x) * 4 + 3]
      if (alpha <= 12) continue
      count++
      if (x < minX) minX = x
      if (y < minY) minY = y
      if (x > maxX) maxX = x
      if (y > maxY) maxY = y
    }
  }
  return { minX, minY, maxX, maxY, width: maxX - minX, height: maxY - minY, count, info }
}

try {
  await page.goto(server.url)
  await page.waitForFunction(() => window.pet?.ready === true, null, { timeout: 30000 })
  await page.waitForFunction(() => getComputedStyle(document.querySelector('#loading')).opacity === '0')
  await page.evaluate(() => window.pet.idle(false))
  // Wait for the base action to settle before measuring the frame: sampling a
  // half-blended pose moved the head 1–4% of the window between runs, which is
  // wider than the band this check asserts.
  await waitForIdlePose()
  await wait(300)

  // 1. the model and its binding data
  const info = await page.evaluate(() => window.pet.modelInfo())
  assert.equal(info.bones, 111)
  assert.equal(info.clips.length, 4)
  assert.equal(info.targets.length, 59)
  assert.deepEqual(info.targets.slice().sort(), Object.keys(faceTargets).sort())
  const outline = await page.evaluate(() => {
    const rig = window.pet.rig
    const line = rig.model.getObjectByName('Head_|_Line') ?? rig.model.getObjectByName('Head | Line')
    const previous = rig.faceBase
    const speech = rig.speech
    rig.speech = { active: true, voice: true, until: rig.time + 1, open: .5, round: .2 }
    rig.faceBase = Object.fromEntries(Object.keys(previous).map(name => [name, name === 'Lip.Pinch' ? .75 : 0]))
    rig.updateFace(0)
    const values = Object.entries(line.morphTargetDictionary).map(([name, index]) => [
      name, line.morphTargetInfluences[index], rig.face.morphTargetInfluences[rig.face.morphTargetDictionary[name]],
    ])
    rig.faceBase = previous
    rig.speech = speech
    rig.updateFace(0)
    return values
  })
  assert.equal(outline.length, 38)
  const expected = composeDeepSeekFace({ 'Lip.Pinch': .75 }, { open: .5, round: .2 })
  assert.equal(outline.find(([name]) => name === 'Lip.Pinch')[1], expected['Lip.Pinch'])
  assert.equal(outline.find(([name]) => name === 'Lip.Open')[1], .4)
  assert.ok(outline.every(([, line, face]) => line === face))

  // 2. transparent window: corners stay clear
  await hideUi()
  await wait(300)
  const idleShot = await page.screenshot({ omitBackground: true })
  const idleBox = await bbox(idleShot)
  assert.equal(idleBox.info.width, 840)
  assert.equal(idleBox.info.height, 1240)
  const { data: corner } = await sharp(idleShot).ensureAlpha().extract({ left: 0, top: 0, width: 8, height: 8 }).raw().toBuffer({ resolveWithObject: true })
  for (let i = 3; i < corner.length; i += 4) assert(corner[i] < 8, 'corner should be transparent')
  // Framing: head near the top, feet near the bottom, body centered.
  assert(idleBox.minY / 1240 > 0.005 && idleBox.minY / 1240 < 0.16, `head top ${idleBox.minY}`)
  assert(idleBox.maxY / 1240 > 0.8 && idleBox.maxY / 1240 < 0.99, `feet ${idleBox.maxY}`)
  const centreX = (idleBox.minX + idleBox.maxX) / 2 / 840
  assert(Math.abs(centreX - 0.5) < 0.08, `centre x ${centreX}`)
  assert(idleBox.count > 200000, 'character should cover a meaningful area')
  await shot('01-idle')

  // 3. every advertised zone is actually reachable from the front
  const zones = ['head', 'face', 'cheek', 'curl', 'fin', 'hand', 'skirt', 'leg', 'body', 'tailTurn']
  for (const zone of zones) {
    const point = await centreOf(zone)
    assert(point, `zone ${zone} has no reachable pixel`)
    const hit = await page.evaluate(([x, y]) => window.pet.hitAt(x, y), [point.x, point.y])
    assert.equal(hit, zone, `${zone} anchor hit ${hit}`)
  }
  // 3b. the zone table is the single source of truth: every zone must name a
  //     tap and a hold that the gesture library actually has.
  const coverage = await page.evaluate(() => ({ zones: window.pet.zones(), gestures: window.pet.gestures() }))
  assert.equal(coverage.zones.length, 11, 'the pet advertises 11 hot zones')
  for (const zone of coverage.zones) {
    assert(coverage.gestures.includes(zone.tap), `${zone.zone} taps ${zone.tap}, which is not a gesture`)
    assert(coverage.gestures.includes(zone.hold), `${zone.zone} holds ${zone.hold}, which is not a gesture`)
  }
  assert(coverage.gestures.length >= 27, 'the gesture library should keep every reaction')
  // The whale tail itself is behind her; it must become reachable after a turn.
  await page.evaluate(() => window.pet.turnTo(-2.6, 4))
  await wait(1300)
  const tailPoint = await centreOf('tail')
  assert(tailPoint, 'tail should be reachable once she turns around')
  const tailHit = await page.evaluate(([x, y]) => window.pet.hitAt(x, y), [tailPoint.x, tailPoint.y])
  assert.equal(tailHit, 'tail')
  await page.evaluate(() => window.pet.turnTo(0, 0.1))
  await wait(1300)

  // 4. pat: head nod, happy face, bubble, hearts
  await showUi()
  const patPoint = await clickZone('head')
  await wait(420)
  let current = await state()
  assert(current.gesture, 'pat should start a gesture')
  assert.equal(current.expression, 'happy')
  assert(current.bubble, 'a line should be spoken')
  const hearts = await page.locator('.heart').count()
  assert(hearts > 0, 'pat should spawn hearts')
  assert(await page.evaluate(() => window.pet.rig.speech.active), 'pat should speak its line')
  const firstHeart = await page.locator('.heart').first().boundingBox()
  assert(firstHeart, 'hearts should be laid out')
  const heartDistance = Math.hypot(firstHeart.x + firstHeart.width / 2 - patPoint.x, firstHeart.y + firstHeart.height / 2 - patPoint.y)
  assert(heartDistance < 120, `hearts should pop at the touched part, not the head (${heartDistance.toFixed(0)}px away)`)
  await hideUi()
  await wait(150)
  const patBox = await bbox(await page.screenshot({ omitBackground: true }))
  assert(Math.abs(patBox.height - idleBox.height) < 90, 'pat should not change the silhouette drastically')
  await shot('02-pat-head')
  await showUi()
  await wait(1700)

  // 5. cheek: shy face with blush, head turns away from the poke
  await page.evaluate(() => {
    window.pet.rig.lookTarget.x = 0
    window.pet.rig.lookTarget.y = 0
  })
  await wait(300)
  const beforeCheek = await page.evaluate(() => window.pet.faceDir())
  const cheekPoint = await centreOf('cheek')
  const pokedSide = Math.sign(cheekPoint.x - 210) // screen: right of centre = her left cheek
  await clickZone('cheek')
  await wait(500)
  current = await state()
  assert.equal(current.expression, 'shy')
  assert(current.face.Blush > 0.5, 'shy should blush')
  const afterCheek = await page.evaluate(() => window.pet.faceDir())
  // The head must turn away from whichever cheek was pinched, not always left.
  const turned = Math.sign(afterCheek.x - beforeCheek.x)
  assert.equal(turned, -pokedSide, `cheek poke should turn away (${beforeCheek.x} -> ${afterCheek.x})`)
  await shot('03-poke-cheek')
  await wait(1600)

  // 6. high five: the right hand rises to face height
  const handBefore = await page.evaluate(() => window.pet.bone('HandR'))
  await clickZone('hand')
  await wait(450)
  current = await state()
  assert.equal(current.gesture.seconds, 1.4)
  const handAfter = await page.evaluate(() => window.pet.bone('HandR'))
  assert(handAfter.y > handBefore.y + 0.25, `hand should rise (${handBefore.y} -> ${handAfter.y})`)
  assert(handAfter.z > handBefore.z + 0.1, 'hand should come forward')
  await shot('04-high-five')
  await wait(1500)

  // 7. drag: she is carried with a tilt, then lands
  const body = await centreOf('body')
  await page.mouse.move(body.x, body.y)
  await page.mouse.down()
  await page.mouse.move(body.x + 55, body.y - 40, { steps: 8 })
  await wait(180)
  current = await state()
  assert(current.carrying, 'drag should carry the character')
  assert.equal(current.expression, 'surprise')
  assert(!current.shadow.visible && current.shadow.opacity < 0.05, 'the contact shadow must vanish while she is in the air')
  assert(current.carry.struggle > 0.1, 'the airborne struggle should have started')
  const airborneFeet = []
  for (let i = 0; i < 5; i++) {
    airborneFeet.push(await page.evaluate(() => window.pet.bone('FootL').y))
    await wait(110)
  }
  const paddle = Math.max(...airborneFeet) - Math.min(...airborneFeet)
  assert(
    paddle > 0.01,
    `her legs should keep paddling while carried (spread ${paddle.toFixed(3)} over ${airborneFeet.length} samples)`,
  )
  await shot('05-drag')
  await page.mouse.up()
  await page.waitForFunction(() => window.pet.rig.holder.scale.y < 0.99, null, { timeout: 1500 })
  await page.waitForFunction(() => window.pet.state().shadow.opacity > 0.2)
  current = await state()
  assert(current.shadow.visible && current.shadow.opacity > 0.2, 'the shadow should return as she lands')
  assert.equal(current.expression, 'surprise', 'the first beat after landing is still startled')
  await wait(220)
  current = await state()
  assert(!current.carrying, 'drop should release the carry')
  assert.equal(current.gesture?.key, 'drop', 'the landing should settle into the shy drop')
  assert.equal(current.expression, 'shy')
  await shot('06-drop')
  await wait(1400)
  assert(await page.evaluate(() => {
    const { holder, pivotY } = window.pet.rig
    return holder.scale.y === 1 && holder.position.y === pivotY
  }), 'the landing bounce should settle at the original height')

  // 8. expressions
  const presets = {
    shy: [['Blush', 0.5]],
    surprise: [['Lid.Wide.L', 0.5], ['Brow.Lift.L', 0.5]],
    sad: [['Brow.Inner.L', 0.5]],
    happy: [['Lip.Smile.L', 0.5]],
    sleepy: [['Lid.Soft.L', 0.4]],
  }
  for (const [name, checks] of Object.entries(presets)) {
    await page.evaluate((n) => window.pet.expression(n, 6), name)
    // Assert the sampled frame itself. A natural blink can suppress the lids
    // between a successful poll and a later read of the same expression.
    await page.waitForFunction(
      ({ name, checks }) => {
        const { expression, face } = window.pet.state()
        return expression === name && checks.every(([target, minimum]) => face[target] >= minimum)
      },
      { name, checks },
      { timeout: 3000 },
    )
    await hideUi()
    await wait(120)
    await shot(`07-expression-${name}`)
    await showUi()
  }

  // 9. blink
  await page.evaluate(() => window.pet.rig.forceBlink(0.3))
  await wait(90)
  current = await state()
  assert(current.blink > 0.2 || current.face['Blink.L'] > 0.2, 'forced blink should close the eyes')
  await wait(400)

  // 9b. a wink is a gesture, not speech
  await page.evaluate(() => window.pet.rig.stopSpeech())
  await page.evaluate(() => window.pet.do('wink'))
  await wait(130)
  current = await state()
  assert.equal(current.gesture?.key, 'wink')
  assert(!current.bubble, 'a wink should not raise a speech bubble')
  assert.equal(await page.evaluate(() => window.pet.rig.speech.active), false, 'a wink should stay silent')
  await wait(1100)

  // 10. gaze follows the cursor and the head turns the same way
  await page.mouse.move(405, 300)
  await wait(500)
  const right = await page.evaluate(() => window.pet.faceDir())
  await page.mouse.move(15, 300)
  await wait(500)
  const left = await page.evaluate(() => window.pet.faceDir())
  assert(right.x > left.x + 0.2, `gaze should swing with the cursor (${right.x} vs ${left.x})`)

  // 11. dance clip and return to idle
  const beforeDance = await page.evaluate(() => window.pet.faceDir())
  await page.evaluate(() => window.pet.do('dance'))
  await wait(900)
  current = await state()
  assert(current.gesture, 'dance should run')
  await hideUi()
  await shot('08-dance')
  await showUi()
  await waitForIdlePose()
  const afterDance = await page.evaluate(() => window.pet.faceDir())
  assert(Math.abs(afterDance.x - beforeDance.x) < 0.2, 'dance should settle back to the idle pose')

  // 12. menu: right click, then pick a gesture
  const chest = await centreOf('body')
  await page.mouse.click(chest.x, chest.y, { button: 'right' })
  await wait(180)
  assert(await page.locator('#menu').isVisible(), 'right click should open the menu')
  await shot('09-menu')
  await page.getByRole('menuitem', { name: '跳个舞' }).click()
  await wait(300)
  current = await state()
  assert(current.gesture, 'menu should start the dance')
  await waitForIdlePose()

  // 13. every settings row must actually do something. A missing identifier in
  // the save path used to throw here and leave the toggle dead; the harness
  // turns that into a pageerror, so clicking one row of each shape is enough.
  await page.mouse.click(chest.x, chest.y, { button: 'right' })
  await wait(180)
  await page.getByRole('menuitem', { name: '声音' }).click()
  await wait(200)
  let stored = await page.evaluate(() => JSON.parse(localStorage.getItem('deepseek-pet') || '{}'))
  assert.equal(stored.voice, false, 'the sound row should switch off and be saved, got ' + JSON.stringify(stored))
  await page.mouse.click(chest.x, chest.y, { button: 'right' })
  await wait(180)
  await page.getByRole('menuitem', { name: '声音' }).click()
  await wait(200)
  stored = await page.evaluate(() => JSON.parse(localStorage.getItem('deepseek-pet') || '{}'))
  assert.equal(stored.voice, true, 'the sound row should switch back on, got ' + JSON.stringify(stored))
  await page.mouse.click(chest.x, chest.y, { button: 'right' })
  await wait(180)
  await page.getByRole('menuitem', { name: '视线跟随' }).click()
  await wait(220)
  stored = await page.evaluate(() => JSON.parse(localStorage.getItem('deepseek-pet') || '{}'))
  assert.equal(stored.follow, false, 'the follow row should switch off and be saved, got ' + JSON.stringify(stored))

  // 14. hover tells you what is under the cursor before you click
  const headZone = await centreOf('head')
  await page.mouse.move(headZone.x, headZone.y, { steps: 4 })
  await page
    .waitForFunction(() => window.pet.state().pointer.label === '摸摸头', null, { timeout: 2500 })
    .catch(() => {})
  current = await state()
  assert(current.pointer.on, 'hover ring should appear over a zone')
  assert.equal(current.pointer.zone, 'head')
  assert.equal(current.pointer.label, '摸摸头')
  assert(current.pointer.tint.includes('77, 107, 254'), `the ring should take the zone tint, got ${current.pointer.tint}`)
  await hideUi()
  await shot('11-hover-head')
  await showUi()
  // Nudging the mouse must not postpone the label: the dwell is measured from
  // entering the zone, which is what used to keep it hidden during a slow move.
  for (let i = 0; i < 8; i++) {
    await page.mouse.move(headZone.x + (i % 2 ? 2 : -2), headZone.y, { steps: 1 })
    await wait(65)
  }
  current = await state()
  assert(current.pointer.on, 'the ring should survive small movements inside the zone')
  assert.equal(current.pointer.label, '摸摸头', 'the label should stay up while the pointer keeps moving')
  await page.mouse.move(10, 600, { steps: 4 })
  await wait(300)
  current = await state()
  assert(!current.pointer.on, 'hover ring should disappear off the character')

  // 14b. pointerdown answers immediately, before the 620 ms hold decision
  const pressPoint = await centreOf('head')
  await page.mouse.move(pressPoint.x, pressPoint.y)
  await wait(140)
  await page.mouse.down()
  await wait(45)
  current = await state()
  assert(current.pointer.pressed, 'pointerdown should shrink the ring at once')
  assert(current.fx.ripples >= 1, 'pointerdown should leave a ripple at the contact point')
  await page.mouse.up()
  await wait(240)
  current = await state()
  assert.equal(current.gesture?.key, 'pat', 'a short press is still a tap')
  await hideUi()
  await shot('12-tap-head')
  await showUi()
  await waitForIdlePose()

  // 15. holding is a different interaction from tapping
  await page.mouse.move(headZone.x, headZone.y)
  await page.mouse.down()
  await wait(300)
  await hideUi()
  await shot('13-charge-head')
  await showUi()
  await page
    .waitForFunction(() => window.pet.state().pointer.ready, null, { timeout: 3000 })
    .catch(() => {})
  current = await state()
  assert(current.pointer.charge, 'holding should fill the charge ring')
  assert(current.pointer.ready, 'a completed charge should arm the release')
  assert.equal(current.pointer.label, '松开就好')
  await hideUi()
  await shot('14-ready-head')
  await showUi()
  await page.mouse.up()
  await wait(160)
  current = await state()
  assert.equal(current.gesture?.key, 'headpatLong', 'holding the head should be a long headpat')
  await waitForIdlePose()

  // 16. repeated taps must not restart the animation from frame zero
  await page.mouse.click(headZone.x, headZone.y)
  await wait(260)
  const firstTap = (await state()).gesture?.t ?? 0
  await page.mouse.click(headZone.x, headZone.y)
  await page.mouse.click(headZone.x, headZone.y)
  await wait(240)
  current = await state()
  assert.equal(current.gesture?.key, 'pat')
  assert(current.gesture.t > firstTap, 'repeated taps must keep the timeline running')
  assert.equal(current.combo, 3)
  assert(await page.evaluate(async () => {
    const { LINES } = await import('/renderer/actions.js')
    return LINES.combo.includes(document.querySelector('#bubble span').textContent)
  }), 'a combo should display just one line')
  assert.equal(current.expression, 'pout', 'the third repeat should complain')
  assert.equal(current.fx.combo, '够了啦 ×3', 'the third repeat should escalate the contact badge')
  await hideUi()
  await shot('15-combo-head')
  await showUi()
  await waitForIdlePose()

  // 17. a double click dances, and it replaces the first tap instead of
  //     replaying it from the start
  await page.mouse.dblclick(headZone.x, headZone.y)
  await wait(380)
  current = await state()
  assert.equal(current.gesture?.key, 'dance', 'double click should dance')
  await waitForIdlePose()

  // 18. a small wobble is still a click, not a carry
  const bodyZone = await centreOf('body')
  await page.mouse.move(bodyZone.x, bodyZone.y)
  await page.mouse.down()
  await page.mouse.move(bodyZone.x + 8, bodyZone.y + 3, { steps: 3 })
  current = await state()
  assert(!current.carrying, 'an 8px wobble should stay a click')
  await page.mouse.move(bodyZone.x + 22, bodyZone.y + 8, { steps: 3 })
  current = await state()
  assert(current.carrying, 'a real drag should carry her')
  await page.mouse.up()
  await wait(320)
  await waitForIdlePose()

  // 19. each new zone has its own reaction
  for (const [zone, key] of [
    ['curl', 'curl'],
    ['fin', 'fin'],
    ['face', 'face'],
    ['cheek', 'cheek'],
    ['skirt', 'skirt'],
    ['leg', 'leg'],
  ]) {
    const point = await centreOf(zone)
    assert(point, `zone ${zone} not reachable`)
    await page.mouse.click(point.x, point.y)
    await wait(300)
    current = await state()
    assert.equal(current.gesture?.key, key, `${zone} should trigger ${key}`)
    await waitForIdlePose()
  }

  // 19b. long presses have distinct actions for the skirt, leg and body
  for (const [zone, key] of [
    ['skirt', 'skirtHold'],
    ['leg', 'legHold'],
    ['body', 'hug'],
  ]) {
    const point = await centreOf(zone)
    assert(point, `zone ${zone} not reachable for a hold`)
    await page.mouse.move(point.x, point.y)
    await page.mouse.down()
    await wait(700)
    current = await state()
    assert(current.pointer.ready, `holding ${zone} should arm the release`)
    await page.mouse.up()
    await wait(170)
    current = await state()
    assert.equal(current.gesture?.key, key, `holding ${zone} should trigger ${key}`)
    if (zone === 'skirt') {
      await hideUi()
      await shot('16-hold-skirt')
      await showUi()
    }
    await waitForIdlePose()
  }

  // 19c. the touched side answers: the near foot lifts, the far one stays down
  const nearLegPoint = await centreOf('leg')
  const hipsX = (await page.evaluate(() => window.pet.project('Hips'))).x
  const beforeFeet = await page.evaluate(() => ({ l: window.pet.bone('FootL').y, r: window.pet.bone('FootR').y }))
  await page.mouse.click(nearLegPoint.x, nearLegPoint.y)
  await wait(320)
  const afterFeet = await page.evaluate(() => ({ l: window.pet.bone('FootL').y, r: window.pet.bone('FootR').y }))
  const nearFoot = nearLegPoint.x > hipsX ? 'l' : 'r'
  const farFoot = nearFoot === 'l' ? 'r' : 'l'
  assert(
    afterFeet[nearFoot] > beforeFeet[nearFoot] + 0.03,
    `the touched foot should lift (${beforeFeet[nearFoot].toFixed(3)} -> ${afterFeet[nearFoot].toFixed(3)})`,
  )
  assert(
    afterFeet[farFoot] < beforeFeet[farFoot] + 0.03,
    `the other foot should stay planted (${beforeFeet[farFoot].toFixed(3)} -> ${afterFeet[farFoot].toFixed(3)})`,
  )
  await hideUi()
  await shot('17-leg-side')
  await showUi()
  await waitForIdlePose()

  // 20. the skirt centre turns her around, and the exposed tail is a real zone
  const turnPoint = await centreOf('tailTurn')
  await page.mouse.click(turnPoint.x, turnPoint.y)
  await wait(800)
  current = await state()
  assert.equal(current.gesture?.key, 'tailTurn')
  assert(Math.abs(current.turn) > 0.5, `touching the skirt centre should turn her (${current.turn})`)
  const exposed = await centreOf('tail')
  assert(exposed, 'the tail should be reachable while she is turned')
  await page.mouse.click(exposed.x, exposed.y)
  await wait(300)
  current = await state()
  assert.equal(current.gesture?.key, 'tail', 'the exposed tail should react as the tail')
  await waitForIdlePose()
  await wait(600)
  assert(Math.abs((await state()).turn) < 0.25, 'she should turn back afterwards')

  // 13. the skirt must stay clear of the boots, using the room's own solver
  assert(await page.evaluate(() => !!window.pet.rig.skirtSolver), 'the shared skirt solver should load from src/game')
  await page.evaluate(() => {
    const rig = window.pet.rig
    const mesh = rig.meshes.find((m) => m.name === 'Body')
    const { position, skinIndex, skinWeight } = mesh.geometry.attributes
    const index = mesh.geometry.index.array
    const skeleton = mesh.skeleton.bones
    const part = new Uint8Array(position.count)
    for (let i = 0; i < position.count; i++) {
      let best = -1
      let weight = -1
      for (let k = 0; k < 4; k++) {
        const w = skinWeight.getComponent(i, k)
        if (w > weight) {
          weight = w
          best = skinIndex.getComponent(i, k)
        }
      }
      const bone = skeleton[best]?.name || ''
      part[i] = /^(Skirt|Hem)/.test(bone) ? 1 : /^(Thigh|Shin|Foot|Toe)/.test(bone) ? 2 : 0
    }
    const skirt = []
    const legs = []
    for (let i = 0; i < index.length; i += 3) {
      const a = part[index[i]]
      if (a === 1 && part[index[i + 1]] === 1 && part[index[i + 2]] === 1) skirt.push(index[i], index[i + 1], index[i + 2])
      else if (a === 2 && part[index[i + 1]] === 2 && part[index[i + 2]] === 2) legs.push(index[i], index[i + 1], index[i + 2])
    }
    const V = rig.bone('Hips').position.constructor
    const CELL = 0.035
    const world = (i, out) => {
      mesh.getVertexPosition(i, out)
      return out.applyMatrix4(mesh.matrixWorld)
    }
    const v0 = new V(), v1 = new V(), v2 = new V(), u0 = new V(), u1 = new V(), u2 = new V()
    const e1 = new V(), e2 = new V(), n1 = new V(), n2 = new V(), dir = new V()
    function triTri(a0, a1, a2, b0, b1, b2) {
      e1.subVectors(a1, a0)
      e2.subVectors(a2, a0)
      n1.crossVectors(e1, e2)
      const da0 = n1.dot(b0) - n1.dot(a0)
      const da1 = n1.dot(b1) - n1.dot(a0)
      const da2 = n1.dot(b2) - n1.dot(a0)
      if ((da0 > 0 && da1 > 0 && da2 > 0) || (da0 < 0 && da1 < 0 && da2 < 0)) return false
      e1.subVectors(b1, b0)
      e2.subVectors(b2, b0)
      n2.crossVectors(e1, e2)
      const db0 = n2.dot(a0) - n2.dot(b0)
      const db1 = n2.dot(a1) - n2.dot(b0)
      const db2 = n2.dot(a2) - n2.dot(b0)
      if ((db0 > 0 && db1 > 0 && db2 > 0) || (db0 < 0 && db1 < 0 && db2 < 0)) return false
      dir.crossVectors(n1, n2)
      const pa = [dir.dot(a0), dir.dot(a1), dir.dot(a2)]
      const pb = [dir.dot(b0), dir.dot(b1), dir.dot(b2)]
      return (
        Math.max(Math.min(...pa), Math.min(...pb)) <= Math.min(Math.max(...pa), Math.max(...pb))
      )
    }
    window.__skirtHits = () => {
      mesh.updateMatrixWorld(true)
      const grid = new Map()
      const legTris = []
      for (let i = 0; i < legs.length; i += 3) {
        world(legs[i], v0)
        world(legs[i + 1], v1)
        world(legs[i + 2], v2)
        const id = legTris.length
        legTris.push([v0.clone(), v1.clone(), v2.clone()])
        const lo = [
          Math.floor(Math.min(v0.x, v1.x, v2.x) / CELL),
          Math.floor(Math.min(v0.y, v1.y, v2.y) / CELL),
          Math.floor(Math.min(v0.z, v1.z, v2.z) / CELL),
        ]
        const hi = [
          Math.floor(Math.max(v0.x, v1.x, v2.x) / CELL),
          Math.floor(Math.max(v0.y, v1.y, v2.y) / CELL),
          Math.floor(Math.max(v0.z, v1.z, v2.z) / CELL),
        ]
        for (let x = lo[0]; x <= hi[0]; x++)
          for (let y = lo[1]; y <= hi[1]; y++)
            for (let z = lo[2]; z <= hi[2]; z++) {
              const key = x + ',' + y + ',' + z
              const list = grid.get(key)
              if (list) list.push(id)
              else grid.set(key, [id])
            }
      }
      let hits = 0
      for (let i = 0; i < skirt.length; i += 3) {
        world(skirt[i], v0)
        world(skirt[i + 1], v1)
        world(skirt[i + 2], v2)
        const lo = [
          Math.floor(Math.min(v0.x, v1.x, v2.x) / CELL),
          Math.floor(Math.min(v0.y, v1.y, v2.y) / CELL),
          Math.floor(Math.min(v0.z, v1.z, v2.z) / CELL),
        ]
        const hi = [
          Math.floor(Math.max(v0.x, v1.x, v2.x) / CELL),
          Math.floor(Math.max(v0.y, v1.y, v2.y) / CELL),
          Math.floor(Math.max(v0.z, v1.z, v2.z) / CELL),
        ]
        const tried = new Set()
        let found = false
        for (let x = lo[0]; x <= hi[0] && !found; x++)
          for (let y = lo[1]; y <= hi[1] && !found; y++)
            for (let z = lo[2]; z <= hi[2] && !found; z++) {
              const list = grid.get(x + ',' + y + ',' + z)
              if (!list) continue
              for (const id of list) {
                if (tried.has(id)) continue
                tried.add(id)
                const t = legTris[id]
                if (triTri(v0, v1, v2, t[0], t[1], t[2])) {
                  found = true
                  hits++
                  break
                }
              }
            }
      }
      return hits
    }
  })

  await page.evaluate(() => window.pet.stopVoice?.())
  await waitForIdlePose()
  const skirtIdle = await page.evaluate(() => window.__skirtHits())
  assert.equal(skirtIdle, 0, 'idle should keep the boots clear of the skirt')

  const legPoint = await centreOf('leg')
  await page.mouse.click(legPoint.x, legPoint.y)
  await wait(300)
  const skirtLeg = await page.evaluate(() => window.__skirtHits())
  assert.equal(skirtLeg, 0, 'raising a leg must not push the boot through the skirt')
  // Prove the check is sensitive: without the solver the same pose clips. The
  // stub needs a frame or two before the mixer rewrites the cloth.
  await page.evaluate(() => {
    window.__savedSolver = window.pet.rig.skirtSolver
    window.pet.rig.skirtSolver = () => {}
  })
  await wait(200)
  const skirtLegStub = await page.evaluate(() => window.__skirtHits())
  await page.evaluate(() => {
    window.pet.rig.skirtSolver = window.__savedSolver
  })
  assert(skirtLegStub > 0, 'the skirt check should fail without the solver (got ' + skirtLegStub + ')')
  await waitForIdlePose()

  // 13. sleep and wake
  await page.evaluate(() => window.pet.do('sleep'))
  await wait(1600)
  current = await state()
  assert(current.sleeping, 'she should be asleep')
  assert(current.blink > 0.5, 'eyes should be closed while asleep')
  await hideUi()
  await shot('10-sleep')
  await showUi()
  await page.mouse.click(chest.x, chest.y)
  await wait(300)
  current = await state()
  assert(!current.sleeping, 'a click should wake her')
  await wait(1600)

  // 21. hover offers a chat bubble; its side follows the window, and the panel
  //     talks through the pet server to the room's agent envelope.
  await waitForIdlePose()
  await page.waitForFunction(() => !window.pet.state().bubble, null, { timeout: 4000 }).catch(() => {})
  await page.evaluate(() =>
    window.pet.layout({
      bounds: { x: 40, y: 120, width: 420, height: 620 },
      workArea: { x: 0, y: 0, width: 1440, height: 900 },
    }),
  )
  const chatHead = await centreOf('head')
  await page.mouse.move(chatHead.x, chatHead.y, { steps: 4 })
  await page
    .waitForFunction(() => !document.getElementById('chat-affordance').hidden, null, { timeout: 5000 })
    .catch(() => {})
  let affordance = await page.evaluate(() => {
    const node = document.getElementById('chat-affordance')
    return node.hidden ? null : { side: node.dataset.side, rect: node.getBoundingClientRect().toJSON() }
  })
  assert(affordance, 'hovering her for a moment should offer a chat bubble')
  assert.equal(affordance.side, 'right', 'on the left half of the desktop the bubble belongs on her right')
  await hideUi()
  await shot('18-chat-bubble')
  await showUi()

  await page.evaluate(() =>
    window.pet.layout({
      bounds: { x: 1020, y: 120, width: 420, height: 620 },
      workArea: { x: 0, y: 0, width: 1440, height: 900 },
    }),
  )
  await wait(90)
  affordance = await page.evaluate(() => {
    const node = document.getElementById('chat-affordance')
    return { side: node.dataset.side, rect: node.getBoundingClientRect().toJSON() }
  })
  assert.equal(affordance.side, 'left', 'near the right edge the bubble flips to her left')
  await hideUi()
  await shot('18b-chat-bubble-left')
  await showUi()

  await page.mouse.click(affordance.rect.x + affordance.rect.width / 2, affordance.rect.y + affordance.rect.height / 2)
  await wait(240)
  current = await state()
  assert.equal(current.chat.open, true, 'clicking the bubble should open the chat panel')
  assert(await page.locator('#chat').isVisible())
  assert.equal(await page.evaluate(() => document.activeElement?.id), 'chat-input', 'the panel should focus its input')
  await hideUi()
  await shot('19-chat-open')
  await showUi()

  await page.fill('#chat-input', '今天有点累')
  await page.press('#chat-input', 'Enter')
  await page
    .waitForFunction(
      () => document.querySelector('#chat-log .msg.mate:not(.typing)')?.textContent.includes('摸鱼'),
      null,
      { timeout: 5000 },
    )
    .catch(() => {})
  await page.waitForFunction(() => window.pet.state().chat.thinking === false, null, { timeout: 3000 }).catch(() => {})
  current = await state()
  assert.equal(current.chat.open, true)
  assert.equal(current.chat.thinking, false)
  assert.equal(current.gesture, null, 'chatting should not start a body gesture')
  assert.equal(current.bubble, false, 'the chat reply must not raise the old speech bubble')
  assert.equal(current.expression, 'smile', 'a soft mood should map to a smile')
  assert(await page.evaluate(() => window.pet.rig.speech.active), 'the reply should still be spoken')
  assert.equal(room.last.body.text, '今天有点累')
  assert.equal(room.last.body.voice, false)
  const replyText = await page.locator('#chat-log .msg.mate:not(.typing)').last().textContent()
  assert(replyText.includes('摸鱼'), 'the streamed reply should be in the transcript: ' + replyText)
  await hideUi()
  await shot('20-chat-reply')
  await showUi()

  // A busy room is a message in the panel, never a silent failure.
  await page.route('**/api/chat', (route) =>
    route.fulfill({
      status: 200,
      headers: { 'Content-Type': 'application/x-ndjson; charset=utf-8' },
      body: JSON.stringify({ error: 'busy' }) + '\n',
    }),
  )
  await page.fill('#chat-input', '在吗')
  await page.press('#chat-input', 'Enter')
  await page
    .waitForFunction(
      () => [...document.querySelectorAll('#chat-log .msg.system')].some((node) => node.textContent.includes('上一句')),
      null,
      { timeout: 3000 },
    )
    .catch(() => {})
  current = await state()
  assert.equal(current.chat.open, true, 'an error must not close the panel')
  assert.equal(current.chat.error, 'busy')
  await page.unroute('**/api/chat')

  await page.keyboard.press('Escape')
  await wait(220)
  current = await state()
  assert.equal(current.chat.open, false, 'Escape should close the chat')
  assert(!(await page.locator('#chat').isVisible()))
  await page.mouse.move(20, 600, { steps: 3 })
  await wait(320)
  assert(!(await state()).affordance, 'the offer should disappear with the chat')

  // The native window grows with the preference. It must not zoom the camera again.
  await page.setViewportSize({ width: 525, height: 775 })
  await page.addInitScript(() => {
    window.deepseekPet = {
      readConfig: async () => ({ scale: 1.25, voice: false }),
      hover() {}, onCommand(callback) { window.command = callback },
    }
  })
  await page.reload()
  await page.waitForFunction(() => window.pet?.ready)
  await waitForIdlePose()
  await hideUi()
  const large = await bbox(await page.screenshot({ omitBackground: true }))
  assert(large.minY > 0 && large.maxY < large.info.height - 1, 'large window crops the model')
  for (const follow of [false, true]) {
    assert.equal(await page.evaluate(follow => {
      window.command({ type: 'config', config: { follow } })
      return window.pet.config.follow
    }, follow), follow)
  }
  assert.deepEqual(errors, [])
  await writeFile(
    `${out}/report.json`,
    JSON.stringify(
      {
        info,
        framing: { idleBox: { ...idleBox, info: undefined } },
        zones: coverage.zones.length,
        gestures: coverage.gestures.length,
        chat: { side: affordance.side, reply: replyText },
        errors,
      },
      null,
      2,
    ),
  )
  console.log(
    '桌宠自检通过：模型、取景、11 个热区与动作覆盖、悬停标签与暖色、按下即时反馈、按住蓄力与就绪、松开波纹、贴点爱心、左右侧反应、连点升阶、腾空无影与挣扎、落地回弹、眨眼静音、拖拽、双击跳舞、转身露尾巴、裙摆不穿腿、设置项落盘、表情、视线、菜单、睡眠、悬停聊天气泡左右翻转、聊天窗口流式回复与语音',
  )
  console.log(
    JSON.stringify({
      bones: info.bones,
      clips: info.clips.length,
      targets: info.targets.length,
      zones: coverage.zones.length,
      gestures: coverage.gestures.length,
      framing: [idleBox.minY, idleBox.maxY],
    }),
  )
} finally {
  await browser.close()
  await server.close()
  await room.close()
}
