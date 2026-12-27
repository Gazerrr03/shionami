// Production assets + disposable save. Only add a test *start view* at a
// walkable spot. All meshes, occupancy, ray queries and actions are real.
import assert from 'node:assert/strict'
import { readFileSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { chromium } from 'playwright-core'
import { cityWalk } from '../../studio/engine/city-walk.mjs'
import { seating } from '../../studio/engine/city-cinema.mjs'
import { preview } from './server.mjs'
import { emulate } from './xr.mjs'
import { observe } from './watch.mjs'

const file = name => JSON.parse(readFileSync('.work/kaze/town/'+name+'.json'))
const world = file('world'), walk = cityWalk(world,file('navigation')), seats = seating(world)
const view = { id:'bench-check', label:'座位测试' }
let bench
for (const seat of seats.seats) {
  if (seat.record[0] !== 'prop/bench') continue
  const x = seat.x+1.5*Math.sin(seat.a), z = -seat.y+1.5*Math.cos(seat.a)
  const h = walk.ground(x,z,seat.floor)
  if (h == null || Math.abs(h-seat.floor) > .03 || walk.obstruction(x,h,z)) continue
  const at = [x,h,z]
  if (seats.near(at,seat.record) !== seat) continue
  view.position = at
  view.target = [seat.x,h+1.61,-seat.y]
  bench = seat
  break
}
assert.ok(bench)
world.views.push(view)
const home = await preview({secure:false,graphics:true})
const out = 'output/playwright/kazemachi-point'
mkdirSync(out,{recursive:true})
let browser
try {
  const args = [...home.args,'--mute-audio']
  const voice = process.argv.includes('--voice')
  if (voice) {
    // Real local speech recognition, isolated fallback replies, no source mic.
    const {synthesize,wav} = await import('../../server/speech.mjs')
    const {sampleRate,samples} = await synthesize('我们现在在哪里呀？')
    const padded = new Float32Array(samples.length+sampleRate*9)
    padded.set(samples,sampleRate*2)
    const wave = resolve(mkdtempSync('.work/bench-audio-'),'check.wav')
    writeFileSync(wave,wav({sampleRate,samples:padded}))
    args.push('--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream',
      '--use-file-for-fake-audio-capture='+wave+'%noloop')
  } else args.push('--deny-permission-prompts')
  if (process.platform === 'darwin' || process.argv.includes('--software')) args.push('--use-angle=swiftshader','--enable-unsafe-swiftshader')
  browser = await chromium.launch({ channel:'chrome', args })
  const page = await browser.newPage({viewport:{width:820,height:530}})
  page.setDefaultTimeout(90000)
  // A failed PC cache check must be visible even if the raw town exists.
  await page.route('**/api/town/now.json', r=>r.fulfill({json:{}}), {times:1})
  await page.goto(home.local+'/?town=1&vista=1&quality=pc')
  await page.getByText('缺少当前版本的 VR 缓存',{exact:false}).waitFor()
  assert.equal(await page.locator('canvas.streetView').count(),0)
  const errors = []
  page.on('pageerror',e=>{ console.error(e.message); errors.push(e.message) })
  page.on('console',m=>{ if (m.type()==='error') errors.push(m.text().slice(0,150)) })
  const xr = await emulate(page,true)
  await observe(page)
  await page.route('**/api/town/world.json', r=>r.fulfill({json:world}))
  await page.goto(home.local+'/?town=1&vista=1&quality=pc&view='+view.id)
  const screen = page.locator('.streetView')
  await page.locator('.streetView[data-partner]').waitFor()
  await page.locator('.talkInput:enabled').waitFor({state:'attached'})
  await page.evaluate(()=>{window.chatInput = document.querySelector('.talkInput')})
  assert.equal(await screen.getAttribute('data-quality'),'pc')
  assert.equal(await screen.getAttribute('data-renderer'),'vista')
  assert.equal(await screen.getAttribute('data-avatar-faces'),null)
  assert.match(await page.getByRole('button',{name:'进入 VR'}).innerText(),/PC 原精度/)
  const standing = await screen.getAttribute('data-feet')
  console.log('PCVR desktop, full companion, bench',bench.record[9],standing)
  await page.evaluate(()=>{
    device.position.set(0,1.61,0)
    device.controllers.left.position.set(-.35,1,-.25)
    device.controllers.left.quaternion.set(0,1,0,0)
    window.aim = (angle=-.53) => {
      const ctrl = device.controllers.right
      ctrl.position.set(.09,1.18,-.22)
      ctrl.quaternion.set(Math.sin(angle/2),0,0,Math.cos(angle/2))
    }
    aim()
    window.buttonVisible = ()=>part('Town action')?.parent.visible
  })
  await page.locator('.townDock button[aria-label="进入 VR"]').click()
  await page.waitForFunction(()=>window.session && watch().eyes===2)
  await xr.frames(3)
  // Meeting the companion changes the initial heading. Aim through the
  // resulting tracking transform just like a player turning towards the seat.
  await page.evaluate(target=>{
    const rig = part('WristProjection').parent
    const local = point=>rig.worldToLocal(rig.position.clone().fromArray(point))
    const at = (device,v) => {
      const {x,y,z}=v.sub(device.position)
      const a=Math.atan2(-x,-z)/2, b=Math.atan2(y,Math.hypot(x,z))/2
      device.quaternion.set(Math.cos(a)*Math.sin(b),Math.sin(a)*Math.cos(b),
        -Math.sin(a)*Math.sin(b),Math.cos(a)*Math.cos(b))
    }
    at(device,local(target))
    window.pointAt = point=>at(device.controllers.right,local(point))
    window.seat = target
    pointAt(seat)
  },[bench.x,bench.floor+.5*bench.record[7],-bench.y])
  await xr.frames(4)
  await page.waitForFunction(()=>buttonVisible(),null,{ timeout:20000 })
  const shot = label=>page.screenshot({path:out+'/'+label+'.jpg',quality:92})
  await shot('bench')
  // Squeeze on this bench, move off it and release. Do not sit by mistake.
  await page.evaluate(()=>device.controllers.right.updateButtonValue('trigger',1))
  await xr.frames(3)
  await page.evaluate(()=>aim(.45))
  await page.waitForFunction(()=>!buttonVisible())
  await page.evaluate(()=>device.controllers.right.updateButtonValue('trigger',0))
  await xr.frames(3)
  assert.equal(await screen.getAttribute('data-feet'),standing)
  await page.evaluate(()=>pointAt(seat))
  await page.waitForFunction(()=>buttonVisible())
  await page.evaluate(()=>pointAt(part('Town action').position.toArray()))
  await xr.frames(2)
  await xr.trigger()
  await page.waitForFunction(start=>document.querySelector('.streetView').dataset.feet!==start,standing)
  await page.waitForFunction(()=>buttonVisible())
  const sat = (await screen.getAttribute('data-feet')).split(',').map(Number)
  assert.ok(Math.hypot(...sat.map((v,i)=>v-bench.position[i])) < .003,JSON.stringify(sat))
  assert.ok(await page.evaluate(()=>buttonVisible()))
  assert.ok(await screen.getAttribute('data-partner'))
  assert.ok(await page.evaluate(()=>chatInput.isConnected && !chatInput.disabled))
  const heading = await page.evaluate(()=>{
    const cam=renderer.xr.getCamera().cameras[0].matrixWorld.elements
    return Math.atan2(cam[10],-cam[8])
  })
  assert.ok(Math.cos(heading-bench.a+Math.PI/2)>.99)
  await shot('seated')
  if (voice) {
    const talk = page.waitForRequest(r=>r.url().endsWith('/api/talk'),{timeout:50000})
    for (const value of [1,0]) {
      await page.evaluate(v=>device.controllers.right.updateButtonValue('a-button',v),value)
      await xr.frames(2)
    }
    const turn=(await talk).postDataJSON()
    assert.ok(turn.voice && turn.town && turn.seated)
    assert.match(turn.text,/我们|现在|哪里/)
    console.log('A button, simulated microphone, local Chinese ASR, seated town context OK')
  }
  for (const value of [1,0]) {
    await page.evaluate(v=>device.controllers.right.updateButtonValue('b-button',v),value)
    await xr.frames(2)
  }
  await page.waitForFunction(start=>document.querySelector('.streetView').dataset.feet===start,standing)
  assert.equal(await screen.getAttribute('data-feet'),standing)
  const stats = JSON.parse(await screen.getAttribute('data-xr-report'))
  assert.match(stats.mode,/^(stereo|multiview)$/)
  assert.match(stats.size,/^\d+×\d+$/)
  if (stats.hz) assert.ok(stats.missed <= Math.ceil(stats.hz*stats.elapsed/1000))
  console.log('Simulated WebXR',stats)
  assert.deepEqual(errors,[])
  console.log('Off-target cancel, sit at selected bench and return to approach OK')
} finally {
  await browser?.close()
  await home.close()
}
