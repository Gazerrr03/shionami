// 真实本机工作台，关卡信号和草案均在独立目录。用同名异路径地图验证隔离。
'use strict';
const {run,assert,fs,path}=require('./workbench_v4.cjs');
const home='/Game/AI_layout/level/NewMap',other='/Game/Neighbourhood/NewMap';
run('MapAndNetwork',{scene:{components:[]},'active-level':{package:home,epoch:'a'.repeat(32)}},
  async({p,dir,load,ready,frame,shot})=>{
  const before=load();
  const click=async s=>{await p.click(s);await frame();};
  const switchMap=async(pkg,c)=>{
    const file=path.join(dir,'active-level.json'),epoch=c.repeat(32);
    fs.writeFileSync(file+'.new',JSON.stringify({package:pkg,epoch}));fs.renameSync(file+'.new',file);
    await p.waitForFunction(epoch=>typeof levelContext!=='undefined'&&levelContext?.scope?.endsWith(epoch),epoch);
    await ready();await frame();
    assert.equal(await p.evaluate(()=>levelContext.package),pkg);
  };
  const draw=async()=>{
    await click('#refineToggle');await click('#workModes [data-work=city]');await click('#street');
    await p.evaluate(()=>{cam.scale=Math.min(plan.clientWidth/22200,plan.clientHeight/19000);cam.x=cam.y=0;paint();});
  };
  const pt=async q=>p.evaluate(q=>{const r=plan.getBoundingClientRect(),[x,y]=screen(q);return [r.left+x,r.top+y];},q);
  const idle=()=>p.waitForFunction(()=>StreetCanvas.active&&StreetCanvas.precise);
  await draw();
  for(const [name,count,blocks,scale,angle] of [['square',12,5,'1.25','137'],['fish',9,6,'.75','-37'],['grid',6,4,'1','30']]){
    await click('[data-net='+name+']');await p.selectOption('#rpScale',scale);
    await p.fill('#rpAngle',angle);await frame();
    if(name==='fish'){await shot('Templates');await p.mouse.click(...await pt([1000,-700]));}
    else await click('#rpPlace');
    await idle();
    assert.deepEqual(await p.evaluate(()=>[StreetCanvas.rules().roads.length,StreetCanvas.review()?.blocks?.length]),[count,blocks]);
    if(name==='grid')break;
    await p.keyboard.press('Control+z');await p.waitForFunction(()=>!StreetCanvas.rules().roads.length);
    assert.equal(await p.evaluate(()=>StreetCanvas.rules().roads.length),0);
  }
  await click('#openBlocks');
  const wait=()=>p.waitForFunction(()=>BlockPlanner.active&&!document.getElementById('bpSave').disabled);
  await wait();await p.selectOption('#bpRhythm','varied');await wait();
  const memo=()=>p.evaluate(()=>({ids:BlockPlanner.items.filter(x=>x.blockHouse).map(c=>c.id),paths:StreetCanvas.review().blockNetworks}));
  const a=await memo();
  assert(a.ids.length>0);assert.deepEqual(before,load());
  await switchMap(other,'b');
  const b=await p.evaluate(()=>({id:draft.draftId,scope:levelContext.scope,sync:levelContext.canSync,items:arr().length}));
  assert.notEqual(b.id,before.draftId);assert.equal(b.sync,false);assert.equal(b.items,0);
  await draw();
  const groups=[[[-7000,-5000],[0,-5000],[0,-1500]],[[5000,-3000],[5000,2000],[1000,2000]],[[-5500,1500],[-5500,5500],[-1500,5500]]];
  for(const [i,points] of groups.entries()){
    for(const q of points)await p.mouse.click(...await pt(q));
    if(!i)await p.keyboard.press('Enter');
    if(i===1)await p.mouse.click(...await pt(points[2]),{button:'right'});
  }
  await idle();
  const roads=()=>p.evaluate(()=>StreetCanvas.rules().roads.map(r=>[r.a.slice(0,2),r.b.slice(0,2)]));
  const wanted=groups.flatMap(row=>row.slice(1).map((end,i)=>[row[i],end]));
  assert.deepEqual(await roads(),wanted);
  const resume=await p.evaluate(()=>StreetCanvas.checkpoint().anchor);
  await switchMap(home,'c');await idle();await wait();
  assert.deepEqual(await memo(),a);assert.deepEqual(before,load());
  assert.equal(await p.inputValue('#bpRhythm'),'varied');
  assert.equal(await p.evaluate(async old=>{
    const res=await fetch('/edit',{method:'POST',headers:{'Content-Type':'application/json','X-Layout-Token':token,'X-Layout-Scope':old},
      body:JSON.stringify({action:'reload',draftId:draft.draftId,revision:draft.revision})});
    return res.ok;
  },b.scope),false);
  await switchMap(other,'d');await idle();
  assert.deepEqual(await roads(),wanted);assert.deepEqual(await p.evaluate(()=>StreetCanvas.checkpoint().anchor),resume);
  await p.keyboard.press('Enter');await click('#generate');await p.waitForFunction(()=>draft.revision===1&&!StreetCanvas.active);
  assert.deepEqual(before,load());
  const saved=JSON.parse(fs.readFileSync(path.join(dir,'Levels',b.scope.split('.')[0],'draft.json')));
  assert.equal(saved.street.roads.length,6);assert.equal(saved.draftId,b.id);
  await switchMap(home,'e');await idle();await wait();assert.deepEqual(await memo(),a);
  const land='/Game/QA/Land',parcel='/Game/QA/Parcel';
  await switchMap(land,'1');
  await click('#refineToggle');await click('#workModes [data-work=city]');await click('#openTerrain');
  await p.selectOption('#terrainPreset','hill');await p.selectOption('#terrainSize','127');
  await click('#terrainNew');await p.waitForFunction(()=>TerrainEditor.isDirty()&&!TerrainEditor.busy);
  const terrain=await p.evaluate(()=>TerrainEditor.checkpoint().local);
  await switchMap(parcel,'2');await click('#refineToggle');await click('#workModes [data-work=city]');await click('#openParcels');
  for(const q of [[-400,-400],[500,-400],[500,600]])await p.mouse.click(...await pt(q));
  const points=await p.evaluate(()=>ParcelEditor.checkpoint().sketch);
  assert.equal(points.length,3);
  await switchMap(land,'3');
  await p.waitForFunction(()=>TerrainEditor.active&&TerrainEditor.isDirty()&&!TerrainEditor.busy);
  assert.deepEqual(await p.evaluate(()=>TerrainEditor.checkpoint().local),terrain);
  await switchMap(parcel,'4');await p.waitForFunction(()=>ParcelEditor.active);
  assert.deepEqual(await p.evaluate(()=>ParcelEditor.checkpoint().sketch),points);
  console.log('PASS · 同名地图切换、原图试排、逐点续画、路网旋转、地形和手绘地块恢复');
}).catch(e=>{console.error(e);process.exitCode=1;});