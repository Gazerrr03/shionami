/** 隔离服务回归。真实生成道路，在三种主视图中选择地块。整个测试不接入 UE。 */
'use strict';

const fs=require('node:fs'),assert=require('node:assert/strict'),path=require('node:path');
const {chromium}=require('playwright'),{spawn}=require('node:child_process'),{once}=require('node:events');
const root=path.resolve(__dirname,'../..');
process.chdir(root);
fs.mkdirSync('Saved/Temp',{recursive:true});
const dir=fs.mkdtempSync('Saved/Temp/lot-check-');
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
 p=await browser.newPage({viewport:{width:1600,height:980},deviceScaleFactor:.8});p.setDefaultTimeout(15000);
 const errors=[];p.on('pageerror',e=>errors.push(e.message));
 const prompts=[];p.on('dialog',d=>{prompts.push(d.message());d.dismiss()});
 await p.goto(url);
 await p.waitForFunction(()=>!!draft.draftId);
 await p.evaluate(async()=>{const b=CityRecipe.create('old',[-60000,-60000,0],[]),s=CityRecipe.init(b,[]);
  await patch([CityRecipe.compose(b,[],s,CityForm.build(s.params))]);});
 await p.locator('#street').evaluate(el=>el.click());await p.click('#roadExample');
 await p.waitForFunction(()=>StreetCanvas.precise);
 await p.click('#generate');await p.waitForFunction(()=>draft.streetReview?.lots?.length);
 const lot=await p.evaluate(()=>draft.streetReview.lots.find(l=>l.polygonCm.length===4&&l.sizeCm[0]>=1250));
 assert.ok(lot);
 const before=await p.evaluate(()=>({old:JSON.stringify(objects.get('old')),n:objects.size,lots:draft.streetReview.lots.length}));
 await p.selectOption('#whiteQuality','compare');
 await p.waitForFunction(()=>white.dataset.ready==='true'&&!pendingPaint);
 await p.evaluate(id=>{frame([CityWhite.lots().find(v=>v.id.id===id)],true);manualView=true;},lot.id);
 await p.waitForFunction(()=>!pendingPaint);
 for(const key of ['plan','model','white']){
   await p.locator('#'+key).click();
   assert(await p.evaluate(()=>!$('lotAction').hidden&&selection.length===0));
   await p.evaluate(()=>select([]));
 }
 await p.evaluate(()=>choose('line'));
 await p.locator('#white').click();
 assert(await p.evaluate(()=>$('lotAction').hidden));
 await p.evaluate(()=>choose('pick'));
 await p.locator('#plan').dblclick();
 await p.waitForSelector('#cityEditor[open]');
 await p.click('#ceTabs [data-value=volume]');
 if(!await p.isVisible('#ceN-widthCm'))await p.click('#ceFields [data-set=footprint][data-value=free]');
 assert.ok(Math.abs(+await p.inputValue('#ceN-widthCm')*100-lot.sizeCm[0]+200)<.1);
 const setWidth=async metres=>{
   await p.fill('#ceN-widthCm',String(metres));await p.press('#ceN-widthCm','Tab');
   await p.waitForFunction(v=>+document.querySelector('#ceN-widthCm').value===v,metres);
 };
 await setWidth(Math.ceil(lot.sizeCm[0]/100)+1);
 await p.click('#ceSave');
 await p.waitForFunction(()=>$('cityEditor').open&&!$('ceSave').disabled);
 assert.match(prompts[0],/超出地块/);
 assert.equal(await p.evaluate(()=>draft.revision),2);
 await setWidth(10);
 await p.click('#ceSave');
 await p.waitForFunction(()=>draft.revision===3&&!$('cityEditor').open);
 const id=await p.evaluate(key=>arr().find(c=>c.cityLotId===key)?.id,lot.id);
 assert.ok(id);
 const city=JSON.parse(fs.readFileSync(path.join(dir,'draft.json'),'utf8')).objects[id];
 assert.equal(city.cityLotId,lot.id);
 assert(city.positionCm.every((x,i)=>Math.abs(x-lot.positionCm[i])<=.001));
 await p.click('#fileToggle');
 const [file]=await Promise.all([p.waitForEvent('download'),p.click('#save')]);
 const dest=path.join(dir,'copy.json');
 await file.saveAs(dest);
 const downloaded=JSON.parse(fs.readFileSync(dest,'utf8'));
 assert.equal(downloaded.components.find(c=>c.id===id).cityLotId,lot.id);
 const floors=downloaded.components.filter(c=>c.streetPart==='forecourt');
 assert(floors.length&&floors.every(c=>c.collision&&c.generatedBy==='street'));
 assert.equal(downloaded.components.length,before.n+1+floors.length);
 before.n+=floors.length;
 await p.reload();await p.waitForFunction(()=>draft.revision===3);
 assert.equal(await p.evaluate(()=>CityWhite.lots().length),before.lots-1);
 await p.evaluate(key=>CityEditor.openLot(key),lot.id);
 await p.waitForSelector('#cityEditor[open]');
 await p.click('#ceTabs [data-value=volume]');
 assert.equal(await p.inputValue('#ceN-widthCm'),'10');
 assert(await p.isDisabled('#ceSave'));
 await setWidth(9);await p.click('#ceSave');
 await p.waitForFunction(()=>draft.revision===4&&!$('cityEditor').open);
 assert(await p.evaluate(([id,lot,before])=>objects.size===before.n+1&&
   objects.get(id).cityForm.widthCm===900&&objects.get(id).cityLotId===lot.id&&
   JSON.stringify(objects.get('old'))===before.old,[id,lot,before]));
 assert.equal(prompts.length,1);
 assert.deepEqual(errors,[]);
 console.log('PASS · '+before.lots+' 地块，三视窗选取、工具隔离、越界取消、后端与下载持久化、原楼保留与稳定 ID 重开');
}finally{await browser?.close();worker.kill();}
})().catch(e=>{console.error(e);process.exitCode=1;});
