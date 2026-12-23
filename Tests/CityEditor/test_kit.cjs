/** 纯 Node、无依赖。独立由几何体量测端面、接缝、净空和连接关系。 */
'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const file=path.resolve(__dirname,'../../Scripts/LevelControl/Web/city_kit.js');
const {catalog,assemble}=require(file);
const kit=catalog(), byId=new Map(kit.parts.map(p=>[p.id,p]));
const browser={window:{}};
vm.runInNewContext(fs.readFileSync(file,'utf8'),browser);
const web=browser.window.CityKit;
assert.equal(JSON.stringify(web.catalog()),JSON.stringify(kit));
assert.equal(kit.id,'metro_facade');
assert.equal(kit.version,1);
assert.equal(kit.unit,'cm');
assert.equal(kit.heightCm,360);
assert.equal(kit.thicknessCm,20);
assert.equal(byId.size,kit.parts.length);
assert(kit.parts.length>=10 && kit.parts.length<=16 && kit.examples.length>=3);
const safe=/^[a-zA-Z0-9_]+$/, eps=1e-5;
const near=(a,b,t=eps)=>assert(Math.abs(a-b)<t,a+' ≠ '+b);
const vec=(a,b)=>{assert.equal(a.length,b.length);a.forEach((n,i)=>near(n,b[i]));};
const rad=a=>Math.PI*a/180;
const edges=poly=>poly.map((p,i)=>[p,poly[(i+1)%poly.length]]);
const cross=([x,y],[u,v],[s,t])=>(u-x)*(t-y)-(v-y)*(s-x);
const area=poly=>edges(poly).reduce((n,[a,b])=>n+cross([0,0],a,b)/2,0);
function move([x,y,z],[a,b,h],yaw) {
  const u=Math.cos(rad(yaw)),v=Math.sin(rad(yaw));
  return [a+u*x-v*y,b+u*y+v*x,h+z];
}
function shape(row) {
  const [key,role,name,x,y,z,w,d,h,yaw,level,collision]=row;
  assert.equal(row.length,12);
  assert(safe.test(key) && key.length<=60,key);
  assert(['box','wedge'].includes(name));
  assert(['wall','base','trim','frame','glass','rail','accent','light','door','sign','inner'].includes(role));
  assert(row.slice(3,10).every(Number.isFinite) && Math.min(w,d,h)>.2);
  assert.equal(level,1);
  assert.equal(typeof collision,'boolean');
  assert(z-h/2>=0 && z+h/2<=360);
  const corners=[[0,0],[1,0],[1,1],[0,1]];
  if (name==='wedge') corners.splice(2,1);
  const poly=corners.map(([a,b])=>move([(a-.5)*w,(b-.5)*d,0],[x,y,0],yaw));
  near(area(poly),w*d*(name==='wedge'?.5:1));
  const xs=poly.map(q=>q[0]),ys=poly.map(q=>q[1]);
  return {key,poly,lo:z-h/2,hi:z+h/2,collision,x0:Math.min(...xs),x1:Math.max(...xs),
          y0:Math.min(...ys),y1:Math.max(...ys)};
}
// 凸多边形裁剪面积。与生产器互不复用分离轴算法。
function overlap(poly,clip) {
  for (const [a,b] of edges(clip)) {
    const next=[];
    for (const [p,q] of edges(poly)) {
      const u=cross(a,b,p), v=cross(a,b,q);
      if (u>=0) next.push(p);
      if ((u>=0)!==(v>=0)) next.push([p[0]+(q[0]-p[0])*u/(u-v),p[1]+(q[1]-p[1])*u/(u-v)]);
    }
    if (next.length<3) return 0;
    poly=next;
  }
  return area(poly);
}
// 要有公共接触面，不能靠点接触悬置。内部背靠背的共面接触允许，实体相穿一律失败。
function sharedEdge(a,b) {
  for (const [p,q] of edges(a)) {
    const dx=q[0]-p[0],dy=q[1]-p[1],len=Math.hypot(dx,dy);
    const u=v=>((v[0]-p[0])*dx+(v[1]-p[1])*dy)/len;
    for (const [s,t] of edges(b)) {
      if (Math.abs(cross(p,q,s))>eps*len || Math.abs(cross(p,q,t))>eps*len) continue;
      if (Math.min(u(s),len)-Math.max(0,u(t))>eps) return true;
    }
  }
  return false;
}
function solidGeometry(modules) {
  const cells=modules.map(shape);
  assert.equal(new Set(cells.map(c=>c.key)).size,cells.length);
  assert(cells.length && cells.length<=12000);
  const roots=cells.map((_,i)=>i);
  const root=i=>roots[i]===i?i:(roots[i]=root(roots[i]));
  for (const [i,a] of cells.entries()) {
    for (let j=0;j<i;++j) {
      const b=cells[j];
      if (a.x0>b.x1+eps || b.x0>a.x1+eps || a.y0>b.y1+eps || b.y0>a.y1+eps) continue;
      const h=Math.min(a.hi,b.hi)-Math.max(a.lo,b.lo);
      if (h < -eps) continue;
      const common=overlap(a.poly,b.poly);
      assert(h<=eps || common<eps,'穿插 '+a.key+' / '+b.key+'，重叠面积 '+common);
      if (h<=eps ? common>eps : sharedEdge(a.poly,b.poly)) roots[root(i)]=root(j);
    }
  }
  for (const [i,c] of cells.entries()) assert.equal(root(i),root(0),'存在悬空件 '+c.key);
  return cells;
}
// 从几何边测量接口截面，各高度切片都应刚好从 -10 接到 +10 cm。
function portProfile(port,cells) {
  const [x,y,z]=port.xyz,[nx,ny,nz]=port.normal;
  near(z,0);near(nz,0);near(Math.hypot(nx,ny),1);
  assert.equal(port.type,'wall_360');
  vec(port.up,[0,0,1]);
  const distance=p=>(p[0]-x)*nx+(p[1]-y)*ny;
  const lateral=p=>(p[1]-y)*nx-(p[0]-x)*ny;
  const spans=[];
  for (const cell of cells) for (const [p,q] of edges(cell.poly)) {
    assert(distance(p)<eps,'越过接口 '+cell.key);
    if (Math.abs(distance(p))>eps||Math.abs(distance(q))>eps) continue;
    assert(cell.collision && lateral(q)>lateral(p),cell.key);
    spans.push([lateral(p),lateral(q),cell.lo,cell.hi]);
  }
  const zs=[...new Set([0,360,...spans.flatMap(r=>r.slice(2))])].sort((a,b)=>a-b);
  for (let i=1;i<zs.length;i++) {
    const z=(zs[i-1]+zs[i])/2;
    let end=-10;
    for (const [a,b] of spans.filter(r=>r[2]<z && r[3]>z).sort((p,q)=>p[0]-q[0])) {
      near(a,end);
      end=b;
    }
    near(end,10);
  }
}
function checkDoor(part,cells) {
  const {offsetCm:x,widthCm:w,heightCm:h}=part.door;
  assert(w>=110 && h>=230);
  const rect=[[x-w/2,-160],[x+w/2,-160],[x+w/2,80],[x-w/2,80]];
  for (const cell of cells) if (cell.lo<h) near(overlap(cell.poly,rect),0);
  assert(cells.some(c=>c.collision && c.lo===h && c.x0<=x-w/2 && c.x1>=x+w/2));
  for (const edge of [x-w/2,x+w/2]) {
    assert(cells.some(c=>c.collision && c.lo===0 && c.hi>=h && (c.x0===edge || c.x1===edge)));
  }
}

