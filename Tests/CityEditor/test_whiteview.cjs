/** 离线主视图联测。仅读内置示例和页内临时数据，禁止访问工作草案。 */
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {pathToFileURL}=require('node:url');
const root=path.resolve(__dirname,'../..'),tmp=path.join(root,'Saved/Temp');
fs.mkdirSync(tmp,{recursive:true});
process.env.TMP=process.env.TEMP=process.env.TMPDIR=tmp;
const {chromium}=require('playwright');
const url=pathToFileURL(path.join(root,'LiveLayout.html')).href;
const options={viewport:{width:1600,height:990},deviceScaleFactor:1,offline:true};
const errors=[];
async function page(browser){
  const p=await browser.newPage(options);
  p.on('pageerror',e=>errors.push(e.message));
  p.on('console',m=>{if(m.text().includes('WebGL: INVALID'))errors.push(m.text());});
  p.setDefaultTimeout(16000);
  return p;
}
async function layout(p,expect){
  await p.waitForFunction(ids=>[plan,model,white].filter(c=>c.clientWidth&&c.clientHeight).map(c=>c.id).join(' ')==ids,expect);
}
const ready=(p,n)=>p.waitForFunction(count=>white.dataset.ready==='true'&&+white.dataset.items===count&&
  white.width===Math.round(white.clientWidth*Math.min(2,devicePixelRatio))&&!pendingPaint,n);
