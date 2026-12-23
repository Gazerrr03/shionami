/* 只在内存中装配。node Tests/CityEditor/test_city_parts.cjs */
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const web=path.resolve(__dirname,'../../Scripts/LevelControl/Web');
const F=require(path.join(web,'city_form.js')),S=require(path.join(web,'city_skins.js'));
const fixture=require('./plan_fixture.json');
const browser={window:{},TextEncoder};
for(const file of ['city_skins','city_footprint','city_access','city_plan','city_facade_finish','city_form','city_pbr'])
  vm.runInNewContext(fs.readFileSync(path.join(web,file+'.js'),'utf8'),browser);
const rect={params:F.normalize({priority:'P2',corner:'square',floors:5,widthCm:3600,depthCm:2400})};
const zone={id:'podium',fromFloor:1,toFloor:2,material:'brick',color:'#f0a3f1'};
const crown={id:'crown',fromFloor:4,toFloor:5,material:'stone',color:'#0088AC'};
function row(uid,kind,startPct,endPct,attrs={},s=rect){
  return {...S.defaults(S.list(s).find(d=>d.id===(attrs.id||'front'))),uid,name:'构件 '+uid,
    enabled:true,kind,startPct,endPct,fromFloor:2,toFloor:2,...attrs};
}
function build(pieces,faces=[],zones=[],s=rect){
  const args=[s.params,s.fit,s.mass,s.access,s.plan,faces,pieces,zones],before=JSON.stringify(args);
  const model=F.build(...args);
  assert.equal(before,JSON.stringify(args),'不能改写原始参数');
  assert.equal(JSON.stringify(model),JSON.stringify(browser.window.CityForm.build(...args)));
  const keys=new Set();
  for(const part of model.parts){
    const key=part[0];
    assert(!keys.has(key)&&/^[\w./-]{1,80}$/.test(key),key);
    assert(part.length===12&&part.slice(3,11).every(Number.isFinite)&&part.slice(6,9).every(v=>v>.1),key);
    assert.equal(typeof part[11],'boolean',key);
    keys.add(key);
  }
  return model;
}
function part(model,key){
  const r=model.parts.find(r=>r[0]===key);
  assert(r,key);
  return r;
}
const near=(a,b)=>assert(Math.abs(a-b)<.005,a+' ≠ '+b);
const lo=r=>r[5]-r[8]/2,hi=r=>r[5]+r[8]/2;
const base=F.build(rect.params);
assert.deepEqual(build([]),base);
const items=[
  row('p1','project',0,14,{material:'oak',color:'#abcdef',rail:'metal',depthCm:160}),
  row('p2','bay',14,28,{depthCm:92,window:'curtain'}),
  row('p3','window',30,48,{window:'ribbon'}),
  row('p4','walk',51,66,{rail:'solid',depthCm:220}),
  row('p5','balcony',70,85,{rail:'glass',depthCm:150}),
  row('p6','plain',85,100,{feature:'fins',window:'solid'}),
  row('p7','bay',14,28,{fromFloor:3,toFloor:5,depthCm:95})
];
const face={...S.defaults(S.list(rect)[0]),fromFloor:2,toFloor:2,material:'metal',color:'#112233'};
const built=build(items,[face],[zone,crown]);
assert.deepEqual(built,build(items.slice().reverse(),[face],[crown,zone]));
assert.deepEqual(base,build(items.map(f=>({...f,enabled:false}))));
const find=k=>part(built,'main/f2/part/u-'+k);
const deck=find('p1/project/deck'),bal=find('p5/returnL'),beam=find('p4/walk/beam');
near(deck[7],160);near(deck[8],16);near(hi(deck),rect.params.groundCm+18);
near(deck[4]+deck[7]/2,-rect.params.depthCm/2);assert(deck[11]);
for(const name of ['','sideL/','sideR/']){
  const cap=find('p1/balcony/'+name+'cap');
  near(hi(cap),hi(deck)+110);assert(cap[11]);
}
assert.equal(find('p1/beam')[1],'env_oak_ABCDEF');
assert.equal(find('p2/bay/sill')[1],'env_metal_112233');
assert.equal(find('p3/sill')[1],'env_metal_112233');
assert.equal(find('p5/balcony/infill')[1],'glass');
assert.equal(find('p6/panel')[1],'env_metal_112233');
assert.equal(find('p6/fins/blade0')[1],'env_metal_112233');
assert.equal(find('p4/balcony/panel')[1],'env_metal_112233');
assert.equal(part(built,'main/f2/front/gap0/panel')[1],'env_metal_112233');
assert.equal(part(built,'main/f2/right/sill')[1],'env_brick_F0A3F1');
assert.equal(part(built,'main/f3/part/u-p7/bay/head')[1],'wall');
assert.equal(part(built,'main/f4/part/u-p7/bay/head')[1],'env_stone_0088AC');
assert.equal(part(built,'main/f5/left/sill')[1],'env_stone_0088AC');
near(bal[7],170);near(beam[7],48);
assert(find('p4/door/leaf')[11]);assert(find('p1/door/leaf')[11]);
near(find('p2/glass')[4],-rect.params.depthCm/2-92+7.5);
near(find('p3/glass')[4],-rect.params.depthCm/2+7.5);
near(lo(find('p2/bay/sill')),hi(deck));near(hi(find('p2/bay/head')),rect.params.groundCm+rect.params.floorCm);
for(const k of ['sill','head','returnL','returnR'])assert(find('p2/bay/'+k)[11]);
const frontBefore=base.parts.filter(r=>r[0].startsWith('main/f1/'));
assert.deepEqual(build(items).parts.filter(r=>r[0].startsWith('main/f1/')),frontBefore);
const old={...rect,params:{...rect.params,recess:'balcony'}};
const reset=build(items.slice(0,2),[],[],old);
assert(!reset.parts.some(r=>r[0].startsWith('main/f2/balcony/')));
assert(reset.parts.some(r=>r[0].startsWith('main/f3/balcony/')));
assert.throws(()=>build([row('short','window',0,8,{id:'right',fromFloor:1})],[],[],
  {params:{...rect.params,recess:'arcade',recessCm:260}}),/内收面/);
