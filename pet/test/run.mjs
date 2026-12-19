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
import { faceTargets } from '../../src/game/deepseek-face.ts'
import { createPetServer } from '../server.mjs'

const out = '.work/pet-test'
await mkdir(out, { recursive: true })

const server = await createPetServer()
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
  assert.equal(info.targets.length, 46)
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
  assert.equal(outline.length, 32)
  assert.equal(outline.find(([name]) => name === 'Lip.Pinch')[1], .75 * .25)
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
  await clickZone('head')
  await wait(420)
  let current = await state()
  assert(current.gesture, 'pat should start a gesture')
  assert.equal(current.expression, 'happy')
  assert(current.bubble, 'a line should be spoken')
  const hearts = await page.locator('.heart').count()
  assert(hearts > 0, 'pat should spawn hearts')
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
  await shot('05-drag')
  await page.mouse.up()
  await page.waitForFunction(() => window.pet.rig.holder.scale.y < 0.99, null, { timeout: 1500 })
  await wait(280)
  current = await state()
  assert(!current.carrying, 'drop should release the carry')
  assert(current.gesture, 'landing should react')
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
  await wait(440)
  current = await state()
  assert(current.pointer.on, 'hover ring should appear over a zone')
  assert.equal(current.pointer.zone, 'head')
  assert.equal(current.pointer.label, '摸摸头')
  await page.mouse.move(10, 600, { steps: 4 })
  await wait(240)
  current = await state()
  assert(!current.pointer.on, 'hover ring should disappear off the character')

  // 15. holding is a different interaction from tapping
  await page.mouse.move(headZone.x, headZone.y)
  await page.mouse.down()
  await wait(780)
  current = await state()
  assert(current.pointer.charge, 'holding should fill the charge ring')
  await page.mouse.up()
  await wait(160)
  current = await state()
  assert.equal(current.gesture?.key, 'headpatLong', 'holding the head should be a long headpat')
  await waitForIdlePose()
  for (const [zone, key] of [['leg', 'leg'], ['skirt', 'skirt'], ['body', 'hug']]) {
    await clickZone(zone, { delay: 780 })
    assert.equal((await state()).gesture?.key, key, 'hold ' + zone)
    await waitForIdlePose()
  }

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
    JSON.stringify({ info, framing: { idleBox: { ...idleBox, info: undefined } }, errors }, null, 2),
  )
  console.log(
    '桌宠自检通过：模型、取景、11 个热区、单击/长按/拖拽、连点不锁帧、双击跳舞、指针环与蓄力环、转身露尾巴、裙摆不穿腿、设置项落盘、表情、视线、菜单、睡眠',
  )
  console.log(JSON.stringify({ bones: info.bones, clips: info.clips.length, targets: info.targets.length, framing: [idleBox.minY, idleBox.maxY] }))
} finally {
  await browser.close()
  await server.close()
}
