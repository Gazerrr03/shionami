/** 使用真实工作台和地块 03 验证沿地界建楼。写入隔离目录，不接触正在编辑的草案。 */
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {spawn}=require('node:child_process'),{once}=require('node:events'),{chromium}=require('playwright');
process.chdir(path.resolve(__dirname,'../..'));
const parent=path.resolve('Saved/CityV3/Adaptive');
fs.mkdirSync(parent,{recursive:true});
const tmp=fs.mkdtempSync(path.join(parent,'lot-'));
process.env.TEMP=process.env.TMP=process.env.TMPDIR=tmp;
const py=process.env.LABPY || 'E:/epic game/UE_5.9/Engine/Binaries/ThirdParty/Python3/3.13/Win64/python.exe';
const proc=spawn(py,['-B','-c',[
  "import sys, pathlib;sys.path.insert(0,'Scripts/LevelControl')",
  "import live_layout as ll;ll.ROOT=pathlib.Path(sys.argv[1]).resolve()",
  "ll.SCENE,ll.COMMAND,ll.RECEIPT=[ll.ROOT/(name+'.json') for name in ('scene','command','receipt')]",
  'import whitebox_server;whitebox_server.run()'
].join(';'),tmp],{windowsHide:true,stdio:['ignore','pipe','inherit']});
const prior=JSON.parse(fs.readFileSync('Docs/Validation/CityEditor/V2/StreetPlan.json','utf8').replace(/^\uFEFF/,''));
(async()=>{
 let browser,p;
 try{
  const url=(await once(proc.stdout,'data'))[0].toString().trim();
  browser=await chromium.launch({executablePath:process.env.UE_CHROME||'C:/Program Files/Google/Chrome/Application/chrome.exe',
    args:['--enable-unsafe-swiftshader','--disable-background-networking']});
  p=await browser.newPage({viewport:{width:1700,height:990}});
  p.setDefaultTimeout(12000);
  const errors=[],warnings=[];
  p.on('pageerror',e=>errors.push(e.message));
  p.on('dialog',async d=>{warnings.push(d.message());await d.dismiss();});
  const shot=name=>p.screenshot({path:path.join(parent,name+'.png')});
  const point=pos=>p.evaluate(v=>{const b=plan.getBoundingClientRect(),q=screen(v);return [q[0]+b.left,q[1]+b.top];},pos);
  const fill=async(k,v)=>{const f=p.locator('#ceN-'+k);await f.fill(String(v));await f.press('Tab');};
  const choice=(k,v)=>p.click('[data-set="'+k+'"][data-value="'+v+'"]');
  await p.goto(url);await p.waitForFunction(()=>!!draft.draftId);
  await p.click('[data-expand="plan"]');await p.click('#planRoad');
  await p.waitForFunction(()=>!!white.clientWidth&&!!plan.clientWidth&&StreetCanvas.active);
  assert.equal(await p.getAttribute('[data-road-mode="stroke"]','aria-pressed'),'true');
  assert(!await p.locator('dialog[open]').count());
  await p.click('#roadAdvanced summary');await p.fill('#rules',JSON.stringify(prior));await p.click('#roadAdvanced summary');
  await p.waitForFunction(()=>StreetCanvas.precise && StreetCanvas.review()?.lots.length>=3);
  await p.click('#roadFit');await p.waitForFunction(()=>!pendingPaint);
  const parcel=await p.evaluate(()=>StreetCanvas.review().lots[2]);
  assert.equal(parcel.id,'main/left/lot/1/1');
  await p.mouse.click(...await point(parcel.positionCm));await p.waitForSelector('#roadBuild:visible');
  assert.match(await p.innerText('#roadBuild'),/03 号地块/);
  assert.equal(await p.evaluate(()=>CityWhite.lotOutline(StreetCanvas.selectedLot()).length),12);
  await p.waitForFunction(()=>!pendingPaint);
  await shot('Plan03');
  await p.click('#roadBuild');await p.waitForSelector('#cityEditor[open]');
  await p.click('#ceTabs [data-value=volume]');
  await p.waitForSelector('#ceLotDiagram polygon');
  assert.equal(await p.inputValue('#ceN-setbackCm'),'1');
  const outline=()=>p.locator('#ceLotDiagram polygon').nth(1).getAttribute('points');
  const start=await outline();
  assert.equal(start.split(' ').length,12);
  await shot('Details03');
  await fill('setbackCm',.65);
  assert.notEqual(start,await outline());
  await p.click('#ceUndo');assert.equal(start,await outline());
  await p.click('#ceRedo');assert.equal(await p.inputValue('#ceN-setbackCm'),'0.65');
  await p.click('#ceUndo');
  await choice('footprint','free');await p.waitForSelector('#ceN-widthCm');
  await choice('footprint','lot');assert.equal(start,await outline());
  await fill('floors',8);await choice('tab','facade');
  await choice('window','curtain');await choice('recess','both');
  await fill('recessCm',1.65);await fill('entryOffsetCm',1.3);await fill('nightPercent',73);
  await choice('tab','volume');
  assert.equal(start,await outline());await shot('Arcade03');
  await p.click('#ceSave');await p.waitForFunction(()=>!$('cityEditor').open&&draft.revision===2);
  const b=await p.evaluate(id=>arr().find(c=>c.cityLotId===id),parcel.id);
  assert.equal(b.cityLotFit.setbackCm,100);assert.equal(b.cityForm.floors,8);
  assert.equal(b.cityForm.recessCm,165);assert.equal(b.cityNight,73);
  assert.equal(b.planFootprintsCm[0].length,12);
  assert.equal(b.cityEntranceCm[1],-335);
  assert(JSON.parse(b.cityModules).some(row=>row[0].includes('balcony/handrail')));
  await p.evaluate(id=>{select([id]);frame([objects.get(id)],true);manualView=true;paint();},b.id);
  await p.waitForFunction(()=>!pendingPaint);
  await shot('Saved03');
  await p.reload();await p.waitForFunction(()=>draft.revision===2);
  await p.evaluate(id=>CityEditor.openLot(id),parcel.id);await p.waitForSelector('#cityEditor[open]');
  await p.click('#ceTabs [data-value=volume]');
  assert.equal(start,await outline());assert(await p.isDisabled('#ceSave'));
  await fill('setbackCm',1.35);await p.click('#ceSave');
  await p.waitForFunction(()=>!$('cityEditor').open&&draft.revision===3);
  const after=await p.evaluate(id=>objects.get(id),b.id);
  assert.equal(after.cityLotFit.setbackCm,135);assert.equal(after.cityNight,73);
  assert.equal(after.planFootprintsCm[0].length,12);assert.equal(after.cityForm.window,'curtain');
  const disk=JSON.parse(fs.readFileSync(path.join(tmp,'draft.json'),'utf8'));
  assert.deepEqual(disk.objects[b.id],after);
  // 已保存楼体不会随便移动。显式联动后，两幅图预览同一个新轮廓，整批撤销能恢复原楼体。
  await p.click('#planRoad');await p.waitForFunction(()=>StreetCanvas.precise&&!pendingPaint);
  assert(!await p.isChecked('#roadLink'));
  await p.selectOption('#roadSelect','0');
  await p.fill('[data-road=widthCm]','16');
  await p.waitForFunction(()=>StreetCanvas.precise&&!pendingPaint);
  const visible=()=>p.evaluate(id=>StreetCanvas.items().find(c=>c.id===id),b.id);
  assert.deepEqual(await visible(),after);
  await p.check('#roadLink');await p.waitForFunction(()=>StreetCanvas.precise&&!pendingPaint);
  const moved=await visible();
  assert.notDeepEqual(moved.positionCm,after.positionCm);
  assert.equal(moved.cityLotFit.setbackCm,135);
  assert.equal(moved.cityForm.floors,8);
  assert.equal(moved.cityStyle.color,after.cityStyle.color);
  assert.equal(moved.cityNight,after.cityNight);
  assert.deepEqual(await p.evaluate(id=>objects.get(id),b.id),after);
  await shot('Linked03');
  await p.click('#generate');await p.waitForFunction(()=>!StreetCanvas.active&&draft.revision===4);
  assert.deepEqual(await p.evaluate(id=>objects.get(id),b.id),moved);
  await p.click('#undo');await p.waitForFunction(()=>draft.revision===5);
  assert.deepEqual(await p.evaluate(id=>objects.get(id),b.id),after);
  assert.equal(await p.evaluate(()=>street.roads[0].widthCm),1400);
  await p.click('#redo');await p.waitForFunction(()=>draft.revision===6);
  assert.deepEqual(await p.evaluate(id=>objects.get(id),b.id),moved);
  assert.deepEqual(warnings,[]);assert.deepEqual(errors,[]);
  console.log('PASS · 主图 03 号地块，弧面与斜边、退距、内廊、幕墙、路宽联动、整批撤销重做、重开与稳定 ID 保存');
 }catch(e){
  if(p){
    await p.screenshot({path:path.join(parent,'failure.png')}).catch(()=>{});
    console.log(await p.evaluate(()=>['ceStatus','roadNote','notice'].map(k=>document.getElementById(k)?.innerText)));
  }
  throw e;
 }finally{await browser?.close();proc.kill();}
})().catch(e=>{console.error(e.message);process.exitCode=1;});
