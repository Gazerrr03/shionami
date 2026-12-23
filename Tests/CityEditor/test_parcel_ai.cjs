/** node Tests/CityEditor/test_parcel_ai.cjs。全部在内存中运行，无浏览器、服务或真实 AI 调用。 */
'use strict';
const assert=require('node:assert/strict');
const P=require('../../Scripts/LevelControl/Web/parcel_ai.js');
const R=require('../../Scripts/LevelControl/Web/city_recipe.js');
const F=require('../../Scripts/LevelControl/Web/city_form.js');

const rect={id:'streets/private/lot/72',positionCm:[8200,7300,86],sizeCm:[1800,1600,1],yawDegrees:30};
const curved={id:'streets/private/lot/43',positionCm:[0,0,98],yawDegrees:0,sizeCm:[2800,2200,1],
  curved:true,polygonCm:[[-1500,-1100],[900,-1100],[1140,-1050],[1340,-910],[1480,-690],
    [1500,-450],[1290,1090],[-1200,1020]]};
const lots=[rect,curved],ids=['city/office_01','city/home_02'];
const locks={usage:'auto',minHeightCm:900,maxHeightCm:2800,maxVolumeM3:6200,coveragePct:79};
const snapshot=JSON.stringify({lots,ids,locks});
const ctx=P.context(lots,locks);
assert.deepEqual(ctx.lots.map(r=>r.id),['p01','p02']);
assert.equal(ctx.lots[1].curved,true);
assert.doesNotMatch(JSON.stringify(ctx),/8200|7300|positionCm|polygonCm|yawDegrees|private|city\//);
const local=P.preview(lots,locks,null,ids);
const region={...locks,totalVolumeM3:4050};
const budgeted=P.preview(lots,region,null,ids);
assert.equal(P.context(lots,region).locks.totalVolumeM3,4050);
const sumV=rows=>rows.reduce((sum,b)=>sum+Math.abs(F.lots.area(b.planFootprintsCm[0]))*b.sizeCm[2]/1e6,0);
assert.ok(sumV(budgeted.buildings)<=region.totalVolumeM3);
assert.ok(sumV(local.buildings)>region.totalVolumeM3);
assert.throws(()=>P.context(lots,{...locks,totalVolumeM3:1}),/最低可建体积/);
assert.throws(()=>P.context(lots,{...locks,totalVolumeM3:0}),/区域体积/);
assert.equal(local.source,'local');
assert.match(local.note,/未调用 AI/);
assert.deepEqual(local,P.preview(lots,locks,null,ids));
const office={id:'p01',usage:'office',heightCm:2700,coveragePct:75,window:'ribbon',material:'metal'};
const home={id:'p02',usage:'residential',heightCm:2047,coveragePct:72,window:'grid',material:'concrete'};
const answer={rows:[home,office],note:'转角布置住宅楼。'};
const result=P.preview(lots,locks,answer,ids);
assert.equal(result.source,'codex');
assert.deepEqual(result.rows.map(r=>r.id),lots.map(l=>l.id));
assert.deepEqual(result.buildings.map(c=>c.id),ids);
assert.deepEqual(result.rows.map(r=>r.heightCm),[2700,2047]);
assert.deepEqual(result.buildings.map(c=>c.cityForm.use),['office','home']);
assert.deepEqual(result.buildings.map(c=>c.cityStyle.material),['metal','concrete']);
assert.equal(result.buildings[1].cityLotFit.sourceCm.length,8);
assert.ok(result.buildings[1].planFootprintsCm[0].length>=6);
for(const output of [local,result])for(const [i,b] of output.buildings.entries()){
  R.validate(b);
  assert.equal(b.positionCm[2],lots[i].positionCm[2]);
  assert.equal(b.cityLotId,lots[i].id);
  const a=F.lots.area(b.planFootprintsCm[0])/1e4;
  const volume=a*b.sizeCm[2]/100;
  assert.ok(volume<=locks.maxVolumeM3);
  assert.ok(Math.abs(output.rows[i].volumeM3-volume)<.001);
  assert.ok(output.rows[i].coveragePct<=locks.coveragePct);
  const base=R.scan([b])[0],edit=R.init(base,[b]);
  edit.params.floors+=1;
  const revised=R.compose(base,[b],edit,R.solve(edit));
  R.validate(revised);
  assert.equal(revised.cityForm.floors,b.cityForm.floors+1);
  assert.deepEqual(revised.cityLotFit,b.cityLotFit);
}
const bounds=[260,261,490,510,990,1011,1666,21501,24409,24410].map(h=>{
  const output=P.preview([rect],{minHeightCm:h,maxHeightCm:h,usage:'commercial'},null,[ids[0]]);
  assert.equal(output.rows[0].heightCm,h);
  assert.equal(output.buildings[0].cityForm.use,'shop');
  return output.buildings[0];
});
const concave={...rect,id:'private/concave',positionCm:[0,0,15],yawDegrees:0,concave:true,
  polygonCm:[[-900,-800],[900,-800],[900,200],[100,200],[100,800],[-900,800]],
  buildPolygonCm:[[-900,-800],[900,-800],[900,200],[-900,200]]};
const cropped=P.preview([concave],{coveragePct:60},null,['city/cropped']);
assert.equal(cropped.buildings[0].cityLotFit.sourceCm.length,4);
assert.equal(cropped.rows[0].coveragePct,Math.round(100000*cropped.rows[0].footprintM2/240)/1000);
for(const bad of [{maxVolumeM3:1},{usage:'factory'},{minHeightCm:250},{maxHeightCm:24411},
  {coveragePct:1},{coveragePct:48.9},{maxHeightCm:400,minHeightCm:420},{usage:true},{extra:'file'}])
  assert.throws(()=>P.context(lots,bad));
for(const bad of [[rect,rect],[],[{...rect,occupiedBy:'other'}],[{...rect,buildingId:'other'}],
  [{...rect,buildable:false}],[{...rect,positionCm:[NaN,1,1]}],Array(25).fill(rect)])assert.throws(()=>P.context(bad));
for(const bad of [[ids[0],ids[0]],['city/../other','city/p'],['city/one'],['other','city/two']])
  assert.throws(()=>P.preview(lots,locks,null,bad));
for(const bad of [{...office,id:'p03'},{...office,id:'p02'},{...office,extra:0},{...office,heightCm:900.25},
  {...office,heightCm:2900},{...office,usage:'school'},{...office,coveragePct:80},{...office,window:'door'}])
  assert.throws(()=>P.preview(lots,locks,{...answer,rows:[bad,home]},ids));
assert.throws(()=>P.preview(lots,{...locks,usage:'office'},answer,ids));
assert.throws(()=>P.preview(lots,locks,{...answer,rows:[home]},ids));
assert.equal(snapshot,JSON.stringify({lots,ids,locks}));
if(process.argv.includes('--json'))process.stdout.write(JSON.stringify({ctx,answer,buildings:[
  ...result.buildings,...local.buildings,cropped.buildings[0],bounds[0],bounds.at(-1)
]}));
else console.log('ParcelAI deterministic preview, editable lot fit, exact limits and invalid inputs OK');