const allCells=new Map();
for (const p of kit.parts) {
  assert(safe.test(p.id) && p.label.length>0);
  assert.equal(p.master,'metro_facade_kit_'+p.id+'_v01');
  assert(safe.test(p.master) && p.master.length<64);
  const cells=solidGeometry(p.modules);
  allCells.set(p.id,cells);
  assert.deepEqual(p.ports.map(q=>q.id),p.id==='end_50'?['in']:['in','out']);
  vec(p.ports[0].xyz,[0,0,0]);vec(p.ports[0].normal,[-1,0,0]);
  for (const q of p.ports) portProfile(q,cells);
  if (p.door) checkDoor(p,cells);
  if (!p.turnDeg && p.ports[1]) {
    vec(p.ports[1].xyz,[Number(p.id.split('_').at(-1)),0,0]);
    vec(p.ports[1].normal,[1,0,0]);
  }
}
for (const w of [100,200,400]) assert(byId.has('wall_'+w));
for (const style of ['grid','curtain','tall','ribbon'])
  assert(byId.get(style+'_400').modules.some(m=>m[1]==='glass'&&m[11]));
assert.equal(byId.get('shop_400').door.widthCm,180);
assert.equal(byId.get('door_200').door.widthCm,120);
for (const id of ['round_r200','chamfer_200']) {
  vec(byId.get(id).ports[1].xyz,[200,200,0]);
  vec(byId.get(id).ports[1].normal,[0,1,0]);
}
vec(byId.get('turn_45').ports[1].normal,[Math.SQRT1_2,Math.SQRT1_2,0]);

