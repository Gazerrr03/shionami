
const fs=require('node:fs'),assert=require('node:assert/strict'),path=require('node:path');
const {chromium}=require('playwright'),{spawn}=require('node:child_process'),{once}=require('node:events');
const root=process.cwd(),work=path.join(root,'Saved/CityV2/Parcel');
fs.mkdirSync(work,{recursive:true});fs.mkdirSync('Saved/Temp',{recursive:true});
// 两次启动彼此独立的工作台，均只保存到 Saved/Temp。
async function run(withRoads){
const dir=fs.mkdtempSync('Saved/Temp/parcel-check-');
process.env.TMP=process.env.TEMP=process.env.TMPDIR=path.resolve(dir);
const py=process.env.LABPY||'E:/epic game/UE_5.9/Engine/Binaries/ThirdParty/Python3/3.13/Win64/python.exe';
const worker=spawn(py,['-B','-c',[
"import sys, pathlib;sys.path.insert(0,'Scripts/LevelControl')",
'import live_layout as ll; ll.ROOT=pathlib.Path(sys.argv[1]).resolve()',
"ll.SCENE,ll.COMMAND,ll.RECEIPT=[ll.ROOT/(name+'.json') for name in ('scene','command','receipt')]",
'import whitebox_server;whitebox_server.run()'
].join(';'),dir],{stdio:['ignore','pipe','inherit'],windowsHide:true});
let browser,p;
try{
 const url=(await once(worker.stdout,'data'))[0].toString().trim();
 browser=await chromium.launch({headless:true,executablePath:process.env.UE_CHROME||'C:/Program Files/Google/Chrome/Application/chrome.exe',args:['--enable-unsafe-swiftshader','--disable-background-networking']});
 p=await browser.newPage({viewport:{width:1600,height:980},deviceScaleFactor:.8});p.setDefaultTimeout(10000);
 const errors=[];p.on('pageerror',e=>errors.push(e.message));
 const prompts=[];p.on('dialog',d=>{prompts.push(d.message());d.dismiss()});
 await p.goto(url);
 await p.waitForFunction(()=>!!draft.draftId);
 const idle=()=>p.waitForFunction(()=>ParcelEditor.active&&!ParcelEditor.busy&&!pendingPaint);
 const lots=()=>p.evaluate(()=>ParcelEditor.review()?.lots||[]);
 const selected=()=>p.evaluate(()=>ParcelEditor.selection());
 const world=pos=>p.evaluate(v=>{
   const pt=screen(v),r=plan.getBoundingClientRect();
   return [r.x+pt[0],r.y+pt[1]];
 },pos);
 const click=async pos=>p.mouse.click(...await world(pos));
 const drag=async (a,b)=>{await p.mouse.move(...await world(a));await p.mouse.down();await p.mouse.move(...await world(b),{steps:5});await p.mouse.up();await idle();};
 const create=async pts=>{
   await p.click('#parcelDraw');for(const v of pts)await click(v);
   await p.keyboard.press('Enter');await idle();
 };
 const enter=async()=>{await p.click('#planParcel');await idle();};
 if(withRoads){

 await enter();
 const free=[[-900,-600],[1000,-600],[1000,600],[-900,600],[-900,-600]];
 await p.mouse.move(...await world(free[0]));await p.mouse.down();
 for(const pos of free.slice(1))await p.mouse.move(...await world(pos),{steps:8});
 await p.mouse.up();await idle();
 assert.equal((await lots()).length,1);
 await p.click('#undo');await idle();
 assert.equal((await lots()).length,0);
 await p.click('#parcelExit');

 await p.click('#blankStreet');
 await p.click('#roadExample');await p.waitForFunction(()=>StreetCanvas.precise);
 await p.click('#generate');await p.waitForFunction(()=>draft.streetReview?.lots?.length&&!StreetCanvas.active);
 await enter();
 const existing=await lots();
 const [lot0,lot1]=existing;
 const road=await p.evaluate(()=>street.roads[0]);
 await p.click('#parcelDraw');
 const v=road.a.map((x,i)=>(x+road.b[i])*.5);
 const pts=[[-350,-320],[350,-320],[350,320],[-350,320]].map(([x,y])=>[v[0]+x,v[1]+y]);
 await p.keyboard.down('Shift');
 for(const point of pts)await click(point);
 await p.keyboard.up('Shift');await p.keyboard.press('Enter');await idle();

 assert.match(await p.innerText('#parcelNote'),/道路|人行道/);
 assert.deepEqual(await lots(),existing);
 await p.click('#parcelSelect');
 await p.click('#parcelIndex button:nth-child(1)');
 await p.click('#parcelIndex button:nth-child(2)',{modifiers:['Shift']});
 assert.deepEqual(await selected(),[lot0.id,lot1.id]);
 await p.click('#parcelMerge');await idle();

 assert.match(await p.innerText('#parcelNote'),/道路|人行道/);
 assert.deepEqual(await lots(),existing);
 await p.click('#parcelIndex button:nth-child(2)');
 await p.click('#parcelIndex button:nth-child(3)',{modifiers:['Shift']});
 await p.click('#parcelMerge');await idle();
 assert.equal((await lots()).length,existing.length-1);
 await p.screenshot({path:path.join(work,'Merge.png')});

 await p.click('#parcelBuild');
 await p.waitForSelector('#cityEditor[open]');
 assert.equal(await p.evaluate(()=>draft.streetReview.lots.length),existing.length-1);
 await p.click('#ceBack');
 await enter();
 await p.click('#parcelIndex button:nth-child(7)');
 await p.click('#parcelIndex button:nth-child(8)',{modifiers:['Shift']});
 await p.click('#parcelMerge');await idle();
 assert(await p.evaluate(()=>ParcelEditor.isDirty()));
 await p.evaluate(async()=>patch([{id:'other',kind:'box',sizeCm:[40,40,40],positionCm:[50000,50000,0]}]));
 await p.click('#parcelSave');
 assert.match(await p.innerText('#parcelNote'),/更新/);
 assert(await p.evaluate(()=>objects.has('other')&&ParcelEditor.active&&ParcelEditor.isDirty()));
 assert.deepEqual(errors,[]);
 console.log('PASS · 手绘闭合地块、道路冲突回退、相邻地块合并后建楼、跨客户端过期保护');
 return;
 }
 await enter();
 assert.equal(await p.locator('#parcelCount').count(),1);
 assert.equal(await p.locator('dialog[open]').count(),0);
 await create([[-1200,-600],[0,-600],[0,600],[-1200,600]]);
 assert.equal((await lots())[0].areaM2,144);
 assert(await p.evaluate(()=>white.dataset.ready==='true'&&+white.dataset.items>0));
 await p.click('#undo');await idle();
 assert.equal((await lots()).length,0);
 await p.click('#redo');await idle();
 assert.equal((await lots()).length,1);
 await create([[0,-600],[1000,-600],[1000,300],[0,300]]);
 assert.equal((await lots()).length,2);
 await p.keyboard.down('Shift');await click([-600,0]);await p.keyboard.up('Shift');
 assert.equal((await selected()).length,2);
 await p.click('#parcelMerge');await idle();
 const [l]=await lots();
 assert.equal(l.areaM2,234);assert(l.concave&&l.edited&&l.buildPolygonCm?.length>=4);
 assert(await p.evaluate(()=>draft.revision===0&&ParcelEditor.isDirty()));
 await click([500,450]);assert.equal((await selected()).length,0,'凹形范围外错误命中');
 await p.click('#undo');await idle();await p.click('#parcelClear');
 await drag([-1700,850],[1400,-850]);assert.equal((await selected()).length,2);
 await p.click('#parcelMerge');await idle();
 await p.screenshot({path:path.join(work,'L-shape.png')});
 await p.fill('#parcelDistance','1.25');await p.click('#parcelExpand');await idle();
 assert.equal((await lots())[0].areaM2,261.5);
 await p.click('#parcelShrink');await idle();
 assert.equal((await lots())[0].areaM2,234);
 await drag([-600,600],[-600,800]);
 assert.equal((await lots())[0].areaM2,258);
 await drag([-1200,800],[-1400,800]);
 assert.equal((await lots())[0].areaM2,272);
 await p.keyboard.press('Control+z');await idle();assert.equal((await lots())[0].areaM2,258);
 await p.keyboard.press('Control+y');await idle();assert.equal((await lots())[0].areaM2,272);
 await p.click('#parcelSave');await p.waitForFunction(()=>draft.revision===1&&!ParcelEditor.active);
 assert.equal(await p.evaluate(()=>draft.streetReview.lots[0].areaM2),272);
 await p.click('#undo');await p.waitForFunction(()=>draft.revision===2);
 assert.equal(await p.evaluate(()=>draft.streetReview?.lots?.length||0),0);
 await p.click('#redo');await p.waitForFunction(()=>draft.revision===3);
 await p.reload();await p.waitForFunction(()=>draft.revision===3);
 await enter();await p.waitForFunction(()=>white.dataset.ready==='true'&&!pendingPaint);
 await p.click('#white');assert.equal((await selected()).length,1);
 await p.click('#parcelBuild');
 await p.waitForSelector('#cityEditor[open]');
 await p.click('#ceSave');await p.waitForFunction(()=>draft.revision===4&&!$('cityEditor').open);
 const old=await p.evaluate(()=>arr().find(c=>c.cityLotId));
 assert(old);
 await enter();await p.click('#parcelIndex button');
 assert.match(await p.innerText('#parcelBuild'),/已有建筑/);
 await p.click('#parcelExpand');await idle();
 await p.click('#parcelSave');await p.waitForFunction(()=>draft.revision===5&&!ParcelEditor.active);
 assert.deepEqual(await p.evaluate(id=>objects.get(id),old.id),old);
 await p.evaluate(async id=>patch([{...objects.get(id),locked:true}]),old.id);
 await enter();await p.click('#parcelIndex button');
 assert(await p.isDisabled('#parcelExpand')&&await p.isDisabled('#parcelBuild'));
 await p.click('#parcelExit');
 assert(await p.evaluate(()=>!ParcelEditor.active));
 assert.deepEqual(errors,[]);
 console.log('PASS · 实际平面创地、框选、Shift 加选、L 形合并、精确扩建/退回、拖边拖顶点、局部与全局撤销重做、重开、建楼与锁定');

} catch(e){if(p){console.log(await p.evaluate(()=>[$('note').textContent,$('parcelNote').textContent,ParcelEditor.review()?.lots?.map(v=>[v.id,v.areaM2]),ParcelEditor.selection(),document.querySelector('dialog[open]')?.id,$('ceSave')?.disabled]));await p.screenshot({path:path.join(work,'err.png')});} throw e;}
finally{await browser?.close();worker.kill();}
}
run(false).then(()=>run(true)).catch(e=>{console.error(e);process.exitCode=1;});
