// 直接检查 UE 和浏览器共用的 12 列几何，不启动编辑器，不修改草案。
'use strict';
const assert=require('node:assert/strict');
const F=require('../../Scripts/LevelControl/Web/city_form.js');
const roles=new Set('wall base trim frame glass roof floor rail accent light door sign inner'.split(' '));
const pref='main/f1/priority/';
const items=(b,key)=>b.parts.filter(row=>row[0].startsWith(pref+key));
const at=(b,key)=>b.parts.find(row=>row[0]===key);
const near=(a,b,eps=.004)=>assert(Math.abs(a-b)<=eps,a+' ≠ '+b);
const rad=a=>a*Math.PI/180;
function polygon([,,shape,x,y,,w,d,,angle]){
 const t=rad(angle),c=Math.cos(t),s=Math.sin(t);
 const corners=[[0,0]];
 if(shape==='quarter'){
   for(let i=0;i<=16;i++)corners.push([Math.cos(i*Math.PI/32),Math.sin(i*Math.PI/32)]);
 }else{
   corners.push([1,0]);
   if(shape==='box')corners.push([1,1]);
   corners.push([0,1]);
 }
 return corners.map(([a,b])=>[x+(a-.5)*w*c-(b-.5)*d*s,y+(a-.5)*w*s+(b-.5)*d*c]);
}
const cross=([x,y],[u,v],[a,b])=>(u-x)*(b-y)-(v-y)*(a-x);
const outside=(a,b)=>a.some((p,i)=>b.every(v=>cross(p,a[(i+1)%a.length],v)<0));
const nonOverlap=(a,b)=>outside(a,b)||outside(b,a);
function check(b,fit){
 const p=b.params,keys=new Set();
 assert.deepEqual(F.normalize(p,fit),p,'归一化需保持不变');
 assert(b.parts.length<=12000);
 const setback=['both','arcade'].includes(p.recess)?p.recessCm:0;
 const [x,y,a]=b.entranceCm||[p.entryOffsetCm,-p.depthCm/2+setback,0];
 const c=Math.cos(rad(a)),s=Math.sin(rad(a));
 const open=p.priority==='P1'&&p.interior!=='facade';
 const path=[[-54.98,-setback-160],[54.98,-setback-160],[54.98,164],[-54.98,164]]
   .map(([t,z])=>[x+t*c-z*s,y+t*s+z*c]);
 const frame=fit&&F.lots.frame(fit);
 for(const row of b.parts){
   const [id,role,shape,,,,w,d,h,,floor,hit]=row;
   assert(row.length===12&&!keys.has(id)&&/^[a-zA-Z0-9_./-]{1,80}$/.test(id),id);
   keys.add(id);
   assert(roles.has(role)&&['box','wedge','quarter'].includes(shape)&&typeof hit==='boolean'&&Number.isInteger(floor),id);
   assert(w>=.2&&d>=.2&&h>=.2&&row.slice(3,10).every(Number.isFinite),id);
   if(open&&row[5]-h/2<222.99&&row[5]+h/2>3.01){
     assert(nonOverlap(path,polygon(row)),id+' 侵犯 110cm×220cm 入口通道 '+JSON.stringify({p,fit}));
   }
   if(fit&&id.startsWith(pref)){
     for(const [X,Y] of polygon(row)){
       const q=[X+frame.center[0],Y+frame.center[1]];
       assert(fit.sourceCm.every((v,i,ring)=>cross(ring.at(i-1),v,q)>=-.01*Math.hypot(v[0]-ring.at(i-1)[0],v[1]-ring.at(i-1)[1])),
         id+' 越过地界 '+JSON.stringify({p,q,fit}));
     }
   }
 }
 const locked=items(b,'closed/leaf');
 if(open){
   assert(p.entryWidthCm>=110&&!locked.length);
   assert(items(b,p.interior+'/ceiling/').some(r=>r[1]==='light'),JSON.stringify({p,fit}));
   assert(items(b,p.interior+(p.interior==='shop'?'/checkout/':'/reception/')).some(r=>r[11]));
 }else if(p.priority){
   assert(locked[0]?.[11]);near(locked[0][6],p.entryWidthCm);
   const head=at(b,'main/f1/front/beam');
   near(locked[0][5]+locked[0][8]/2,head[5]-head[8]/2);
   near(locked[0][5]-locked[0][8]/2,3);
 }
 if(p.signType&&p.signType!=='none'){
   const board=items(b,'sign/');
   assert(board.some(r=>r[0].includes('/letter')&&r[1]==='light'));
   assert(board.every(r=>!r[11]&&r[5]-r[8]/2>=222.99));
 }
 return b;
}
const build=(raw,fit)=>check(F.build(raw,fit),fit);
const original=F.build();
assert.equal(original.parts.length,830);
assert.deepEqual(original,F.build({priority:'other',interior:'shop',signType:'blade'}));
assert(!('priority' in original.params));
const basic=build({priority:'P3',interior:'lobby',signText:'X'});
assert(!('interior' in basic.params||'signText' in basic.params));
assert.equal(items(basic,'').length,1);
const lobby=build({priority:'P1'});
assert.equal(lobby.params.interior,'lobby');assert.equal(lobby.params.signType,'none');
assert(items(lobby,'lobby/').some(r=>r[0].endsWith('/column')));
assert(items(lobby,'lobby/').some(r=>r[0].endsWith('/sofa')));
assert(items(lobby,'lobby/core/shaft').some(r=>r[11]));
const shop=build({priority:'P1',interior:'shop',use:'shop'});
assert(items(shop,'shop/').some(r=>r[0].includes('/stock')));
assert(items(shop,'shop/').some(r=>r[0].includes('/island')));
const narrow=build({priority:'P1',interior:'lobby',recess:'arcade',recessCm:760},
 {version:1,sourceCm:[[-800,-500],[800,-500],[0,500]],setbackCm:0});
