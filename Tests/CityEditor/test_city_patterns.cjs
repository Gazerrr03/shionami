/* 整层范式回归。用实际装配后的碰撞盒做独立的角色连通测试，不依赖生成器的可达标记。 */
'use strict';
const assert=require('node:assert/strict');
const P=require('../../Scripts/LevelControl/Web/city_plan.js'),D=require('../../Scripts/LevelControl/Web/city_patterns.js'),
  R=require('../../Scripts/LevelControl/Web/city_recipe.js'),C=require('../../Scripts/LevelControl/Web/city_program.js');
const c=require('./plan_fixture.json'),s=R.init(R.scan([c])[0],[c]),model=R.solve(s),before=JSON.stringify(s);
let checked=0,rooms=0,doors=0;
const seen=new Set();
function checkBodies(ctx,q,parts){
  const points=ctx.regions[0].ringsCm[0];
  const [x0,y0]=[0,1].map(k=>Math.min(...points.map(p=>p[k])));
  const step=10,W=Math.ceil((Math.max(...points.map(p=>p[0]))-x0)/step),H=Math.ceil((Math.max(...points.map(p=>p[1]))-y0)/step);
  const mask=new Uint8Array(W*H),radius=34;
  const obstacles=parts.filter(r=>r[11]&&r[10]===ctx.floor&&r[2]==='box'&&
    r[5]+r[8]/2>ctx.base+12&&r[5]-r[8]/2<ctx.base+178);
  for(const r of obstacles){
    const [x,y,dx,dy]=[r[3]-x0,r[4]-y0,r[6]/2,r[7]/2],a=r[9]*Math.PI/180,cos=Math.cos(a),sin=Math.sin(a);
    const w=Math.abs(dx*cos)+Math.abs(dy*sin)+radius,h=Math.abs(dx*sin)+Math.abs(dy*cos)+radius;
    for(let j=Math.max(0,Math.floor((y-h)/step));j<H&&j*step<=y+h;j++){
      for(let i=Math.max(0,Math.floor((x-w)/step));i<W&&i*step<=x+w;i++){
        const X=i*step+step/2-x,Y=j*step+step/2-y;
        if(Math.hypot(Math.max(0,Math.abs(X*cos+Y*sin)-dx),Math.max(0,Math.abs(Y*cos-X*sin)-dy))<radius)mask[j*W+i]=1;
      }
    }
  }
  for(let j=0;j<H;j++)for(let i=0;i<W;i++){
    const p=[x0+(i+.5)*step,y0+(j+.5)*step];
    if(!P.within([p],ctx.regions))mask[j*W+i]=1;
  }
  const cell=([x,y])=>Math.floor((y-y0)/step)*W+Math.floor((x-x0)/step);
  const queue=[cell(ctx.targets[0])];assert.equal(mask[queue[0]],0);mask[queue[0]]=2;
  for(let i=0;i<queue.length;i++){
    const k=queue[i];
    for(const t of [k-1,k+1,k-W,k+W])if(mask[t]===0&&Math.abs(k%W-t%W)<=1){mask[t]=2;queue.push(t);}
  }
  const label=ctx.floor+'F '+q.kind+' '+q.title;
  for(const target of ctx.targets)assert.equal(mask[cell(target)],2,label+' 核心筒不可达');
  for(const r of q.level.rooms){
    const mid=[0,1].map(k=>r.ring.reduce((n,p)=>n+p[k]/r.ring.length,0));
    assert.equal(mask[cell(mid)],2,label+' '+r.name+' 中心不可达 '+mid);
    rooms++;
  }
  for(const w of q.level.walls)for(const d of w.doors){
    const g=P.frame(w);
    for(const offset of [-47,0,47])assert.equal(mask[cell(g.at(d.offsetCm,offset))],2,label+' '+w.id+'/'+d.id+' 门被遮挡');
    doors++;
  }
}
for(const floor of [1,2,3]){
  const ctx=P.context(s,floor,model);
  for(const [kind,{brief}] of Object.entries(D.presets)){
    const list=D.options(ctx,brief);
    assert.ok(list.length>=2,kind);
    for(const q of list){
      assert.equal(q.mode,'floor');
      assert.equal(q.metrics.requested,C.parse(brief).rooms.reduce((n,r)=>n+r.count,0));
      assert.ok(q.metrics.cover>.4&&q.metrics.cover<=1);
      assert.equal(q.rows.filter(r=>!r.added).length,q.metrics.requested);
      assert.deepEqual(D.doorConflicts(q.level),[]);
      assert.equal(q.lines.length,q.metrics.doors-(q.title.includes('套内')?q.rows.filter(r=>r.name.includes('户 ')).length:0)+ctx.targets.length-1);
      const sig=floor+kind+JSON.stringify(q.level.rooms.map(r=>r.ring));
      assert(!seen.has(sig));seen.add(sig);
      const m=R.solve({...s,plan:P.update(null,q.level)});
      checkBodies(ctx,q,m.parts);
      checked++;
    }
  }
}
assert.equal(JSON.stringify(s),before);
const ctx=P.context(s,2,model),brief=D.presets.work.brief;
const tuned=D.options(ctx,brief,{rules:{wallCm:16,minWidthCm:160,requireFacade:true,areaWeight:90}})[0];
assert.ok(tuned.level.walls.every(w=>w.thicknessCm===16));
assert.ok(tuned.rows.every(r=>r.width>=160&&(!r.window||r.edge)));
assert.throws(()=>D.options(ctx,brief,{rules:{minWidthCm:600,areaTolerance:1}}));
assert.throws(()=>D.options(ctx,brief,{rules:{direction:'invalid'}}));
assert.throws(()=>D.options(ctx,'24间办公室，每间500平米',{rules:{areaTolerance:1}}));
const limited=D.options(ctx,brief,{mode:'brief'});
assert(limited.every(q=>q.rows.length===6&&q.metrics.extra===0));
const repeat=D.options(ctx,D.presets.home.brief,{rules:{units:4,mirror:false}});
assert.ok(repeat.every(q=>q.level.rooms.filter(r=>r.name.includes('主卧')).length===4));
const regression={walls:[{id:'w39',a:[449,253],b:[2442,253],thicknessCm:12,doors:[{id:'d19',offsetCm:977,widthCm:90,swing:1,hinge:'left'}]},
  {id:'w46',a:[1259,397],b:[1945,397],thicknessCm:12,doors:[{id:'d22',offsetCm:86,widthCm:90,swing:1,hinge:'left'}]}]};
assert.deepEqual(D.doorConflicts(regression),[['w46/d22','w39/d19']]);
console.log('PASS patterns',checked,'plans',rooms,'rooms',doors,'doors');
