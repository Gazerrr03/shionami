// Usage: node qa/browser.cjs http://127.0.0.1:PORT/ (with playwright-core available)
const { chromium }=require('playwright-core');
const assert=require('node:assert/strict');
const fs=require('node:fs');
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME,args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']});
 try{
  const page=await browser.newPage({viewport:{width:1080,height:865},deviceScaleFactor:1});
  page.setDefaultTimeout(25000);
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
  const stats=[];
  await page.goto(root+'?view=3d&angle=check',{waitUntil:'load'});await ready();
  const first=await read();
  console.log('Initial state',first.counts,first.flags,first.yaw,first.calls,first.skeletons);
  assert.deepEqual(first.flags,[1,1,1,1]);assert.equal(first.hair.length,114);
  assert.equal(first.skeletons.length,1);
  await snap('webdress');
  await btn('正面');await snap('webfrontB');
  await btn('胸饰');await snap('webdetail');await page.locator('#ink').uncheck();await snap('webdetail-plain');await page.locator('#ink').check();await btn('身体 A');
  const baseA=await read();
  assert.equal(baseA.hair.length,77);assert.deepEqual(baseA.flags,first.flags);
  await snap('webdetailA');
  await btn('细化 B');await btn('全身');await btn('背面');await snap('webback');
  await page.evaluate(()=>{
    window.sample=[];
    testScene.traverseVisible(o=>{
      const part=o.userData.part||o.parent?.userData.part;
      if(o.isMesh)sample.push({part,geo:o.geometry,pos:o.geometry.attributes.position.array.slice()});
    });
    window.diff=()=>{
      const moves={};let pins=0;
      for(const {part,geo,pos} of sample){
        const a=geo.attributes.position.array;
        const top=({cape:.78,flow:.866,coif:.866,tails:.578})[part];
        let far=0;
        for(let i=0;i<a.length;i+=3){
          const d=(a[i]-pos[i])**2+(a[i+1]-pos[i+1])**2+(a[i+2]-pos[i+2])**2;
          if(!Number.isFinite(d))throw Error('Invalid coordinate');
          far=Math.max(far,d);
          if(pos[i+1]>=top)pins=Math.max(pins,d);
        }
        moves[part]=Math.max(moves[part]||0,Math.sqrt(far)*971);
      }
      return {moves,pins};
    }
  });
  await btn('加阵风');
  await page.waitForFunction(()=>diff().moves.flow>3);await page.waitForTimeout(520);
  const result=await page.evaluate(()=>diff());console.log('motion',result);
  assert.equal(result.pins,0);
  for(const [key,d] of Object.entries(result.moves))if(['flow','tails','cape'].includes(key)){assert.ok(d>.12&&d<48)}else if(key!=='coif')assert.equal(d,0);
  await snap('webwind');
  await page.locator('#wind').uncheck();
  const reset=await page.evaluate(()=>diff());
  assert.equal(Math.max(...Object.values(reset.moves)),0);
  await page.locator('#wind').check();await btn('身体 A');
  assert.deepEqual(await page.evaluate(()=>diff()),reset);
  await btn('细化 B');assert.deepEqual((await read()).hair,first.hair);
  fs.writeFileSync('qa/motion.json',JSON.stringify({result,reset},null,2));
  await btn('左侧');
  await page.getByLabel('显示骨架').check();
  for(let i=0;i<16;i++){
    const mask=(i^(i>>1))^15; // Adjacent states differ by exactly one switch.
    const next=ids.map((id,j)=>(mask>>j)&1);
    const prev=(await read()).flags;
    for(const [j,id] of ids.entries())if(prev[j]!==next[j])await page.locator('#'+id).click();
    const data=await read(),[hair,dress,cape,tails]=next;
    assert.deepEqual(data.flags,next);
    const expected={head:35,hands:18,...hair?{coif:25,bangs:19,flow:70}:{},...dress?{core:8,foot:40,wear:114}:{base:1},...cape?{cape:15}:{},...tails?{tails:7}:{}};
    assert.deepEqual(data.counts,expected);
    assert.equal(data.yaw,'90°');assert.ok(await page.locator('#bones').isChecked());
    assert.deepEqual(data.skeletons,first.skeletons);assert.deepEqual(data.heads,first.heads);
    assert.deepEqual(data.hair,hair?first.hair:[]);
    stats.push({mask,parts:data.counts,calls:data.calls});
  }
  assert.equal(new Set(stats.map(s=>s.mask)).size,16);
  assert.equal(requests.length,3);
  console.log('Checked 16 combinations. Exactly three GLB requests, one shared skeleton.');
  await page.getByLabel('显示骨架').uncheck();
  for(const id of ['dress','cape','tails'])await page.locator('#'+id).setChecked(false);
  await page.setViewportSize({width:692,height:860});
  await snap('webfit');
  await page.locator('#dress').click();
  await snap('websuit');
  await page.locator('#hair').click();
  const after=await read();
  await btn('背面');await btn('视角复位');
  assert.deepEqual((await read()).flags,after.flags);
  await btn('原画对照');await btn('正面');await snap('webfront');
  await btn('误差分布');
  for(const title of ['左侧','背面','正面']){
    await btn(title);await page.locator('#image').evaluate(im=>im.decode());
    assert.match(await page.locator('#image').getAttribute('src'),/Errors-/);
  }
  await snap('weberror');
  await btn('原画与模型');
  for(const title of ['局部','三视图','贴身体型','礼服','整装','试弯']){await btn(title);await page.locator('#image').evaluate(im=>im.decode())}
  await btn('3D 查看');assert.deepEqual((await read()).flags,after.flags);
  assert.deepEqual((await read()).counts,after.counts);
  await page.setViewportSize({width:390,height:844});
  await page.locator('#hair').click();await btn('斜侧');
  await snap('webmobile');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0);
  await page.goto(root+'?view=3d&angle=left&dress=0&cape=0&tails=0');await ready();
  const body=await read();assert.deepEqual(body.flags,[1,0,0,0]);assert.equal(body.hair.length,114);assert.equal(body.counts.base,1);assert.equal(body.yaw,'90°');
  await page.setViewportSize({width:730,height:870});
  await page.goto(root+'?view=3d&angle=left&cape=0&tails=0');await ready();
  const look=await read();
  assert.deepEqual(look.flags,[1,1,0,0]);assert.equal(look.yaw,'90°');
  await page.locator('#dress').click();
  const lookBody=await read();
  assert.deepEqual(lookBody.flags,[1,0,0,0]);assert.deepEqual(lookBody.hair,look.hair);
  await page.goto(root+'?view=errors&angle=left');
  await page.locator('#image').evaluate(im=>im.decode());
  assert.equal(await page.locator('#image').getAttribute('src'),'review/Errors-left.png');
  await page.goto(root+'?view=3d&angle=front&v=A&hair=0&cape=0&tails=0');await ready();
  const testA=await read();assert.deepEqual(testA.flags,[0,1,0,0]);assert.equal(testA.counts.wear,76);
  await btn('细化 B');assert.deepEqual((await read()).flags,testA.flags);
  assert.deepEqual(errors,[]);
  fs.writeFileSync('qa/visibility.json',JSON.stringify({combinations:stats,staticTabs:true,bodyLink:true,errors},null,2));
  console.log('PASS: links, angles, reset, overlay, static tabs, 390 / 692 / 1080 px');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})

