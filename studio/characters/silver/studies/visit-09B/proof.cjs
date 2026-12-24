const { chromium }=require('playwright')
const { pathToFileURL }=require('node:url')
const assert=require('node:assert/strict')
;(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true})
 try{
  const page=await browser.newPage({viewport:{width:1000,height:720}})
  await page.goto(pathToFileURL(process.argv[2]).href)
  for(const w of [1000,390]){
   await page.setViewportSize({width:w,height:720})
   for(const f of [61,100,88]){
    await page.click('[data-pose="'+f+'"]')
    const visible=page.locator('#pose'+f+' img:visible')
    assert.equal(await visible.count(),2)
    assert(await visible.evaluateAll(els=>els.every(el=>el.naturalWidth>=599)))
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
    if(w===1000&&f===88)await page.locator('section:visible').screenshot({path:process.argv[3]})
   }
  }
  console.log('Passed three poses at both widths')
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
