const {chromium}=require('playwright')
const {pathToFileURL}=require('node:url')
const assert=require('node:assert/strict')
;(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true})
 try {
  const page=await browser.newPage()
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('request',r=>{if(r.url().startsWith('http')) errors.push(r.url())})
  page.setDefaultTimeout(5000)
  await page.goto(pathToFileURL(process.argv[2]).href)
  for(const [width,height] of [[1280,840],[390,844]]){
   await page.setViewportSize({width,height})
   for(let i=0;i<5;i++){
    await page.locator('#markers g').nth(i).click()
    await page.evaluate(()=>document.querySelector('#hero').decode())
    assert.deepEqual(await page.evaluate(()=>[document.querySelector('#hero').naturalWidth,document.documentElement.scrollWidth]),[1536,width])
    assert.equal(await page.locator('nav button').nth(i).getAttribute('aria-pressed'),'true')
    assert(await page.evaluate(()=>document.getElementById('save').href===document.getElementById('hero').src))
    if(!i) await page.screenshot({path:'page-'+width+'.jpg',fullPage:true})
   }
   await page.click('#next')
   await page.click('#main')
   await page.keyboard.press('ArrowLeft')
   assert.equal(await page.locator('h2').innerText(),'抬头看花')
   await page.keyboard.press('Escape')
   assert(!await page.locator('dialog').isVisible())
   await page.locator('nav button').nth(1).click()
   await page.click('#back')
   assert.equal(await page.locator('h2').innerText(),'推门见雪')
  }
  assert.deepEqual(errors,[])
  console.log('5 cameras, floor plan, keyboard, full view and offline assets verified.')
 } finally {await browser.close()}
})()
