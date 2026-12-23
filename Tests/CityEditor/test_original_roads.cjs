// 从工程根目录运行。默认用发布样例与两条已编辑路段。可将已复制的草案作为只读参数。
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {spawn}=require('node:child_process'),{once}=require('node:events'),{chromium}=require('playwright');
const python=process.env.LABPY||'E:/epic game/UE_5.9/Engine/Binaries/ThirdParty/Python3/3.13/Win64/python.exe';
const root=path.resolve(process.env.ROAD_QA_DIR||'Saved/CityV4/OriginalRoads');
fs.mkdirSync(root,{recursive:true});
const scratch=fs.mkdtempSync(path.join(root,'test-'));
process.env.TEMP=process.env.TMP=scratch;
const read=file=>JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,''),(k,v)=>v===0?0:v);
const saved=process.argv[2]?read(process.argv[2]):null;
const scene=read('Examples/RainCrossing.json');
if(saved){
  scene.components=Object.values(saved.objects);scene.street=saved.street;
}else{
  const road={widthCm:1200,bikeCm:150,walkCm:300,depthCm:1200,frontCm:1200};
  scene.street={version:1,network:true,radiusCm:600,roads:[
    {...road,id:'road_1',a:[-56500,1000,0],b:[-36800,1000,0]},
    {...road,id:'road_2',a:[-45937,1000,0],b:[-45937,-17500,0]}],parcelEdits:[]};
}
const original=scene.components.filter(c=>c.id.startsWith('rain/street/'));
const env=original.find(c=>c.liveEnvironment).liveEnvironment;
const protectedRows=scene.components.filter(c=>!c.generatedBy&&!c.id.startsWith('rain/street/')&&c.id!=='rain/weather/sky/skin');
fs.writeFileSync(path.join(scratch,'scene.json'),JSON.stringify(scene));
const worker=spawn(python,['-B','-c',[
  "import sys,pathlib;sys.path.insert(0,'Scripts/LevelControl')",
  "import live_layout as ll; ll.ROOT=pathlib.Path(sys.argv[1]).resolve()",
  "ll.SCENE,ll.COMMAND,ll.RECEIPT=[ll.ROOT/(n+'.json') for n in ('scene','command','receipt')]",
  "import whitebox_server;whitebox_server.run()"
].join(';'),scratch],{windowsHide:true,stdio:['ignore','pipe','inherit']});
async function run(){
  let browser,page,approve=false;
  const errors=[],dialogs=[];
  const draftFile=path.join(scratch,'draft.json');
  const verify=(active,turn=220)=>{
    const d=read(draftFile),o=d.objects,all=Object.values(o);
    for(const c of protectedRows)assert.deepEqual(o[c.id],c,c.id);
    assert.deepEqual(all.filter(c=>c.liveEnvironment).map(c=>c.liveEnvironment),[env]);
    assert.deepEqual(d.street.roads.slice(0,2),scene.street.roads);
    assert.equal(d.street.roads.length,active?4:2);
    const legacy=all.filter(c=>c.id.startsWith('rain/street/'));
    if(active){
      assert.equal(legacy.length,0);
      assert.equal(o['rain/weather/sky/skin'].rainRoadArchive.rows.length,original.length);
      const j=d.streetReview.junctions.find(j=>j.id==='rain_ew/rain_ns');
      assert.equal(j.type,'cross');assert.equal(j.corners.length,4);
      assert.ok(j.corners.every(c=>c.roadRadiusCm===turn));
      for(const c of scene.components.filter(c=>c.generatedBy==='street'))assert.deepEqual(o[c.id],c,c.id);
    }else{
      assert.equal(legacy.length,original.length);
      for(const c of original)assert.deepEqual(o[c.id],c,c.id);
      assert.ok(!o['rain/weather/sky/skin'].rainRoadArchive);
    }
    return d;
  };
  try{
    const url=(await once(worker.stdout,'data'))[0].toString().trim();
    browser=await chromium.launch({executablePath:process.env.UE_CHROME||'C:/Program Files/Google/Chrome/Application/chrome.exe',
      args:['--enable-unsafe-swiftshader','--disable-background-networking']});
    page=await browser.newPage({viewport:{width:1650,height:1000}});
    page.on('pageerror',e=>errors.push(e.message));
    page.on('dialog',async d=>{dialogs.push(d.message());if(approve)await d.accept();else await d.dismiss();});
    page.setDefaultTimeout(15000);
    const click=async selector=>{
      if(selector==='#street'&&!await page.isVisible('#street'))await page.click('[data-panel="build"]');
      await page.click(selector);
    };
    const ready=()=>page.waitForFunction(()=>draft.draftId&&window.OriginalRoads&&!pending);
    const precise=()=>page.waitForFunction(()=>StreetCanvas.precise&&!pendingPaint);
    const idle=()=>page.waitForFunction(()=>!StreetCanvas.active&&!pending);
    const capture=name=>page.screenshot({path:path.join(scratch,name+'.png')});
    await page.goto(url);await ready();verify(false);
    await click('#street');await precise();
    assert.equal(await page.evaluate(()=>StreetCanvas.items().filter(c=>c.id.startsWith('rain/street/')).length),original.length);
    await capture('Original');
    await click('#originalRoads');await precise();
    assert.equal(await page.evaluate(()=>StreetCanvas.review().issues.length),0);
    assert.equal(await page.evaluate(()=>StreetCanvas.items().filter(c=>c.id.startsWith('rain/street/')).length),0);
    await capture('Preview');
    await click('#undo');await precise();assert.equal(await page.evaluate(()=>StreetCanvas.rules().roads.length),2);
    await click('#redo');await precise();
    await click('#generate');await page.waitForFunction(()=>!document.querySelector('#roads').inert);
    assert.ok(dialogs.at(-1).includes('封存'));assert.equal(verify(false).revision,0);
    approve=true;await click('#generate');await idle();const converted=verify(true);
    await click('#undo');await page.waitForFunction(()=>objects.has('rain/street/road/solid')&&!pending);verify(false);
    await click('#redo');await page.waitForFunction(()=>!objects.has('rain/street/road/solid')&&!pending);verify(true);
    await page.reload();await ready();await click('#street');await precise();
    await page.selectOption('#roadSelect','2');
    await page.fill('input[data-road="radiusCm"]','5.5');await page.keyboard.press('Tab');await precise();
    await capture('Radius');
    await click('#generate');await idle();const changed=verify(true,550);
    await page.reload();await ready();await click('#street');await precise();
    await click('#originalRoads');await idle();const restored=verify(false);
    await require('./test_street_markings.cjs')({page,click,precise,idle,capture});
    assert.deepEqual(errors,[]);
    const report={original:original.length,buildings:protectedRows.filter(c=>c.kind==='city_building').length,
      roads:changed.street.roads,lights:env.localLights.length,protected:protectedRows.length,
      revisions:[converted.revision,changed.revision,restored.revision],confirmed:dialogs.length};
    fs.writeFileSync(path.join(scratch,'Review.json'),JSON.stringify(report,null,2));
    console.log(scratch,JSON.stringify(report));
  }catch(e){
    if(page){
      console.error(errors,dialogs,await page.evaluate(()=>['roadNote','roadWarnings','note'].map(id=>document.getElementById(id)?.textContent)));
      await page.screenshot({path:path.join(scratch,'Failure.png')});
    }
    throw e;
  }finally{
    if(browser)await browser.close();
    if(worker.exitCode===null&&worker.signalCode===null){
      const stopped=once(worker,'exit');
      if(worker.kill())await stopped;
    }
    fs.rmSync(path.join(scratch,'whitebox-session.json'),{force:true});
  }
}
run().catch(e=>{console.error(e.message.slice(0,450));process.exitCode=1;});