assert.equal(narrow.params.interior,'facade');
assert(narrow.notes.some(v=>v.includes('封闭临街面')));
const closed=build({priority:'P1',interior:'facade',annex:'left'});
assert(at(closed,'annex/f1/priority/closed/leaf')[11]);
assert(items(closed,'display/').length);
for(const signType of ['fascia','blade','billboard']){
 const params={priority:'P2',signType,signText:'NOVA 5',window:'curtain'};
 const b=build(params);
 assert(!('interior' in b.params));
 const letters=items(b,'sign/'+signType+'/letter');
 assert(letters.length>8);
 assert.deepEqual(F.build(params).parts,b.parts);
 if(signType==='blade'){
   assert.equal(items(b,'sign/blade/letterA/').length,items(b,'sign/blade/letterB/').length);
 }
}
const tagged=build({priority:'P2',signWidthCm:5,signText:' $N-O!VA# 123456789'});
assert.equal(tagged.params.signWidthCm,80);
assert.equal(tagged.params.signText,'NOVA 12345');
assert.equal(F.normalize({priority:'P2',signText:'--'}).signText,'NOVA');
assert.equal(F.normalize({priority:'P2',signWidthCm:3000}).signWidthCm,2400);
assert.equal(F.normalize({priority:'P1',signText:' 城市中心! '}).signText,'城市中心');
assert.equal(items(build({priority:'P2',signText:'I'}),'sign/fascia/letter/').length,3);
const fits=[
 [[-900,-700],[800,-500],[920,410],[200,710],[-850,640]],
 [[-340,-350],[360,-340],[320,300],[-210,320]],
 [[-980,-430],[-120,-700],[800,-440],[1100,60],[600,650],[-1060,530]],
 [[-1000,-600],[1000,-600],[290,580],[-300,580]],
 [[-1000,-250],[0,-360],[1100,-100],[400,640],[-770,560]]
];
let tested=0;
for(const sourceCm of fits)for(const setbackCm of [0,18,100]){
 const fit={version:1,sourceCm,setbackCm};
 try{F.lots.frame(fit);}catch(e){if(setbackCm===100&&sourceCm===fits[1])continue;throw e;}
 for(const signType of ['none','blade','billboard','fascia'])for(const recess of ['none','arcade','both']){
   build({priority:'P1',interior:'shop',signType,signText:'0123456789',entryOffsetCm:-700,entryWidthCm:100,
     recess,recessCm:360,window:'curtain',floors:2},fit);
   tested++;
 }
}
for(const corner of ['square','round','chamfer'])for(const recess of ['none','arcade','balcony','both'])
 for(const signType of ['fascia','billboard','blade'])for(const entryOffsetCm of [-7200,7200]){
   const b=build({widthCm:500,depthCm:500,floors:1,groundCm:260,priority:'P1',interior:'shop',entryWidthCm:100,
     signType,entryOffsetCm,recess,corner,corners:'all',radiusCm:500,recessCm:900,window:'curtain'});
   assert.equal(b.params.interior,'shop');tested++;
 }
