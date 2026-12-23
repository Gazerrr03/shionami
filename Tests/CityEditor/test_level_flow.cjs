'use strict';
const {run,assert}=require('./workbench_v4.cjs');
run('LevelFlow',{},async({p,shot,frame,ready,load})=>{
  const click=async sel=>{await p.click(sel,{timeout:5500});await ready();await frame();};
  const view=async k=>assert.equal(await p.getAttribute('body','data-work'),k);
  const tool=key=>click('#tools [data-tool="'+key+'"]');
  await view('draw');assert(!await p.isVisible('#street'));await shot('Empty');
  await click('#heightSample');
  assert.equal(load().revision,1);
  await shot('Sample');await click('[data-work=walk]');await view('walk');
  assert.match(await p.innerText('#routeResult'),/可通行/);await shot('Pass');
  await p.fill('#walkRadius','90');await p.locator('#walkRadius').blur();await frame();
  assert.match(await p.innerText('#routeResult'),/通道过窄/);await shot('Block');
  await click('#pieTab');await shot('UE');
  await click('#pieBack');
  await click('#undo');assert.equal(await p.evaluate(()=>objects.size),0);
  await tool('floor');
  const rect=await p.locator('#plan').boundingBox();
  const drag=async(x,y,dx,dy)=>{
    await p.mouse.move(rect.x+x,rect.y+y);await p.mouse.down();
    await p.mouse.move(rect.x+x+dx,rect.y+y+dy,{steps:5});await p.mouse.up();await ready();await frame();
  };
  await drag(65,65,380,320);
  assert.equal(await p.evaluate(()=>current()?.kind),'floor');
  for(const key of ['box','platform','ramp','stairs','wall']){
    await tool(key);
    await drag(90,150,160,key==='platform'||key==='box'?80:0);
    assert.equal(await p.evaluate(()=>current()?.kind),key);
    if(key==='platform'){
      await click('#levelUp');assert.equal(await p.evaluate(()=>point(current())[2]),50);
      await click('#useSurface');assert.equal(await p.inputValue('#baseZ'),'210');
    }
  }
  await click('#refineToggle');await shot('Menu');await click('[data-work=city]');await view('city');
  assert(await p.isVisible('#street'));
  await click('[data-work=draw]');await click('#levelTerrain');await p.waitForSelector('#terrainExit',{timeout:4000});await view('draw');await click('#terrainExit');
  await click('#refineToggle');await click('#aiDeepen');assert(await p.isVisible('#laInput'));
  console.log('PASS level flow');
},{width:1440,height:900}).catch(e=>{console.error(e);process.exitCode=1;});
