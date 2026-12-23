/** 离线验证单栋装配协议、拼接轮廓及通行净空。node Tests/CityEditor/test_form.cjs */
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '../..');
const web = path.join(root, 'Scripts/LevelControl/Web');
const file = path.join(web, 'city_form.js');
const {defaults, normalize, build} = require(file);
const {scan} = require(path.join(web, 'city_catalog.js'));
const roles = new Set('wall base trim frame glass roof floor rail accent light door sign inner'.split(' '));
const shapes = new Set(['box', 'wedge', 'quarter']);
const near = (a,b,tol=.003) => assert(Math.abs(a-b)<=tol, a+' ≠ '+b);
const byKey = (b,k) => {
  const part = b.parts.find(t=>t[0]===k);
  assert(part, k);
  return part;
};
const minZ = row => row[5]-row[8]/2;
const maxZ = row => row[5]+row[8]/2;
const edges = poly => poly.map((a,i)=>[a,poly[(i+1)%poly.length]]);
const cross = ([x,y],[u,v],[s,t]) => (u-x)*(t-y)-(v-y)*(s-x);
const area = poly => edges(poly).reduce((sum,[a,b])=>sum+cross([0,0],a,b)/2,0);
function inside([a,b],v) {
  return cross(a,b,v) >= -.004*Math.hypot(b[0]-a[0],b[1]-a[1]);
}
// 独立从三个 UE 单位形体还原俯视轮廓，检查旋转、非均匀缩放、切角拼接。
function project([,,shape,x,y,,w,d,,angle]) {
  const t = angle*Math.PI/180, c = Math.cos(t), s = Math.sin(t);
  const xy = [[0,0]];
  if (shape==='quarter') {
    for (let i=0; i<=16; i++) xy.push([Math.cos(i*Math.PI/32),Math.sin(i*Math.PI/32)]);
  } else {
    xy.push([1,0]);
    if (shape==='box') xy.push([1,1]);
    xy.push([0,1]);
  }
  return xy.map(([u,v])=>[x+(u-.5)*w*c-(v-.5)*d*s,y+(v-.5)*d*c+(u-.5)*w*s]);
}
function checkSlab(rows,ring) {
  const border=edges(ring);
  const perimeter=border.reduce((s,[a,b])=>s+Math.hypot(a[0]-b[0],a[1]-b[1]),0);
  const polygons=rows.map(project);
  for (const polygon of polygons)
    for (const vertex of polygon) assert(border.every(segment=>inside(segment,vertex)),'楼板越出轮廓');
  near(polygons.reduce((s,poly)=>s+area(poly),0),area(ring),.004*perimeter);
}
// 用凸多边形分离轴检查净空，入口可见物与碰撞均检查，街廊按 86 cm 通行宽检测。
function clear(b,x0,x1,y0,y1,z0,z1) {
  const path=[[x0,y0],[x1,y0],[x1,y1],[x0,y1]];
  const separates=(a,b)=>edges(a).some(([u,v])=>b.every(p=>cross(u,v,p)<0));
  for (const row of b.parts) {
    if (minZ(row)>=z1 || maxZ(row)<=z0) continue;
    const polygon=project(row);
    assert(separates(path,polygon)||separates(polygon,path),'通道被 '+row[0]+' 阻挡');
  }
}
function walk(b) {
  const p=b.params, a=p.widthCm/2, y=-p.depthCm/2;
  const arcade=['both','arcade'].includes(p.recess);
  const offset=arcade?p.recessCm:0;
  const half=p.entryWidthCm/2;
  const left=byKey(b,'main/f1/front/jambL'),right=byKey(b,'main/f1/front/jambR');
  near(left[3]+left[6]/2,p.entryOffsetCm-half);
  near(right[3]-right[6]/2,p.entryOffsetCm+half);
  near(byKey(b,'main/f1/front/beam')[4],y+offset+10);
  clear(b,p.entryOffsetCm-half+.01,p.entryOffsetCm+half-.01,y-180,y+offset+145,3.01,213);
  assert.equal(b.parts.some(r=>r[0]==='main/f1/front/canopy'),p.canopy);
  assert(!b.parts.some(r=>r[1]==='rail'&&r[10]===1));
  const columns=b.parts.filter(r=>r[0].endsWith('/shaft'));
  if (arcade) {
    assert(columns.length>=2);
    const after=byKey(b,'main/f1/arcade/p0/foot');
    const start=after[4]+after[7]/2+.01;
    clear(b,-a,a,start,start+86,3.01,213);
  } else assert.equal(columns.length,0);
  if (p.floors>1&&['both','balcony'].includes(p.recess)) {
    const rail=byKey(b,'main/f2/balcony/handrail');
    near(maxZ(rail),p.groundCm+18+112);
    const half=Math.min(148,p.entryWidthCm)/2;
    clear(b,p.entryOffsetCm-half+.01,p.entryOffsetCm+half-.01,y+18,y+p.recessCm+80,
      p.groundCm+18.01,p.groundCm+18+198);
  } else assert(!b.parts.some(r=>r[1]==='rail'));
  if (p.annex!=='none') {
    const ring=b.footprints[1];
    const [u,v]=ring[2], [s,t]=ring[3];
    const x=(u+s)/2, y=(v+t)/2;
    near(Math.hypot(u-s,v-t),p.annexWidthCm);
    near(Math.hypot(u-ring[1][0],v-ring[1][1]),p.annexDepthCm);
    if (p.annex==='back') near(y,p.depthCm/2);
    else near(x,p.annex==='left'?-a:a);
    clear(b,x-52,x+52,y-52,y+52,3.01,213);
    assert.equal(b.parts.filter(r=>r[0].startsWith('annex/')&&r[1]==='floor').length,p.annexFloors);
  }
}
const seenRoles=new Set(),seenShapes=new Set();
function verify(b) {
  const {params:p,parts,footprints,notes,heightCm}=b;
  assert.deepEqual(normalize(p),p);
  near(heightCm,p.groundCm+(p.floors-1)*p.floorCm);
  assert(parts.length>0&&parts.length<=12000);
  assert(notes.every(n=>typeof n==='string'));
  assert.equal(footprints.length,p.annex==='none'?1:2);
  const keys=new Set();
  let peak=0;
  for (const row of parts) {
    const [key,role,shape,,,,w,d,h,yaw,floor,collision]=row;
    assert.equal(row.length,12);
    assert(/^[A-Za-z0-9_/-]{1,60}$/.test(key)&&!keys.has(key),key);
    keys.add(key);
    assert(roles.has(role)&&shapes.has(shape),key);
    seenRoles.add(role);
    seenShapes.add(shape);
    assert(row.slice(3,10).every(Number.isFinite)&&Math.min(w,d,h)>.2&&Math.abs(yaw)<=180,key);
    assert(Number.isInteger(floor)&&floor>=1&&floor<=p.floors,key);
    assert.equal(typeof collision,'boolean');
    assert(minZ(row)>=-.002,key);
    peak=Math.max(peak,maxZ(row));
  }
  near(peak,heightCm+p.parapetCm);
  footprints.forEach((ring,i)=>{
    assert(area(ring)>0&&edges(ring).every(([a,b],j)=>cross(a,b,ring[(j+2)%ring.length])>0));
    const prefix=i?'annex/':'main/';
    const rows=parts.filter(r=>r[0].startsWith(prefix)&&r[1]==='floor');
    const floors=i?p.annexFloors:p.floors;
    for (let f=1; f<=floors; ++f) {
      const slab=rows.filter(r=>r[10]===f);
      assert(slab.length>0);
      for (const s of slab) near(minZ(s),f===1?0:p.groundCm+(f-2)*p.floorCm);
      if (f===1) checkSlab(slab,ring);
    }
    checkSlab(parts.filter(r=>r[0].startsWith(prefix+'f'+floors+'/roof')),ring);
  });
  walk(b);
}

