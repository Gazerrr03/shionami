const {chromium}=require('playwright'), {pathToFileURL}=require('url'),assert=require('node:assert/strict');
(async()=>{const b=await chromium.launch({channel:'chrome',headless:true});try{
const p=await b.newPage({viewport:{width:1120,height:855}}),errors=[]
p.on('pageerror',e=>errors.push(e.message));await p.goto(pathToFileURL('../../outputs/白银-08A5-陪你长大.html').href)
const wait=()=>p.waitForFunction(()=>pl.readyState>0&&pl.duration>0)
await wait();await p.screenshot({path:'desktop.jpg'})
await p.click('#go');await p.waitForFunction(()=>pl.currentTime>.1);await p.click('#speed')
await p.evaluate(()=>pl.currentTime=pl.duration-.08);await p.waitForFunction(()=>index===1&&pl.currentTime>.1)
for(let i=0;i<8;i++){await p.locator('nav button').nth(i).click();await wait();console.log(i,await p.locator('.track').count())}
for(let j=0;j<38;j++){
 await p.evaluate(j=>choose(j,false),j);await wait()
 assert(await p.evaluate(()=>Math.abs(pl.duration-queue[index].end+queue[index].start)<.2))
}
await p.setViewportSize({width:390,height:844});await p.locator('nav button').nth(1).click()
await p.click('#next');await p.click('#go');await p.screenshot({path:'phone.jpg'});assert(await p.evaluate(()=>document.documentElement.scrollWidth<=390))
assert.deepEqual(errors,[])
console.log('OK')
}finally{await b.close()}})()
