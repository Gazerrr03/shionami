const {chromium}=require('playwright'),{pathToFileURL}=require('node:url'),assert=require('node:assert/strict')
;(async()=>{
  const browser=await chromium.launch({channel:'chrome',headless:true})
  try {
    const p=await browser.newPage({viewport:{width:1080,height:845}}),errors=[]
    p.on('pageerror',e=>errors.push(String(e)))
    p.setDefaultTimeout(5500)
    const checkWidth=async()=>assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
    const mode=async key=>p.locator('button[data-mode='+key+']').click()
    const shot=async name=>p.screenshot({path:name+'.jpg',fullPage:true})
    await p.goto(pathToFileURL('../../outputs/白银-08C2-白银提督.html').href)
    await p.waitForSelector('.reply')
    assert.equal(await p.getAttribute('body','data-mode'),'admiral')
    assert.equal(await p.innerText('nav [aria-pressed=true]'),'交锋')
    await shot('desk')
    await p.click('#voice')
    await p.waitForFunction(()=>document.querySelector('#player').currentTime>.1)
    await p.locator('#refs button').first().click()
    await p.waitForFunction(()=>document.querySelector('#recording').currentTime>.1)
    assert(await p.evaluate(()=>document.querySelector('#player').paused))
    await p.check('#auto')
    await p.evaluate(()=>{const a=document.querySelector('#recording');a.currentTime=a.duration-.15})
    await p.waitForFunction(()=>document.querySelector('#clipName').textContent.startsWith('02')&&document.querySelector('#recording').currentTime>.03)
    await p.uncheck('#auto')
    await p.setViewportSize({width:390,height:844})
    await checkWidth()
    await shot('mobile')
    for(const [i,n] of [24,4,4,6,6,4].entries()){
      await p.locator('#filters button').nth(i).click()
      assert.equal(await p.locator('#clips button').count(),n)
      await checkWidth()
    }
    await p.locator('#filters button').first().click()
    for(let i=0;i<24;i++){
      await p.locator('#clips button').nth(i).evaluate(b=>b.click())
      await p.waitForFunction(()=>{const a=document.querySelector('#recording');return a.readyState>=2&&!a.paused&&a.duration>1})
      assert((await p.innerText('#clipName')).startsWith(String(i+1).padStart(2,'0')))
    }
    await mode('guardian')
    assert(await p.evaluate(()=>[...document.querySelectorAll('audio')].every(a=>a.paused)&&!document.querySelector('#library').open))
    await p.click('#next')
    assert.equal(await p.locator('.reply').count(),2)
    await p.click('#voice')
    await p.waitForFunction(()=>document.querySelector('#player').currentTime>.1)
    await p.reload()
    await p.waitForSelector('.reply')
    assert.equal(await p.getAttribute('body','data-mode'),'guardian')
    await p.click('#compare')
    assert.equal(await p.locator('nav button').count(),10)
    for(let i=0;i<10;i++){
      await p.locator('nav button').nth(i).evaluate(b=>b.click())
      await p.locator('#next').evaluate(b=>b.click())
      for(const [key,name] of Object.entries({partner:'恋人',admiral:'白银提督',guardian:'长辈'})){
        await p.locator('button[data-mode='+key+']').evaluate(b=>b.click())
        assert.equal(await p.locator('.reply').count(),6)
        await checkWidth()
        assert((await p.locator('.label').first().innerText()).includes(name))
      }
    }
    assert.deepEqual(errors,[])
    console.log('OK: 24 clips, autoplay, mode change, reload, 30 comparisons')
  } finally {await browser.close()}
})()
