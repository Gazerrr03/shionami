const {chromium}=require('playwright'),{pathToFileURL}=require('url'),assert=require('node:assert/strict')
;(async()=>{const b=await chromium.launch({channel:'chrome',headless:true});try{
 const p=await b.newPage({viewport:{width:1240,height:865}}),errors=[]
 p.on('pageerror',e=>errors.push(String(e)))
 await p.goto(pathToFileURL('../../outputs/白银-08B2-表情与日常.html').href)
 await p.waitForFunction(()=>v.readyState>=2)
 await p.locator('.cue').nth(1).click()
 await p.waitForFunction(()=>!v.seeking)
 await p.screenshot({path:'compare.jpg'})
 await p.click('#toggle')
 await p.waitForFunction(()=>v.currentTime>3.23)
 for(const mode of ['base','full','both']){
   await p.click('[data-mode='+mode+']')
   assert(await p.evaluate(()=>!v.paused&&v.currentTime>3.2))
 }
 for(let j=0;j<4;j++){
  await p.locator('.shot').nth(j).click()
  await p.waitForFunction(j=>at===j&&v.readyState>=2&&v.currentTime>.1,j)
  let d=await p.evaluate(()=>[v.duration,v.videoWidth,v.videoHeight,document.querySelector('nav').hidden])
  console.log(j,d);assert.equal(d[1],j===0?1440:720);assert.equal(d[2],816);assert.equal(d[3],j>0)
  await p.locator('.cue').last().click();await p.waitForFunction(()=>!v.seeking)
  let u=await p.evaluate(()=>v.currentTime)
  await p.click('#next');await p.waitForFunction(()=>!v.seeking)
  assert(Math.abs((await p.evaluate(()=>v.currentTime))-u-1/30)<.003)
 }
 for(const id of ['mute','loop','rate'])await p.click('#'+id)
 assert(await p.evaluate(()=>v.muted&&v.loop&&v.playbackRate===.5))
 await p.click('#loop');await p.setViewportSize({width:390,height:844})
 await p.screenshot({path:'mobile.jpg'});assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
 await p.locator('.shot').nth(1).click();await p.waitForFunction(()=>v.readyState>=2&&at===1&&v.currentTime>.1)
 await p.evaluate(()=>v.currentTime=v.duration-.16);await p.waitForFunction(()=>at===2&&v.currentTime>.2&&!v.paused)
 assert.deepEqual(errors,[]);console.log("OK")
}finally{await b.close()}})().catch(e=>{console.error(e);process.exit(1)})
