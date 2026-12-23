/* 在独立内存中核验逐面装配、通行和裁剪。node Tests/CityEditor/test_city_skins.cjs */
'use strict';
const assert=require('node:assert/strict');
const path=require('node:path'),fs=require('node:fs'),vm=require('node:vm');
const web=path.resolve(__dirname,'../../Scripts/LevelControl/Web');
const S=require(path.join(web,'city_skins.js')),F=require(path.join(web,'city_form.js'));
const fixture=require('./plan_fixture.json');
const browser={window:{},TextEncoder};
for(const file of ['city_skins','city_footprint','city_access','city_plan','city_facade_finish','city_form','city_pbr'])
  vm.runInNewContext(fs.readFileSync(path.join(web,file+'.js'),'utf8'),browser);
const P=browser.window.CityPBR;
const close=(actual,expected)=>assert(Math.abs(actual-expected)<.005,actual+' ≠ '+expected);
function edit(state,id,changes={}){
  const face=S.list(state).find(f=>f.id===id);
  assert(face,id);
  return {...S.defaults(face),...changes};
}
function build(state,faces){
  const source=JSON.stringify({state,faces});
  const model=F.build(state.params,state.fit,state.mass,state.access,state.plan,faces);
  assert.equal(source,JSON.stringify({state,faces}),'原始参数应可撤销');
  const keys=new Set();
  for(const row of model.parts){
    const key=row[0];
    assert(!keys.has(key)&&/^[\w./-]{1,80}$/.test(key),key);
    assert(row.slice(3,11).every(Number.isFinite)&&row.slice(6,9).every(v=>v>.1),key);
    assert.equal(typeof row[11],'boolean',key);
    keys.add(key);
  }
  return model;
}
const rect={params:F.normalize({priority:'P2',corner:'square',floors:5})};
const base=build(rect,[]),all=S.list(rect);
assert.deepEqual(all.map(d=>d.id),['front','right','back','left']);
assert.deepEqual(base,F.build(rect.params));
assert.deepEqual(base,build(rect,all.map(S.defaults)));
assert.equal(S.list({params:{priority:'P3'}}).length,0);
const right=edit(rect,'right',{fromFloor:2,toFloor:3,startPct:15,endPct:65,kind:'balcony',
  depthCm:220,material:'brick',color:'#baC123',feature:'band',window:'solid'});
const upper=edit(rect,'right',{fromFloor:4,toFloor:5,window:'curtain',material:'metal',feature:'fins'});
const changed=build(rect,[right,upper]);
assert.deepEqual(changed,build(rect,[upper,right]));
assert.equal(JSON.stringify(changed),JSON.stringify(browser.window.CityForm.build(rect.params,null,null,null,null,[right,upper])));
const other=r=>!/^main\/f[2-5]\/(?:env\/)?right\//.test(r[0]);
assert.deepEqual(changed.parts.filter(other),base.parts.filter(other));
const row=(model,tag)=>{
  const r=model.parts.find(x=>x[0]===tag);
  assert(r,tag);
  return r;
};
const inset=row(changed,'main/f2/right/inset/l/panel');
assert.equal(inset[1],'env_brick_BAC123');
close(inset[3],rect.params.widthCm/2-right.depthCm-10);
close(inset[9],90);
const back=row(changed,'main/f2/env/right/right/returnL');
close(back[4],-rect.params.depthCm*.35+10);
close(back[6],20);
close(back[7],right.depthCm+20);
assert(row(changed,'main/f2/env/right/right/door/leaf')[11]);
assert(row(changed,'main/f4/right/glass')[11]);
assert(changed.parts.some(r=>r[0].includes('f4/env/right/right/fins/')));
assert(changed.parts.some(r=>r[0].includes('f2/env/right/right/band/')));
assert.deepEqual(P.panes(P.apertures(changed.parts),'test','mixed').filter(x=>x.key.includes('/env/')).length,0);
for(const invalid of [[right,right],[{...right,fromFloor:0}],[{...right,id:'e9_9'}],
  [{...right,endPct:14}],[{...right,depthCm:451}],[{...right,railCm:89}],
  [{...right,color:'#GG0000'}],[{...right,material:'clay'}],[{...right,junk:true}],
  [{...right,window:'other'}],Array(129).fill(right)])assert.throws(()=>S.validate(invalid,rect));
