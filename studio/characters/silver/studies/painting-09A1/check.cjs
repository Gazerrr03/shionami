const { chromium } = require('playwright')
const { pathToFileURL } = require('node:url')
const assert = require('node:assert/strict')
;(async()=>{
  const browser=await chromium.launch({channel:'chrome',headless:true})
  try {
    const page=await browser.newPage()
    const errors=[]
    page.on('pageerror',e=>errors.push(String(e)))
    page.on('request',r=>{if(/^https?:/.test(r.url())) errors.push(r.url())})
    page.setDefaultTimeout(7000)
    await page.goto(pathToFileURL(process.argv[2]).href)
    const video=page.locator('video')
    await page.waitForFunction(()=>document.querySelector('video').readyState>0)
    assert(Math.abs(await video.evaluate(el=>el.duration)-120/18)<.05)
    for(const width of [1280,390]){
      await page.setViewportSize({width,height:840})
      const choose=i=>page.locator('nav button').nth(i).click()
      const layout=async()=>assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
      await choose(0)
      await layout()
      await page.click('#speed')
      for(const frame of [1,22,59,78,98]){
        await page.click('[data-f="'+frame+'"]')
        await page.waitForFunction(f=>{
          const el=document.querySelector('video')
          return !el.paused&&el.readyState>=2&&el.currentTime>=(f-1)/18&&!el.seeking
        },frame)
      }
      await video.evaluate(v=>v.pause())
      await page.screenshot({path:'page-'+width+'.jpg',fullPage:true})
      await choose(1)
      assert(await video.evaluate(el=>el.paused))
      assert.equal(await page.locator('figure img').count(),3)
      await layout()
      await choose(2)
      for(const i of [0,1]){
        await page.locator('#flowers button').nth(i).click()
        await page.locator('#room').evaluate(e=>e.decode())
        assert.equal(await page.locator('#room').evaluate(e=>e.naturalWidth),i?1152:1536)
        await layout()
      }
    }
    assert.deepEqual(errors,[])
    console.log('OK: movie, chapters, lighting and room comparison on desktop and mobile')
  } finally {await browser.close()}
})()
