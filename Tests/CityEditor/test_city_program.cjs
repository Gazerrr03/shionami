/* 功能布局的独立回归。默认仅使用内存样例，--wharf 可额外只读本机滨水商店 1 至 3 层。 */
'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const file=path.resolve(__dirname,'../../Scripts/LevelControl/Web/city_program.js');
const C=require(file),Plan=require('../../Scripts/LevelControl/Web/city_plan.js');
const box=(x,y,X,Y)=>[[x,y],[X,y],[X,Y],[x,Y]];
const presets=['住宅 · 两室一厅一卫，主卧靠窗，走道净宽1.4米',
  '办公 · 前台、3间办公室、会议室20㎡、茶水间，走廊1.5米',
  '零售 · 45㎡展厅靠窗、收银区、仓库、员工休息室',
  '门厅 · 接待厅、值班室、等候区、卫生间'];
const count=s=>C.parse(s).rooms.reduce((n,r)=>n+r.count,0);
let scenarios=0,joined=0,merged=0;
function routeCheck(ctx,request,plan){
  // 独立复核不使用生成器内部的栅格：把所有房间先视作实心，仅走公共区域。
  // 沿房间外边扣墙厚的一半，沿楼体内缘扣外墙厚度，按到多边形边的欧氏距离检验净宽。
  const radius=C.parse(request).corridorCm/2,step=10,skin=ctx.regions[0].ringsCm;
  const xs=skin[0].map(p=>p[0]),ys=skin[0].map(p=>p[1]);
  const left=Math.min(...xs),bottom=Math.min(...ys);
  const w=Math.ceil((Math.max(...xs)-left)/step),h=Math.ceil((Math.max(...ys)-bottom)/step);
  const safe=new Uint8Array(w*h),goal=ctx.targets.map(p=>p.slice());
  const nx=[],ny=[];
  for(const wall of plan.walls)for(const door of wall.doors){
    const [x,y]=wall.a,[X,Y]=wall.b,m=Math.hypot(X-x,Y-y);
    const point=(u,v)=>[x+((X-x)*(door.offsetCm+u)+(Y-y)*v)/m,y+((Y-y)*(door.offsetCm+u)-(X-x)*v)/m];
    const q=door.widthCm/2;
    const portal=[point(-q,0),point(q,0),point(q,81),point(-q,81)];
    assert(Plan.within(portal,ctx.regions),'门不能朝向待合并的外墙或天井');
    for(const p of ctx.solids)assert(!Plan.overlaps(portal,p),'门不能朝向核心筒');
    goal.push(point(0,radius+20));
  }
  const bounds=[];
  function add(pts,buffer,inside){
    const segments=pts.map(([x,y],i)=>{
      const [a,b]=pts[(i+1)%pts.length];
      return {x,y,a,b,dx:a-x,dy:b-y,len2:(a-x)**2+(b-y)**2};
    });
    bounds.push({segments,d2:buffer*buffer,inside});
  }
  skin.forEach((ring,i)=>add(ring,radius+20,!i));
  for(const p of ctx.solids)add(p,radius,false);
  for(const r of plan.rooms)add(r.ring,radius+6,false);
  for(let i=0;i<w;i++)nx.push(left+(i+.5)*step);
  for(let i=0;i<h;i++)ny.push(bottom+(i+.5)*step);
  function clear(x,y){
    for(const b of bounds){
      let inside=false;
      for(const s of b.segments){
        if((s.y>y)!==(s.b>y)&&x<s.x+s.dx*(y-s.y)/s.dy)inside=!inside;
        const t=Math.max(0,Math.min(1,((x-s.x)*s.dx+(y-s.y)*s.dy)/s.len2));
        if((x-s.x-t*s.dx)**2+(y-s.y-t*s.dy)**2<b.d2)return false;
      }
      if(inside!==b.inside)return false;
    }
    return true;
  }
  for(let j=0;j<h;j++)for(let i=0;i<w;i++)if(clear(nx[i],ny[j]))safe[j*w+i]=1;
  const goals=goal.map(([x,y],k)=>{
    let best=Infinity,cell;
    for(let i=0;i<safe.length;i++){
      if(!safe[i])continue;
      const d=(x-nx[i%w])**2+(y-ny[Math.floor(i/w)])**2;
      if(d<best){best=d;cell=i;}
    }
    assert.ok(Math.sqrt(best)<(k<ctx.targets.length?70:24),'未找到门前可达的净宽通道 '+k+' @ '+x+','+y);
    return cell;
  });
  const queue=[goals[0]];
  safe[goals[0]]=2;
  const visit=i=>{if(safe[i]===1){safe[i]=2;queue.push(i);}};
  for(let i=0;i<queue.length;i++){
    const k=queue[i];
    if(k%w)visit(k-1);
    if(k%w<w-1)visit(k+1);
    visit(k-w);visit(k+w);
  }
  for(const k of goals)assert.equal(safe[k],2,'门前被隔断的通道');
}
function sample(w=1780,h=1240){
  return {regions:[{ringsCm:[box(-w/2,-h/2,w/2,h/2)]}],keepouts:[box(-95,-h/2,95,-h/2+204)],
    targets:[[0,-h/2+100]],entry:[0,-h/2],solids:[],angle:0,base:3,top:337,allowed:true,floor:1};
}
function verify(ctx,request,variant=0,complete=true){
  const initial=JSON.stringify(ctx),input=JSON.stringify(request);
  const plan=C.generate(ctx,request,{variant});
  scenarios++;
  assert.equal(initial,JSON.stringify(ctx));assert.equal(input,JSON.stringify(request));
  assert.equal(plan.walls.length<=plan.rooms.length*4,true);
  assert.equal(plan.walls.filter(w=>w.doors.length).length,plan.rooms.length);
  assert.ok(plan.rooms.length>0);
  assert.equal(plan.rooms.length===count(request),complete);
  const unique=new Set(),doors=new Set();
  const sig=([p,q])=>[p.join('/'),q.join('/')].sort().join('|');
  const keys=new Map();
  const program=C.parse(request);
  for(const w of plan.walls){
    assert.equal(w.thicknessCm,12);
    const id=sig([w.a,w.b]);
    assert(!unique.has(id));unique.add(id);keys.set(id,w);
    for(const d of w.doors){
      assert(!w.glazed);assert(!doors.has(d.id));doors.add(d.id);
      assert.equal(d.widthCm,program.doorWidthCm);
      assert.equal(d.swing,1);
    }
  }
  for(const [i,r] of plan.rooms.entries()){
    assert(Plan.within(r.ring,ctx.regions));
    assert(!ctx.keepouts.some(k=>Plan.overlaps(k,r.ring)));
    for(let j=0;j<i;j++)assert(!Plan.overlaps(r.ring,plan.rooms[j].ring));
    const sides=r.ring.map((p,k)=>keys.get(sig([p,r.ring[(k+1)%4]])));
    assert(sides.every(Boolean),'房间四周应该封闭');
    assert.equal(sides.filter(s=>s.doors.length).length,1);
  }
  const level={floor:ctx.floor,walls:plan.walls,rooms:plan.rooms};
  Plan.checkLevel(level,ctx);
  routeCheck(ctx,request,plan);
  const edit=Plan.joinExterior(level,ctx);
  Plan.checkLevel(edit.level,ctx);
  assert.equal(edit.level.rooms.length,plan.rooms.length);
  assert.deepEqual(edit.level.walls.flatMap(w=>w.doors.map(d=>d.id)).sort(),[...doors].sort(),'外墙吸附不能吞掉原有房门');
  routeCheck(ctx,request,edit.level);
  joined++;merged+=level.walls.length-edit.level.walls.length;
  return plan;
}