const large=build({widthCm:15000,depthCm:15000,bays:24,priority:'P2',signType:'billboard',signWidthCm:2400,
  signText:'CITY HALL',floors:40,corner:'round',corners:'all'});
console.log('PASS · P1 大堂/商铺/封闭立面，P2 三类几何招牌，P3 封闭与旧草案兼容，'+tested+' 个净空与退距组合，40 层 '+large.parts.length+' 件');
// 真实开敞首层不保留视差底板或窗内假陈列。附楼与主楼连接处的内门墙不属于窗衬。
const bevel={version:1,setbackCm:0,sourceCm:[[-720,-510],[690,-510],[736,-466],[736,510],[-720,510]]};
const backed=row=>row[10]===1&&row[1]==='inner'&&!row[0].includes('/join/');
const glassPane=row=>row[1]==='glass'&&row[11];
for(const fit of [null,bevel])for(const window of ['grid','curtain'])for(const corner of ['round','chamfer']){
 const base={window,corner,corners:'all',radiusCm:200,annex:'right',floors:3,priority:'P1'};
 const sealed=build({...base,interior:'facade'},fit);
 assert(sealed.parts.some(backed));
 for(const interior of ['lobby','shop']){
   const b=build({...base,interior},fit);
   assert(!b.parts.some(backed));
   assert(!b.parts.some(r=>r[10]===1&&!r[0].includes('/priority/')&&/\/(display|strip)$/.test(r[0])));
   assert.deepEqual(b.parts.filter(r=>r[10]>1),sealed.parts.filter(r=>r[10]>1));
   const glass=b.parts.filter(r=>glassPane(r)&&r[10]===1);
   assert(glass.length&&glass.every(r=>r[2]==='box'&&r[7]<=8));
   assert(glass.some(r=>r[0].includes('/front/')));
   if(!fit){
     assert(glass.some(r=>r[0].startsWith('annex/')));
     for(let i=0;i<4;i++){
       const facets=glass.filter(r=>r[0].startsWith('main/f1/corner'+i+'/'));
       assert.equal(facets.length,corner==='round'?16:1);
       for(const f of facets)near(f[7],3);
       assert(at(b,'main/f1/corner'+i+'/spandrel')[11]);
       assert(at(b,'main/f1/corner'+i+'/head')[11]);
     }
   }else assert(glass.some(r=>r[0].endsWith('/curve')),'异形地块短窗未保留');
 }
}
for(const fit of [null,bevel])for(const window of ['grid','curtain','ribbon','solid','tall']){
 const opts={window,signType:'none',annex:'right'};
 const p2=build({...opts,priority:'P2'},fit),p3=build({...opts,priority:'P3'},fit);
 const windowPlan=r=>glassPane(r)||r[0].endsWith('/post');
 assert.deepEqual(p2.parts.filter(windowPlan),p3.parts.filter(windowPlan),'窗位、分格及亮窗种子键应完全相同');
 assert.deepEqual(p2.parts.filter(r=>r[11]),p3.parts.filter(r=>r[11]),'分级不能去除碰撞');
 assert(p3.parts.length<p2.parts.length);
 const plain=F.build(opts,fit);
 const front=r=>/^main\/f\d+\/front\//.test(r[0]);
 assert.deepEqual(p3.parts.filter(front),plain.parts.filter(front),'P3 主立面维持通用样式');
 if(window!=='solid')assert(p3.parts.some(backed)&&p2.parts.some(backed));
}
// 提供独立可复算的“中”字 16×16 测试点阵。量测最终几何，不调用被测游程合并逻辑。
const han=Array.from({length:16},(_,y)=>Array.from({length:16},(_,x)=>
  x===7||x===8||((y===3||y===11)&&x>=1&&x<=14)||((x===1||x===14)&&y>=3&&y<=11)?'1':'0').join(''));
