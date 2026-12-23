'use strict';
const assert=require('node:assert/strict');
const R=require('../../Scripts/LevelControl/Web/rain_library.js');
const M=require('../../Scripts/LevelControl/Web/street_markings.js');
const example=require('../../Examples/RainCrossing.json');

function offline(){
  const marks=R.markings(),found=M.scan(example.components,marks);
  assert.equal(found.length,118);assert.equal(found.filter(r=>r.type==='arrow').length,24);
  assert.equal(found.filter(r=>r.type==='zebra').length,3);
  const stop={id:'v1',layer:'MARK_停止线',name:'stop',points:[[0,0],[3.2,0],[3.2,.4],[0,.4],[0,0]]};
  assert.deepEqual(M.classifyFeature(stop,100),{type:'stop',confidence:.99,matched:true});
  assert.equal(M.classifyFeature(stop,100,{enabled:false}).matched,false);
  assert.equal(M.classifyFeature(stop,100,{threshold:1}).matched,false);
  for(const layer of ['MAIN','CROSS','ROAD','Boulevard','Avenue','ARC','CenterLine','道路中心线','墙体','A-WALL']){
    assert.equal(M.classifyFeature({...stop,layer,name:'v1'},100).type,'unknown',layer);
  }
  const slant={points:[[0,0],[2.4,1.8],[2.328,1.896],[-.072,.096]]};
  assert.equal(M.classifyFeature(slant,100).type,'lane');
  assert.equal(M.classifyFeature(slant,1).matched,false);
  const custom={kind:'box',id:'test/stripe',sizeCm:[300,12,1],collision:false};
  assert.equal(M.scan([custom],[])[0].type,'lane');
  const walls=[{...custom,kind:'wall'},{...custom,id:'white_wall_line'},
    {...custom,editorGroup:'墙体'},{...custom,sizeCm:[300,12,200]},{...custom,collision:true}];
  assert.equal(M.scan(walls,[]).length,0);
  const manual={...custom,trafficMarking:'arrow'};
  assert.equal(M.scan([manual],[],{enabled:false})[0].type,'arrow');
  assert.equal(M.scan([custom],[],{enabled:false}).length,0);
  assert.equal(M.scan([custom],[],{enabled:true,threshold:1})[0].source,'待核');
  console.log('通过 · 原库 118 组，图纸单位、斜线、阈值、墙体、人工改类。');
}

async function browserCheck({page,click,precise,idle,capture}){
  const show=async()=>{
    if(!await page.isVisible('#streetRecognition'))await click('[data-panel="build"]');
    if(!await page.locator('#streetRecognition').evaluate(el=>el.open))await click('#streetRecognition summary');
    await page.waitForFunction(()=>RainLibrary.ready&&$('markCount').textContent.includes('118'));
  };
  await show();await page.selectOption('#markSource','原街');await page.selectOption('#markType','arrow');
  assert.equal(await page.locator('#markItems option').count(),24);
  const n=await page.evaluate(()=>objects.size);await click('#markLocate');
  assert.equal(await page.evaluate(()=>selection[0]),'rain/street/line/skin');
  assert.equal(await page.evaluate(()=>objects.size),n);
  await capture('Recognition');
  await page.evaluate(()=>patch([{kind:'box',id:'qa/custom_bar',positionCm:[60000,0,0],sizeCm:[300,12,1],collision:false}]));
  await show();await page.selectOption('#markSource','识别');await page.selectOption('#markType','lane');
  await page.waitForFunction(()=>$('markDetail').textContent.includes('qa/custom_bar'));
  await page.locator('#markThreshold').evaluate(el=>{el.value='100';el.dispatchEvent(new Event('input'));});
  await page.selectOption('#markSource','待核');
  await page.selectOption('#markManual','zebra');
  await page.waitForFunction(()=>objects.get('qa/custom_bar').trafficMarking==='zebra'&&!pending);
  await click('#markAuto');await page.selectOption('#markType','zebra');await page.selectOption('#markSource','人工');
  assert.equal(await page.locator('#markItems option').count(),1);
  assert.equal(await page.evaluate(()=>StreetMarkings.settings().enabled),false);
  await click('#markAuto');await page.evaluate(()=>patch([],['qa/custom_bar']));
  await click('#street');await precise();
  const values=()=>page.evaluate(()=>{
    const rows=StreetCanvas.review().components;
    const others=JSON.stringify(rows.filter(r=>r.role!=='marking'));
    const marks=rows.filter(r=>r.role==='marking');
    return {others,count:marks.length,arrows:marks.filter(c=>c.streetPart==='arrow').length,
      stops:marks.filter(c=>c.streetPart==='stop').length,center:marks.find(c=>c.streetPart==='center')?.sizeCm[1]};
  });
  const before=await values();assert.ok(before.count>0);assert.equal(before.arrows,0);
  await click('#markingStyle summary');
  await click('input[type=checkbox][data-mark=arrow]');await precise();
  await click('input[type=checkbox][data-mark=stop]');await precise();
  await page.fill('input[type=number][data-mark=center]','150');await page.keyboard.press('Tab');await precise();
  const on=await values();assert.equal(on.others,before.others);assert.equal(on.stops,0);assert.ok(on.arrows>0);assert.equal(on.center,19.5);
  const positions=()=>page.evaluate(()=>Object.fromEntries(StreetCanvas.review().components.filter(c=>
    ['arrow','signal'].includes(c.streetPart)).map(c=>[c.id,c.positionCm])));
  const left=await positions();
  await page.selectOption('#markDirection','right');await precise();
  const right=await positions();
  for(const key of Object.keys(left))assert.notDeepEqual(left[key],right[key]);
  await page.selectOption('#markDirection','inherit');await precise();assert.deepEqual(left,await positions());
  await page.locator('#markingStyle').evaluate(el=>el.scrollIntoView({block:'center'}));
  await capture('Generation');
  await click('input[data-feature=markings]');await precise();
  const off=await values();assert.equal(off.count,0);assert.equal(off.others,before.others);
  await click('input[data-feature=markings]');await precise();assert.deepEqual(await values(),on);
  await click('#generate');await idle();await page.reload();await page.waitForFunction(()=>!!draft.draftId&&!pending);
  assert.equal(await page.evaluate(()=>street.markingStyle.center.scale),1.5);
  assert.equal(await page.evaluate(()=>arr().filter(r=>r.streetPart==='arrow').length),on.arrows);
  console.log('浏览器通过 · 定位不新增、人工改类、标线总开关及分项和参数重载。');
}
if(require.main===module)offline();
module.exports=browserCheck;
