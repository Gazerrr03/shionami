/* 鼠标驱动原楼及新增灯箱。仅使用 E 盘独立草案。node Tests/CityEditor/test_city_ad_gizmo.cjs */
'use strict';
const {run,read,assert}=require('./workbench_v4.cjs');
const L=require('../../Scripts/LevelControl/Web/rain_library.js');
const R=require('../../Scripts/LevelControl/Web/city_recipe.js');
const building=R.scan(L.place('building/rain/hub'))[0],id=building.anchorId;
const original=L.signs(id).find(r=>r.art==='watchA');
const close=(a,b,d=.001)=>assert(Math.abs(a-b)<d,a+' ≠ '+b);
run('AdsGizmo',{scene:read('Examples/RainCrossing.json')},async({p,shot,ready,frame,load})=>{
  const model=p.locator('#ceModel');
  const offset=()=>p.evaluate(()=>[0,1,2].map(i=>+document.querySelector('[data-ad-field="'+i+'"]').value));
  const gizmo=()=>model.evaluate(c=>JSON.parse(c.dataset.adGizmo));
  const at=async pt=>{const b=await model.boundingBox();return [b.x+pt[0],b.y+pt[1]];};
  async function wait(key){
    await p.waitForFunction(k=>{
      const g=JSON.parse($('ceModel').dataset.adGizmo||'null');
      return g?.id===k&&g?.x&&+$('ceModel').dataset.triangles>2000;
    },key);
    await frame();
  }
  async function open(key){
    assert(await p.evaluate(([b,k])=>CityEditor.openAds(b,k),[id,key]));
    await wait(key);
    assert.equal(await p.inputValue('#adUnit'),key);
  }
  async function save(){
    await p.click('#ceSave');await p.waitForFunction(()=>!$('cityEditor').open);await ready();
  }
  async function drag(axis,dx,dy,{snap=false,cancel=false,shotName=''}={}){
    const g=await gizmo(),[x,y]=await at(g[axis]);
    await p.mouse.move(x,y);
    if(snap)await p.keyboard.down('Shift');
    await p.mouse.down();await p.mouse.move(x+dx,y+dy,{steps:5});await frame();await frame();
    assert.equal((await gizmo()).drag,axis);
    const during=await offset();
    if(shotName)await shot(shotName);
    if(cancel==='pointer')await model.evaluate(c=>c.dispatchEvent(new PointerEvent('pointercancel',{pointerId:1})));
    else if(cancel)await p.keyboard.press('Escape');
    await p.mouse.up();
    if(snap)await p.keyboard.up('Shift');
    await frame();await frame();
    assert.equal((await gizmo()).drag,'');
    if(!cancel)assert.deepEqual(await offset(),during);
    return during;
  }
  const ad=k=>p.click('[data-ad="'+k+'"]');
  await open(original.id);
  const start=await offset(),origin=(await gizmo()).center;
  assert(await p.isDisabled('#ceUndo'));
  const temp=await drag('center',23,-12,{cancel:true});
  assert.notDeepEqual(temp,start);
  assert.deepEqual(await offset(),start);
  assert(await p.isDisabled('#ceSave'));assert(await p.isDisabled('#ceUndo'));
  assert.deepEqual((await gizmo()).center,origin);
  await shot('Original');
  await drag('z',0,11,{cancel:'pointer'});
  assert.deepEqual(await offset(),start);assert(await p.isDisabled('#ceUndo'));
  const horizontal=await drag('x',26,7,{snap:true});
  assert(horizontal[0]>start[0]);close(horizontal[0]*10,Math.round(horizontal[0]*10));
  close(horizontal[1],start[1]);close(horizontal[2],start[2]);
  await p.keyboard.press('Control+z');await frame();
  assert.deepEqual(await offset(),start);assert(await p.isDisabled('#ceUndo'));
  await drag('z',9,-17,{cancel:true});
  assert(await p.isEnabled('#ceRedo'));
  await p.click('#ceRedo');await frame();
  assert.deepEqual(await offset(),horizontal);
  const vertical=await drag('z',11,-15,{snap:true});
  close(vertical[0],horizontal[0]);close(vertical[1],horizontal[1]);
  assert(vertical[2]>horizontal[2]);close(vertical[2]*10,Math.round(vertical[2]*10));
  const beforeOrbit=(await gizmo()).center;
  const [x,y]=await at([115,210]);
  await p.mouse.move(x,y);await p.mouse.down();await p.mouse.move(x-34,y+8,{steps:5});await p.mouse.up();await frame();
  const oblique=(await gizmo()).center;
  assert.notDeepEqual(beforeOrbit,oblique);
  const diagonal=await drag('center',-14,9,{shotName:'Oblique'});
  assert(diagonal[0]<vertical[0]&&diagonal[2]<vertical[2]);close(diagonal[1],vertical[1]);
  const moved=(await gizmo()).center;
  close(moved[0]-oblique[0],-14,.04);close(moved[1]-oblique[1],9,.04);
  const target=(await gizmo()).targets.find(t=>t.id!==original.id&&Math.hypot(t.center[0]-moved[0],t.center[1]-moved[1])>95);
  assert(target);
  await p.mouse.click(...await at(target.center));await frame();
  assert.notEqual(await p.inputValue('#adUnit'),original.id);
  await save();await p.reload();await ready();
  await open(original.id);assert.deepEqual(await offset(),diagonal);
  await p.selectOption('#adSide','1');await p.click('#adAdd');await frame();
  const board=await p.inputValue('#adUnit');await wait(board);
  const local=await offset(),changed=await drag('x',18,0,{snap:true});
  close(local[0],changed[0]);assert(changed[1]>local[1]);close(changed[2],local[2]);
  await shot('Right');await save();
  const real=Object.values(load().objects).find(c=>c.id==='city/board/'+board);
  close(real.positionCm[1],building.positionCm[1]+100*changed[1],.11);
  await p.reload();await ready();await open(board);
  assert.deepEqual(await offset(),changed);
  await ad('toggle');await frame();assert.equal((await gizmo()).x,null);
  await ad('toggle');await wait(board);
  console.log('PASS · 广告点选、两轴与斜视平面拖动、10 cm 吸附、取消、撤销重做、保存重开和侧墙坐标。');
}).catch(e=>{console.error(e);process.exitCode=1;});
