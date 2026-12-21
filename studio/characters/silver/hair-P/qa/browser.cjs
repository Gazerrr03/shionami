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
    return {trials:testScene.children.filter(o=>o.visible&&o.name?.startsWith("H ·")).map(o=>o.name),flags,counts,heads,hair,skeletons:[...skeletons],yaw:document.querySelector('#yaw').textContent,calls:window.testRenderer?.info.render.calls};
  });
  const choose=p=>page.selectOption('#part',p);
  const pick=(k,v)=>page.click('#'+k+' [data-v="'+v+'"]');
  await page.goto(root+'?view=3d&angle=back&part=fall&v=P',{waitUntil:'load'});await ready();
  const n=require('../review/build.json').layers, total=n.flow+n.coif+n.bangs;
  const first=await read();console.log('start',first.counts,first.yaw,first.skeletons.length);
  assert.equal(first.heads.length,39);assert.equal(first.skeletons.length,1);assert.match(first.yaw,/180°.+0°/);
  assert.equal(first.hair.length,total);await snap('web');
  assert(await page.isVisible('#lightPanel'));
  await page.uncheck('#reflection');
  assert(await page.locator('#keyLight').isDisabled());
  await page.check('#reflection');
  await pick('version','O');const old=await read();
  assert.equal(old.trials.length,0);assert.equal(old.hair.length,total);assert.equal(old.yaw,first.yaw);
  assert(await page.isVisible('#tier'));assert(await page.isVisible('#windLabel'));
  await page.uncheck('#hair');assert.equal((await read()).trials.length,0);assert.equal((await read()).hair.length,0);
  await page.check('#hair');await page.click('#space canvas');await page.keyboard.press('Space');assert.deepEqual((await read()).heads,first.heads);
  for(const [k,key] of [['dress','wear'],['cape','cape'],['tails','tails'],['hair','flow']]){
    await page.uncheck('#'+k);
    const s=await read();
    assert(!s.counts[key]);
    if(k==='dress')assert.equal(s.counts.base,1);
    if(k!=='hair')assert.deepEqual(s.hair,first.hair);
    await page.check('#'+k);
  }
  await choose('loose');const only=await read();
  assert.equal(only.heads.length,0);assert.equal(only.hair.length,total);assert(!only.counts.hands&&!only.counts.core);
  for(const [k,num] of [['minus',72],['details',15],['rear',47],['roots',15],['core',15],['fine',23],['front',6],['ear',6],['tips',3],['all',total]]){
    await page.selectOption('#tier',k);const r=await read();console.log(k,r.hair.length);assert.equal(r.hair.length,num);
    if(k==='rear')await snap('web-rear');
  }
  await page.check('#clay');await snap('web-clay');await page.uncheck('#clay');
  await choose('fall');
  const motion=await page.evaluate(async()=>{
    const {makeMotion}=await import('./physics.js');
    const group=testScene.children.find(o=>o.visible&&o.getObjectsByProperty('isSkinnedMesh',true).length>100);
    const a=[];
    group.traverse(o=>{if(o.userData.guide){
        const pos=o.geometry.attributes.position.array;
        a.push({id:o.userData.guide,ref:pos.slice(),pos});
    }});
    const m=makeMotion(group);
    let root=0,tip=0,reset=0,all=0;
    const sample=()=>{
      for(const {ref,pos} of a)for(let i=0;i<ref.length;i+=3){
        const r=Math.max(Math.abs(pos[i]-ref[i]),Math.abs(pos[i+1]-ref[i+1]),Math.abs(pos[i+2]-ref[i+2]));
        all=Math.max(r,all);
        if(ref[i+1]>=.866)root=Math.max(root,r);
        if(ref[i+1]<.40)tip=Math.max(tip,r);
      }
    };
    for(let i=0;i<240;i++){
      if(i===60)m.push();
      m.advance(1/60);
      if(i%4===3)sample();
    }
    m.reset();
    for(const {ref,pos} of a)for(let i=0;i<ref.length;i++)reset=Math.max(reset,Math.abs(ref[i]-pos[i]));
    return {guides:a.length,root,tip,reset,all,frames:240,samples:60};
  });
  console.log('wind',motion);assert.equal(motion.guides,59);assert.equal(motion.reset,0);assert.equal(motion.root,0);assert(motion.tip>.001&&motion.all<.05);
  fs.writeFileSync('review/wind.json',JSON.stringify(motion,null,2));
  await page.click('#push');assert(await page.isChecked('#wind'));await page.waitForTimeout(400);await snap('web-wind');
  await page.uncheck('#wind');await choose('head');await pick('angle','left');await snap('web-left');
  await pick('angle','quarter');await snap('web-quarter');
  await page.selectOption('#tier','minus');await snap('web-minus');await page.selectOption('#tier','all');
  await choose('seam');await pick('angle','front');await snap('web-seam');
  await pick('version','O');await snap('web-seam-O');await pick('version','P');
  await page.check('#clay');await snap('web-seam-clay');await page.uncheck('#clay');
  for(const k of ['above52','peak','diveR','diveL','other','minus30','highL','above','over','minus60','side','highR','minus45'])await pick('angle',k);
  await choose('crown');await pick('angle','front');await snap('web-crown');
  await pick('tabs','split');await pick('angle','back');
  await page.evaluate(async()=>{for(const img of document.querySelectorAll('#split img'))await img.decode()});
  assert.deepEqual(await page.evaluate(()=>[document.querySelector('#proof img').naturalWidth,document.querySelector('#proof img').naturalHeight]),[2286,2072]);
  await snap('web-pair');await page.click('#allArt');await page.click('#half');await page.click('#allRender');
  await pick('version','O');await pick('version','P');
  for(const k of ['focus','surface','roots','turn','sides','geometry','clayview','pilot','fall','tip','hair','match','look','angles']){
    await pick('tabs',k);await page.evaluate(()=>document.querySelector('#image').decode());
  }
  await pick('tabs','3d');await choose('head');await pick('angle','quarter');
  await page.setViewportSize({width:390,height:844});await page.waitForTimeout(500);await snap('web-small');
  const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth);console.log('overflow',overflow);
  assert(overflow<=1);assert.deepEqual(errors,[]);assert.equal(requests.length,3);
  console.log('Verified O and P, 4 switches, isolated tiers, wind, comparison controls, sheets and mobile viewport');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})










