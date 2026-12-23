/** 仅使用随包的样例，不读取当前用户的存档。node Tests/CityEditor/test_catalog.cjs */
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const root=path.resolve(__dirname,'../..');
const file=path.join(root,'Scripts/LevelControl/Web/city_catalog.js');
const {scan,overlaps}=require(file);
const example=name=>JSON.parse(fs.readFileSync(path.join(root,'Examples',name+'.json'),'utf8')).components;
const rain=example('RainCrossing'), block=example('RainCrossing-Blockout'), shop=example('corner-shop');
const arch='rain/architecture/';
const at=(result,id)=>result.find(o=>o.id===id);
const near=(a,b,tol=.1)=>assert(Math.abs(a-b)<=tol, a+' ≠ '+b);
const nearXYZ=(a,b)=>a.forEach((n,i)=>near(n,b[i],.01));
function profile(b) {
  assert(b.ids.includes(b.anchorId));
  assert(b.positionCm.length===3 && b.positionCm.every(Number.isFinite));
  assert(b.sizeCm.length===3 && b.sizeCm.every(v=>Number.isFinite(v)&&v>0));
  assert(b.name&&b.group&&b.notes.length);
  const {floors,groundCm,floorCm,window,bays,use,corner}=b.params;
  assert(['mixed','home','office','shop'].includes(use));
  assert(['square','chamfer','round'].includes(corner));
  assert(['curtain','grid','tall','ribbon','solid'].includes(window));
  assert(Number.isInteger(floors)&&floors>=1&&floors<=40);
  assert(groundCm>=260&&groundCm<=850);
  assert(floorCm>=250&&floorCm<=600);
  assert(Number.isInteger(bays)&&bays>=1&&bays<=24);
  near(b.sizeCm[2],groundCm+(floors-1)*floorCm);
}
function verify(cs,count,members,source) {
  const snapshot=JSON.stringify(cs);
  const all=scan(cs);
  assert.equal(JSON.stringify(cs),snapshot);
  assert.deepEqual(scan(cs.slice().reverse()),all,'楼号和归属应不依赖枚举顺序');
  assert.equal(all.length,count);
  assert.equal(new Set(all.map(b=>b.id)).size,count);
  const ids=all.flatMap(b=>b.ids);
  const authored=cs.map(c=>c.id).filter(k=>source==='sample'||k.startsWith(arch)&&!k.startsWith(arch+'site/'));
  assert.equal(ids.length,members);
  assert.equal(new Set(ids).size,members);
  assert.deepEqual(ids.sort(),authored.sort());
  for(const b of all) {
    assert.equal(b.source,source);
    assert.deepEqual(b.missingIds,[]);
    assert.deepEqual(b.adjustedIds,[]);
    assert.deepEqual(b.overlapIds,[]);
    assert(b.sizeCm[0]/b.params.bays>=120);
    profile(b);
  }
  return all;
}
const lots=verify(rain,46,220,'rain');
const white=verify(block,18,32,'blockout');
const [sample]=verify(shop,1,16,'sample');
const context={window:{}};
vm.runInNewContext(fs.readFileSync(file,'utf8'),context);
assert.equal(JSON.stringify(context.window.CityCatalog.scan(rain)),JSON.stringify(lots));
assert.deepEqual(scan(example('components')),[]);
assert.deepEqual(scan([shop[0]]),[]);
assert.deepEqual(scan(rain.map(c=>({...c,kind:'city_building'}))),[]);
assert.deepEqual(scan([null,{}, {id:'rain/architecture/left/cinema/user-added',kind:'wall'}]),[]);
assert.equal(sample.id,'sample/shop');
assert.deepEqual(sample.positionCm,[0,600,0]);
assert.deepEqual(sample.sizeCm,[1200,1230,800]);
const hub=at(lots,'rain/hub'), stairs=at(lots,'rain/stairs'), archive=at(lots,'rain/across/archive');
assert.equal(hub.ids.length,33);
assert.equal(hub.params.radiusCm,750);
assert.equal(hub.params.corners,'left');
assert.equal(hub.params.corner,'round');
assert.deepEqual(hub.positionCm,[3920,2860,15]);
assert.deepEqual(hub.sizeCm,[4000,2600,4820]);
assert.equal(stairs.ids.length,45);
assert.equal(stairs.yawDegrees,-90);
assert.deepEqual(stairs.sizeCm,[1440,3030,6525]);
assert.deepEqual(archive.positionCm,[3285,-3340,15]);
assert.deepEqual(archive.sizeCm,[3380,2730,2215]);
assert.equal(archive.yawDegrees,-90);
assert.equal(archive.anchorId,arch+'across/archive/shell');
for(const [key,id] of [['backs/south/skin','hub'],['backs/west/skin','hub'],['store/s0/shop/arc','hub'],
    ['foyer/solid','hub'],['arcliner/skin','hub'],['clock/skin','hub'],['video/skin','hub'],
    ['returns/ocean/skin','right/ocean'],['returns/cinema/skin','left/cinema'],['returns/stair/skin','stairs'],
    ['stairs/rail1/solid','stairs'],['stairs/shop/skin','stairs'],['far/west_top/skin','stairs'],
    ['far/tail/skin','far/east_tail'],['remote/south/skin','remote/south'],['remote/west/skin','remote/west']]) {
  assert.equal(lots.find(b=>b.ids.includes(arch+key)).id,'rain/'+id,key);
}
for(const b of white) {
  const other=at(lots,b.id.replace('/blockout/','/'));
  assert.deepEqual(other.sizeCm,b.sizeCm);
  assert.deepEqual(other.positionCm,b.positionCm);
  assert.equal(other.yawDegrees,b.yawDegrees);
}
const both=scan([...rain,...block]);
assert.equal(both.length,64);
assert(at(both,'rain/hub').notes.some(n=>n.includes('叠加')));
assert(at(both,'rain/blockout/hub').notes.some(n=>n.includes('叠加')));