assert.throws(()=>build(rect,[{...right,endPct:17}]),/1.8 m/);
assert.throws(()=>build({...rect,params:{...rect.params,priority:'P3'}},[right]),/P1/);
assert.throws(()=>build(rect,['right','front'].map(id=>({...right,id,startPct:0,endPct:100}))),/重叠/);

for(const priority of ['P1','P2']){
  const wing={params:F.normalize({priority,corner:'round',corners:'all',annex:'left',floors:4,facadeFinish:'street'})};
  const sides=S.list(wing);
  assert.equal(sides.length,11);
  assert.equal(sides.filter(d=>d.finishOnly).length,4);
  for(const corner of sides.filter(d=>d.finishOnly)){
    assert.equal(corner.path.length,17);
    assert.deepEqual(corner.path[0],corner.a);
    assert.deepEqual(corner.path.at(-1),corner.b);
    close(corner.length,32*wing.params.radiusCm*Math.sin(Math.PI/64));
  }
  assert.throws(()=>build(wing,[edit(wing,'corner2',{feature:'fins'})]),/母件/);
  const skin=build(wing,sides.map(d=>({...S.defaults(d),material:'stone',color:'#AABBCC'})));
  assert(skin.parts.some(r=>r[0].includes('/corner2/')&&r[1]==='env_stone_AABBCC'));
  assert(skin.parts.some(r=>r[0].startsWith('annex/')&&r[1]==='env_stone_AABBCC'));
  for(const d of sides.filter(d=>!d.finishOnly)){
    for(const [kind,feature,rail] of [['walk','frame','metal'],['balcony','shade','solid']]){
      const b=build(wing,[edit(wing,d.id,{kind,feature,rail,material:'concrete',window:'ribbon'})]);
      const additions=b.parts.filter(r=>r[0].includes('/env/'+d.id+'/'));
      assert(additions.some(r=>r[0].endsWith('/returnR')),d.id);
      assert(additions.some(r=>r[0].includes('/'+feature+'/')),d.id);
      const owner=d.id.startsWith('annex_')?'annex':'main';
      assert(additions.every(r=>r[0].startsWith(owner+'/')),d.id);
      const lower=additions.filter(r=>r[10]===1);
      assert.equal(lower.some(r=>r[0].endsWith('/door/leaf')),priority==='P2'&&!!lower.length&&!d.id.endsWith('front'));
    }
  }
}
const fit={version:1,sourceCm:[[-1600,-1100],[1800,-1100],[1200,1100],[-1500,1100]],setbackCm:100};
const slanted={params:F.normalize({priority:'P2',floors:5},fit),fit};
const slope=S.list(slanted).find(d=>d.a[0]!==d.b[0]&&d.a[1]<d.b[1]);
const slant=build(slanted,[edit(slanted,slope.id,{kind:'walk',feature:'shade',projectionCm:120})]);
const shade=slant.parts.find(r=>r[0].endsWith('shade/sheet'));
close(shade[7],99.8);
close(shade[9],Math.atan2(slope.b[1]-slope.a[1],slope.b[0]-slope.a[0])*180/Math.PI);
assert.deepEqual(slant.entranceCm,F.build(slanted.params,fit).entranceCm);
const tower={params:fixture.cityForm,mass:fixture.cityMassing,access:fixture.cityAccess};
assert.equal(S.list(tower).length,10);
const towerPlan=[edit(tower,'front',{kind:'walk'}),edit(tower,'e0_1',{kind:'balcony',material:'brick'}),
  edit(tower,'e1_1',{kind:'walk',material:'metal'})];
