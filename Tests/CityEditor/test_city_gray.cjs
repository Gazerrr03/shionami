/* 灰空间回归。按实际装配碰撞体逐段检查角色通行，覆盖无墙楼层、带核心筒的 L 形楼层和回传矩形。 */
'use strict';
const assert=require('node:assert/strict');
const P=require('../../Scripts/LevelControl/Web/city_plan.js'),D=require('../../Scripts/LevelControl/Web/city_patterns.js'),
  R=require('../../Scripts/LevelControl/Web/city_recipe.js'),C=require('../../Scripts/LevelControl/Web/city_program.js'),
  G=require('../../Scripts/LevelControl/Web/city_gray.js');
const c=require('./plan_fixture.json'),s=R.init(R.scan([c])[0],[c]),model=R.solve(s),before=JSON.stringify(s);
const retail='展厅、2个展销区、体验区、库房、营业厅、收银区、休息室、仓库、试衣间';
assert(G.wants(retail)&&G.wants(C.parse(retail))&&G.wants(D.presets.shop.brief));
assert(!G.wants(D.presets.work.brief)&&!G.wants(D.presets.home.brief));
let plans=0,crossings=0,checks=0;
function walk(ctx,parts,level,lines){
  const obstacles=parts.filter(r=>r[11]&&r[10]===ctx.floor&&r[2]==='box'&&r[5]+r[8]/2>ctx.base+12&&r[5]-r[8]/2<ctx.base+178)
    .map(r=>({name:r[0],x:r[3],y:r[4],a:r[6]/2,b:r[7]/2,c:Math.cos(r[9]*Math.PI/180),s:Math.sin(r[9]*Math.PI/180)}));
  const clear=([x,y])=>{
    for(const obj of obstacles){
      const u=x-obj.x,v=y-obj.y;
      const a=Math.abs(u*obj.c+v*obj.s)-obj.a,b=Math.abs(v*obj.c-u*obj.s)-obj.b;
      if(a<34&&b<34&&Math.hypot(Math.max(0,a),Math.max(0,b))<34)
        assert.fail(ctx.floor+'F '+x+','+y+' 穿过 '+obj.name);
    }
    checks++;
  };
  const seen=new Set();
  for(const line of lines)for(let i=1;i<line.length;i++){
    const a=line[i-1],b=line[i],id=[a,b].join('/');
    if(seen.has(id))continue;
    seen.add(id);
    const n=Math.max(1,Math.ceil(P.distance(a,b)/8));
    for(let t=0;t<=n;t++)clear([a[0]+(b[0]-a[0])*t/n,a[1]+(b[1]-a[1])*t/n]);
  }
  for(const w of level.walls)for(const d of w.doors){
    const f=P.frame(w);
    for(const y of [-47,0,47])clear(f.at(d.offsetCm,y));
    crossings++;
  }
  for(const r of level.rooms)clear([0,1].map(i=>r.ring.reduce((v,p)=>v+p[i],0)/4));
}
function verify(ctx,brief,build,settings={}){
  const proposals=G.options(ctx,brief,settings);
  assert(proposals.length>=1&&proposals.length<=(settings.limit||3));
  const signatures=new Set();
  for(const q of proposals){
    const {level,metrics,rows}=q,marks=level.rooms.filter(r=>r.zone);
    assert(q.title.includes('灰空间'));
    assert.equal(level.floor,ctx.floor);
    assert.equal(rows.length,C.parse(brief).rooms.reduce((n,r)=>n+r.count,0));
    assert.equal(metrics.requested,rows.length);
    assert.equal(metrics.doors,rows.length-marks.length);
    assert.equal(q.lines.length,rows.length+ctx.targets.length-1);
    assert(metrics.cover>0&&metrics.cover<1);
    assert.deepEqual(D.doorConflicts(level),[]);
    assert.deepEqual(P.checkLevel(level,ctx),level);
    assert.deepEqual(P.level(P.update(null,level),ctx.floor),level);
    const sig=P.signature(P.update(null,level));assert(!signatures.has(sig));signatures.add(sig);
    if(brief===retail){
      assert.equal(marks.length,6);assert.equal(metrics.doors,4);
      assert(marks.every(r=>/展厅|展销区|体验区|营业厅|收银区/.test(r.name)));
      assert.equal(level.walls.filter(w=>w.doors.length).length,4);
      assert.deepEqual(new Set(marks.map(r=>r.zone)),new Set(['stone','wood','soft','outline']));
      assert(metrics.cover>.35);
    }
    if(brief==='展厅')assert.equal(level.walls.length,0);
    for(const room of marks){
      assert(P.within(room.ring,ctx.regions));
      assert(!ctx.keepouts.some(r=>P.overlaps(r,room.ring)));
      assert(!level.walls.some(w=>P.overlaps(P.shape(w),room.ring)));
      assert(!level.rooms.some(r=>room!==r&&P.overlaps(r.ring,room.ring)));
    }
    const revised=G.reroute(ctx,level,metrics.passage);
    assert.equal(revised.length,q.lines.length);
    if(build){
      const parts=R.solve({...s,plan:P.update(null,level)}).parts;
      const mats=parts.filter(r=>r[1].startsWith('zone_'));
      assert.equal(mats.length,marks.filter(r=>r.zone!=='outline').length);
      assert(mats.every(r=>r[11]===false&&r[8]<=.5));
      walk(ctx,parts,level,q.lines);
      walk(ctx,parts,level,revised);
    }
    plans++;
  }
  return proposals[0];
}
for(const floor of [1,2,3]){
  const ctx=P.context(s,floor,model);
  for(const brief of [retail,D.presets.shop.brief,D.presets.hall.brief,'展厅','展销区、体验区、展厅、服务台','前台、开放办公区、2间办公室、会议室、卫生间'])
    verify(ctx,brief,true);
}
const ctx=P.context(s,2,model);
const limited=verify(ctx,'45㎡展厅靠窗、体验区、仓库、休息室',true,
  {mode:'brief',rules:{minWidthCm:160,wallCm:16,areaTolerance:20,requireFacade:true}});
