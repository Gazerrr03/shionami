// 仅通过隔离草案验证台地，不写主场景或原生地形。

const fs=require('node:fs'),assert=require('node:assert/strict'),path=require('node:path');
const {chromium}=require('playwright'),{spawn}=require('node:child_process'),{once}=require('node:events');
const root=process.cwd(),work=path.join(root,'Saved/CityV3/ParcelLevels');
fs.mkdirSync(work,{recursive:true});fs.mkdirSync('Saved/Temp',{recursive:true});
const dir=fs.mkdtempSync('Saved/Temp/parcel-levels-');
process.env.TMP=process.env.TEMP=process.env.TMPDIR=path.resolve(dir);
const py=process.env.LABPY||'E:/epic game/UE_5.9/Engine/Binaries/ThirdParty/Python3/3.13/Win64/python.exe';
const worker=spawn(py,['-B','-c',[
"import sys, pathlib;sys.path.insert(0,'Scripts/LevelControl')",
'import live_layout as ll; ll.ROOT=pathlib.Path(sys.argv[1]).resolve()',
"ll.SCENE,ll.COMMAND,ll.RECEIPT=[ll.ROOT/(name+'.json') for name in ('scene','command','receipt')]",
'import whitebox_server;whitebox_server.run()'
].join(';'),dir],{stdio:['ignore','pipe','inherit'],windowsHide:true});
(async()=>{let browser,p;
try{
 const url=(await once(worker.stdout,'data'))[0].toString().trim();
 browser=await chromium.launch({headless:true,executablePath:process.env.UE_CHROME||'C:/Program Files/Google/Chrome/Application/chrome.exe',args:['--enable-unsafe-swiftshader','--disable-background-networking']});
 p=await browser.newPage({viewport:{width:1600,height:980},deviceScaleFactor:.8});p.setDefaultTimeout(14500);
 const errors=[];p.on('pageerror',e=>errors.push(e.message));
 const prompts=[];p.on('dialog',d=>{prompts.push(d.message());d.dismiss()});
 await p.goto(url);
 await p.waitForFunction(()=>!!draft.draftId);

 const setBase=async(source)=>p.evaluate(async source=>{
   const heightsCm=Array.from({length:127*127},(_,k)=>(k%127-63)*4+(Math.floor(k/127)-63)*2-135);
   const t={version:1,source,id:'test',cols:127,rows:127,originCm:[-12600,-12600],stepCm:200,heightsCm,terraces:true,grade:source==='design',scope:'city'};
   const rules={version:1,network:true,seed:19,radiusCm:600,planting:{enabled:false},overrides:{},exclusions:[],
     roads:[{id:'main',a:[-6400,0,0],b:[6400,0,0],widthCm:800,walkCm:350,bikeCm:150,frontCm:1600,depthCm:1800}]};
   await patch([],[],{street:rules,terrain:t,strictRevision:true});
 },source);
 const enter=async()=>{await p.click('#planParcel');await idle();};
 const idle=()=>p.waitForFunction(()=>ParcelEditor.active&&!ParcelEditor.busy&&!pendingPaint&&!pending);
 const capture=name=>p.screenshot({path:path.join(work,name+'.png')});
 const click=async id=>{await p.click('#'+id);await idle();};
 const levelState=()=>p.evaluate(()=>ParcelEditor.selection().map(id=>ParcelEditor.review().lots.find(v=>v.id===id).terrace));
 const draftCopy=()=>p.evaluate(()=>JSON.stringify([draft.draftId,draft.revision,draft.streetReview.lots,street]));
 const pick=async(i,add=false)=>{await p.locator('#parcelIndex button').nth(i).click({modifiers:add?['Shift']:[]});await idle();};
 const save=async()=>{await p.click('#parcelSave');await p.waitForFunction(()=>!ParcelEditor.active&&!pending);};
 const state=()=>p.evaluate(()=>({manual:street?.terraceLevels,revision:draft.revision,selected:ParcelEditor.selection(),dirty:ParcelEditor.isDirty(),note:$('parcelNote').textContent}));
 await enter();
 assert(await p.isHidden('#parcelTerrace'));
 assert(await p.isVisible('#parcelLevelTip'));
 assert.match(await p.innerText('#parcelLevelTip'),/地形处理/);
 await p.click('#parcelExit');await setBase('design');await enter();
 assert(await p.evaluate(()=>draft.terrain.terraces&&draft.streetReview.lots.length>=2));
 await pick(0);await pick(1,true);
 const original=await draftCopy(),ids=(await state()).selected;
 const initial=await levelState();
 assert.equal(initial.length,2);
 assert(initial.every(t=>!t.manual&&['levelCm','autoCm','wallCm','fillM3','cutM3','accessRiseCm'].every(k=>Number.isFinite(t[k]))));
 assert(await p.isVisible('#parcelTerrace'));
 assert(await p.isDisabled('#parcelAuto'));
 await p.fill('#parcelDelta','.321');
 await click('parcelLift');
 const raised=await levelState();
 for(let i=0;i<2;i++)assert(Math.abs(raised[i].levelCm-initial[i].levelCm-32.1)<.11);
 assert((await state()).dirty);
 await click('parcelDrop');
 const lowered=await levelState();
 for(let i=0;i<2;i++)assert(Math.abs(lowered[i].levelCm-initial[i].levelCm)<.11);
 await click('parcelAuto');
 assert.deepEqual(await levelState(),initial);assert(!(await state()).dirty);
 assert(await p.isDisabled('#parcelSave'));
 await p.fill('#parcelElevation','-1.427');await click('parcelUnify');
 const uniform=await levelState();
 for(const t of uniform)assert(t.manual&&t.levelCm===-142.7);
 assert.equal(await p.textContent('#parcelLevelNow'),'-1.427 m');
 await p.click('#parcelGradeDetails summary');
 assert.equal(await p.locator('#parcelGradeRows>div').count(),2);
 assert.match(await p.textContent('#parcelGradeRows'),/人行道/);
 assert(await p.evaluate(()=>!!ParcelEditor.review().terrainOverlay));
 await capture('Unified');
 await click('undo');assert.deepEqual(await levelState(),initial);
 await click('redo');assert.deepEqual(await levelState(),uniform);
 assert.equal(await draftCopy(),original);
 await save();
 const stored=(await state()).manual;
 for(const id of ids)assert.equal(stored[id],-142.7);
 await p.reload();await p.waitForFunction(()=>draft.revision===2&&!pendingPaint);
 await enter();await pick(0);await pick(1,true);assert.deepEqual(await levelState(),uniform);
 await click('parcelMerge');
 assert.equal((await state()).selected.length,1);
 await save();
 const kept=(await state()).manual;
 assert.equal(kept[ids[0]],-142.7);assert(!Object.hasOwn(kept,ids[1]));
 await enter();await pick(0);await click('parcelAuto');await save();
 assert.deepEqual((await state()).manual||{},{});
 // 通过 UE 来源字段模拟只读原生地形，仅测试工作台，不连接编辑器。
 await setBase('ue');await enter();await pick(0);
 assert.match(await p.innerText('#parcelLevelHint'),/垫高/);
 const native=await levelState();
 await p.fill('#parcelElevation','-20');await click('parcelUnify');
 assert.deepEqual(await levelState(),native);
 assert(!(await state()).dirty);
 assert(await p.locator('#parcelNote.pe-error').isVisible());
 await capture('NativeBlocked');
 await p.fill('#parcelElevation',String((native[0].levelCm+55)/100));await click('parcelUnify');
 assert((await state()).dirty);
 // 回到设计坡地，在已有建筑的地块上改变台面，检查楼体尺寸及锁定约束。
 await click('undo');
 await p.click('#parcelExit');
 await setBase('design');await enter();await pick(0);
 const lotId=(await state()).selected[0];
 await p.click('#parcelBuild');await p.waitForSelector('#cityEditor[open]');
 const revision=(await state()).revision;
 await p.click('#ceSave');
 await p.waitForFunction(r=>draft.revision>r&&!$('cityEditor').open&&!pending,revision);
 const building=()=>p.evaluate(key=>arr().find(c=>c.cityLotId===key),lotId);
 const building0=await building();
 assert(building0);
 await enter();await pick(0);
 await p.fill('#parcelDelta','0.375');await click('parcelLift');
 assert.deepEqual(await building(),building0);
 const liveHeight=await p.evaluate(id=>viewItems().find(c=>c.id===id).positionCm[2],building0.id);
 assert(Math.abs(liveHeight-building0.positionCm[2]-37.5)<.01);
 await capture('LiftBuilding');
 await save();
 const building1=await building();
 assert.deepEqual(building1.cityForm,building0.cityForm);
 assert.deepEqual(building1.positionCm.slice(0,2),building0.positionCm.slice(0,2));
 assert(Math.abs(building1.positionCm[2]-building0.positionCm[2]-37.5)<.01);
 await p.evaluate(async id=>patch([{...objects.get(id),locked:true}]),building1.id);
 await enter();await pick(0);await pick(1,true);
 assert((await levelState())[0].locked);
 for(const name of ['parcelUnify','parcelLift','parcelDrop','parcelAuto','parcelMerge'])assert(await p.isDisabled('#'+name));
 assert.match(await p.textContent('#parcelLevelHint'),/锁定/);
 await capture('Locked');
 await pick(0,true);assert(await p.isEnabled('#parcelLift'));
 assert.deepEqual(errors,[]);
 console.log('PASS · 坡地临街标高、多选分别升降、统一负标高、恢复自动、合并清理、撤销重做、原生地形挖低拒绝与垫高、既有建筑随台面升降与锁定保护');

} catch(e){if(p){console.log(await p.evaluate(()=>[$('note').textContent,$('parcelNote').textContent,ParcelEditor.review()?.lots?.map(v=>[v.id,v.areaM2]),ParcelEditor.selection(),document.querySelector('dialog[open]')?.id,$('ceSave')?.disabled]));await p.screenshot({path:path.join(work,'err.png')});} throw e;}
finally{await browser?.close();worker.kill();}
})().catch(e=>{console.error(e);process.exitCode=1});