const ribs=build([row('rib','project',8,38,{feature:'fins',depthCm:80,projectionCm:120})]);
near(part(ribs,'main/f2/part/u-rib/fins/blade0')[7],66);
for(const r of ribs.parts.filter(r=>r[0].startsWith('main/f2/transfer'))){
  const slab=part(ribs,'main/f2/part/u-rib/project/deck');
  assert(Math.abs(r[3]-slab[3])>=(r[6]+slab[6])/2-.01);
}
const finish=build(items,[],[],{params:{...rect.params,facadeFinish:'street'}});
assert(finish.parts.some(r=>r[0].includes('/finish/part/u-')));
const P=browser.window.CityPBR;
const panes=P.panes(P.apertures(finish.parts),'model','mixed');
assert(panes.some(r=>r.key.includes('/part/u-p2/')));
assert(!panes.some(r=>r.key.includes('/balcony/')));

// 同一地块的首层主入口不能被遮住，玻璃、栏杆和实墙共用同一组命中测试。
const lobby={params:F.normalize({...rect.params,priority:'P1',interior:'lobby'})};
const entrance=build([row('walk','walk',38,62,{fromFloor:1,toFloor:1},lobby)],[],[zone],lobby);
assert(part(entrance,'main/f1/part/u-walk/jambL')[11]);
assert(!entrance.parts.some(r=>r[0].includes('/priority/')&&r[1].startsWith('env_')));
for(const name of ['project','bay'])
  assert.throws(()=>build([row('x',name,39,61,{fromFloor:1})],[],[],lobby),/入口/);
const access=build([row('p','project',15,32,{id:'right',fromFloor:1,toFloor:1})],[],[],lobby);
assert(!access.parts.some(r=>r[0].endsWith('/door/leaf')));
near(hi(part(access,'main/f1/part/u-p/project/deck')),3);
const tower={params:fixture.cityForm,mass:fixture.cityMassing,access:fixture.cityAccess};
const occupied=row('stairs','walk',20,80,{id:'e0_4',fromFloor:1},tower);
assert.throws(()=>build([occupied],[],[],tower),/楼电梯/);
const slopeFit={version:1,sourceCm:[[-1600,-1100],[1800,-1100],[1200,1100],[-1500,1100]],setbackCm:100};
const lot={params:F.normalize({priority:'P2',floors:5},slopeFit),fit:slopeFit};
const slope=S.list(lot).find(d=>d.a[0]!==d.b[0]&&d.a[1]<d.b[1]);
const sloped=row('angle','bay',14,56,{id:slope.id,depthCm:100},lot);
const projection=build([sloped],[],[],lot);
near(part(projection,'main/f2/part/u-angle/bay/head')[9],Math.atan2(slope.b[1]-slope.a[1],slope.b[0]-slope.a[0])*180/Math.PI);
assert.throws(()=>build([{...sloped,depthCm:101}],[],[],lot),/退距/);
const joint={params:F.normalize({...rect.params,annex:'right',annexFloors:2})};
const split=build([row('q','bay',0,100,{id:'right',depthCm:120})],[],[],joint);
for(const side of ['l','r'])assert(part(split,'main/f2/part/u-q/'+side+'/bay/head'));
const hidden=row('covered','window',44,56,{id:'right'});
assert.throws(()=>build([hidden],[],[],joint),/附楼/);
assert(build([{...hidden,toFloor:3}],[],[],joint).notes.some(note=>note.includes('原连接')));
assert.throws(()=>build([items[1],{...items[1],uid:'other'}]),/重叠/);
assert.throws(()=>build(items,[{...face,kind:'walk'}]),/旧版/);
assert.throws(()=>build([row('p','window',49,51,{fromFloor:1})]),/门洞/);
for(const attrs of [{kind:'wrong'},{window:'solid'},{startPct:98},{uid:'-test'},{uid:'x/door'},{enabled:1},
  {name:' '},{name:'x'.repeat(25)},{depthCm:29},{color:'red'},{unknown:0}])
  assert.throws(()=>S.validateParts([{...items[1],...attrs}],[],rect));
for(const zones of [[{...zone,fromFloor:2}],[{...crown,toFloor:4}],[zone,{...crown,fromFloor:2}],
  [{...zone,material:'inherit'}],[zone,zone]])
  assert.throws(()=>S.validateParts([],zones,rect));
console.log('PASS · 同层六种构件、跨层分色、首层门洞、护栏、回墙、退距、附楼与浏览器复算。');
