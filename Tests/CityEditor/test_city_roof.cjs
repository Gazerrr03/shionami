/* 城市屋顶。只使用内存模型与仓库测试夹具，不读写工作台草案。 */
'use strict';
const assert=require('node:assert/strict');
const F=require('../../Scripts/LevelControl/Web/city_form.js');
const R=require('../../Scripts/LevelControl/Web/city_roof.js');
const fixture=require('./plan_fixture.json');
const A=F.access,P=F.plan;
const rect=(x,y,X,Y)=>[[x,y],[X,y],[X,Y],[x,Y]];
const garden=R.defaults(),equipment=R.defaults('equipment');
const basic=(params={})=>F.build({priority:'P2',...params});
function corners(row,extra=0){
  const [, , ,x,y,,w,d,,yaw]=row;
  return A.rect(A.frame(x,y,yaw),-w/2-extra,-d/2-extra,w/2+extra,d/2+extra);
}
// 独立用楼板几何校验整个平台及每个附件，覆盖尺寸取整和局部坐标转换。
function check(mass,model,settings){
  const n=model.params.floors,len=model.parts.length,height=model.heightCm;
  assert.equal(R.apply(model,{mass},settings),model);
  assert.equal(model.heightCm,height);
  const {platform,paths,rings,rows,count,requested,baseCm,notes}=model.roof;
  assert.deepEqual(model.parts.slice(len),rows);
  assert.equal(baseCm,height);
  const regions=mass?mass.tiers.at(-1).regions:[{ringsCm:[model.footprints[0]]}];
  assert.deepEqual(rings,regions.flatMap(r=>r.ringsCm));
  const deck=rows[0],walks=rows.filter(r=>r[0].endsWith('/walk'));
  assert(deck[0].endsWith('/crown/deck')&&deck[8]===2&&!deck[11]);
  assert(P.within(corners(deck,settings.setbackCm-.02),regions),'平台退距');
  assert.equal(platform.length,4);
  assert.equal(paths.length,walks.length);
  assert(walks.length&&walks.every(row=>row[7]===settings.aisleCm&&!row[11]));
  for(const c of model.access?.cores||[])if(c.high===n){
    assert(!P.overlaps(platform,c.expanded)&&!P.overlaps(platform,c.front),'井道或前室净空');
  }
  const body=rows.filter(r=>r[0].endsWith('/body'));
  const isGarden=settings.mode==='garden';
  assert.equal(requested,settings.count);
  assert(count>0&&count<=requested&&count===body.length);
  assert.equal(notes.length>0,count<requested);
  const prefix='main/f'+n+'/crown/';
  for(const [i,r] of body.entries()){
    assert.equal(r[0],prefix+(isGarden?'bed':'unit')+(i+1)+'/body');
    assert.equal(r[1],'env_'+settings.material+'_'+settings.color.slice(1).toUpperCase());
    assert.equal(r[8],settings.heightCm-(isGarden?12:26));
  }
  const ids=new Set(),frame=A.frame(deck[3],deck[4],deck[9]);
  for(const row of rows){
    const [key,role,shape,,,,w,d,h,,level,solid]=row;
    assert.equal(row.length,12);
    assert(key.startsWith(prefix)&&!ids.has(key),key);
    ids.add(key);
    assert.equal(shape,'box');
    assert.equal(level,n);
    assert(/^(?:accent|light|env_(?:stone|concrete|oak|metal|brick)_[0-9A-F]{6})$/.test(role),role);
    assert(row.slice(3,10).every(Number.isFinite)&&Math.min(w,d,h)>.1,key);
    assert(row[5]-h/2>=height-.01&&row[5]+h/2<=height+480.01,key);
    const corners2d=corners(row);
    for(const [x,y] of corners2d.map(frame.local)){
      assert(Math.abs(x)<=deck[6]/2+.02&&Math.abs(y)<=deck[7]/2+.02,'越界 '+key);
    }
    if(solid&&row[5]-h/2<height+228){
      for(const lane of walks)assert(!P.overlaps(corners(lane,-.02),corners2d),'通道被占用 '+key);
    }
  }
  const has=part=>rows.some(r=>r[0].includes('/'+part));
  assert.equal(has('shade'),isGarden&&settings.canopy);
  assert.equal(has('seat'),isGarden&&settings.seats);
  assert.equal(has('north'),!isGarden&&settings.screen);
  assert.equal(has('service'),!isGarden&&settings.pipes);
  assert.equal(has('fan'),!isGarden);
  return model.roof;
}
function courtyard(degrees=0){
  const rot=ring=>ring.map(p=>A.frame(0,0,degrees).at(...p));
  const ringsCm=[rot(rect(-1800,-1400,1800,1400)),rot(rect(-500,-430,500,600)).reverse()];
  const fillsCm=[rect(-1800,-1400,1800,-430),rect(-1800,-430,-500,600),
    rect(500,-430,1800,600),rect(-1800,600,1800,1400)].map(rot);
  const dim=k=>2*Math.max(...ringsCm[0].map(p=>p[k]));
  const mass={version:1,levelsCm:[0,440,790],widthCm:dim(0),depthCm:dim(1),clearanceCm:150,
    footprintsCm:fillsCm,tiers:[{baseCm:0,topCm:790,fromFloor:1,toFloor:2,regions:[{ringsCm}],fillsCm}]};
  const access={version:1,openFloors:[1,2],cores:[
    {id:'lift1',kind:'lift',xCm:-1200,yCm:300,yawDegrees:0,fromFloor:1,toFloor:2},
    {id:'stairs1',kind:'stairs',xCm:1220,yCm:-100,yawDegrees:90,fromFloor:1,toFloor:2}
  ]};
  const p={priority:'P1',interior:'shop',entryWidthCm:200,window:'grid'};
  return [mass,F.build(p,null,mass,degrees?null:access)];
}
// 上部两座独立塔楼，不能把中间缝隙当作楼板。平台应完整落入其中一座。
function towers(){
  const shoulder=rect(-1800,-1400,1800,1400);
  const wings=[rect(-1800,-1050,-280,1200),rect(80,-1150,1800,1300)];
  const tiers=[[shoulder],wings].map((fillsCm,i)=>({
    baseCm:i?440:0,topCm:i?790:440,fromFloor:i+1,toFloor:i+1,
    regions:fillsCm.map(poly=>({ringsCm:[poly]})),fillsCm
  }));
  const mass={version:1,levelsCm:[0,440,790],widthCm:3600,depthCm:2800,clearanceCm:150,
    footprintsCm:[shoulder],tiers};
  return [mass,F.build({priority:'P1',interior:'shop'},null,mass)];
}