globalThis.LL59_SIGN_GLYPHS={中:han};
function mask(text){
 const big=text.includes('中');
 const letters=Array.from(text,c=>{
   if(c==='中')return han;
   const rows=(c==='I'?[31,4,4,4,4,4,31]:[0,0,0,0,0,0,0]).map(n=>n.toString(2).padStart(5,'0'));
   return big?['0000000000',...rows.flatMap(r=>Array(2).fill([...r].map(d=>d+d).join(''))),'0000000000']:rows;
 });
 return letters[0].map((_,i)=>letters.map(ch=>ch[i]).join(big?'00':'0'));
}
function checkPixels(rows,parts,u,z,step,axis,dir=1){
 assert(step>.201&&parts.length>0);
 const bitmap=rows.map((line,j)=>Array.from(line,(_,i)=>{
   const x=u+dir*(i+.5-line.length/2)*step,y=z-(j+.5-rows.length/2)*step;
   const hits=parts.filter(r=>Math.abs(r[axis]-x)<r[axis+3]/2&&Math.abs(r[5]-y)<r[8]/2);
   assert(hits.length<=1,'笔画相互重叠');
   return hits.length?'1':'0';
 }).join(''));
 assert.deepEqual(bitmap,rows,'笔画与字模不一致');
}
let signs=0;
for(const signType of ['fascia','blade','billboard'])for(const signWidthCm of [80,2400])
 for(const signText of ['I','I'.repeat(10),'中','中'.repeat(10),'I中 I']){
   const b=build({priority:'P2',signType,signWidthCm,signText});
   const sign='sign/'+signType+'/';
   if(signType==='blade'){
     const body=items(b,sign+'blade')[0];
     const each=(body[8]-10)/signText.length;
     for(const [j,ch] of [...signText].entries()){
       if(ch===' ')continue;
       const grid=mask(ch),cell=Math.min((body[7]-8)/grid[0].length,each*.84/grid.length);
       for(const [side,dir] of [['A',1],['B',-1]]){
         const x=body[4],z=body[5]+body[8]/2-5-(j+.5)*each;
         checkPixels(grid,items(b,sign+'letter'+side+'/'+j+'/'),x,z,cell,4,dir);
       }
     }
   }else{
     const body=items(b,sign+'face')[0];
     const grid=mask(signText),cell=Math.min(body[6]*.91/grid[0].length,body[8]*.8/grid.length);
     checkPixels(grid,items(b,sign+'letter/'),body[3],body[5],cell,3);
   }
   if(signText==='中'.repeat(10)&&signWidthCm===80)assert(b.notes.some(n=>n.includes('细笔画')));
   signs++;
 }
delete globalThis.LL59_SIGN_GLYPHS;
assert(build({priority:'P2',signText:'@#$'}).notes.some(n=>n.includes('NOVA')));
const fallback=build({priority:'P2',signType:'blade',floors:1,groundCm:260,signText:'I'});
assert(fallback.notes.some(n=>n.includes('门楣灯箱')));
assert(items(fallback,'sign/fascia/letter/').length>0);
console.log('PASS · P1 真实玻璃与附楼、P3 碰撞及窗格等价、'+signs+' 组横竖与广告牌字模逐像素回读');