assert.deepEqual(normalize(),defaults);
assert.deepEqual(normalize(null),defaults);
assert.deepEqual(normalize({widthCm:Infinity,depthCm:' ',floors:null,window:'custom',canopy:42}),defaults);
assert.deepEqual(normalize({radiusCm:'320',material:'unused',id:'untracked'}),defaults);
const base=build();
const browser={window:{}};
vm.runInNewContext(fs.readFileSync(file,'utf8'),browser);
assert.equal(JSON.stringify(browser.window.CityForm.build()),JSON.stringify(base));
verify(base);
assert.equal(base.notes.length,0);
const taller=build({...base.params,floorCm:365});
assert.deepEqual(taller.parts.filter(r=>r[10]===1),base.parts.filter(r=>r[10]===1));
assert.deepEqual(taller.parts.map(r=>r[0]),base.parts.map(r=>r[0]));
assert.equal(taller.heightCm-base.heightCm,25*(defaults.floors-1));
for (const key of ['main/f1/back/lintel','main/f6/parapet/back/span']) {
  assert.deepEqual(byKey(base,key),byKey(build({corner:'square'}),key));
}

const styles=new Set(),shopStyles=new Set();
for (const window of ['solid','grid','ribbon','curtain','tall']) {
  const b=build({window,corner:'square',use:'home',sillCm:75,windowHeightCm:198});
  verify(b);
  const front=b.parts.filter(r=>r[0].startsWith('main/f2/front/'));
  const panes=front.filter(r=>r[1]==='glass');
  if (window==='solid') assert.equal(panes.length,0);
  else {
    const p=b.params;
    near(minZ(panes[0]),p.groundCm+18+p.sillCm);
    near(panes[0][8],p.windowHeightCm);
    if (window==='grid'||window==='tall') {
      assert.equal(panes.length,p.bays);
      near(panes[0][6],(p.widthCm-40)/p.bays*p.windowRatio);
    }
  }
  styles.add(JSON.stringify(front));
  const shop=build({window,corner:'square',use:'shop',floors:1,sillCm:28,windowHeightCm:260,windowRatio:.88});
  verify(shop);
  const store=shop.parts.filter(r=>r[0].startsWith('main/f1/front/'));
  shopStyles.add(JSON.stringify(store));
  const pane=store.find(r=>r[1]==='glass');
  if (window==='solid') assert.equal(pane,undefined);
  else {
    near(minZ(pane),3+shop.params.sillCm);
    near(pane[8],shop.params.windowHeightCm);
    if (window==='grid') {
      const left=-shop.params.widthCm/2+20;
      const right=-shop.params.entryWidthCm/2-10;
      const bays=store.filter(r=>r[0].includes('/l/')&&r[1]==='glass').length;
      near(pane[6],(right-left)*shop.params.windowRatio/bays);
    }
  }
}
assert.equal(styles.size,5);
assert.equal(shopStyles.size,5);
const uses=['mixed','shop','home','office'].map(use=>build({use}));
assert.equal(new Set(uses.map(b=>JSON.stringify(b.parts))).size,4);
assert(uses[1].parts.some(r=>r[1]==='sign'&&r[10]===1));
assert(uses[1].parts.some(r=>r[1]==='light'&&r[10]===1));