assert.deepEqual(presets.map(count),[4,6,4,4]);
assert.equal(C.parse(presets[1]).rooms.find(v=>v.name==='会议室').areaM2,20);
assert.equal(C.parse(presets[0]).corridorCm,140);
assert.equal(C.parse('三卧两卫一餐厅').rooms[0].count,3);
assert.equal(C.parse('4间办公室，每间二十五平方米，走道一米五，房门九十五厘米').doorWidthCm,95);
assert.equal(C.parse('4间办公室，每间二十五平方米，走道一米五，房门九十五厘米').corridorCm,150);
assert.equal(C.parse('4间办公室，每间二十五平方米，走道一米五，房门九十五厘米').rooms[0].areaM2,25);
assert.equal(C.parse('卧室20平米×2，27平方米客厅，主卧靠窗').rooms.reduce((n,q)=>n+q.count,0),3);
assert.equal(C.parse('商铺：45㎡展厅，仓库').rooms.length,2);
assert.equal(C.parse('2个会议室，走廊净宽150cm，门宽1.1m').doorWidthCm,110);
assert.equal(C.parse('住宅，一楼客厅，二楼卧室').rooms.at(-1).count,1);
assert.ok(C.parse('客厅、琴房、阳台、朝南').notes.some(t=>/琴房/.test(t)&&/朝南/.test(t)));
assert.ok(C.parse('住宅、地下车库').notes.some(t=>/车库/.test(t)));
assert.equal(C.parse('卫生间，储物间').rooms[0].window,false);
for(const kind of ['住宅','办公室','零售','商铺','门厅','办公','写字楼'])assert.ok(count(kind)>=3,kind);
for(const invalid of ['','这是一段无关文字','客厅，走廊0.5米','卧室，门宽75厘米','25个卧室',
  {rooms:[{name:'<img>'}]},{rooms:[{name:'客厅',count:0}]},{rooms:[{name:'房',areaM2:1/0}]},
  {rooms:[{name:'房',window:'否'}]}])assert.throws(()=>C.parse(invalid));