// R200 的内侧保持空心，沿所有切线与弦中点检查真实墙厚以及弧向连续性。
const arc=allCells.get('round_r200');
const filled=(x,y,z)=>arc.some(c=>c.collision&&c.lo<=z&&c.hi>=z&&
  edges(c.poly).every(([a,b])=>cross(a,b,[x,y])>=-eps));
for (let i=0;i<=64;i++) {
  const t=i*Math.PI/128;
  const at=(r,z)=>filled(r*Math.sin(t),200-r*Math.cos(t),z);
  for (const z of [10,180,330]) {
    assert(at(200,z),'弧墙接缝漏空');
    assert(!at(189,z)&&!at(211,z),'弧墙侵入街道或室内');
  }
  assert(at(190.5,10) && at(209.5,10));
  if (i%4===0) assert(at(190,330) && at(210,330));
}

const used=new Set();
for (const e of kit.examples) {
  const result=assemble(e.sequence);
  assert.equal(JSON.stringify(web.assemble(e.sequence)),JSON.stringify(result));
  const {modules,placements,ports,closed}=result;
  solidGeometry(modules);
  assert.deepEqual(placements.map(v=>v.id),e.sequence);
  let xyz=[0,0,0],normal=[1,0,0],start=0;
  for (const placement of placements) {
    used.add(placement.id);
    const p=byId.get(placement.id);
    const [input,output]=p.ports;
    vec(placement.xyz,xyz);
    vec(move(input.normal,[0,0,0],placement.yaw),normal.map(n=>-n));
    for (const row of p.modules) {
      const placed=modules[start++];
      vec(placed.slice(3,6),move(row.slice(3,6),placement.xyz,placement.yaw));
      assert.deepEqual(placed.slice(6,9),row.slice(6,9));
      near(Math.cos(rad(placed[9]-row[9]-placement.yaw)),1);
      assert.deepEqual(placed.slice(10),row.slice(10));
    }
    if (output) {
      xyz=move(output.xyz,placement.xyz,placement.yaw);
      normal=move(output.normal,[0,0,0],placement.yaw);
    }
  }
  assert.equal(start,modules.length);
  if (e.id==='return_court') {
    vec(xyz,[0,0,0]);vec(normal,[1,0,0]);
    assert(closed);assert.equal(ports.length,0);
  } else assert(!closed);
}
assert.equal(used.size,kit.parts.length);
let pairs=0;
for (const a of kit.parts.filter(p=>p.ports[1])) for (const b of kit.parts) {
  const r=assemble([a.id,b.id]);
  solidGeometry(r.modules);
  vec(r.placements[1].xyz,a.ports[1].xyz);
  near(r.placements[1].yaw,a.turnDeg||0);
  assert.equal(r.ports.length,b.ports.length);
  pairs++;
}
const diagonal=assemble(['turn_45','turn_45','wall_100']);
vec(diagonal.placements[2].xyz,[100+50*Math.SQRT1_2,50+150*Math.SQRT1_2,0]);
vec(diagonal.ports[1].normal,[0,1,0]);
near(diagonal.placements[2].yaw,90);

for (const invalid of [null,[],{},'wall_100',['bad'],['constructor'],[{}],[1],['end_50','wall_100']])
  assert.throws(()=>assemble(invalid));
assert.throws(()=>assemble(Array(5).fill('round_r200')),/闭环/);
assert.throws(()=>assemble(['wall_400','round_r200','wall_100','round_r200','wall_100','round_r200','wall_400']),/交叉/);
assert.throws(()=>assemble(Array(1715).fill('wall_400')),/12000/);
const copy=catalog();
copy.parts[0].ports[0].xyz[0]=999;
copy.parts[0].modules.length=0;
assert.deepEqual(catalog(),kit);
console.log('CityKit OK | '+kit.parts.length+' 件，'+pairs+' 对拼接，'+kit.examples.length+' 组装配，含闭环与异常路径检查');