assert(limited.rows.every(r=>r.width>=160&&(!r.window||r.edge)&&Math.abs(r.net/r.goal-1)<=.2));
assert(limited.level.walls.every(w=>w.thicknessCm===16));
assert.throws(()=>G.options(ctx,retail,{rules:{direction:'invalid'}}));
assert.throws(()=>G.options(ctx,retail,{rules:{minWidthCm:600,areaTolerance:1}}));
assert.throws(()=>G.options(ctx,'仓库、卫生间'));
assert.throws(()=>G.options({...ctx,allowed:false},retail));
const rect=(rotation)=>{
  const angle=rotation*Math.PI/180;
  const point=([x,y])=>[x*Math.cos(angle)-y*Math.sin(angle),x*Math.sin(angle)+y*Math.cos(angle)];
  return {floor:1,allowed:true,base:3,top:390,regions:[{ringsCm:[[[0,0],[2800,0],[2800,4900],[0,4900]].map(point)]}],
    entry:point([1400,0]),targets:[point([1400,100])],solids:[],keepouts:[[[1280,0],[1520,0],[1520,210],[1280,210]].map(point)]};
};
for(const angle of [0,19,82])verify(rect(angle),retail,false);
// 截图中可读的面积保留一位小数。未标的库房、收银和休息室以测试面积补齐。
const example={rooms:[['展厅',51.6],['展销区',120.8],['体验区',122],['展销区',757.9],['库房',14.2],
  ['营业厅',43.2],['收银区',9.4],['休息室',12.4],['仓库',12.8],['试衣间',16.7]].map(([name,areaM2])=>({name,areaM2}))};
const showroom=verify(rect(0),example,false);
assert.equal(showroom.metrics.doors,4);
assert(showroom.metrics.fit>=92);
assert(showroom.rows.find(t=>t.name==='展销区 2').net>=740);
assert(showroom.level.rooms.find(r=>r.name==='收银区').ring.every(([,y])=>y<700));
const lobby=rect(0),cut={floor:1,rooms:[{id:'z01',name:'展厅',zone:'stone',ring:[[400,3000],[2400,3000],[2400,4400],[400,4400]]}],
  walls:[{id:'w1',a:[8,2200],b:[2792,2200],doors:[],thicknessCm:12}]};
assert.throws(()=>G.reroute(lobby,cut),/无法从入口到达/);
assert.equal(G.reroute(lobby,{...cut,walls:[]}).length,1);
const adjusted=structuredClone(limited.level),door=adjusted.walls.find(w=>w.doors.length).doors[0];
door.offsetCm+=20;
const lines=G.reroute(ctx,adjusted,limited.metrics.passage);
assert.notDeepEqual(lines,G.reroute(ctx,limited.level,limited.metrics.passage));
walk(ctx,R.solve({...s,plan:P.update(null,adjusted)}).parts,adjusted,lines);
const courtyard=rect(0);
courtyard.regions[0].ringsCm.push([[950,1650],[950,2450],[1850,2450],[1850,1650]]);
verify(courtyard,retail,false);
const old=D.options(ctx,D.presets.shop.brief)[0].level;
const updated=verify(ctx,{rooms:old.rooms.map(r=>({name:r.name.replace(/\s+\d+$/,''),areaM2:Math.round(P.area(r.ring)/10000)})),
  corridorCm:180,doorWidthCm:100},true);
assert(updated.level.rooms.filter(r=>/展销|体验|展厅|前台|收银/.test(r.name)).every(r=>r.zone));
const reversed=G.options(ctx,retail)[0].level;
for(const wall of reversed.walls)for(const d of wall.doors)d.swing=-1;
walk(ctx,R.solve({...s,plan:P.update(null,reversed)}).parts,reversed,G.reroute(ctx,reversed));
assert.equal(JSON.stringify(s),before);
console.log('PASS gray',plans,'plans',crossings,'door checks',checks,'walk samples');