const ctx=sample();
for(const input of presets){
  const a=verify(ctx,input);
  const b=C.generate(ctx,C.parse(input));
  assert.deepEqual(a,b);
  assert.deepEqual(a,C.generate(ctx,input));
  assert.ok(a.walls.some(w=>w.glazed));
  assert.ok(a.walls.length<4*a.rooms.length,'相邻房间应复用隔墙');
  assert.notDeepEqual(a.rooms,verify(ctx,input,1).rooms,'换方案应改变实体位置');
}
const custom=verify(ctx,{rooms:[{name:'排练室',areaM2:17,window:true},{name:'换装间',areaM2:8}],doorWidthCm:120,corridorCm:150});
assert(custom.rooms.some(r=>r.name==='排练室'));
const browser={window:{}};
vm.runInNewContext(fs.readFileSync(file,'utf8'),browser);
assert.equal(JSON.stringify(browser.window.CityProgram.generate(ctx,presets[0])),JSON.stringify(C.generate(ctx,presets[0])));
const limited=verify(sample(600,600),presets[1],0,false);
assert(limited.notes.some(t=>t.includes('未排入')));
for(const variant of [0,1,2,3]){
  const narrow=sample(1000,800);
  narrow.keepouts=[box(-110,-400,110,-196)];
  const plan=verify(narrow,presets[0],variant);
  assert(plan.notes.some(t=>t.includes('靠窗需求')));
}
assert.throws(()=>C.generate({...ctx,allowed:false},'会议室'),/开放/);
assert.throws(()=>C.generate({...ctx,top:195},'会议室'),/净高/);
assert.throws(()=>C.generate({...ctx,keepouts:[box(-2000,-2000,2000,2000)]},'前台'),/净空/);
assert.throws(()=>C.generate({...ctx,solids:[box(-2500,-150,2500,150)],targets:[[0,-290],[0,290]]},'前台'),/路径/);
const partial=sample(2300,1350);
partial.regions[0].ringsCm=[
  [[-1150,-675],[1150,-675],[1150,215],[670,215],[670,675],[-1150,675]],
  box(-660,-135,-310,290).reverse()];
const core=box(120,90,450,505),door=box(170,-65,390,90);
partial.solids.push(core);partial.keepouts.push(core,door);partial.targets.push([280,5]);
const rotated=(ctx,angle)=>{
  const c=Math.cos(angle),s=Math.sin(angle),rotate=([x,y])=>[c*x-s*y,c*y+s*x];
  return {...ctx,entry:rotate(ctx.entry),angle:angle*180/Math.PI,targets:ctx.targets.map(rotate),
    regions:ctx.regions.map(g=>({ringsCm:g.ringsCm.map(p=>p.map(rotate))})),
    solids:ctx.solids.map(p=>p.map(rotate)),keepouts:ctx.keepouts.map(p=>p.map(rotate))};
};
for(const degree of [0,17,-34,90,133,-174])for(const variant of [0,1,2,3]){
  verify(rotated(partial,degree*Math.PI/180),'三间办公室，会议室18平米，茶水间',variant);
}
// 角部两面均应复用既有立面，剩余两片隔墙端点落到外墙内侧。门的绝对位置保持不变。
for(const degree of [0,17,45,89,90,145,190])for(const variant of [2,3]){
  const c=rotated(sample(),degree*Math.PI/180);
  const p=verify(c,'12平方米办公室',variant);
  const edit=Plan.joinExterior({floor:1,walls:p.walls,rooms:p.rooms},c);
  assert.equal(edit.merged,2);
  assert.equal(edit.level.walls.length,2);
  assert.equal(edit.joined,2);
  const center=plan=>{
    const {a,b,doors}=plan.walls.find(w=>w.doors.length);
    const k=doors[0].offsetCm/Math.hypot(b[0]-a[0],b[1]-a[1]);
    return [a[0]+k*(b[0]-a[0]),a[1]+k*(b[1]-a[1])];
  };
  const [x,y]=center(p),[X,Y]=center(edit.level);
  assert(Math.hypot(x-X,y-Y)<1.1,'隔墙延伸时门洞不应跟着移动');
}
if(process.argv.includes('--wharf')){
  const draft=JSON.parse(fs.readFileSync(path.resolve(__dirname,'../../Saved/LiveLayout/NewMap/draft.json'),'utf8'));
  const c=Object.values(draft.objects).find(c=>c.cityKey==='rain/across/wharf'&&c.cityForm);
  assert.ok(c?.cityMassing&&c.cityAccess,'请使用含回传体块的滨水商店存档');
  const state={params:c.cityForm,mass:c.cityMassing,access:c.cityAccess,fit:c.cityLotFit};
  for(const f of [1,2,3]){
    const ctx=Plan.context(state,f,{footprints:c.planFootprintsCm});
    for(const input of presets){
      const seen=new Set();
      for(const variant of [0,1,2,3])seen.add(JSON.stringify(verify(ctx,input,variant).rooms));
      assert.ok(seen.size>=2,'换方案应改变房间布置');
    }
  }
}
assert(merged>0,'靠外墙的隔断应直接使用外墙');
console.log('CITY_PROGRAM_PASS',scenarios,'个平面均通过结构及通路检查，复测合并后的平面',joined,'个，减少隔断',merged,'段');