// 完整旋转、平移、等比缩放和非统一 Z 变化不应导致独立调整误报。
const turn=57,theta=turn*Math.PI/180;
const move=([x,y,z])=>[1300+1.2*(x*Math.cos(theta)-y*Math.sin(theta)),
  -78+1.2*(x*Math.sin(theta)+y*Math.cos(theta)),345+z*1.03];
const enlarge=([w,d,h])=>[w*1.2,d*1.2,h*1.03];
const shifted=scan(rain.map(c=>({...c,positionCm:move(c.positionCm),sizeCm:enlarge(c.sizeCm),
  yawDegrees:(c.yawDegrees??0)+turn})));
for(const b of lots){
  const live=at(shifted,b.id);
  profile(live);
  nearXYZ(live.positionCm,move(b.positionCm));
  nearXYZ(live.sizeCm,enlarge(b.sizeCm));
  near((live.yawDegrees-b.yawDegrees-turn+360)%360,0);
  assert.deepEqual(live.adjustedIds,[]);
  assert.deepEqual(live.overlapIds,[]);
}
// 主定位件缺失时，连同只有一片立面的远景也应恢复同一地块。
const anchors=new Set(lots.map(b=>b.anchorId));
const fallback=scan(rain.filter(c=>!anchors.has(c.id)));
for(const b of lots) {
  const alt=at(fallback,b.id);
  assert.notEqual(alt.anchorId,b.anchorId);
  assert.deepEqual(alt.missingIds,[b.anchorId]);
  nearXYZ(alt.positionCm,b.positionCm);
  nearXYZ(alt.sizeCm,b.sizeCm);
  assert.deepEqual(alt.overlapIds,[]);
}
const skin=arch+'across/archive/skin';
const partial=scan(rain.map(c=>c.id===skin?{...c,positionCm:[0,0,19],locked:true}:c));
assert.deepEqual(at(partial,archive.id).adjustedIds,[skin]);
assert(at(partial,archive.id).notes.some(n=>n.includes('锁定')));
assert.deepEqual(at(partial,hub.id),hub);
const duplicate=at(scan([...rain,at(rain,skin)]),archive.id);
assert(!duplicate.ids.includes(skin));
assert(duplicate.notes.some(n=>n.includes('重复 ID')));
const bad=scan(rain.map(c=>c.id===skin?{...c,sizeCm:[5,NaN,500]}:c));
assert.deepEqual(at(bad,archive.id).missingIds,[skin]);
const compressed=scan(rain.map(c=>c.id===archive.anchorId?{...c,heightCm:170}:c));
profile(at(compressed,archive.id));
assert.equal(at(compressed,archive.id).params.floors,1);
const touch={positionCm:[0,0,0],sizeCm:[1300,80,600],yawDegrees:45};
const slide=(d,z)=>({...touch,positionCm:[-d/Math.SQRT2,d/Math.SQRT2,z]});
assert(!overlaps(touch,slide(80,0)));
assert(!overlaps(touch,slide(75,600)));
assert(overlaps(touch,slide(75,599)));
assert(!overlaps(touch,null));
const overlap=scan(rain.map(c=>archive.ids.includes(c.id)?
    {...c,positionCm:[c.positionCm[0]+2100,...c.positionCm.slice(1)]}:c));
assert.deepEqual(at(overlap,archive.id).overlapIds,['rain/across/atelier']);
assert.deepEqual(at(overlap,'rain/across/atelier').overlapIds,[archive.id]);
assert(!at(overlap,'rain/across/atelier').ids.includes(skin));
const times=[];
for(let n=0;n<300;n++){
  const t=performance.now();
  scan(rain);
  if(n>=50) times.push(performance.now()-t);
}
times.sort((a,b)=>a-b);
console.log('PASS 46 栋 220 件，18 栋白盒 32 件，商铺 16 件。覆盖归属、姿态、缺件、穿叠、浏览器与 Node。');
console.log('Node 预热 50 次，扫描 592 件 250 次 P50 / P95 (ms)',times[124].toFixed(3),times[237].toFixed(3));
