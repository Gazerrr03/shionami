/* 原楼参照与多塔内院的往返。默认用雨夜街区原件，指定 --draft 时只复制输入，隔离保存。 */
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {once}=require('node:events'),{spawn}=require('node:child_process'),{chromium}=require('playwright');
const root=path.resolve('Saved/CityV3/CourtWeb'),key='rain/architecture/far/skystack/body';
const read=p=>JSON.parse(fs.readFileSync(p,'utf8').replace(/^\uFEFF/,''));
const custom=process.argv[2]==='--draft',source=custom?process.argv[3]:'Examples/RainCrossing.json';
const records=custom?Object.values(read(source).objects):read(source).components;
const base=records.find(x=>x.id===key);
assert(base&&base.positionCm[0]===9900&&base.positionCm[1]===21440,'此样例需要雨夜街区的叠层塔楼');
fs.mkdirSync(root,{recursive:true});
const dir=fs.mkdtempSync(path.join(root,'test-'));
fs.writeFileSync(path.join(dir,'scene.json'),JSON.stringify({components:records}));
const py=process.env.LABPY||'E:/epic game/UE_5.9/Engine/Binaries/ThirdParty/Python3/3.13/Win64/python.exe';
const worker=spawn(py,['-B','-c',[
  "import sys,pathlib;sys.path.insert(0,'Scripts/LevelControl')",
  'import live_layout as ll; ll.ROOT=pathlib.Path(sys.argv[1]).resolve()',
  "ll.SCENE,ll.COMMAND,ll.RECEIPT=[ll.ROOT/(name+'.json') for name in ('scene','command','receipt')]",
  'import whitebox_server; whitebox_server.run()'
].join(';'),dir],{env:{...process.env,TEMP:dir,TMP:dir,TMPDIR:dir},stdio:['ignore','pipe','inherit'],windowsHide:true});
(async()=>{
 let browser,p;const errors=[];
 try{
  const url=(await once(worker.stdout,'data'))[0].toString().trim();
  browser=await chromium.launch({executablePath:process.env.UE_CHROME||'C:/Program Files/Google/Chrome/Application/chrome.exe',
    args:['--enable-unsafe-swiftshader','--disable-background-networking']});
  p=await browser.newPage({viewport:{width:1620,height:1000}});
  p.setDefaultTimeout(18000);
  p.on('pageerror',e=>errors.push(e.message));
  p.on('dialog',async d=>{if(!d.message().startsWith('解除后将恢复'))errors.push(d.message());await d.accept();});
  const loaded=()=>p.waitForFunction(k=>!!draft.draftId&&objects.has(k)&&window.CityEditor&&!pendingPaint,key);
  const open=async()=>{
    await p.evaluate(k=>CityEditor.openByAnchor(k),key);
    await p.waitForSelector('#cityEditor[open]');
    assert.equal(await p.textContent('#ceBuilding'),'叠层塔楼');
  };
  const frame=()=>p.evaluate(()=>new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(()=>ok()))));
  const loadFile=async()=>{
    const data=await p.evaluateHandle(base64=>{
      const files=new DataTransfer();
      files.items.add(new File([Uint8Array.from(atob(base64),c=>c.charCodeAt(0))],'Courtyard.3dm'));
      return files;
    },fs.readFileSync('Examples/P1/Courtyard.3dm').toString('base64'));
    await p.dispatchEvent('#ceMassPick','drop',{dataTransfer:data});await data.dispose();
  };
  await p.goto(url);await loaded();await open();
  const revision=await p.evaluate(()=>draft.revision);
  await p.click('#cityEditor [data-set=priority][data-value=P1]');
  if(await p.locator('#ceMassGo').count())await p.click('#ceMassGo');
  await p.waitForSelector('#ceExchange');
  assert.match(await p.textContent('#ceMassExport'),/导出参照/);
  // 被撤销的在途响应即使在重做后返回，也不能再改动建筑。
  let ok,hold;const started=new Promise(resolve=>{ok=resolve;}),ready=new Promise(resolve=>{hold=resolve;});
  await p.route('**/massing',async route=>{ok();await ready;await route.continue();},{times:1});
  await loadFile();await started;
  await p.click('#ceUndo');await p.click('#ceRedo');
  const late=p.waitForResponse(r=>r.url().endsWith('/massing'));hold();await (await late).finished();await frame();
  assert.equal(await p.locator('[data-mf]').count(),0);
  assert.equal(await p.textContent('#ceMassNote'),'');
  const signal=p.waitForResponse(r=>r.url().endsWith('/massing'));
  await loadFile();const trial=await (await signal).json();await p.waitForSelector('#ceExchange[aria-busy=false]');
  assert(!trial.error,trial.error);
  assert.equal(trial.objects,9);assert.equal(trial.mass.tiers.length,5);
  assert.equal(trial.mass.tiers[0].regions[0].ringsCm.length,2);
  assert.equal(trial.mass.tiers[2].regions.length,2);
  assert.equal(trial.mass.levelsCm.at(-1),4220);
  assert.deepEqual(trial.mass.referenceBoundaryCm,[[-2000,-1640],[2000,-1640],[2000,1640],[-2000,1640]]);
  assert.equal(await p.locator('[data-mf]').count(),5);
  assert.match(await p.innerText('.mx-profile'),/900\.80 m² 投影 · 5768\.01 m² 楼面/);
  assert.equal(await p.evaluate(()=>draft.revision),revision);
  await p.click('#ceMassDetach');await frame();await p.click('#ceUndo');await frame();
  if(await p.locator('#ceMassGo').count())await p.click('#ceMassGo');
  assert.equal(await p.locator('[data-mf]').count(),5);
  assert.equal(await p.textContent('#ceMassNote'),'');
  await p.click('#ceSave');
  await p.waitForFunction(v=>!pending&&!$('cityEditor').open&&draft.revision===v+1,revision);
  const rows=Object.values(read(path.join(dir,'draft.json')).objects),item=rows.find(x=>x.id===key);
  assert.deepEqual(item.cityMassing,trial.mass);
  assert.equal(item.citySource.length,2);
  assert.equal(item.cityForm.priority,'P1');
  assert.equal(item.cityForm.floors,12);
  assert.equal(item.yawDegrees,-90);
  const parts=JSON.parse(item.cityModules);
  assert.equal(parts.filter(m=>/\/court\/(jambL|jambR)$/.test(m[0])).length,2);
  assert(parts.filter(m=>m[0].includes('/court/')).every(m=>m[10]===1));
  assert.equal(item.positionCm[2],15);
  assert.equal(item.cityMassing.referenceOriginCm[2],15);
  assert.equal(item.sizeCm[2],4220);
  const ids=new Set(item.citySource.map(x=>x.id));
  // 以传给隔离服务的实际 JSON 为准，序列化会把坐标 -0 正规化成 0。
  const initial=read(path.join(dir,'scene.json')).components;
  assert.deepEqual(initial.filter(x=>!ids.has(x.id)),rows.filter(x=>!ids.has(x.id)));
  const dest=custom?'FromDraft':'FromOriginal';
  await p.reload();await loaded();await open();
  await p.click('#ceMassGo');
  assert.equal(await p.locator('[data-mf]').count(),5);
  assert.match(await p.innerText('.mx-profile'),/按原楼参照对齐/);
  assert(await p.isDisabled('#ceSave'));
  const downloaded=p.waitForEvent('download');
  await p.click('#ceMassExport');const exported=await downloaded;
  assert(exported.suggestedFilename().includes(trial.mass.stamp.slice(0,7)));
  await exported.saveAs(path.join(root,dest+'.3dm'));
  assert.deepEqual(errors,[]);
  fs.writeFileSync(path.join(root,dest+'.json'),JSON.stringify({components:rows}));
  console.log('PASS ·',dest,'拖入 9 个实体并保留中庭、双塔与原楼备份，撤销过期回包及解除约束后可恢复。',rows.length,'objects',JSON.parse(item.cityModules).length,'parts');
 }catch(err){
  if(p){console.log(errors.slice(0,3),await p.evaluate(()=>['note','ceStatus','ceMassNote'].map(k=>document.getElementById(k)?.textContent)).catch(()=>[]));
    await p.screenshot({path:path.join(root,'Failure.png')}).catch(()=>{});}
  throw err;
 }finally{await browser?.close();worker.kill();}
})().catch(e=>{console.error(e.stack);process.exitCode=1;});