const variants=[
  {widthCm:300,depthCm:400,corner:'round',corners:'all',radiusCm:3000,floors:1,bays:24,
    annex:'right',annexFloors:12,recess:'balcony',groundCm:250,entryOffsetCm:7500},
  {widthCm:500,depthCm:500,corner:'round',corners:'all',radiusCm:40,floors:3,groundCm:260,
    floorCm:250,annex:'left',annexWidthCm:180,recess:'both',entryWidthCm:800},
  {widthCm:720.375,depthCm:800.25,groundCm:260,corner:'chamfer',corners:'left',radiusCm:210,
    use:'office',entryWidthCm:100,entryOffsetCm:-7500,recess:'both',recessCm:120,
    annex:'back',annexWidthCm:530.012,annexDepthCm:250,annexFloors:2,parapetCm:0},
  {widthCm:3000,depthCm:1920,corner:'round',corners:'front',radiusCm:740,window:'curtain',
    use:'shop',recess:'arcade',recessCm:730,annex:'right',annexWidthCm:970,canopy:false},
  {widthCm:15000,depthCm:15000,floors:40,groundCm:850,floorCm:600,bays:24,corner:'round',
    corners:'all',radiusCm:2200,window:'tall',windowRatio:.95,windowHeightCm:800,
    recess:'both',recessCm:1200,annex:'back',annexFloors:40,annexWidthCm:10000,annexDepthCm:6000}
];
for (const raw of variants) verify(build(raw));
const tiny=build(variants[0]);
assert(tiny.notes.length);
assert.equal(tiny.params.annexFloors,1);
assert.equal(tiny.params.groundCm,260);
assert.equal(tiny.params.radiusCm,110);
assert.equal(tiny.footprints[0].length,68);
assert.deepEqual(seenRoles,roles);
assert.deepEqual(seenShapes,shapes);

// 仅从随包样例读取楼体尺寸与开间。不改现场存档，也不依赖已启动的编辑器。
const example=JSON.parse(fs.readFileSync(path.join(root,'Examples/RainCrossing.json'),'utf8'));
const catalog=scan(example.components);
assert(catalog.length>0);
const counts=[];
for (const {params,sizeCm:[widthCm,depthCm,heightCm]} of catalog) {
  const b=build({...params,widthCm,depthCm});
  near(b.heightCm,heightCm,.1);
  verify(b);
  assert(b.parts.length<6000);
  counts.push(b.parts.length);
}
console.log('CityForm OK | '+catalog.length+' 栋样例，每栋 '+Math.min(...counts)+'–'+Math.max(...counts)+
  ' 件，默认 '+base.parts.length+' 件，40 层压力样例 '+build(variants.at(-1)).parts.length+' 件');