const built=build(tower,towerPlan);
assert(built.parts.some(r=>r[0].startsWith('main/f2/real/edge1/inset/')));
assert(built.parts.some(r=>r[0].startsWith('main/f4/edge1/inset/')&&r[1].startsWith('env_metal_')));
assert(!built.parts.some(r=>r[0].startsWith('main/f2/env/e0_1/')&&r[0].endsWith('/door/leaf')));
assert(built.parts.some(r=>r[0].startsWith('main/f4/env/e1_1/')&&r[0].endsWith('/door/leaf')));
assert.throws(()=>build(tower,[edit(tower,'e0_4',{kind:'walk'})]),/楼电梯/);
assert.throws(()=>build({...rect,plan:{levels:[{floor:2,walls:[],rooms:[{ring:[[1000,-80],[1170,-80],[1170,30],[1000,30]]}]}]}},[right]),/已编辑/);
assert.throws(()=>build(tower,[edit(tower,'e1_2',{fromFloor:2})]),/楼层/);

// 主入口和院门同时内收，采样完整的直行通道，检测栏杆、柱廊和前厅陈设。
const box=(a,b,x,y)=>[[a,b],[x,b],[x,y],[a,y]];
const ringsCm=[box(-1800,-1400,1800,1400),box(-500,-430,500,600).reverse()];
const fillsCm=[box(-1800,-1400,1800,-430),box(-1800,-430,-500,600),box(500,-430,1800,600),
  box(-1800,600,1800,1400)];
const mass={version:1,levelsCm:[0,440,790],widthCm:3600,depthCm:2800,clearanceCm:150,
  footprintsCm:fillsCm,tiers:[{baseCm:0,topCm:790,fromFloor:1,toFloor:2,regions:[{ringsCm}],fillsCm}]};
const yard={mass,params:F.normalize({priority:'P1',interior:'lobby',entryWidthCm:220,signType:'blade'},null,mass)};
for(const kind of ['balcony','walk']){
  const model=build(yard,['front','e0_6'].map(id=>edit(yard,id,{kind,feature:'frame'})));
  assert.deepEqual(model.entranceCm,[0,-1400,0]);
  assert.deepEqual(model.courtEntranceCm,[0,-430,180]);
  close(row(model,'main/f1/front/jambL')[4],-1400+180+5.5);
  close(row(model,'main/f1/edge6/court/jambL')[4],-430-180-5.5);
  for(const [key,,,x,y,z,w,d,h,yaw,floor,hit] of model.parts){
    if(!hit||floor!==1||z-h/2>213||z+h/2<=3.01)continue;
    const t=yaw*Math.PI/180,u=Math.cos(t),v=Math.sin(t);
    for(let pos=-1520;pos<-260;pos+=5){
      const dx=Math.max(0,Math.abs(-x*u+(pos-y)*v)-w/2);
      const dy=Math.max(0,Math.abs(x*v+(pos-y)*u)-d/2);
      assert(Math.hypot(dx,dy)>=54.99,key+' 占用院门通道');
    }
  }
}
const joint={params:F.normalize({priority:'P2',annex:'right',corner:'square',floors:4,annexFloors:2})};
const covered=edit(joint,'right',{kind:'walk',startPct:30,endPct:70});
assert.throws(()=>build(joint,[{...covered,toFloor:2}]),/附楼/);
assert(build(joint,[covered]).notes.some(n=>n.includes('原连接')));
const aisle={params:F.normalize({priority:'P1',corner:'square',depthCm:1950})};
const walk=build(aisle,[edit(aisle,'right',{toFloor:1,kind:'walk',feature:'fins',depthCm:120})]);
for(const [key,,,,y,z,w,,h,,,hit] of walk.parts){
  if(!hit||!key.startsWith('main/f1/env/right/')||z-h/2>213)continue;
  assert(Math.abs(y)-w/2>=55,key+' 占用侧面通道');
}
console.log('PASS · 主附楼、转角、地块斜墙与 P1 退台逐面编辑，分层、通行、护栏、材质、构件及浏览器一致性。');
