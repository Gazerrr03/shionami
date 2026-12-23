/* 首层院门必须通往院内。测试无需读写当前草案。 */
const assert=require('node:assert/strict');
const F=require('../../Scripts/LevelControl/Web/city_form.js');
const R=require('../../Scripts/LevelControl/Web/city_recipe.js');
const rect=(x,y,X,Y)=>[[x,y],[X,y],[X,Y],[x,Y]];
function plan({x0=-500,y0=-430,x1=500,y1=600,a=0}={}){
  const co=Math.cos(a),si=Math.sin(a),rot=q=>q.map(([x,y])=>[x*co-y*si,x*si+y*co]);
  const ringsCm=[rot(rect(-1800,-1400,1800,1400)),rot(rect(x0,y0,x1,y1)).reverse()];
  const fillsCm=[rect(-1800,-1400,1800,y0),rect(-1800,y0,x0,y1),
    rect(x1,y0,1800,y1),rect(-1800,y1,1800,1400)].map(rot);
  const dim=k=>2*Math.max(...ringsCm[0].map(pt=>pt[k]));
  return {version:1,levelsCm:[0,440,790],widthCm:dim(0),depthCm:dim(1),clearanceCm:150,
    footprintsCm:fillsCm,tiers:[{baseCm:0,topCm:790,fromFloor:1,toFloor:2,regions:[{ringsCm}],fillsCm}]};
}
function passage(mass,interior){
  const b=F.build({priority:'P1',interior,entryWidthCm:200,window:'grid'},null,mass);
  assert(b.courtEntranceCm,interior);
  const [x0,y0,angle]=b.entranceCm,[x1,y1]=b.courtEntranceCm;
  const radians=angle*Math.PI/180,u=Math.cos(radians),v=Math.sin(radians);
  const distance=(y1-y0)*u-(x1-x0)*v;
  assert(Math.abs(distance-970)<.01);
  const ids=b.parts.filter(m=>m[0].includes('/court/'));
  assert(ids.length&&ids.every(m=>m[10]===1));
  assert.equal(ids.filter(m=>m[0].endsWith('/jambL')||m[0].endsWith('/jambR')).length,2);
  const sills=ids.filter(r=>r[0].endsWith('Sill'));
  assert.equal(sills.length,2);
  assert(sills.every(r=>r[11]&&r[5]===.75&&r[8]===1.5&&r[7]===30));
  // 每 5 cm 采样一次，1.10 m × 2.10 m 的入口直行净空不能与有碰撞的陈设或窗相交。
  for(const [name,role,shape,x,y,z,w,d,h,yaw,floor,collision] of b.parts){
    if(!collision||floor!==1||z-h/2>213||z+h/2<=3.01)continue;
    const theta=yaw*Math.PI/180,c=Math.cos(theta),s=Math.sin(theta);
    for(let dy=-115;dy<distance+164;dy+=5){
      const X=x0-v*dy-x,Y=y0+u*dy-y;
      const dx=Math.max(0,Math.abs(c*X+s*Y)-w/2),du=Math.max(0,Math.abs(c*Y-s*X)-d/2);
      assert(Math.hypot(dx,du)>=54.99,name+' 挡住通道 '+dy);
    }
  }
}
for(const a of [0,.16,-.33]){
  const m=plan({a});
  for(const role of ['shop','lobby'])passage(m,role);
  assert(!F.build({priority:'P1',interior:'facade'},null,m).courtEntranceCm);
}
const blocked=(input,m=plan())=>{
  const b=F.build({priority:'P1',interior:'lobby',...input},null,m);
  assert(!b.courtEntranceCm);
  assert(!b.parts.some(r=>r[0].includes('/court/')));
};
blocked({entryOffsetCm:820});
blocked({},plan({y1:-270}));
blocked({},plan({x0:-100,x1:100}));
blocked({},plan({y0:-1080}));

// 原楼墙脚嵌入地坪时取板顶，移高、无碰撞或地坪不能完全承托建筑时沿用原始标高。
const street=require('node:fs').readFileSync(require('node:path').resolve(__dirname,'../../Examples/RainCrossing.json'),'utf8');
const items=JSON.parse(street.replace(/^\uFEFF/,'')).components,key='rain/architecture/far/skystack/body';
const tower=()=>R.scan(items).find(x=>x.anchorId===key);
const pad=items.find(c=>c.id==='rain/architecture/site/yard11/solid');
assert.equal(tower().padZCm,15);assert.equal(tower().positionCm[2],0);
pad.collision=false;assert.equal(tower().padZCm,undefined);
pad.collision=true;pad.positionCm[2]=50;assert.equal(tower().padZCm,undefined);
pad.positionCm[2]=-9;pad.sizeCm[0]=1300;assert.equal(tower().padZCm,undefined);
const b=tower();b.positionCm=[9300,19200,93];b.yawDegrees=90;
const saved={mass:{referenceOriginCm:[9900,21440,15],referenceYawDegrees:-90,referenceBoundaryCm:rect(-900,-850,900,850),offsetCm:[100,50]}};
const info=R.exchangeInfo(b,{mode:'original',params:{priority:'P1'}},null,null,saved);
assert.deepEqual(info.fallback.originCm,[9350,19100,93]);assert.equal(info.fallback.yawDegrees,90);
console.log('PASS · 主入口直通院落、斜向商铺与大堂净空、狭小天井与改建地坪保护、重定位。');
