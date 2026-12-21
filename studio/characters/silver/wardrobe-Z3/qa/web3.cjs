const {chromium}=require('playwright-core'),fs=require('fs'),assert=require('node:assert/strict');
(async()=>{const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME,args:['--enable-unsafe-metal','--use-angle=swiftshader']});
try{const p=await browser.newPage({viewport:{width:1340,height:940}});let errors=[];
p.on('pageerror',e=>{console.error(e);errors.push(e.message)});
p.on('response',r=>{if(!r.ok())console.error(r.url())});
p.on('console',m=>{if(m.type()==='error')console.log(m.text())});

const click=(id,k='')=>p.click('#'+id+(k?' button[data-k="'+k+'"]':''));
const ready=()=>p.waitForFunction(()=>document.querySelector('#load').hidden);
await p.goto(process.argv[2]+'?v=Z3&angle=waist&part=waist&view=live');await ready();
await p.screenshot({path:'qa/web-Z3.png'});
for(const k of ['panel','lapel','epaulet','cravat','badge','cuffs','harness','belt','metal','tassels','chain','locks']){
 await click('unit_'+k);await click('unit_'+k);
}
await p.selectOption('#isolate','waistSet');await ready();await p.screenshot({path:'qa/web-pieces.png'});
await click('allpieces');await click('angles','seam');await ready();await p.screenshot({path:'qa/web-seam.png'});
await click('unit_locks');await p.screenshot({path:'qa/web-shoulder.png'});await click('unit_locks');
await click('demo');await click('pause');await click('step');
const text=()=>p.locator('#phase').textContent(); const now=await text();
assert(now.includes('暂停'));await p.waitForTimeout(250);assert.equal(await text(),now);await click('step');assert.notEqual(now,await text());
await click('pause');await click('reset');await click('drop');await click('reset');await click('slow');
await click('angles','report');await ready();
await click('arm');await ready();await p.screenshot({path:'qa/arm-web.png'});
await click('toggle');await ready();assert((await p.locator('#badge').textContent()).startsWith('Z2 '));
await click('arm');await ready();
await click('toggle');await ready();
for(const id of ['solo','clay','relight','restore','gust','reset','backwind','reset','demo','reset'])await click(id);
await p.selectOption('#part','full');await ready();await click('gust');await click('reset');
for(const mode of ['compare']){
 await click('modes',mode);
 const keys=await p.locator('#angles button').evaluateAll(ns=>ns.map(n=>n.dataset.k));
 assert.equal(keys.length,38);
 for(const k of keys){
  await click('angles',k);await p.evaluate(()=>document.querySelector('#plate').decode());
  assert((await p.locator('#plate').getAttribute('src')).endsWith('-'+k+'.png'));

 }
 console.log(mode,keys.length)
}
await click('modes','compare'); await click('angles','front');await click('rating','pass');await click('angles','quarter');
assert.equal(await p.getAttribute('#rating [data-k=todo]','aria-pressed'),'true');
await p.screenshot({path:'qa/web-compare.png'});
await click('modes','live');await ready();await click("angles","waist");await ready();await p.setViewportSize({width:390,height:844});await p.waitForTimeout(300);
await p.screenshot({path:'qa/narrow.png'});assert((await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth))<2);
assert.deepEqual(errors,[]);console.log('PASS')}finally{await browser.close()}})().catch(e=>{console.error(e);process.exitCode=1})




