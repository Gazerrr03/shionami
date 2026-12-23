/* 在 E 盘副本中通过真实 HTTP 和 Chromium 验证地形、道路、地块与建筑整条链。 */
const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path');
const {once}=require('node:events'),{spawn}=require('node:child_process'),assert=require('node:assert/strict');
const work=path.resolve('Saved/CityV3/Terrain');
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
  p=await b.newPage({viewport:{width:1640,height:994},deviceScaleFactor:.85});p.setDefaultTimeout(13000);
  p.on('pageerror',e=>errors.push(e.message));p.on('dialog',d=>d.accept());
  await p.goto(url);await p.waitForFunction(()=>!!draft.draftId&&!!window.TerrainEditor&&!!window.ParcelEditor);
  const click=k=>p.click('#'+k),idle=()=>p.waitForFunction(()=>!pendingPaint&&!pending&&!TerrainEditor.busy);
  const capture=name=>p.screenshot({path:path.join(work,name+'.png')});
  const sample=()=>p.evaluate(()=>TerrainEditor.field().sample(0,0));
  const toScreen=pt=>p.evaluate(a=>{const v=screen(a),b=plan.getBoundingClientRect();return [b.x+v[0],b.y+v[1]]},pt);
  const stamp=()=>p.evaluate(()=>draft.revision);
  const start=await stamp();
  await click('openTerrain');await p.selectOption('#terrainPreset','hill');await p.selectOption('#terrainSize','127');
  await p.fill('#terrainStep','2');await p.fill('#terrainRelief','18');await click('terrainNew');await idle();
  assert.equal(await p.locator('dialog[open]').count(),0);
  await p.waitForFunction(()=>white.dataset.terrain==='127x127'&&white.dataset.ready==='true');
  const h=await sample(),pt=await toScreen([0,0]);assert(Math.abs(h-342)<.001);
  await p.mouse.move(...pt);await p.mouse.down();await p.mouse.move(pt[0]+36,pt[1]+8,{steps:5});
  await p.waitForFunction(v=>TerrainEditor.field().sample(0,0)>v,h);
  await p.mouse.up();await idle();const peak=await sample();assert(peak>h);
  await click('terrainUndo');await idle();assert.equal(await sample(),h);
  await p.keyboard.press('Control+y');await idle();assert.equal(await sample(),peak);
  await p.mouse.click(...pt,{button:'right'});
  assert.equal(await p.getAttribute('[data-brush="level"]','aria-pressed'),'true');
  await p.mouse.move(pt[0]-42,pt[1]);await idle();await capture('Sculpt');
  assert.equal(await stamp(),start);
  await click('terrainSave');await p.waitForFunction(()=>!TerrainEditor.active&&!!draft.terrain&&!pending);await idle();
  await click('undo');await p.waitForFunction(()=>!draft.terrain&&!pending);
  await click('redo');await p.waitForFunction(()=>!!draft.terrain&&!pending);
  assert.equal(await sample(),peak);
  await click('planRoad');await click('roadExample');await p.waitForFunction(()=>StreetCanvas.precise&&!pendingPaint);
  await p.waitForFunction(()=>StreetCanvas.review()?.lots?.length===23);
  const review=await p.evaluate(()=>{const v=StreetCanvas.review();return [v.lots.length,v.issues,Math.max(...v.lots.map(l=>l.positionCm[2]))-Math.min(...v.lots.map(l=>l.positionCm[2])),v.components.length]});
  assert.equal(review[1].length,0);assert(review[2]>100);assert(review[3]>100);
  await capture('Road');await click('generate');await p.waitForFunction(()=>!StreetCanvas.active&&!pending&&objects.size>0);
  await click('planParcel');await p.waitForFunction(()=>!ParcelEditor.busy&&ParcelEditor.active&&!pendingPaint);
  const lot=await p.evaluate(()=>ParcelEditor.review().lots[2]);
  await p.mouse.click(...await toScreen(lot.positionCm));await idle();
  assert.deepEqual(await p.evaluate(()=>ParcelEditor.selection()),[lot.id]);
  await capture('Parcel');await click('parcelBuild');
  await p.waitForSelector('#cityEditor[open]');
  const write=await p.evaluate(()=>[...document.querySelectorAll('#cityEditor button')].filter(b=>b.textContent.includes('写入')||b.textContent.includes('保存')).map(b=>b.id));
  assert(write.length>0);await click(write[0]);await p.waitForFunction(()=>!pending&&!$('cityEditor').open&&arr().some(c=>c.cityLotId));
  const data=await p.evaluate(()=>{const b=arr().find(c=>c.cityLotId),g=TerrainEditor.field();
    return [b.cityLotId,b.positionCm[2],g.sample(...b.positionCm),draft.terrain.gradedCm?.length,b.cityLotFit?.sourceCm?.length];});
  assert.equal(data[0],lot.id);assert(Math.abs(data[1]-data[2]-9)<.05,'设计地形的建筑未落在整平区');assert(data[3]>0&&data[4]>5);
  await p.reload();await p.waitForFunction(()=>draft.terrain?.gradedCm?.length&&arr().some(c=>c.cityLotId)&&!pendingPaint);
  await click('planTerrain');await idle();await capture('Saved');
  await click('terrainClear');await idle();await click('terrainSave');await p.waitForFunction(()=>!draft.terrain&&!pending);
  const flat=await p.evaluate(()=>arr().find(c=>c.cityLotId).positionCm[2]);assert(Math.abs(flat)<.05);
  await click('undo');await p.waitForFunction(()=>draft.terrain?.gradedCm?.length&&!pending);
  assert.equal(await p.evaluate(()=>arr().find(c=>c.cityLotId).positionCm[2]),data[1]);
  assert.deepEqual(errors,[]);console.log('PASS',JSON.stringify({start,peak,review,data,flat}));
 }catch(e){
  if(p){
    console.log(errors.slice(0,3),await p.evaluate(()=>['note','terrainNote','roadNote','parcelNote','whiteStatus'].map(k=>document.getElementById(k)?.textContent)).catch(()=>[]));
    await p.screenshot({path:path.join(work,'Failure.png')}).catch(()=>{});
  }
  throw e;
 }finally{await b?.close();worker.kill();}
})().catch(e=>{console.error(e.stack);process.exitCode=1;});
