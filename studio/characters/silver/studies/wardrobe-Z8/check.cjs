const {chromium}=require('playwright'),assert=require('node:assert/strict')
const {pathToFileURL}=require('node:url')
;(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true})
 try{
  const page=await browser.newPage()
  await page.goto(pathToFileURL(process.argv[2]).href)
  for(const w of [1280,390]){
    await page.setViewportSize({width:w,height:820})
    for(const tab of await page.locator('button').all()){
      await tab.click()
      const images=page.locator('section:visible img')
      assert.equal(await images.count(),2)
      assert(await images.evaluateAll(list=>list.every(i=>i.naturalWidth>400)))
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
      if((await tab.textContent())==='半身' && w===1280)await page.screenshot({path:'pair.png'})
      await images.first().click()
      await images.first().click()
    }
    console.log('Passed all views at',w)
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
