// Stand in the fish market with the shipped rig. Project the palm into
// the actual player camera and click through the normal canvas listeners.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { preview } from './server.mjs'
import { observe } from './watch.mjs'

const home = await preview({secure:false,graphics:true})
let browser
try {
  const args = [...home.args,'--mute-audio','--deny-permission-prompts']
  if (process.platform === 'darwin' || process.argv.includes('--software'))
    args.push('--use-angle=swiftshader','--enable-unsafe-swiftshader')
  browser = await chromium.launch({channel:'chrome',args})
  const page = await browser.newPage({viewport:{width:720,height:520}})
  await observe(page)
  const events = [], errors = []
  page.setDefaultTimeout(90000)
  page.on('pageerror',e=>errors.push(e.message))
  page.on('request',r=>{
    if (r.url().endsWith('/api/event')) events.push(r.postDataJSON().name)
  })
  await page.route('**/api/state',async r=>r.fulfill({
    json:{...await (await home.call('state')).json(),chineseVoice:false,speech:false},
  }))
  await page.goto(home.local+'/?town=1&vista=1&quality=pc&view=fish')
  await page.locator('.streetView[data-partner]').waitFor()
  await page.locator('.talkInput:enabled').waitFor({state:'attached'})
  await page.evaluate(()=>{
    const previous = renderer.render
    renderer.render = function(scene,camera,...args) {
      if (camera.isPerspectiveCamera && scene.getObjectByName('Face')) window.cam = camera
      return previous.call(this,scene,camera,...args)
    }
    const bone = part('Face').skeleton.bones.find(b=>b.name==='HandR')
    window.palm = () => {
      const world = bone.localToWorld(bone.position.clone().set(0,.054,0))
      const pt = world.clone().project(cam)
      return {x:(pt.x+1)*innerWidth/2, y:(1-pt.y)*innerHeight/2,
        height:world.y-cam.position.y, distance:world.distanceTo(cam.position)}
    }
  })
  const click = async () => {
    const {x,y} = await page.evaluate(()=>palm())
    assert.ok(x>0 && x<720 && y>0 && y<520)
    await page.mouse.click(x,y)
  }
  const select = name => page.getByRole('button',{name,exact:true}).click()
  // This first ray also exercises the change of skin bounds between poses.
  await page.waitForFunction(()=>window.cam && palm().height < -.6)
  await click()
  await select('打开腕表')
  await select('同行')
  await select('来击个掌')
  await page.waitForFunction(()=>palm().height > -.14 && palm().distance < 1)
  assert.ok(!events.includes('hand'))
  const once = page.waitForRequest(r=>r.url().endsWith('/api/event') && r.postDataJSON().name==='hand')
  await click()
  await once
  await click()
  await page.waitForTimeout(400)
  assert.deepEqual(events.filter(e=>e==='hand'),['hand'])
  assert.deepEqual(errors,[])
  console.log('Fish market, idle hand silent, invited high five once, immediate repeat silent')
} finally {
  await browser?.close()
  await home.close()
}
