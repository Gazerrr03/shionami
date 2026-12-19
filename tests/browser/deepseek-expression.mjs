// Production renderer and API. Named drafts are rehearsed only on request.
import { chromium } from 'playwright-core'
import { preview } from './server.mjs'
import { observe } from './watch.mjs'
import assert from 'node:assert/strict'
import { mkdir,writeFile } from 'node:fs/promises'

const out=process.argv[2] ?? '.work/deepseek-chat'
await mkdir(out,{recursive:true})
const home=await preview({secure:false,graphics:true})
const browser=await chromium.launch({channel:'chrome',headless:true,args:home.args})
try {
  const page=await browser.newPage({viewport:{width:1366,height:820}})
  const errors=[]
  page.setDefaultTimeout(15000)
  await observe(page)
  page.on('pageerror',error=>errors.push(error.message))
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,500))})
  await page.goto(home.local)
  await page.waitForSelector('#hud:visible')
  await page.waitForFunction(()=>window.part('Face') && !!window.part('Wake5'))
  if (await page.isVisible('#stop')) await page.click('#stop')
  if (await page.getAttribute('#speaker','aria-pressed') !== 'true') await page.click('#speaker')
  await page.evaluate(()=>{
    const face=window.part('Face'), bones=face.skeleton.bones
    const line=window.part('Head_|_Line') ?? window.part('Head | Line')
    const slots=Object.entries(line.morphTargetDictionary)
    const bone=n=>bones.find(b=>b.name===n)
    const key=n=>face.morphTargetInfluences[face.morphTargetDictionary[n]]
    window.stats={bones:bones.length,outline:slots.length,drift:0,lids:0,blush:0,curl:0,fin:0}
    const curl=bone('Curl').quaternion.clone(),fin=bone('FinL').quaternion.clone()
    function capture() {
      const s=window.stats
      for (const [name,i] of slots) s.drift=Math.max(s.drift,Math.abs(key(name)-line.morphTargetInfluences[i]))
      s.lids=Math.max(s.lids,key('Lid.Soft.L'))
      s.blush=Math.max(s.blush,key('Blush'))
      s.curl=Math.max(s.curl,curl.angleTo(bone('Curl').quaternion))
      s.fin=Math.max(s.fin,fin.angleTo(bone('FinL').quaternion))
      s.now=key('Lid.Soft.L')
      s.wide=key('Lid.Wide.L')
      s.hold=key('Lip.Pinch')
      s.slip=key('Lip.Slip.L')
      s.release=key('Lid.Happy.L')
      s.smile=key('Lip.Smile.R')
      requestAnimationFrame(capture)
    }
    capture()
  })
  const tell=async text=>{
    await page.fill('#message',text)
    await page.keyboard.press('Enter')
  }
  await tell('试演害羞表情')
  await page.waitForFunction(()=>window.stats.now>.24,null,{timeout:4500})
  await page.screenshot({path:out+'/Today.png'})
  // A blink also closes the lids. Wait for the whole accent and the
  // cross-reaction cooldown, measured on the game's clamped frame clock.
  await page.evaluate(()=>new Promise(done=>{
    let t=0,previous=performance.now()
    function tick(now) {
      t+=Math.min(50,now-previous)
      previous=now
      if(t>=1800)done()
      else requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
  }))
  const first=await page.evaluate(()=>window.stats)
  assert.equal(first.bones,111)
  assert(first.lids>.3 && first.blush>.35 && first.fin>.05 && first.curl>.04)
  await tell('试演被记住表情')
  await page.waitForFunction(()=>window.stats.wide>.26,null,{timeout:4500})
  await page.click('#stop')
  await page.waitForFunction(()=>window.stats.wide<.001,null,{timeout:1800})
  // Graphics-only preview goes through the caption onset and the actual GLB.
  await tell('试演忍笑表情')
  await page.waitForFunction(()=>window.stats.hold>.9 && window.stats.smile<.01)
  await page.waitForFunction(()=>window.stats.hold===0 && window.stats.slip>.9)
  await page.waitForFunction(()=>window.stats.release>.45 && window.stats.slip===0 && window.stats.smile>.9)
  const last=await page.evaluate(()=>window.stats)
  assert.equal(last.outline,32)
  assert.equal(last.drift,0)
  assert.deepEqual(errors,[])
  const report={first,last,errors}
  console.log(report)
  await writeFile(out+'/browser.json',JSON.stringify(report,null,2))
} finally {
  await browser.close()
  await home.close()
}
