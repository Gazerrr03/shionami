/* 主工作台回归。用真实 HTTP、新草案和坡地测试楼栋分级，不接触主工程的编辑会话。 */
const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path');
const {once}=require('node:events'),{spawn}=require('node:child_process'),assert=require('node:assert/strict');
const work=path.resolve('Saved/CityV3/Grade');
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
  p=await b.newPage({viewport:{width:1640,height:994},deviceScaleFactor:1});p.setDefaultTimeout(13000);
  p.on('pageerror',e=>errors.push(e.message));p.on('dialog',async d=>{errors.push(d.message());await d.dismiss();});
  await p.goto(url);await p.waitForFunction(()=>!!draft.draftId&&!!window.TerrainEditor&&!!window.ParcelEditor);
  const click=k=>p.click('#'+k),idle=()=>p.waitForFunction(()=>!pendingPaint&&!pending&&!TerrainEditor.busy);
  const capture=async name=>{
    await p.evaluate(()=>Promise.all(document.getAnimations().filter(a=>a.effect?.getTiming().iterations===1).map(a=>a.finished.catch(()=>{}))));
    await p.screenshot({path:path.join(work,name+'.png')});
  };
  const choice=(k,v)=>p.click('#cityEditor [data-set="'+k+'"][data-value="'+v+'"]');
  const start=async index=>{
    await click('planParcel');await p.waitForFunction(()=>!ParcelEditor.busy&&ParcelEditor.active&&!pendingPaint);
    const lot=await p.evaluate(i=>ParcelEditor.review().lots[i],index);
    await p.click('#parcelIndex button[data-lot="'+lot.id+'"]');
    await click('parcelBuild');await p.waitForSelector('#cityEditor[open]');
    return lot;
  };
  const frame=()=>p.evaluate(()=>new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(()=>ok()))));
  const save=async lot=>{
    const old=await p.evaluate(()=>draft.revision);await frame();await click('ceSave');
    await p.waitForFunction(v=>!pending&&!$('cityEditor').open&&draft.revision===v+1,old);
    const row=await p.evaluate(id=>arr().find(c=>c.cityLotId===id),lot.id);
    assert.equal(row.positionCm[2],lot.terrace.levelCm);assert.equal(row.citySource.length,0);
    return row;
  };
  const current=async grade=>{
    await p.waitForFunction(k=>$('ceList').querySelector('[aria-current=true] small')?.textContent.startsWith(k),grade);
    assert.equal(await p.getAttribute('#ceFields [data-set="priority"][data-value="'+grade+'"]','aria-pressed'),'true');
  };
  const modules=c=>JSON.parse(c.cityModules);
  const has=(c,path)=>modules(c).some(row=>row[0].includes('priority/'+path));
  await click('openTerrain');await p.selectOption('#terrainPreset','slope');await p.selectOption('#terrainSize','127');
  await p.fill('#terrainStep','2');await p.fill('#terrainRelief','12');await click('terrainNew');await idle();
  await click('terrainSave');await p.waitForFunction(()=>!TerrainEditor.active&&!!draft.terrain&&!pending);
  await click('planRoad');await click('roadExample');await p.waitForFunction(()=>StreetCanvas.precise&&!pendingPaint);
  await click('generate');await p.waitForFunction(()=>!StreetCanvas.active&&!pending&&draft.streetReview.terraces?.count===23);
  const a=await start(2);
  await current('P3');await choice('priority','P1');await current('P1');
  await p.fill('#ceFields [data-key=name]','弧光会馆');
  await click('cePeek');await frame();assert.equal(await p.inputValue('#ceFloor'),'1');
  assert.equal(await p.getAttribute('#cePlan','aria-pressed'),'true');await capture('P1Lobby');
  assert(+(await p.getAttribute('#ceModel','data-clear-panes'))>0);
  await choice('interior','shop');await frame();await capture('P1Shop');
  await choice('interior','facade');assert.equal(await p.locator('#cePeek').count(),0);
  await frame();assert.equal(await p.getAttribute('#ceModel','data-clear-panes'),'0');
  await click('ceUndo');await click('cePeek');assert.equal(await p.inputValue('#ceFloor'),'0');
  await choice('interior','lobby');
  await choice('tab','facade');await p.fill('#ceN-nightPercent','100');await p.press('#ceN-nightPercent','Tab');
  await choice('tab','body');await frame();
  if(await p.getAttribute('#ceNight','aria-pressed')!=='true')await click('ceNight');
  await p.waitForFunction(()=>$('ceModel').dataset.rooms==='ready');await frame();await capture('P1Night');
  const c1=await save(a);
  assert.equal(c1.cityForm.priority,'P1');assert.equal(c1.cityForm.interior,'lobby');
  assert.equal(c1.cityNight,100);assert.equal(c1.planFootprintsCm[0].length,12);
  assert(has(c1,'lobby/'));assert(!has(c1,'closed/leaf'));
  const b2=await start(1);await choice('priority','P1');await choice('priority','P2');await current('P2');
  await p.fill('#ceFields [data-key=name]','沿街精品店');
  assert.equal(await p.getAttribute('[data-set=signType][data-value=fascia]','aria-pressed'),'true');
  await choice('signType','blade');await choice('signType','billboard');await choice('signType','fascia');
  await p.fill('#ceFields [data-key=signText]','月港百货');await p.press('[data-key=signText]','Tab');
  await p.fill('#ceN-signWidthCm','6');await p.press('#ceN-signWidthCm','Tab');
  await click('ceFront');await p.mouse.move(770,793);
  await p.mouse.wheel(0,-590);await frame();await capture('P2Sign');
  const c2=await save(b2);assert.equal(c2.cityForm.priority,'P2');assert.equal(c2.cityForm.signText,'月港百货');
  assert.equal(c2.cityForm.signWidthCm,600);assert(has(c2,'sign/fascia/letter'));assert(has(c2,'closed/leaf'));
  const c=await start(3);await p.fill('#ceFields [data-key=name]','商务配楼');await current('P3');
  const c3=await save(c);assert(has(c3,'closed/leaf'));assert(!has(c3,'sign/'));
  assert.equal(c3.cityForm.priority,'P3');
  assert.equal(await p.evaluate(()=>arr().filter(c=>c.kind==='city_building').length),3);
  await p.reload();await p.waitForFunction(()=>draft.terrain&&arr().some(c=>c.cityLotId)&&!pendingPaint);
  const grades=async()=>{await p.click('[data-panel=scene]');await click('allBuildings');};
  await grades();
  assert.deepEqual(await p.locator('#buildingGrades button').evaluateAll(b=>b.map(el=>el.dataset.count)),['3','1','1','1']);
  const filter=level=>p.click('#buildingGrades button[data-grade="'+level+'"]');
  for(const grade of ['P1','P2','P3']){
    await filter(grade);
    assert.deepEqual(await p.locator('#buildingTree .bGrade').allInnerTexts(),[grade]);
  }
  await filter('');await p.fill('#buildingQuery','月港');assert.equal(await p.locator('#buildingTree .bRow').count(),1);
  await p.fill('#buildingQuery','');await frame();
  const image=()=>p.evaluate(()=>plan.toDataURL().slice(20));
  const labeled=await image();
  await p.uncheck('#showBuildingGrades');await frame();assert.notEqual(await image(),labeled);
  await p.check('#showBuildingGrades');await frame();await capture('Grades');
  const disk=JSON.parse(fs.readFileSync(path.join(dir,'draft.json'),'utf8'));
  for(const item of [c1,c2,c3])assert.deepEqual(disk.objects[item.id],item);
  fs.writeFileSync(path.join(work,'Example.json'),JSON.stringify({components:Object.values(disk.objects),street:disk.street,terrain:disk.terrain}));
  await filter('P2');await p.click('#buildingTree [data-edit-building]');await current('P2');
  assert.equal(await p.inputValue('[data-key=signText]'),'月港百货');assert(await p.isDisabled('#ceSave'));
  await choice('priority','P3');await current('P3');
  const lower=await save(b2);assert(!has(lower,'sign/'));assert(!('signText' in lower.cityForm));
  await click('undo');await p.waitForFunction(id=>objects.get(id)?.cityForm.priority==='P2'&&!pending,c2.id);
  assert.deepEqual(await p.evaluate(id=>objects.get(id),c2.id),c2);
  await click('planTerrain');await idle();
  const lowerCount=()=>p.evaluate(()=>TerrainEditor.items().filter(v=>v.role==='terrace').length);
  const n=await lowerCount();assert(n>0);
  await p.uncheck('#terrainTerraces');await idle();assert.equal(await lowerCount(),0);
  await p.check('#terrainTerraces');await idle();assert.equal(await lowerCount(),n);
  assert.deepEqual(errors,[]);
  console.log('PASS · P1 大堂与商铺、首层查看、P2 汉字招牌、P3 降级、台地与楼底标高、等级筛选和跨重开撤销',n);
 }catch(e){
  if(p){
    console.log(errors.slice(0,3),await p.evaluate(()=>['note','ceStatus','terrainNote','roadNote','parcelNote'].map(k=>document.getElementById(k)?.textContent)).catch(()=>[]));
    await p.screenshot({path:path.join(work,'Failure.png')}).catch(()=>{});
  }
  throw e;
 }finally{await b?.close();worker.kill();}
})().catch(e=>{console.error(e.stack);process.exitCode=1;});
