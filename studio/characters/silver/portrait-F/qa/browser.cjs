// Usage: node qa/browser.cjs http://127.0.0.1:PORT/ (with playwright-core available)
const { chromium }=require('playwright-core');
const assert=require('node:assert/strict');
const fs=require('node:fs');
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME,args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']});
 try{
  const page=await browser.newPage({viewport:{width:1080,height:865},deviceScaleFactor:1});
  page.setDefaultTimeout(46000);
  const errors=[],requests=[];
  page.on('pageerror',e=>(console.error(e.message),errors.push(e.message)));
  page.on('console',m=>{if(m.type()==='error')(console.error(m.text()),errors.push(m.text()))});
  page.on('response',r=>{if(!r.ok())errors.push(r.url());if(r.url().endsWith('.glb'))requests.push(r.url())});
  await page.addInitScript(()=>{
    window.__THREE_DEVTOOLS__=new EventTarget();
    window.__THREE_DEVTOOLS__.addEventListener('observe',ev=>{
      if(ev.detail.isScene)window.testScene=ev.detail;
      if(ev.detail.isWebGLRenderer)window.testRenderer=ev.detail;
    });
  });
  const root=process.argv[2];
  const snap=name=>page.screenshot({path:'qa/'+name+'.png',animations:'disabled'});
  const btn=n=>page.getByRole('button',{name:n,exact:true}).click();
  const ready=()=>page.waitForFunction(()=>document.querySelector('#loading').hidden);
  const ids=['hair','dress','cape','tails'];
  const read=()=>page.evaluate(()=>{
    const counts={},skeletons=new Set(),heads=[],hair=[];
    const flags=Array.from(document.querySelectorAll('#layers input'),i=>i.checked?1:0);
    testScene.traverseVisible(o=>{
      if(o.userData.part){
        const k=o.userData.part;counts[k]=(counts[k]||0)+1;
        if(k==='head')heads.push(o.uuid);
        if(['coif','bangs','flow'].includes(k))hair.push(o.uuid);
      }
      if(o.isSkinnedMesh)skeletons.add(o.skeleton.uuid);
    });
    return {flags,counts,heads,hair,skeletons:[...skeletons],yaw:document.querySelector('#yaw').textContent,calls:window.testRenderer?.info.render.calls};
  });
  const choose=p=>page.selectOption('#part',p);
  const pick=(k,v)=>page.click('#'+k+' [data-v="'+v+'"]');
  await page.goto(root+'?view=3d&angle=quarter&part=head&v=F',{waitUntil:'load'});await ready();
  const n=require('../review/build.json').layers, total=n.flow+n.coif+n.bangs;const first=await read();console.log('start',first.counts,first.yaw,first.skeletons.length);
  assert.equal(first.heads.length,39);assert.equal(first.skeletons.length,1);assert.match(first.yaw,/30°.+0°/);
  assert.equal(first.hair.length,total);await snap('web');
  assert(await page.isVisible('#lightPanel'));
  const light=async value=>page.locator('#keyLight').evaluate((el,value)=>{el.value=value;el.dispatchEvent(new Event('input'))},value);
  await page.uncheck('#reflection');
  assert(await page.locator('#keyLight').isDisabled());
  await snap('web-no-reflection');
  await page.check('#reflection');
  assert(await page.locator('#keyLight').isEnabled());
  await light(135);await snap('web-right');await light(-45);
  assert.equal((await read()).yaw,first.yaw);
  await pick('version','E'); const old=await read();assert.equal(old.yaw,first.yaw);assert.equal(old.heads.length,39);assert.notDeepEqual(first.heads,old.heads);await snap('web-E');assert.equal(old.hair.length,115);assert(await page.isVisible('#lightPanel'));
  await page.keyboard.press('Space');assert.deepEqual((await read()).heads,first.heads);
  await choose('look');await pick('angle','top');assert.match((await read()).yaw,/24°.+18°/);
  await snap('web-top');
  await page.click('#dress');const fit=await read();assert.deepEqual(fit.hair,first.hair);
  assert.equal(fit.counts.base,1);assert.ok(!fit.counts.wear);assert.equal(fit.skeletons.length,1);
  await page.click('#cape');await page.click('#tails');assert.ok(!(await read()).counts.cape && !(await read()).counts.tails);
  await page.click('#hair');assert.equal((await read()).hair.length,0);
  await choose('locks');assert.equal((await read()).hair.length,total);assert.equal((await read()).heads.length,0);
  await choose('collar');const collar=await read();console.log('collar',collar.counts);
  assert.equal(collar.hair.length,0);assert.equal(collar.heads.length,0);assert.ok(collar.counts.wear);await snap('web-collar');
  await choose('fringe');assert.equal((await read()).hair.length,n.bangs);
  await choose('clear');const face=await read();assert.deepEqual(face.counts,{head:39});
  await pick('angle','left');await snap('web-face');
  await choose('eyes');await pick('angle','front');await snap('web-eye');
  await choose('whole');for(const k of ['hair','dress','cape','tails','wind'])await page.check('#'+k);
  await page.waitForTimeout(300);await page.uncheck('#wind');await page.check('#bones');await page.uncheck('#bones');
  await choose('head');await pick('angle','check');
  const r=await page.locator('#space canvas').boundingBox();const x=r.x+r.width*.5,y=r.y+r.height*.5;
  await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x+48,y+32,{steps:3});await page.mouse.up();
  const moved=(await read()).yaw;assert.doesNotMatch(moved,/45°.+ 0°/);
  await pick('version','E');assert.equal((await read()).yaw,moved);console.log('same selection',moved);
  await pick('version','F');await btn('复位');assert.match((await read()).yaw,/45°.+ 0°/);
  for(const k of ['match','quarter','texture','look','silver','angles','hair']){
    await pick('tabs',k);await page.locator('#image').evaluate(im=>im.decode());
    if(k==='quarter')await snap('web-plate');
  }
  await pick('tabs','split');
  await page.locator('#proof img').evaluate(im=>im.decode());await snap('web-slide');
  await pick('angle','left');await pick('version','E');await btn('只看原画');assert.equal(await page.inputValue('#shift'),'100');
  await btn('只看模型');assert.equal(await page.inputValue('#shift'),'0');
  await btn('居中');
  const f=await page.locator('#reveal').boundingBox();
  await page.mouse.move(f.x+f.width*.5, f.y+75);await page.mouse.down();await page.mouse.move(f.x+.31*f.width,f.y+75,{steps:3});await page.mouse.up();
  assert.ok(Math.abs(await page.inputValue('#shift')-31)<1);
  await snap('web-slide2');await pick('version','F');await pick('tabs','3d');await pick('angle','front');await page.setViewportSize({width:390,height:844});await page.waitForTimeout(400);
  await snap('web-small');
  await pick('tabs','split');await snap('web-slide-small');await pick('tabs','3d');
  const sz=await page.evaluate(()=>[innerWidth,document.body.scrollWidth,document.documentElement.scrollWidth]);
  console.log('mobile',sz,requests.length,errors);assert.equal(sz[0],sz[2]);
  assert.equal(errors.length,0); assert.equal(requests.length,3);
  console.log('OK');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});



