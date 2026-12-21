const {chromium}=require('playwright-core'),fs=require('fs'),assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME,args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']});
 const p=await browser.newPage({viewport:{width:1220,height:910}}),url=process.argv[2],errors=[];
 p.setDefaultTimeout(48000);
 p.on('pageerror',e=>{console.error(e);errors.push(String(e))});p.on('response',r=>{if(!r.ok()){console.error(r.url());errors.push(r.url())}});p.on('console',m=>{if(m.type()==='error'){console.error(m.text());errors.push(m.text())}});
 const click=(id,k='')=>p.click('#'+id+(k?' button[data-k="'+k+'"]':''));
 const ready=()=>p.waitForFunction(()=>document.querySelector('#load').hidden);
 const snap=name=>p.screenshot({path:'qa/web-'+name+'.png'});
 try{
 await p.goto(url+'?v=V&angle=front&part=head');await ready();await snap('front');console.log('front');
 await click('angles','quarter');await ready();await click('toggle');await ready();
 assert((await p.locator('#badge').textContent()).startsWith('P'));await click('toggle');await ready();console.log('toggle');
 await click('look');await p.mouse.move(762,501);await click('blink');await click('auto');await click('demo');await p.waitForTimeout(640);await click('reset');
 await p.selectOption('#part','full');await ready();await click('gust');await snap('gust');await click('reset');
 for(const id of ['dress','hair','cape','tails'])await click(id);await snap('fit');await click('restore');
 for(const id of ['Q','R','S','T','U','V']){await click('stages',id);await ready();await snap(id);console.log('loaded',id)}
 await click('modes','compare');
 for(const id of ['Q','R','S','T','U','V','Wind']){
  if(id==='Wind')await click('modes','wind');else await click('stages',id);
  const keys=await p.locator('#angles button').evaluateAll(ns=>ns.map(n=>n.dataset.k));
  for(const k of keys){
    await click('angles',k);await p.evaluate(()=>document.querySelector('#plate').decode());
    await p.waitForFunction(()=>!document.getElementById('finding').hidden);assert((await p.locator('#plate').getAttribute('src')).endsWith(id+'-'+k+'.png'));
  }console.log(id,keys.length)
 }
 await click('stages','Q');await click('angles','front');await click('rating','pass');await click('angles','quarter');
 assert.equal(await p.getAttribute('#rating [data-k=todo]','aria-pressed'),'true');await click('prev');
 assert.equal(await p.getAttribute('#rating [data-k=pass]','aria-pressed'),'true');await snap('compare');
 await click('modes','live');await ready();await click('stages','V');await ready();
 await p.setViewportSize({width:390,height:844});await p.waitForTimeout(480);await snap('mobile');
 assert((await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth))<2);
 assert.deepStrictEqual(errors,[]);console.log('PASS');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