for(const recipe of [garden,equipment]){
  assert.equal(R.validate(recipe),recipe);
  const a=check(null,basic(),recipe);
  assert.equal(a.count,recipe.count);
  assert.deepEqual(a.rows,check(null,basic(),recipe).rows);
  check(null,basic({corners:'all',radiusCm:500}),{...recipe,setbackCm:60,material:'brick',color:'#aBc012',
    aisleCm:90,coverage:100,count:24,canopy:false,seats:false,pipes:false,screen:false});
  for(const angle of [0,29]){
    const [mass,model]=courtyard(angle);
    const {rows}=check(mass,model,{...recipe,coverage:100,offsetX:100,offsetY:-100});
    if(angle)assert.equal(rows[0][9]%90,angle,'沿斜边选址');
  }
  assert.equal(check(...towers(),recipe).rings.length,2);
  // 返模的最后一层只有小块退台，不能落在下方的大屋面。
  const {cityForm,cityMassing,cityAccess,cityPlan}=fixture;
  const small=F.build(cityForm,null,cityMassing,cityAccess,cityPlan);
  const reduced=check(cityMassing,small,{...recipe,count:24});
  assert(reduced.count<24&&small.notes.includes(reduced.notes[0]));
  for(const direction of ['x','y']){
    const move=(coverage,offsetX,offsetY)=>check(null,basic({corner:'square'}),
      {...recipe,direction,coverage,offsetX,offsetY}).rows[0];
    const lo=move(35,-100,-100),hi=move(35,100,100);
    assert(lo[3]<0&&lo[4]<0&&hi[3]===-lo[3]&&hi[4]===-lo[4]);
    assert.deepEqual(move(100,0,0),move(100,-100,100));
  }
}
for(const recipe of [
  {...garden,seats:false,heightCm:35,count:1},
  {...garden,canopy:false,heightCm:100,count:23},
  {...equipment,pipes:false,heightCm:110,count:1},
  {...equipment,screen:false,heightCm:300,count:24}
])check(null,basic({widthCm:4600,depthCm:4300,corner:'chamfer'}),{...recipe,aisleCm:360});

const original=basic(),old=JSON.stringify(original);
for(const noRoof of [undefined,null])assert.equal(R.apply(original,{},noRoof),original);
for(const malformed of [null,{}, {...garden,incomplete:true}, {...garden,mode:'roof'},
    {...garden,direction:'z'}, {...garden,heightCm:101}, {...garden,count:25},
    {...garden,canopy:2}, {...equipment,aisleCm:89}, {...equipment,heightCm:109},
    {...garden,material:'wood'}, {...equipment,color:'red'}, {...garden,setbackCm:30},
    {...garden,coverage:30}, {...equipment,offsetX:101}, {...garden,offsetY:-0.5}]){
  assert.throws(()=>R.validate(malformed));
}
assert.throws(()=>R.apply({...original,params:{...original.params,priority:'P3'}},{},garden),/P1/);
assert.throws(()=>R.apply(original,{detail:{mode:'complete'}},garden),/精模/);
assert.throws(()=>R.apply(original,{mass:{authored:true}},garden),/精模/);
assert.throws(()=>R.apply({...original,parts:Array(11999)},{},garden),/12,000/);
assert.throws(()=>R.apply(original,{},{...equipment,setbackCm:600,aisleCm:360,direction:'x'}),/放不下/);
assert.equal(JSON.stringify(original),old);
console.log('CityRoof OK · 屋顶花园 / 设备层 / 退距与通道 / 斜交天井 / 核心筒 / 返模退台 / 参数校验');

