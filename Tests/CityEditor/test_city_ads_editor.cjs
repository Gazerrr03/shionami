/* E 盘临时草案与真实浏览器，广告试装、拆除、重开与附着坐标。 */
'use strict';
const {run,read,assert,fs,path}=require('./workbench_v4.cjs');
const L=require('../../Scripts/LevelControl/Web/rain_library.js');
const R=require('../../Scripts/LevelControl/Web/city_recipe.js');
const b=R.scan(L.place('building/rain/hub'))[0],id=b.anchorId;
const unit=L.signs(id).find(r=>r.art==='watchA');
run('AdsWeb',{scene:read('Examples/RainCrossing.json')},async({p,shot,ready,frame,load,root})=>{
  const get=()=>Object.values(load().objects),at=k=>get().find(c=>c.id===k);
  const call=async(key=id,ad=unit.id)=>{
    assert.equal(await p.evaluate(([key,ad])=>CityEditor.openAds(key,ad),[key,ad]),true);
    await p.waitForSelector('#adUnit, #adAdd');
    await frame();
  };
  const save=async()=>{
    await p.click('#ceSave');await p.waitForFunction(()=>!$('cityEditor').open);await ready();
  };
  const act=k=>p.click('[data-ad="'+k+'"]');
  await call();
  await p.waitForFunction(()=>+$('ceModel').dataset.triangles>2000);
  if(await p.evaluate(()=>!!$('ceModel').dataset.adState)){
    await p.waitForFunction(()=>+$('ceModel').dataset.ads>=10);
  }
  assert.equal(await p.inputValue('#adUnit'),unit.id);
  assert.equal(await p.locator('#adUnit option').count(),L.signs(id).length);
  assert.ok(await p.isDisabled('#ceSave'));
  await act('focus');await shot('Original');
  await p.selectOption('#adArt','sign03');
  await p.fill('[data-ad-field="widthCm"]','5.8');
  await p.fill('[data-ad-field="2"]','1.2');await frame();
  await act('toggle');await p.click('#ceUndo');
  assert.equal(await p.inputValue('#adArt'),'sign03');
  await p.click('[data-art="horizon"]');await p.selectOption('#adSide','1');await p.click('#adAdd');
  await frame();await shot('RightSide');
  await save();
  assert.equal(at(unit.id).sizeCm[0],580);
  assert.ok(Math.abs(at(unit.id).positionCm[2]-unit.positionCm[2]-120)<.01);
  assert.equal(at(unit.id).assetPath,L.signs().find(r=>r.art==='sign03').component.assetPath);
  let board=at(id).cityBoards[0],aid='city/board/'+board.key;
  assert.equal(at(aid).rainBoard.hostId,id);
  assert.equal(at(aid).yawDegrees,90);
  const pose=at(aid).positionCm;
  assert.ok(pose[0]>b.positionCm[0]+b.sizeCm[0]/2);
  await p.reload();await ready();await call(id,board.key);
  assert.equal(await p.inputValue('#adArt'),'horizon');
  await p.fill('[data-ad-field="2"]','4.7');await save();
  assert.ok(Math.abs(at(aid).positionCm[2]-b.positionCm[2]-470)<.01);
  await call();await act('restore');await save();
  assert.ok(!at(unit.id));assert.ok(!at(unit.hostId).rainSplit);assert.ok(at(aid));
  await call(id,board.key);await act('delete');await save();
  assert.ok(!at(aid));assert.ok(!at(id).cityBoards);
  await p.evaluate(()=>CityEditor.newBuilding());
  await p.click('#ceTabs [data-value="ads"]');await p.click('#adAdd');await save();
  const created=get().find(c=>c.cityBoards?.length);
  assert.ok(created?.cityModules);assert.ok(at('city/board/'+created.cityBoards[0].key));
  const before=at('city/board/'+created.cityBoards[0].key);
  const ret=await p.evaluate(async key=>{const h=clone(objects.get(key));h.positionCm[0]+=321;
    await patch([h]);return true;},created.id);
  assert.ok(ret);
  const after=at(before.id);assert.ok(Math.abs(after.positionCm[0]-before.positionCm[0]-321)<.01);
  const stale=await p.evaluate(async key=>{try{await patch([],[key]);return '';}catch(e){return e.message;}},after.id);
  assert.match(stale,/广告/);
  fs.writeFileSync(path.join(root,'Stats.json'),JSON.stringify({originals:L.signs(id).length,art:new Set(L.signs().map(r=>r.art)).size,
    linkedBoard:before.id,movedBy:after.positionCm[0]-before.positionCm[0],revision:load().revision},null,2));
  console.log('ADS_BROWSER_PASS',load().revision);
}).catch(e=>{console.error(e);process.exitCode=1;});
