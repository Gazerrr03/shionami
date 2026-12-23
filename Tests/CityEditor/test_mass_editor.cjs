/* 真浏览器 → 下载地块 → Rhino 体块 → 试装与撤销 → 落地、保存与重开。使用隔离新草案。 */
const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path');
const {once}=require('node:events'),{spawn}=require('node:child_process'),assert=require('node:assert/strict');
const work=path.resolve('Saved/CityV3/MassWeb');
fs.mkdirSync(work,{recursive:true});
const dir=fs.mkdtempSync(path.join(work,'web-'));
process.env.TEMP=process.env.TMP=process.env.TMPDIR=dir;
const py=process.env.LABPY||'E:/epic game/UE_5.9/Engine/Binaries/ThirdParty/Python3/3.13/Win64/python.exe';
const worker=spawn(py,['-B','-c',[
  "import sys,pathlib;sys.path.insert(0,'Scripts/LevelControl')",
  'import live_layout as ll; ll.ROOT=pathlib.Path(sys.argv[1]).resolve()',
  "ll.SCENE,ll.COMMAND,ll.RECEIPT=[ll.ROOT/(name+'.json') for name in ('scene','command','receipt')]",
  'import whitebox_server; whitebox_server.run()'
].join(';'),dir],{stdio:['ignore','pipe','inherit'],windowsHide:true});
(async()=>{
 let b,p;const errors=[];
 try{
  const url=(await once(worker.stdout,'data'))[0].toString().trim();
  b=await chromium.launch({executablePath:process.env.UE_CHROME||'C:/Program Files/Google/Chrome/Application/chrome.exe',
    args:['--enable-unsafe-swiftshader','--disable-background-networking']});
  p=await b.newPage({viewport:{width:1640,height:994},deviceScaleFactor:1});p.setDefaultTimeout(40000);
  p.on('pageerror',e=>errors.push(e.message));p.on('dialog',async d=>{errors.push(d.message());await d.dismiss();});
  await p.goto(url);await p.waitForFunction(()=>!!draft.draftId&&!!window.TerrainEditor&&!!window.ParcelEditor);
  const click=k=>p.click('#'+k),idle=()=>p.waitForFunction(()=>!pendingPaint&&!pending&&!TerrainEditor.busy);
  const capture=name=>p.screenshot({path:path.join(work,name+'.png')});
  const choice=(k,v)=>p.click('#cityEditor [data-set="'+k+'"][data-value="'+v+'"]');
  const frame=()=>p.evaluate(()=>new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(()=>ok()))));
  const stage=async n=>{await frame();await capture(n);};
  await click('openTerrain');await p.selectOption('#terrainPreset','slope');await p.selectOption('#terrainSize','127');
  await p.fill('#terrainStep','2');await p.fill('#terrainRelief','12');await click('terrainNew');await idle();
  await click('terrainSave');await p.waitForFunction(()=>!TerrainEditor.active&&!!draft.terrain&&!pending);
  await click('planRoad');await click('roadExample');await p.waitForFunction(()=>StreetCanvas.precise&&!pendingPaint);
  await click('generate');await p.waitForFunction(()=>!StreetCanvas.active&&!pending&&draft.streetReview.terraces?.count===23);
  const lot=await p.evaluate(()=>draft.streetReview.lots[2]);
  const open=async()=>{
    await click('planParcel');await p.waitForFunction(()=>!ParcelEditor.busy&&ParcelEditor.active&&!pendingPaint);
    await p.click('#parcelIndex button[data-lot="'+lot.id+'"]');
    await click('parcelMass');await p.waitForSelector('#ceMassExport');
  };
  const revision=await p.evaluate(()=>draft.revision);
  await open();
  async function download(btn,name){
    const done=p.waitForEvent('download');await click(btn);
    const file=await done, dest=path.join(work,name);
    await file.saveAs(dest);assert(fs.statSync(dest).size>512);return dest;
  }
  const site=await download('ceMassExport','Lot03.3dm');
  await stage('UseSite');
  const obj=await download('ceMassObj','Lot03.obj');
  assert.match(fs.readFileSync(obj,'utf8'),/LL59_SITE/);
  const model=path.join(work,'Sketch03.3dm');
  const child=spawn(py,['-I','-B','Tests/CityEditor/make_mass_sample.py',site,model],{windowsHide:true,stdio:'inherit'});
  const [code]=await once(child,'exit');assert.equal(code,0);
  const upload=async fname=>{
    const req=p.waitForResponse(r=>r.url().endsWith('/massing'));
    await p.setInputFiles('#ceMassFile',fname);
    const res=await req;
    await p.waitForSelector('#ceExchange[aria-busy=false]');
    return res.json();
  };
  const empty=await upload(site);assert(empty.error,'只含参照的地块不应装配');
  assert.equal(await p.evaluate(()=>draft.revision),revision);
  const sample=path.resolve('Examples/P1');
  for(const suffix of ['3dm','obj','glb','stl']){
    const alt=await upload(path.join(sample,'Sketch03.'+suffix));
    assert(!alt.error,suffix+' '+alt.error);
    assert.equal(alt.mass.tiers.length,3);
    assert.equal(alt.mass.levelsCm.length,8);
    assert.equal(alt.mass.levelsCm.at(-1),2450);
    assert(Math.abs(alt.floorAreaM2-514.53)<.05);
    assert.equal(await p.locator('[data-mf]').count(),3);
    assert.equal(await p.evaluate(()=>draft.revision),revision);
    await click('ceUndo');await frame();assert.equal(await p.locator('[data-mf]').count(),0);
    assert.equal(await p.textContent('#ceMassNote'),'');
    assert(await p.isVisible('#ceMassAgain'));
  }
  const result=await upload(model);
  assert(!result.error,result.error);
  assert.equal(result.objects,3);assert.equal(result.mass.tiers.length,3);
  assert.equal(result.mass.levelsCm.at(-1),2450);
  assert.equal(await p.locator('[data-mf]').count(),3);
  await stage('Assembly');
  await p.click('[data-mf="3"]');await frame();assert.equal(await p.inputValue('#ceFloor'),'3');
  await stage('Section');
  await click('ceUndo');await frame();assert.equal(await p.locator('[data-mf]').count(),0);
  await click('ceRedo');await frame();assert.equal(await p.locator('[data-mf]').count(),3);
  await p.selectOption('#ceFloor','0');await click('ceOrbit');
  await p.click('#ceMassOptions summary');
  await p.fill('[data-mi=x]','10');
  await click('ceMassAgain');await p.waitForSelector('#ceMassNote.mx-error');
  assert.match(await p.textContent('#ceMassNote'),/越过用地边界/);
  assert.equal(await p.locator('[data-mf]').count(),3);
  await p.fill('[data-mi=x]','0');
  await click('ceMassAgain');await p.waitForFunction(()=>$('ceMassNote').textContent.includes('已试装'));
  await choice('tab','body');await p.fill('#ceFields [data-key=name]','弧光会馆');
  assert.equal(await p.locator('#ceN-floors').count(),0);await click('cePeek');
  await stage('Lobby');await click('cePeek');
  await choice('tab','facade');await choice('window','ribbon');await frame();
  await p.fill('#ceN-entryWidthCm','2.4');await p.press('#ceN-entryWidthCm','Tab');await frame();
  await choice('tab','mass');await frame();await stage('Clad');
  assert.equal(await p.evaluate(()=>draft.revision),revision);
  await click('ceSave');await p.waitForFunction(v=>!pending&&!$('cityEditor').open&&draft.revision===v+1,revision);
  const row=await p.evaluate(id=>arr().find(c=>c.cityLotId===id),lot.id);
  assert.equal(row.positionCm[2],lot.terrace.levelCm);assert.equal(row.citySource.length,0);
  assert.equal(row.cityForm.priority,'P1');assert.equal(row.cityForm.entryWidthCm,240);
  assert.equal(row.cityForm.window,'ribbon');assert.equal(row.cityForm.interior,'lobby');
  assert.deepEqual(row.cityMassing,result.mass);assert.equal(row.sizeCm[2],2450);
  await stage('Plan');
  const disk=JSON.parse(fs.readFileSync(path.join(dir,'draft.json'),'utf8'));
  fs.writeFileSync(path.join(work,'Example.json'),JSON.stringify({components:Object.values(disk.objects),street:disk.street,terrain:disk.terrain}));
  await p.reload();await p.waitForFunction(()=>draft.terrain&&arr().some(c=>c.cityMassing)&&!pendingPaint);
  await open();await frame();assert.equal(await p.locator('[data-mf]').count(),3);
  assert(await p.isDisabled('#ceSave'));
  await p.setViewportSize({width:1366,height:768});await stage('Reopen');
  const summary=await p.innerText('.mx-profile');
  assert.match(summary,/125\.28 m² 投影 · 514\.53 m² 楼面/);
  assert.match(summary,/距地界/);
  assert(await p.isHidden('#ceMassAgain'));
  assert.equal(await p.evaluate(()=>$('ceFields').scrollWidth<=$('ceFields').clientWidth+1),true);
  assert.deepEqual(errors,[]);
  console.log('PASS · 03 号 P1 用地往返 3DM、OBJ、GLB、STL，拒绝无效和越界，试装撤销、剖层、装修、写入与重开',row.sizeCm,JSON.parse(row.cityModules).length);
 }catch(e){
  if(p){
    console.log(errors.slice(0,3),await p.evaluate(()=>['note','ceStatus','ceMassNote','parcelNote','ceTag'].map(k=>document.getElementById(k)?.textContent)).catch(()=>[]));
    await p.screenshot({path:path.join(work,'Failure.png')}).catch(()=>{});
  }
  throw e;
 }finally{await b?.close();worker.kill();}
})().catch(e=>{console.error(e.stack);process.exitCode=1;});