async function system(browser){
  const p=await page(browser),requests=[];
  p.on('request',r=>requests.push(r.url().split('/').at(-1)));
  await p.goto(url);
  await p.setInputFiles('#jsonfile',path.join(root,'Examples/RainCrossing.json'));
  await p.waitForFunction(()=>objects.size===592);
  await p.selectOption('#level','all');
  await layout(p,'plan');
  await p.click('#modes [data-mode=both]');
  await layout(p,'plan model');
  assert(!requests.includes('city_context.js')&&!requests.includes('city_original.js'));
  const before=await p.evaluate(()=>JSON.stringify(arr()));
  await p.selectOption('#whiteQuality','detail');
  await layout(p,'plan white');
  await ready(p,580);
  const stats=await p.evaluate(()=>({...white.dataset}));
  assert.equal(+stats.fallback,0);
  assert(+stats.triangles>400000&&+stats.batches<+stats.instances);
  await p.selectOption('#whiteQuality','compare');
  await layout(p,'plan model white');
  await p.click('[data-mode=plan]');
  await layout(p,'plan');
  await p.click('[data-mode=model]');
  await layout(p,'model white');
  await p.click('[data-mode=both]');
  for(const id of ['plan','model','white']){
    await p.click('[data-expand='+id+']');
    await layout(p,id);
    assert(await p.evaluate(id=>$(id).clientWidth===innerWidth&&$(id).clientHeight===innerHeight,id));
    await p.keyboard.press('Escape');
    await layout(p,'plan model white');
  }
  await p.click('#cityPick');
  await p.click('[data-expand=plan]');
  await p.click('[data-solo=model]');
  await p.click('[data-solo=white]');
  await layout(p,'white');
  await p.evaluate(()=>focusSelection(arr().filter(c=>c.id.startsWith('rain/architecture/hub')).map(c=>c.id)));
  await ready(p,580);
  await p.locator('#white').click();
  assert(await p.evaluate(()=>selection.length>10&&selection.some(k=>k.includes('architecture/hub'))));
  await p.locator('#white').dblclick();
  await p.waitForSelector('#cityEditor[open]');
  await p.keyboard.press('Escape');
  await p.waitForSelector('#cityEditor[open]',{state:'hidden'});
  await layout(p,'white');
  const cam0=await p.evaluate(()=>({...cam}));
  await p.mouse.move(785,500);await p.mouse.down();await p.mouse.move(845,505);await p.mouse.up();
  await p.mouse.wheel(0,-150);
  await p.waitForFunction(v=>cam.az!==v.az&&cam.zoom>v.zoom&&!pendingPaint,cam0);
  assert.equal(await p.getAttribute('#white','data-uploads'),stats.uploads);
  await p.click('#soloRestore');
  await layout(p,'plan model white');
  assert(await p.evaluate(expected=>JSON.stringify(arr())===expected,before));
  for(const width of [1150,680,360,320]){
    await p.setViewportSize({width,height:810});
    assert(await p.evaluate(()=>{
      const r=$('whiteQuality').getBoundingClientRect();
      return document.body.scrollWidth<=innerWidth&&document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)===$('whiteQuality');
    }));
  }
  await p.reload();
  await layout(p,'plan model white');
  await p.close();
  console.log('PASS · 雨夜街区 '+stats.items+' 件，'+stats.triangles+' 三角面，'+stats.batches+' 批。精度、双模、独占、选择、取景、窄屏与草案隔离');
}
async function modules(browser){
  const p=await page(browser);
  await p.goto(url);
  await p.selectOption('#whiteQuality','detail');
  const count=await p.evaluate(()=>{
    const b=CityRecipe.create('demo',[0,0,0],[]),state=CityRecipe.init(b,[]);
    const m=CityForm.build(state.params);
    setObject(CityRecipe.compose(b,[],state,m));ui();fit();
    return m.parts.length;
  });
  await ready(p,1);
  assert.equal(+await p.getAttribute('#white','data-instances'),count);
  assert(+await p.getAttribute('#white','data-batches')<=3);
  await p.evaluate(()=>{
    objects.clear();setObject(CityKitLayout.component({id:'kit',example:'corner_shop'}));
    ui();fit();
  });
  await p.waitForFunction(()=>white.dataset.triangles==='1868');
  await p.evaluate(()=>{
    objects.clear();
    setObject({kind:'arc_wall',id:'arc',positionCm:[0,0,0],radiusCm:750,sweepDegrees:90,sizeCm:[375*Math.PI,30,460]});
    setObject({kind:'stairs',id:'stairs',stepCount:15,positionCm:[200,500,0]});
    setObject({kind:'wall',id:'wall',positionCm:[0,300,0],openings:[{id:'d',kind:'door',centerCm:500,widthCm:120,heightCm:220}]});
    setObject({kind:'round_pillar',id:'pillar',positionCm:[0,0,0]});
    setObject({kind:'ramp',id:'ramp',positionCm:[500,500,0]});
    setObject({kind:'asset_mesh',id:'unknown',assetPath:'unknown',positionCm:[500,0,0],sizeCm:[20,20,20],sourceSizeCm:[20,20,20]});
    ui();fit();
  });
  await ready(p,6);
  assert.equal(+await p.getAttribute('#white','data-fallback'),1);
  assert(+await p.getAttribute('#white','data-instances')>=22);
  await p.close();
  console.log('PASS · 参数楼、立面拼装、弧墙、门洞、楼梯、圆柱、坡道与未知资产降级');
}
async function lots(browser){
  const p=await page(browser);
  await p.goto(url);
  await p.selectOption('#whiteQuality','compare');
  await p.evaluate(()=>{
    const target={id:'angled',positionCm:[200,250,0],sizeCm:[500,500,1],yawDegrees:28,
      polygonCm:[[-500,-300],[900,-300],[900,800],[-240,800],[-500,-300]]};
    const legacy={id:'rect',positionCm:[-1700,100,0],sizeCm:[780,610,1],yawDegrees:-45};
    draft.streetReview={lots:[target,legacy]};
    for(let i=0;i<40;i++)setObject({kind:'asset_mesh',assetPath:'road_wedge',generatedBy:'street',id:'w'+i,
      role:'walk',positionCm:[2000+i*35,250,0],sizeCm:[30,26,12],yawDegrees:i*2,
      planFootprintsCm:[[[-15,-13],[15,-13],[-15,13]]]});
    ui();fit();
  });
  await ready(p,42);
  assert.equal(+await p.getAttribute('#white','data-batches'),3);
  assert.equal(+await p.getAttribute('#white','data-fallback'),0);
  for(const id of ['plan','model','white']){
    await p.click('[data-expand='+id+']');
    await layout(p,id);
    await p.evaluate(()=>{frame(CityWhite.lots().slice(0,1),true);manualView=true;});
    await p.waitForFunction(()=>!pendingPaint);
    for(const [x,y,target] of [[-440,650,false],[790,350,true]]){
      const position=await p.evaluate(([id,x,y])=>{
        if(id==='plan'){const [u,v]=screen([x,y]);return {x:u,y:v};}
        const c=Math.cos(cam.az),s=Math.sin(cam.az),scale=.79*cam.scale*cam.zoom;
        const dx=x-cam.x,dy=y-cam.y;
        return {x:$(id).clientWidth/2+(c*dx-s*dy)*scale,y:$(id).clientHeight/2-(s*dx+c*dy)*Math.sin(cam.tilt)*scale};
      },[id,x,y]);
      await p.locator('#'+id).click({position});
      assert.equal(await p.evaluate(()=>CityWhite.isLot(draft.streetReview.lots[0])),target,id+' '+x+','+y);
    }
    await p.evaluate(()=>select([]));await p.click('#soloRestore');
  }
  assert(await p.evaluate(()=>CityWhite.lotAt([-1700,100],{button:0})===draft.streetReview.lots[1]));
  await p.close();
  console.log('PASS · 多边形斜边内外拾取、旧版矩形和 40 个楔形补面共用母件');
}
async function noGPU(browser){
  const p=await page(browser);
  await p.addInitScript(()=>{
    const get=HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext=function(kind,...args){return kind==='webgl2'?null:get.call(this,kind,...args);};
  });
  await p.goto(url);
  await p.selectOption('#whiteQuality','detail');
  await p.waitForSelector('#whiteQuality:disabled');
  await layout(p,'plan model');
  assert.equal(await p.inputValue('#whiteQuality'),'proxy');
  await p.close();
  console.log('PASS · 无 WebGL 2 时保留可用包围体视图');
}
(async()=>{
  const browser=await chromium.launch({headless:true,executablePath:process.env.UE_CHROME||
    'C:/Program Files/Google/Chrome/Application/chrome.exe',args:['--enable-unsafe-swiftshader','--disable-background-networking']});
  try{await system(browser);await modules(browser);await lots(browser);await noGPU(browser);assert.deepEqual(errors,[]);}
  finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
