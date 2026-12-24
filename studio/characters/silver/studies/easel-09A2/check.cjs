const {chromium}=require('playwright')
const {pathToFileURL}=require('node:url')
const assert=require('node:assert/strict')
;(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true})
 try{
  const page=await browser.newPage()
  const errors=[]
  page.setDefaultTimeout(8000)
  page.on('pageerror',e=>errors.push(String(e)))
  page.on('request',r=>{if(/^https?:/.test(r.url())) errors.push(r.url())})
  await page.goto(pathToFileURL(process.argv[2]).href)
  await page.waitForFunction(()=>[...document.querySelectorAll('video')].every(v=>v.readyState>=2))
  const clips=page.locator('video')
  const durations=await clips.evaluateAll(vs=>vs.map(v=>Math.round(v.duration*18)))
  assert.deepEqual(durations,[108,120])
  await page.waitForFunction(()=>!document.querySelector('video').paused)
  for(const width of [1280,390]){
   await page.setViewportSize({width,height:844})
   for(const mode of [0,1,2]){
    await page.click('[data-mode="'+mode+'"]')
    assert.equal(await page.locator('video:visible').count(),mode===2?2:1)
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
    for(const b of await page.locator('#marks button').all()){
     const f=Number(await b.getAttribute('data-f'))
     await b.click()
     await page.waitForFunction(()=>[...document.querySelectorAll('video')].every(v=>v.paused&&!v.seeking))
     assert.equal(await page.locator('input').inputValue(),String(f-1))
     await page.keyboard.press('ArrowRight')
     assert.equal(await page.locator('input').inputValue(),String(f))
    }
   }
   await page.click('[data-f="60"]')
   await page.waitForFunction(()=>[...document.querySelectorAll('video')].every(v=>!v.seeking))
   await page.screenshot({path:'review-'+width+'.png',fullPage:true})
   await page.click('#speed')
   await page.click('#play')
   await page.waitForFunction(()=>[...document.querySelectorAll('video')].every(v=>!v.paused&&v.currentTime>3.6))
   const [a,b]=await clips.evaluateAll(vs=>vs.map(v=>v.currentTime/v.duration))
   assert(Math.abs(a-b)<.025)
   await page.click('#play')
   await page.locator('input').evaluate(el=>{el.value=106;el.dispatchEvent(new Event('input'))})
   await page.click('#play')
   await page.waitForFunction(()=>[...document.querySelectorAll('video')].every(v=>!v.paused&&v.currentTime<1))
   console.log('PASS',width)
  }
  assert.deepEqual(errors,[])
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
